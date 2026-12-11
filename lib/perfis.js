// Perfis do Respira. "atendimento" são as travas clínicas FIXAS: aparecem sempre,
// fora da IA, e a IA é instruída a não reescrevê-las.

export const PERFIS = [
  {
    id: "geral",
    rotulo: "Para todos",
    para: "a população em geral",
    atendimento: "falta de ar, chiado no peito, dor no peito ou tontura.",
  },
  {
    id: "crianca_asma",
    rotulo: "Criança com asma",
    para: "pais e mães de uma criança com asma",
    atendimento:
      "chiado que não melhora com a bombinha, respiração rápida ou cansada, dificuldade para falar ou mamar, lábios arroxeados.",
  },
  {
    id: "idoso",
    rotulo: "Idoso",
    para: "uma pessoa idosa ou quem cuida dela",
    atendimento: "dor ou aperto no peito, falta de ar, confusão ou sonolência fora do normal.",
  },
  {
    id: "gestante",
    rotulo: "Gestante",
    para: "uma gestante",
    atendimento: "falta de ar, tontura ou desmaio, dor de cabeça forte, bebê se mexendo menos que o normal.",
  },
  {
    id: "atleta",
    rotulo: "Atleta",
    para: "quem treina ou pratica esporte ao ar livre",
    atendimento: "falta de ar fora do normal, dor no peito ou tontura durante ou depois do esforço.",
  },
  {
    id: "escola",
    rotulo: "Escola",
    para: "a direção de uma escola, que decide a rotina de centenas de alunos",
    atendimento: "aluno com chiado, falta de ar ou dor no peito: chame a família e, se piorar, o SAMU.",
  },
];

export const PERFIL = Object.fromEntries(PERFIS.map((p) => [p.id, p]));

// Os três perfis mostrados lado a lado em "Comparar perfis".
export const COMPARAR = ["crianca_asma", "idoso", "escola"];
