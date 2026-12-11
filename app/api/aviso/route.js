import { salvar, remover, temBanco } from "@/lib/aviso-servidor";
import { PERFIL } from "@/lib/perfis";

export const runtime = "nodejs";

function valida(b) {
  const s = b?.assinatura;
  const ok =
    typeof s?.endpoint === "string" && s.endpoint.startsWith("https://") && s.endpoint.length < 1000 &&
    typeof s?.keys?.p256dh === "string" && typeof s?.keys?.auth === "string" &&
    Number.isFinite(b.lat) && Math.abs(b.lat) <= 90 && Number.isFinite(b.lon) && Math.abs(b.lon) <= 180 &&
    PERFIL[b.perfil];
  return ok ? s : null;
}

// Liga o aviso: guarda a inscrição do navegador com a cidade e o perfil.
export async function POST(req) {
  if (!temBanco()) return Response.json({ erro: "sem banco" }, { status: 503 });
  const b = await req.json().catch(() => null);
  const s = valida(b);
  if (!s) return Response.json({ erro: "pedido inválido" }, { status: 400 });
  await salvar({
    endpoint: s.endpoint, p256dh: s.keys.p256dh.slice(0, 200), auth: s.keys.auth.slice(0, 100),
    lat: b.lat, lon: b.lon, cidade: String(b.cidade || "Sua cidade").slice(0, 80), perfil: b.perfil,
  });
  return Response.json({ ok: true });
}

// Desliga o aviso.
export async function DELETE(req) {
  if (!temBanco()) return Response.json({ erro: "sem banco" }, { status: 503 });
  const b = await req.json().catch(() => null);
  if (typeof b?.endpoint !== "string") return Response.json({ erro: "pedido inválido" }, { status: 400 });
  await remover(b.endpoint);
  return Response.json({ ok: true });
}
