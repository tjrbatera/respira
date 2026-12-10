// Leitura dos dados públicos do Open-Meteo (CAMS) e tradução em conselho.
// Faixas de PM2.5 (µg/m³, média horária) inspiradas nas categorias usuais de qualidade do ar.

export const NIVEIS = [
  { max: 15, nome: "Bom", cor: "#2e9e5b", emoji: "🟢" },
  { max: 35, nome: "Moderado", cor: "#d4a106", emoji: "🟡" },
  { max: 55, nome: "Ruim", cor: "#e46b16", emoji: "🟠" },
  { max: 150, nome: "Muito ruim", cor: "#d62f2f", emoji: "🔴" },
  { max: Infinity, nome: "Perigoso", cor: "#7a1d5c", emoji: "🟣" },
];

export function nivel(pm) {
  return NIVEIS.find((n) => pm <= n.max);
}

const PONTOS = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"];
export function deOnde(graus) {
  if (graus == null) return null;
  return PONTOS[Math.round(((graus % 360) / 45)) % 8];
}

export async function buscarCidade(nome) {
  const u = new URL("https://geocoding-api.open-meteo.com/v1/search");
  u.searchParams.set("name", nome);
  u.searchParams.set("count", "1");
  u.searchParams.set("language", "pt");
  u.searchParams.set("countryCode", "BR");
  const r = await fetch(u);
  const j = await r.json();
  const c = j.results?.[0];
  if (!c) return null;
  return { nome: `${c.name}${c.admin1 ? ", " + c.admin1 : ""}`, lat: c.latitude, lon: c.longitude };
}

async function qualidadeAr(lat, lon, extra) {
  const u = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
  u.searchParams.set("latitude", lat);
  u.searchParams.set("longitude", lon);
  u.searchParams.set("hourly", "pm2_5");
  u.searchParams.set("timezone", "auto");
  u.searchParams.set("domains", "cams_global");
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  const r = await fetch(u);
  if (!r.ok) throw new Error("Falha ao consultar qualidade do ar");
  const j = await r.json();
  const serie = j.hourly.time.map((t, i) => ({ t, pm: j.hourly.pm2_5[i] })).filter((x) => x.pm != null);
  serie.offset = j.utc_offset_seconds || 0;
  return serie;
}

async function vento(lat, lon, inicio, fim, historico) {
  const base = historico
    ? "https://archive-api.open-meteo.com/v1/archive"
    : "https://api.open-meteo.com/v1/forecast";
  const u = new URL(base);
  u.searchParams.set("latitude", lat);
  u.searchParams.set("longitude", lon);
  u.searchParams.set("hourly", "wind_direction_10m,wind_speed_10m");
  u.searchParams.set("timezone", "auto");
  u.searchParams.set("start_date", inicio);
  u.searchParams.set("end_date", fim);
  try {
    const r = await fetch(u);
    const j = await r.json();
    const m = {};
    j.hourly.time.forEach((t, i) => (m[t] = { dir: j.hourly.wind_direction_10m[i], vel: j.hourly.wind_speed_10m[i] }));
    return m;
  } catch {
    return {};
  }
}

function hojeLocal() {
  return new Date().toISOString().slice(0, 10);
}

// Previsão: das próximas 48 horas a partir de agora.
export async function previsao(lat, lon) {
  const serie = await qualidadeAr(lat, lon, { forecast_days: "3" });
  const agora = new Date(Date.now() + serie.offset * 1000).toISOString().slice(0, 13);
  const idx = Math.max(0, serie.findIndex((x) => x.t.slice(0, 13) >= agora));
  const janela = serie.slice(idx, idx + 48);
  const fim = janela.at(-1)?.t.slice(0, 10) || hojeLocal();
  const v = await vento(lat, lon, janela[0]?.t.slice(0, 10) || hojeLocal(), fim, false);
  return janela.map((x) => ({ ...x, ...(v[x.t] || {}) }));
}

// Replay: varre 15/ago a 30/set/2024 e mostra as 48 h em torno do pior momento.
export async function replay(lat, lon) {
  const serie = await qualidadeAr(lat, lon, { start_date: "2024-08-15", end_date: "2024-09-30" });
  let pior = 0;
  serie.forEach((x, i) => { if (x.pm > serie[pior].pm) pior = i; });
  const ini = Math.max(0, pior - 12);
  const janela = serie.slice(ini, ini + 48);
  const v = await vento(lat, lon, janela[0].t.slice(0, 10), janela.at(-1).t.slice(0, 10), true);
  return janela.map((x) => ({ ...x, ...(v[x.t] || {}) }));
}

function hora(t) {
  return t.slice(11, 13) + "h";
}
function dia(t) {
  const [a, m, d] = t.slice(0, 10).split("-");
  return `${d}/${m}`;
}

// Monta o resumo e o conselho em linguagem simples.
export function conselho(janela) {
  if (!janela.length) return null;
  const picoIdx = janela.reduce((b, x, i) => (x.pm > janela[b].pm ? i : b), 0);
  const pico = janela[picoIdx];
  const n = nivel(pico.pm);
  const ruins = janela.filter((x) => x.pm > 35);
  const origem = deOnde(pico.dir);

  let titulo, texto, dicas;
  if (pico.pm <= 15) {
    titulo = "Ar limpo. Pode respirar tranquilo.";
    texto = "Nenhuma fumaça relevante prevista para as próximas 48 horas.";
    dicas = ["Atividades ao ar livre liberadas.", "Aproveite para arejar a casa."];
  } else if (pico.pm <= 35) {
    titulo = "Ar razoável, com atenção.";
    texto = `Leve piora por volta de ${dia(pico.t)}, ${hora(pico.t)}.`;
    dicas = ["Quem tem asma ou bronquite: tenha a bombinha à mão.", "Exercício intenso ao ar livre: prefira o começo da manhã."];
  } else {
    const ini = ruins[0], fim = ruins.at(-1);
    titulo = `Fumaça chegando: ar ${n.nome.toLowerCase()}.`;
    texto = `De ${dia(ini.t)} ${hora(ini.t)} até ${dia(fim.t)} ${hora(fim.t)}, o ar fica pesado. ` +
      `Pior momento: ${dia(pico.t)} às ${hora(pico.t)}, com ${Math.round(pico.pm)} µg/m³ de partículas finas` +
      (origem ? `, com vento vindo do ${origem}.` : ".");
    dicas = [
      "Feche portas e janelas nesse período.",
      "Crianças, idosos e quem tem asma: fiquem dentro de casa.",
      "Se precisar sair, use máscara PFF2 (N95). Máscara de pano não filtra fumaça.",
      "Adie corrida, futebol e educação física ao ar livre.",
      "Beba bastante água. Falta de ar ou chiado no peito: procure atendimento.",
    ];
    if (pico.pm > 150) dicas.unshift("Nível perigoso: evite qualquer atividade fora de casa.");
  }
  return { titulo, texto, dicas, nivel: n, pico };
}
