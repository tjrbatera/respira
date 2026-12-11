import { PERFIL } from "@/lib/perfis";

export const runtime = "nodejs";
export const maxDuration = 30;

const MODELO = "claude-sonnet-5-5";

// Catálogo fechado de condutas (baseado nas orientações usuais do Ministério da Saúde e da OMS
// para fumaça de queimadas, ar seco e calor). A IA só escolhe e redige; não cria conduta nova.
const CATALOGO = `
FUMAÇA
- Ficar em casa ou em ambiente fechado no período de ar pesado, sobretudo no pior momento.
- Fechar portas e janelas antes da fumaça chegar (por exemplo, já à tarde se o pior é à noite).
- Escolher um cômodo para ser o "cômodo de ar limpo": bem fechado, com purificador de filtro HEPA ou ventilador com filtro de ar-condicionado preso na frente.
- Se precisar sair: máscara PFF2 (N95) bem ajustada. Máscara de pano ou cirúrgica não filtra fumaça.
- Adiar exercício, recreio, educação física e atividades ao ar livre.
- No carro, vidros fechados e ar no modo recircular.
- Não piorar o ar de dentro: não fumar, não usar incenso, não varrer a seco (usar pano úmido), evitar fritura.
- Manter os remédios de uso contínuo como o médico receitou.
- [só perfis criança com asma e escola] Bombinha de alívio da asma sempre por perto.
- Dar atenção a vizinhos e parentes idosos ou doentes que moram sozinhos.
- Escola: recreio e educação física em ambiente fechado; janelas das salas fechadas; identificar alunos com asma e confirmar que estão com a bombinha; cancelar passeios e atividades externas; avisar as famílias.
- Escola com ar seco: água à vontade nas salas e incentivo para os alunos beberem ao longo do dia.
- Escola com calor: salas fechadas com ventiladores ligados, água à vontade e atividades leves (não abrir as janelas por causa do calor).
- Atleta: trocar o treino por academia ou casa com janelas fechadas; reavaliar provas no período; voltar aos poucos quando o ar melhorar.
- Gestante: não faltar ao pré-natal, indo de carro com vidros fechados e PFF2 na rua.

AR MUITO SECO (só se ar_muito_seco = true)
- Beber água ao longo do dia, mesmo sem sede; soro fisiológico no nariz.
- Umidificador ou toalha molhada no cômodo fechado. Contra a fumaça, o umidificador sozinho não basta: precisa do cômodo fechado e do filtro.
- Evitar esforço ao ar livre entre 10h e 16h.

CALOR FORTE (só se calor_forte = true)
- Casa toda fechada sem ar-condicionado pode fazer mal, principalmente a idosos e gestantes: ficar no cômodo mais fresco, com ventilador, roupas leves, refrescar o corpo com água; não deixar idoso sozinho.

AR BOM OU RAZOÁVEL (fumaca = false)
- Atividades liberadas; aproveitar para arejar a casa.
`;

const SISTEMA = `Você redige o aviso do Respira, um serviço que traduz a previsão de fumaça de queimadas em ações práticas para cada tipo de pessoa.

Regras obrigatórias:
1. Use somente os dados do resumo recebido. Não invente números, horários, dias, duração nem nível do ar. Cite dias e períodos exatamente como vêm no resumo (ex.: "segunda (09/09) à noite").
2. Use somente condutas do CATÁLOGO abaixo, escolhendo e adaptando as que mais importam para o perfil. Não acrescente remédios, doses, diagnósticos ou condutas fora do catálogo.
3. NÃO escreva quando procurar atendimento médico nem sinais de alarme: isso já aparece fixo na tela, separado.
4. Título: uma frase curta (até 10 palavras) dizendo o principal a fazer e até quando, falando direto com a pessoa do perfil.
5. Conselhos: exatamente 3 itens, cada um com no máximo 14 palavras, no imperativo, concretos e práticos para o perfil. O mais importante primeiro. Seja telegráfico: uma ação por item, sem explicações.
6. Se ar_muito_seco e fumaça ao mesmo tempo, inclua a conduta combinada (cômodo fechado + umidificador + filtro), deixando claro que o umidificador sozinho não basta.
7. Se calor_forte e o perfil for idoso, gestante ou geral, inclua o cuidado com o calor.
8. Trate a pessoa por "você", sempre no singular ("Feche", "Mantenha", "Proteja seu filho"), inclusive no perfil escola (fale com quem dirige a escola). Nunca use plural ("Fechem", "Mantenham").
8b. Português do Brasil, linguagem simples de conversa. Sem µg/m³, sem siglas técnicas além de PFF2.
9. Perfil escola: fale com a direção sobre a rotina da escola (salas, recreio, alunos com asma, famílias). Não recomende soro, remédios nem cuidados de casa; para ar seco e calor, use só as linhas "Escola com ar seco" e "Escola com calor" do catálogo. Além disso, preencha também mensagem_familias, um aviso curto (até 40 palavras) que a direção possa mandar no grupo de pais. Para os outros perfis, deixe mensagem_familias vazio.
10. Se fumaca = false, seja breve e tranquilizador, sem alarme.
10b. Asma e bombinha só aparecem nos perfis criança com asma e escola. Nos outros perfis (para todos, idoso, gestante, atleta), não fale de asma nem de bombinha.
11. Nunca copie rótulos ou títulos do catálogo (como "Escola com calor:" ou "FUMAÇA"); escreva frases naturais.
12. Entregue a resposta SEMPRE chamando a ferramenta "aviso", sem texto fora dela.

CATÁLOGO:
${CATALOGO}`;

const FERRAMENTA = {
  name: "aviso",
  description: "Entrega o aviso do Respira para o perfil.",
  input_schema: {
    type: "object",
    properties: {
      titulo: { type: "string" },
      conselhos: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 3 },
      mensagem_familias: { type: "string" },
    },
    required: ["titulo", "conselhos", "mensagem_familias"],
  },
};

// Proteções simples contra abuso: cache das respostas e limite por IP (por instância).
const cache = new Map();
const usos = new Map();
const LIMITE = 40; // chamadas novas por IP a cada 10 min

function limpo(v) {
  if (v === null || typeof v === "boolean" || typeof v === "number") return v;
  return String(v ?? "").slice(0, 120);
}

export async function POST(req) {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return Response.json({ erro: "sem chave" }, { status: 503 });

  let corpo;
  try {
    corpo = await req.json();
  } catch {
    return Response.json({ erro: "pedido inválido" }, { status: 400 });
  }
  const perfil = PERFIL[corpo?.perfil];
  if (!perfil || typeof corpo?.resumo !== "object") return Response.json({ erro: "pedido inválido" }, { status: 400 });

  const CAMPOS = [
    "nivel", "fumaca", "pior_momento", "inicio", "fim", "duracao", "vezes_limite_oms",
    "fumaca_cerca_a_regiao", "ar_muito_seco", "umidade_minima_pct", "calor_forte", "temperatura_maxima_c",
  ];
  const resumo = Object.fromEntries(CAMPOS.map((k) => [k, limpo(corpo.resumo[k])]));
  resumo.cidade = limpo(corpo.cidade);
  resumo.modo = corpo.replay ? "replay de um episódio real de 2024 (escreva como o aviso daquele momento)" : "previsão para as próximas 48 horas";

  const id = JSON.stringify([perfil.id, resumo]);
  if (cache.has(id)) return Response.json(cache.get(id));

  const ip = (req.headers.get("x-forwarded-for") || "?").split(",")[0].trim();
  const agora = Date.now();
  const lista = (usos.get(ip) || []).filter((t) => agora - t < 600000);
  if (lista.length >= LIMITE) return Response.json({ erro: "limite" }, { status: 429 });
  lista.push(agora);
  usos.set(ip, lista);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": chave,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 2000,
        thinking: { type: "between_tools" },
        system: SISTEMA,
        tools: [FERRAMENTA],
        tool_choice: { type: "auto" },
        messages: [
          {
            role: "user",
            content: `Perfil: ${perfil.para}.\nResumo dos dados:\n${JSON.stringify(resumo, null, 2)}`,
          },
        ],
      }),
    });
    if (!r.ok) {
      const txt = (await r.text()).slice(0, 300);
      console.error("Anthropic", r.status, txt);
      let tipo = "";
      try { const e = JSON.parse(txt).error; tipo = `${e?.type}: ${e?.message}`.slice(0, 200); } catch {}
      return Response.json({ erro: "ia indisponível", detalhe: `${r.status} ${tipo}` }, { status: 502 });
    }
    const j = await r.json();
    let uso = j.content?.find((b) => b.type === "tool_use")?.input;
    if (!uso) {
      // Plano B: o modelo respondeu em texto; tenta ler um JSON dentro dele.
      const txt = (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      const m = txt.match(/\{[\s\S]*\}/);
      try { uso = m ? JSON.parse(m[0]) : null; } catch { uso = null; }
    }
    if (uso && typeof uso.conselhos === "string") {
      uso.conselhos = uso.conselhos.split(/\n+/).map((x) => x.replace(/^[-•\d.\s]+/, "").trim()).filter(Boolean);
    }
    if (!uso?.titulo || !Array.isArray(uso.conselhos) || !uso.conselhos.length) {
      return Response.json({ erro: "resposta incompleta", detalhe: `${j.stop_reason} ${JSON.stringify(uso || {}).slice(0, 200)}` }, { status: 502 });
    }
    const saida = {
      titulo: String(uso.titulo).slice(0, 160),
      conselhos: uso.conselhos.slice(0, 3).map((x) => String(x).slice(0, 220)),
      mensagem_familias: perfil.id === "escola" ? String(uso.mensagem_familias || "").slice(0, 400) : "",
    };
    if (cache.size > 500) cache.clear();
    cache.set(id, saida);
    return Response.json(saida);
  } catch (e) {
    console.error("Falha na IA", e?.name || e);
    return Response.json({ erro: "ia indisponível", detalhe: String(e?.name || "erro") }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
