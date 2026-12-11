import { chaves, temBanco } from "@/lib/aviso-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!temBanco()) return Response.json({ erro: "sem banco" }, { status: 503 });
  try {
    const { publica } = await chaves();
    return Response.json({ chave: publica });
  } catch (e) {
    console.error("chave", e);
    return Response.json({ erro: "falha" }, { status: 500 });
  }
}
