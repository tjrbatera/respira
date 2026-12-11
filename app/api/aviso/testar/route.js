import { buscar, enviar, marcarTeste, temBanco } from "@/lib/aviso-servidor";
import { PERFIL } from "@/lib/perfis";

export const runtime = "nodejs";

// Aviso de teste (para conferir e para o vídeo): simula o alerta da fumaça de São Paulo em 2024.
export async function POST(req) {
  if (!temBanco()) return Response.json({ erro: "sem banco" }, { status: 503 });
  const b = await req.json().catch(() => null);
  const a = typeof b?.endpoint === "string" ? await buscar(b.endpoint) : null;
  if (!a) return Response.json({ erro: "aviso não ligado" }, { status: 404 });
  if (a.ultimo_teste && Date.now() - new Date(a.ultimo_teste).getTime() < 30000) {
    return Response.json({ erro: "aguarde alguns segundos" }, { status: 429 });
  }
  await marcarTeste(a.endpoint);
  const perfil = PERFIL[a.perfil]?.rotulo || "Para todos";
  const r = await enviar(a, {
    titulo: "🔴 Respira · fumaça chegando",
    corpo: `Ar muito ruim segunda à noite. Feche o quarto e ligue o filtro. Toque para ver o que fazer (${perfil}). [teste com dados de 2024]`,
    url: `/?lat=-23.5475&lon=-46.6361&nome=${encodeURIComponent("São Paulo, São Paulo")}&replay=1&perfil=${a.perfil}`,
  });
  return Response.json({ resultado: r }, { status: r === "ok" ? 200 : 502 });
}
