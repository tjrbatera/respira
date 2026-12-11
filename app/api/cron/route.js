import { todas, enviar, marcarEnvio, temBanco } from "@/lib/aviso-servidor";
import { previsao, conselho } from "@/lib/ar";
import { PERFIL } from "@/lib/perfis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Roda uma vez por dia (vercel.json). Para cada inscrição, confere a previsão de 48 h e avisa
// se o ar vai ficar "Ruim" ou pior. No máximo um aviso por inscrição por dia.
export async function GET(req) {
  if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ erro: "não autorizado" }, { status: 401 });
  }
  if (!temBanco()) return Response.json({ erro: "sem banco" }, { status: 503 });

  const hoje = new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
  const lista = await todas();
  const porLugar = new Map(); // agrupa cidades próximas para consultar uma vez só
  for (const a of lista) {
    const k = `${a.lat.toFixed(1)},${a.lon.toFixed(1)}`;
    if (!porLugar.has(k)) porLugar.set(k, []);
    porLugar.get(k).push(a);
  }

  const total = { inscricoes: lista.length, lugares: porLugar.size, enviados: 0, expirados: 0, erros: 0 };
  for (const grupo of porLugar.values()) {
    let c;
    try {
      c = conselho(await previsao(grupo[0].lat, grupo[0].lon));
    } catch {
      total.erros += grupo.length;
      continue;
    }
    if (!c || c.pico.pm <= 35) continue; // ar bom ou moderado: não incomoda ninguém
    for (const a of grupo) {
      if (a.ultimo_envio && new Date(a.ultimo_envio).toISOString().slice(0, 10) === hoje) continue;
      const cidade = a.cidade.split(",")[0];
      const r = await enviar(a, {
        titulo: `${c.nivel.emoji} Respira · ${cidade}: ar ${c.nivel.nome.toLowerCase()}`,
        corpo: `${c.curto}. Toque para ver o que fazer (${PERFIL[a.perfil]?.rotulo || "Para todos"}).`,
        url: `/?lat=${a.lat}&lon=${a.lon}&nome=${encodeURIComponent(a.cidade)}&perfil=${a.perfil}`,
      });
      if (r === "ok") {
        total.enviados++;
        await marcarEnvio(a.endpoint, hoje);
      } else if (r === "expirada") total.expirados++;
      else total.erros++;
    }
  }
  return Response.json(total);
}
