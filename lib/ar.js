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

const LIMIAR = 35; // acima disso o ar é "ruim"
const RAIO_KM = 250;

// Duração real do episódio de fumaça em torno do pico (tolera quedas de até 6 h abaixo do limiar).
function episodio(serie, picoIdx) {
  const TOL = 6;
  let ini = picoIdx, fim = picoIdx, gap = 0;
  for (let i = picoIdx - 1; i >= 0; i--) {
    if (serie[i].pm > LIMIAR) { ini = i; gap = 0; } else if (++gap > TOL) break;
  }
  gap = 0;
  for (let i = picoIdx + 1; i < serie.length; i++) {
    if (serie[i].pm > LIMIAR) { fim = i; gap = 0; } else if (++gap > TOL) break;
  }
  return {
    ini: serie[ini].t,
    fim: serie[fim].t,
    horas: fim - ini + 1,
    abertoInicio: ini === 0,
    abertoFim: fim === serie.length - 1,
  };
}

// De onde vem a fumaça: mede o PM2.5 num anel de 8 pontos a 250 km e aponta o lado mais carregado
// nas 24 h que antecedem o pico.
async function origemFumaca(lat, lon, picoT, extra) {
  try {
    const pts = PONTOS.map((nome, k) => {
      const a = (k * 45 * Math.PI) / 180;
      return {
        nome,
        lat: lat + (RAIO_KM / 111) * Math.cos(a),
        lon: lon + (RAIO_KM / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(a),
      };
    });
    const u = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
    u.searchParams.set("latitude", pts.map((p) => p.lat.toFixed(3)).join(","));
    u.searchParams.set("longitude", pts.map((p) => p.lon.toFixed(3)).join(","));
    u.searchParams.set("hourly", "pm2_5");
    u.searchParams.set("timezone", "auto");
    u.searchParams.set("domains", "cams_global");
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    const r = await fetch(u);
    if (!r.ok) return null;
    const j = await r.json();
    const medias = j.map((loc, i) => {
      const fimIdx = loc.hourly.time.findIndex((t) => t === picoT);
      const ate = fimIdx >= 0 ? fimIdx + 1 : loc.hourly.time.length;
      const v = loc.hourly.pm2_5.slice(Math.max(0, ate - 24), ate).filter((x) => x != null);
      return { ...pts[i], media: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 };
    });
    const max = medias.reduce((b, x) => (x.media > b.media ? x : b));
    const tomados = medias.filter((x) => x.media > 55).length;
    return { direcao: max.nome, lat: max.lat, lon: max.lon, cercada: tomados >= 6 };
  } catch {
    return null;
  }
}

// Umidade relativa e temperatura nas horas da janela (previsão ao vivo ou histórico de 2024).
async function clima(lat, lon, janela, historico) {
  if (!janela.length) return null;
  try {
    const u = new URL(historico ? "https://archive-api.open-meteo.com/v1/archive" : "https://api.open-meteo.com/v1/forecast");
    u.searchParams.set("latitude", lat);
    u.searchParams.set("longitude", lon);
    u.searchParams.set("hourly", "relative_humidity_2m,temperature_2m");
    u.searchParams.set("timezone", "auto");
    u.searchParams.set("start_date", janela[0].t.slice(0, 10));
    u.searchParams.set("end_date", janela.at(-1).t.slice(0, 10));
    const r = await fetch(u);
    if (!r.ok) return null;
    const j = await r.json();
    const horas = new Set(janela.map((x) => x.t));
    let urMin = Infinity, tempMax = -Infinity;
    j.hourly.time.forEach((t, i) => {
      if (!horas.has(t)) return;
      const ur = j.hourly.relative_humidity_2m[i], tp = j.hourly.temperature_2m[i];
      if (ur != null && ur < urMin) urMin = ur;
      if (tp != null && tp > tempMax) tempMax = tp;
    });
    if (!Number.isFinite(urMin)) return null;
    return { urMin: Math.round(urMin), tempMax: Number.isFinite(tempMax) ? Math.round(tempMax) : null };
  } catch {
    return null;
  }
}

export const UR_SECO = 30; // abaixo disso: ar muito seco (estado de atenção na escala usual da Defesa Civil)
export const TEMP_CALOR = 35;

function hojeLocal() {
  return new Date().toISOString().slice(0, 10);
}

function picoDe(lista) {
  return lista.reduce((b, x, i) => (x.pm > lista[b].pm ? i : b), 0);
}

// Previsão: das próximas 48 horas a partir de agora.
export async function previsao(lat, lon) {
  const serie = await qualidadeAr(lat, lon, { past_days: "30", forecast_days: "5" });
  const agora = new Date(Date.now() + serie.offset * 1000).toISOString().slice(0, 13);
  const diario = diarias(serie, agora.slice(0, 10));
  const idx = Math.max(0, serie.findIndex((x) => x.t.slice(0, 13) >= agora));
  const futuro = serie.slice(idx);
  const janela = futuro.slice(0, 48);
  if (!janela.length) return { janela, diario };
  const p = picoDe(janela);
  const ep = episodio(futuro, p);
  const [origem, cl] = await Promise.all([
    janela[p].pm > LIMIAR ? origemFumaca(lat, lon, janela[p].t, { forecast_days: "3" }) : null,
    clima(lat, lon, janela, false),
  ]);
  return { janela, episodio: ep, origem, clima: cl, diario };
}

// Replay: varre 15/ago a 30/set/2024 e mostra as 48 h em torno do pior momento.
export async function replay(lat, lon) {
  const serie = await qualidadeAr(lat, lon, { start_date: "2024-08-15", end_date: "2024-09-30" });
  const pior = picoDe(serie);
  const ini = Math.max(0, pior - 12);
  const janela = serie.slice(ini, ini + 48);
  const ep = episodio(serie, pior);
  const diaPico = serie[pior].t.slice(0, 10);
  const vespera = new Date(Date.parse(diaPico) - 86400000).toISOString().slice(0, 10);
  const [origem, cl] = await Promise.all([
    serie[pior].pm > LIMIAR ? origemFumaca(lat, lon, serie[pior].t, { start_date: vespera, end_date: diaPico }) : null,
    clima(lat, lon, janela, true),
  ]);
  return { janela, episodio: ep, origem, clima: cl, diario: diarias(serie, null) };
}

// Média diária de PM2.5 (dias com pelo menos 12 horas de dado). "hoje" marca o que é previsão.
function diarias(serie, hoje) {
  const m = new Map();
  for (const x of serie) {
    const d = x.t.slice(0, 10);
    const a = m.get(d) || { soma: 0, n: 0 };
    a.soma += x.pm;
    a.n += 1;
    m.set(d, a);
  }
  return [...m.entries()]
    .filter(([, a]) => a.n >= 12)
    .map(([dia, a]) => ({ dia, pm: a.soma / a.n, previsao: !!hoje && dia > hoje, hoje: dia === hoje }));
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
function periodo(h) {
  if (h < 6) return "de madrugada";
  if (h < 12) return "de manhã";
  if (h < 18) return "à tarde";
  return "à noite";
}
// "segunda (09/09) à noite": horário aproximado, em linguagem do dia a dia.
function quando(t) {
  const [a, m, d] = t.slice(0, 10).split("-").map(Number);
  const semana = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${semana} (${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}) ${periodo(Number(t.slice(11, 13)))}`;
}

const OMS_24H = 15; // diretriz da OMS (2021) para PM2.5, média de 24 h

// Pior média de 24 h dentro da janela, comparada ao limite diário da OMS.
function vezesOMS(janela) {
  let pior = 0;
  for (let i = 0; i + 24 <= janela.length; i++) {
    const m = janela.slice(i, i + 24).reduce((s, x) => s + x.pm, 0) / 24;
    if (m > pior) pior = m;
  }
  if (!pior) pior = janela.reduce((s, x) => s + x.pm, 0) / janela.length;
  return Math.round(pior / OMS_24H);
}

function duracao(h) {
  if (h < 24) return `${h} horas`;
  const d = Math.round(h / 24);
  return d === 1 ? "cerca de 1 dia" : `cerca de ${d} dias`;
}

// Monta o resumo e o conselho em linguagem simples.
export function conselho({ janela, episodio: ep, origem, clima: cl }) {
  if (!janela?.length) return null;
  const pico = janela[picoDe(janela)];
  const n = nivel(pico.pm);
  const seco = cl?.urMin != null && cl.urMin < UR_SECO;
  const quente = cl?.tempMax != null && cl.tempMax >= TEMP_CALOR;
  const dicasSeco = [
    "Ar muito seco: beba água ao longo do dia, mesmo sem sede, e use soro fisiológico no nariz.",
    "Umidificador ou toalha molhada no quarto ajudam a dormir melhor.",
    "Evite exercício ao ar livre entre 10h e 16h.",
  ];

  let titulo, texto, dicas;
  if (pico.pm <= 15) {
    titulo = "Ar limpo. Pode respirar tranquilo.";
    texto = "Nenhuma fumaça relevante prevista para as próximas 48 horas.";
    dicas = seco ? dicasSeco : ["Atividades ao ar livre liberadas.", "Aproveite para arejar a casa."];
  } else if (pico.pm <= LIMIAR) {
    titulo = "Ar razoável, com atenção.";
    texto = `Leve piora ${quando(pico.t)}.`;
    dicas = ["Quem tem asma ou bronquite: tenha a bombinha à mão.", "Exercício intenso ao ar livre: prefira o começo da manhã."];
    if (seco) dicas.push(dicasSeco[0]);
  } else {
    titulo = `Fumaça chegando: ar ${n.nome.toLowerCase()}.`;
    const de = ep.abertoInicio ? "Já está assim" : `Começa ${quando(ep.ini)}`;
    const ate = ep.abertoFim ? `e segue pelo menos até ${quando(ep.fim)}` : `e vai até ${quando(ep.fim)}`;
    const x = vezesOMS(janela);
    texto = `${de} ${ate}: ${duracao(ep.horas)} de ar pesado. Pior momento: ${quando(pico.t)}.` +
      (x >= 2 ? ` No pior dia, a fumaça chega a ${x} vezes o limite diário recomendado pela OMS.` : "");
    if (origem?.cercada) texto += " A fumaça cobre toda a região ao redor.";
    dicas = [
      "Feche portas e janelas nesse período.",
      "Crianças, idosos e quem tem asma: fiquem dentro de casa.",
      "Se precisar sair, use máscara PFF2 (N95). Máscara de pano não filtra fumaça.",
      "Adie corrida, futebol e educação física ao ar livre.",
    ];
    if (seco) {
      dicas.push(
        "Fumaça e ar muito seco juntos: escolha um cômodo, feche bem e deixe o umidificador ligado lá dentro. Contra a fumaça, ele sozinho não basta.",
        "Para filtrar o ar desse cômodo: purificador com filtro HEPA ou ventilador com um filtro de ar-condicionado preso na frente.",
        "Beba água ao longo do dia e use soro fisiológico no nariz."
      );
    } else {
      dicas.push("Beba bastante água.");
    }
    if (quente) {
      dicas.push(
        `Calor de até ${cl.tempMax} °C: casa toda fechada, sem ar-condicionado, pode fazer mal a idosos e gestantes. Fiquem no cômodo mais fresco, com ventilador, e refresquem o corpo com água.`
      );
    }
    dicas.push("Falta de ar, chiado no peito ou dor no peito: procure atendimento.");
    if (pico.pm > 150) dicas.unshift("Nível perigoso: evite qualquer atividade fora de casa.");
  }
  // Resumo factual enviado à IA: só valores já calculados, em linguagem do dia a dia.
  const fumaca = pico.pm > LIMIAR;
  const resumo = {
    nivel: n.nome,
    fumaca,
    pior_momento: quando(pico.t),
    inicio: fumaca && ep ? (ep.abertoInicio ? "já em curso" : quando(ep.ini)) : null,
    fim: fumaca && ep ? (ep.abertoFim ? `pelo menos até ${quando(ep.fim)}` : quando(ep.fim)) : null,
    duracao: fumaca && ep ? duracao(ep.horas) : null,
    vezes_limite_oms: fumaca ? vezesOMS(janela) : null,
    fumaca_cerca_a_regiao: !!origem?.cercada,
    ar_muito_seco: seco,
    umidade_minima_pct: cl?.urMin ?? null,
    calor_forte: quente,
    temperatura_maxima_c: cl?.tempMax ?? null,
  };
  const curto = fumaca && ep
    ? `Pior: ${quando(pico.t)} · ${duracao(ep.horas)} de fumaça`
    : pico.pm > 15 ? `Leve piora ${quando(pico.t)}` : "Sem fumaça relevante nas próximas 48 horas";
  return { titulo, texto, curto, dicas, nivel: n, pico, seco, clima: cl, resumo };
}
