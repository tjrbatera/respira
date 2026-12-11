// Servidor do aviso por notificação: banco (Neon) e envio (Web Push).
// Só guarda a inscrição técnica do navegador, a cidade e o perfil. Nenhum nome, e-mail ou telefone.
import { neon } from "@neondatabase/serverless";
import * as webpush from "web-push";

const URL_BANCO = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const SITE = "https://respira-tjrbat.vercel.app";

export function temBanco() {
  return !!URL_BANCO;
}

let _sql, _pronto, _chaves;

function sql() {
  if (!_sql) _sql = neon(URL_BANCO);
  return _sql;
}

async function preparar() {
  if (!_pronto) {
    _pronto = (async () => {
      const q = sql();
      await q`CREATE TABLE IF NOT EXISTS config (chave text PRIMARY KEY, valor text NOT NULL)`;
      await q`CREATE TABLE IF NOT EXISTS assinaturas (
        endpoint text PRIMARY KEY,
        p256dh text NOT NULL,
        auth text NOT NULL,
        lat double precision NOT NULL,
        lon double precision NOT NULL,
        cidade text NOT NULL,
        perfil text NOT NULL,
        criado timestamptz NOT NULL DEFAULT now(),
        ultimo_envio date,
        ultimo_teste timestamptz
      )`;
    })();
  }
  return _pronto;
}

// Chaves VAPID: geradas uma única vez e guardadas no banco (assim nenhuma chave passa pelo chat).
export async function chaves() {
  if (_chaves) return _chaves;
  await preparar();
  const q = sql();
  let linhas = await q`SELECT chave, valor FROM config WHERE chave IN ('vapid_publica', 'vapid_privada')`;
  if (linhas.length < 2) {
    const novas = webpush.generateVAPIDKeys();
    await q`INSERT INTO config (chave, valor) VALUES ('vapid_publica', ${novas.publicKey}) ON CONFLICT (chave) DO NOTHING`;
    await q`INSERT INTO config (chave, valor) VALUES ('vapid_privada', ${novas.privateKey}) ON CONFLICT (chave) DO NOTHING`;
    linhas = await q`SELECT chave, valor FROM config WHERE chave IN ('vapid_publica', 'vapid_privada')`;
  }
  const m = Object.fromEntries(linhas.map((l) => [l.chave, l.valor]));
  _chaves = { publica: m.vapid_publica, privada: m.vapid_privada };
  webpush.setVapidDetails(SITE, _chaves.publica, _chaves.privada);
  return _chaves;
}

export async function salvar({ endpoint, p256dh, auth, lat, lon, cidade, perfil }) {
  await preparar();
  await sql()`INSERT INTO assinaturas (endpoint, p256dh, auth, lat, lon, cidade, perfil)
    VALUES (${endpoint}, ${p256dh}, ${auth}, ${lat}, ${lon}, ${cidade}, ${perfil})
    ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
      lat = EXCLUDED.lat, lon = EXCLUDED.lon, cidade = EXCLUDED.cidade, perfil = EXCLUDED.perfil, ultimo_envio = NULL`;
}

export async function remover(endpoint) {
  await preparar();
  await sql()`DELETE FROM assinaturas WHERE endpoint = ${endpoint}`;
}

export async function buscar(endpoint) {
  await preparar();
  const r = await sql()`SELECT * FROM assinaturas WHERE endpoint = ${endpoint}`;
  return r[0] || null;
}

export async function todas() {
  await preparar();
  return sql()`SELECT * FROM assinaturas`;
}

export async function marcarEnvio(endpoint, dia) {
  await sql()`UPDATE assinaturas SET ultimo_envio = ${dia} WHERE endpoint = ${endpoint}`;
}

export async function marcarTeste(endpoint) {
  await sql()`UPDATE assinaturas SET ultimo_teste = now() WHERE endpoint = ${endpoint}`;
}

// Envia uma notificação. Devolve "ok", "expirada" (o navegador cancelou) ou "erro".
export async function enviar(a, conteudo) {
  await chaves();
  try {
    await webpush.sendNotification(
      { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
      JSON.stringify(conteudo),
      { TTL: 12 * 3600, urgency: "high" }
    );
    return "ok";
  } catch (e) {
    if (e?.statusCode === 404 || e?.statusCode === 410) {
      await remover(a.endpoint);
      return "expirada";
    }
    console.error("push", e?.statusCode, e?.body);
    return "erro";
  }
}
