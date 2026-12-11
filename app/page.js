"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { buscarCidade, previsao, replay, conselho, nivel, NIVEIS } from "@/lib/ar";
import { PERFIS, PERFIL, COMPARAR } from "@/lib/perfis";
import Aviso from "./Aviso";

const Mapa = dynamic(() => import("./Mapa"), { ssr: false });

const EXEMPLOS = [
  { nome: "Porto Velho, Rondônia", lat: -8.7612, lon: -63.9004 },
  { nome: "São Paulo, São Paulo", lat: -23.5475, lon: -46.6361 },
  { nome: "Manaus, Amazonas", lat: -3.1019, lon: -60.025 },
];

const FAIXAS = ["até 15", "16 a 35", "36 a 55", "56 a 150", "acima de 150"];
const SITE = "https://respira-tjrbat.vercel.app";

function rotuloHora(t) {
  const [, m, d] = t.slice(0, 10).split("-");
  return `${d}/${m} ${t.slice(11, 13)}h`;
}
function rotuloDia(dia) {
  const [, m, d] = dia.split("-");
  return `${d}/${m}`;
}

export default function Home() {
  const [texto, setTexto] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [res, setRes] = useState(null);
  const [verMais, setVerMais] = useState(false);
  const [barra, setBarra] = useState(null);
  const [diaSel, setDiaSel] = useState(null);
  const [perfil, setPerfil] = useState("crianca_asma");
  const [comparar, setComparar] = useState(false);
  const [ia, setIa] = useState({}); // "consulta|perfil" -> { estado, dados }
  const [copiado, setCopiado] = useState(false);

  // Abertura: se veio de uma notificação (?lat=&lon=), mostra aquela cidade; senão, o replay de São Paulo.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("perfil") && PERFIL[q.get("perfil")]) setPerfil(q.get("perfil"));
    const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      consultar({ nome: q.get("nome") || "Sua cidade", lat, lon }, q.get("replay") === "1");
    } else {
      consultar(EXEMPLOS[1], true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function consultar(lugar, modoReplay = false) {
    setErro("");
    setCarregando(true);
    try {
      const dados = modoReplay ? await replay(lugar.lat, lugar.lon) : await previsao(lugar.lat, lugar.lon);
      const c = conselho(dados);
      if (!c) throw new Error("Sem dados para este local.");
      setRes({ id: Date.now(), lugar, janela: dados.janela, diario: dados.diario || [], origem: dados.origem, c, modoReplay });
      setBarra(null);
      setDiaSel(null);
    } catch {
      setErro("Não consegui buscar os dados agora. Tente de novo em instantes.");
    } finally {
      setCarregando(false);
    }
  }

  async function porNome(e) {
    e.preventDefault();
    if (!texto.trim()) return;
    setCarregando(true);
    const lugar = await buscarCidade(texto.trim()).catch(() => null);
    if (!lugar) {
      setCarregando(false);
      setErro("Não encontrei essa cidade. Tente o nome da cidade, sem o bairro.");
      return;
    }
    consultar(lugar);
  }

  function porGps() {
    if (!navigator.geolocation) return setErro("Seu navegador não permite localização.");
    setCarregando(true);
    navigator.geolocation.getCurrentPosition(
      (p) => consultar({ nome: "Sua localização", lat: p.coords.latitude, lon: p.coords.longitude }),
      () => { setCarregando(false); setErro("Não consegui sua localização. Digite a cidade."); }
    );
  }

  // Pede à IA o conselho de cada perfil visível (com cache por consulta e perfil).
  useEffect(() => {
    if (!res) return;
    const precisa = comparar ? [perfil, ...COMPARAR] : [perfil];
    for (const pid of new Set(precisa)) {
      const k = `${res.id}|${pid}`;
      if (ia[k]) continue;
      setIa((v) => ({ ...v, [k]: { estado: "carregando" } }));
      fetch("/api/conselho", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ perfil: pid, resumo: res.c.resumo, cidade: res.lugar.nome, replay: res.modoReplay }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((dados) => setIa((v) => ({ ...v, [k]: { estado: "ok", dados } })))
        .catch(() => setIa((v) => ({ ...v, [k]: { estado: "erro" } })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, perfil, comparar]);

  const iaDe = (pid) => (res ? ia[`${res.id}|${pid}`] : null);
  const atual = iaDe(perfil);
  const dicasRegra = res ? res.c.dicas.filter((d) => !d.startsWith("Falta de ar")).slice(0, 3) : [];
  const cidade = res ? res.lugar.nome.split(",")[0] : "";

  function linkWhatsApp() {
    const ok = atual?.estado === "ok";
    const titulo = ok ? atual.dados.titulo : res.c.titulo;
    const itens = ok ? atual.dados.conselhos : dicasRegra;
    const linhas = [
      `${res.c.nivel.emoji} *Respira · ${cidade}* — ar ${res.c.nivel.nome.toLowerCase()}${res.c.seco ? ", muito seco" : ""}`,
      res.modoReplay ? "_Simulação com dados reais da fumaça de 2024_" : "",
      `Para: ${PERFIL[perfil].rotulo}`,
      "",
      `*${titulo}*`,
      res.c.curto,
      "",
      ...itens.map((x) => `• ${x}`),
      "",
      `Procure atendimento se: ${PERFIL[perfil].atendimento} SAMU 192.`,
      "",
      `Veja o ar da sua cidade: ${SITE}`,
    ].filter((x, i, arr) => x !== "" || arr[i - 1] !== "");
    return `https://wa.me/?text=${encodeURIComponent(linhas.join("\n"))}`;
  }

  function copiar(txt) {
    navigator.clipboard?.writeText(txt).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    });
  }

  const maxH = res ? Math.max(60, ...res.janela.map((x) => x.pm)) : 60;
  const maxD = res?.diario.length ? Math.max(40, ...res.diario.map((x) => x.pm)) : 40;

  return (
    <main>
      <header className="top">
        <img src="/simbolo.png" alt="" />
        <div className="marca">
          <h1>Respira</h1>
          <span>saiba antes de respirar</span>
        </div>
      </header>

      <form className="busca" onSubmit={porNome}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Digite sua cidade" aria-label="Cidade" />
        <button type="submit" disabled={carregando}>{carregando ? "Buscando..." : "Ver o ar"}</button>
        <button type="button" className="sec" onClick={porGps} disabled={carregando}>📍 Onde estou</button>
      </form>

      {erro && <p className="erro">{erro}</p>}

      {res && (
        <>
          {res.modoReplay && (
            <p className="demo">
              <strong>Demonstração:</strong> {cidade}, fumaça de 2024.
            </p>
          )}

          <div className="perfis" role="group" aria-label="Para quem é o alerta">
            {PERFIS.map((p) => (
              <button key={p.id} type="button" className={`chip ${perfil === p.id ? "on" : ""}`} aria-pressed={perfil === p.id} onClick={() => setPerfil(p.id)}>
                {p.rotulo}
              </button>
            ))}
          </div>

          <section className="card alerta" style={{ borderColor: res.c.nivel.cor }}>
            <div className="selos">
              <span className="selo" style={{ background: res.c.nivel.cor }}>{res.c.nivel.emoji} Ar {res.c.nivel.nome.toLowerCase()}</span>
              {res.c.seco && <span className="selo seco">Ar muito seco</span>}
              <span className="lugar">{cidade}</span>
            </div>

            <h2>{atual?.estado === "ok" ? atual.dados.titulo : res.c.titulo}</h2>
            <p className="curto">{res.c.curto}</p>

            {atual?.estado === "ok" && <ul className="conselhos">{atual.dados.conselhos.map((d) => <li key={d}>{d}</li>)}</ul>}
            {(!atual || atual.estado === "carregando") && (
              <div className="ia-carregando" aria-live="polite">
                <span className="barra-carga" /><span className="barra-carga curta" /><span className="barra-carga" />
              </div>
            )}
            {atual?.estado === "erro" && <ul className="conselhos">{dicasRegra.map((d) => <li key={d}>{d}</li>)}</ul>}

            {atual?.estado === "ok" && atual.dados.mensagem_familias && (
              <div className="msg-familias">
                <p>{atual.dados.mensagem_familias}</p>
                <button type="button" className="sec" onClick={() => copiar(atual.dados.mensagem_familias)}>
                  {copiado ? "Copiada ✓" : "Copiar aviso para as famílias"}
                </button>
              </div>
            )}

            <div className="atendimento">
              <strong>Procure atendimento:</strong> {PERFIL[perfil].atendimento} <strong>SAMU 192</strong>
            </div>

            <div className="acoes">
              <a className="botao-whats" href={linkWhatsApp()} target="_blank" rel="noopener noreferrer">Enviar no WhatsApp</a>
              <Aviso lugar={res.lugar} perfil={perfil} />
            </div>

            <button type="button" className="link" onClick={() => setVerMais(!verMais)} aria-expanded={verMais}>
              {verMais ? "Ver menos ▲" : "Ver mais ▼"}
            </button>
          </section>

          {verMais && (
            <>
              <section className="card">
                <h3>Detalhes</h3>
                <p>{res.c.texto}</p>
                {atual?.estado === "ok" && <p className="nota">✨ Conselho redigido por IA para: {PERFIL[perfil].rotulo}.</p>}
                {atual?.estado === "erro" && <p className="nota">Conselhos padrão: a IA não respondeu agora.</p>}
              </section>

              <section className="card grafico">
                <h3>Fumaça dia a dia</h3>
                <p className="nota">
                  {res.modoReplay ? "Média de cada dia, de 15/08 a 30/09/2024." : "Média de cada dia: últimos 30 dias e previsão dos próximos dias (barras listradas)."}
                  {" "}A linha tracejada é o limite diário da OMS.
                </p>
                <div className="barras diario">
                  <div className="linha-oms" style={{ bottom: `${(15 / maxD) * 100}%` }} />
                  {res.diario.map((x) => (
                    <div
                      key={x.dia}
                      className={`${x.previsao ? "prev" : ""} ${x.hoje ? "hoje" : ""} ${diaSel?.dia === x.dia ? "sel" : ""}`}
                      title={`${rotuloDia(x.dia)}: ${Math.round(x.pm)} µg/m³${x.previsao ? " (previsão)" : ""}`}
                      onClick={() => setDiaSel(x)}
                      onMouseEnter={() => setDiaSel(x)}
                      style={{ height: `${Math.max(2, (x.pm / maxD) * 100)}%`, "--cor": nivel(x.pm).cor }}
                    />
                  ))}
                </div>
                <p className="leitura">
                  {diaSel
                    ? `${rotuloDia(diaSel.dia)} · ar ${nivel(diaSel.pm).nome.toLowerCase()} · ${Math.round(diaSel.pm)} µg/m³${diaSel.previsao ? " · previsão" : diaSel.hoje ? " · hoje" : ""}`
                    : "Toque numa barra para ver o dia."}
                </p>
                {res.diario.length > 0 && (
                  <div className="eixo">
                    <span>{rotuloDia(res.diario[0].dia)}</span>
                    <span>{rotuloDia(res.diario.at(-1).dia)}</span>
                  </div>
                )}
              </section>

              <section className="card grafico">
                <h3>{res.modoReplay ? "48 horas em torno do pior momento" : "Próximas 48 horas"}, hora a hora</h3>
                <div className="barras">
                  {res.janela.map((x) => (
                    <div
                      key={x.t}
                      className={barra?.t === x.t ? "sel" : ""}
                      title={`${rotuloHora(x.t)}: ${Math.round(x.pm)} µg/m³`}
                      onClick={() => setBarra(x)}
                      onMouseEnter={() => setBarra(x)}
                      style={{ height: `${(x.pm / maxH) * 100}%`, background: nivel(x.pm).cor }}
                    />
                  ))}
                </div>
                <p className="leitura">
                  {barra ? `${rotuloHora(barra.t)} · ar ${nivel(barra.pm).nome.toLowerCase()} · ${Math.round(barra.pm)} µg/m³` : "Toque numa barra para ver a hora."}
                </p>
                <div className="eixo">
                  <span>{rotuloHora(res.janela[0].t)}</span>
                  <span>{rotuloHora(res.janela.at(-1).t)}</span>
                </div>
              </section>

              <Mapa
                lat={res.lugar.lat}
                lon={res.lugar.lon}
                cor={res.c.nivel.cor}
                rotulo={`${Math.round(res.c.pico.pm)} µg/m³ no pico`}
                origem={res.origem && !res.origem.cercada ? res.origem : null}
              />

              <section className="card">
                <button type="button" className="sec comparar" onClick={() => setComparar(!comparar)} aria-expanded={comparar}>
                  {comparar ? "Fechar comparação" : "Comparar perfis: a mesma fumaça, conselhos diferentes"}
                </button>
                {comparar && (
                  <div className="comparacao">
                    {COMPARAR.map((pid) => {
                      const r = iaDe(pid);
                      return (
                        <div key={pid} className="card mini">
                          <div className="mini-perfil">{PERFIL[pid].rotulo}</div>
                          {r?.estado === "ok" ? (
                            <>
                              <h3>{r.dados.titulo}</h3>
                              <ul>{r.dados.conselhos.map((d) => <li key={d}>{d}</li>)}</ul>
                            </>
                          ) : r?.estado === "erro" ? <p className="nota">A IA não respondeu agora.</p> : <p className="nota">✨ Escrevendo…</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="card detalhes">
                <h4>Legenda (PM2.5, partículas finas de fumaça, µg/m³ por hora)</h4>
                <ul className="legenda">
                  {NIVEIS.map((n, i) => (
                    <li key={n.nome} className={n.nome === res.c.nivel.nome ? "atual" : ""}>
                      <span className="cor" style={{ background: n.cor }} />
                      <span className="nome">{n.nome}</span>
                      <span className="faixa">{FAIXAS[i]}</span>
                    </li>
                  ))}
                </ul>
                <p className="nota">Limite diário recomendado pela OMS: 15 µg/m³.</p>
                {res.origem && (
                  <p className="nota">
                    <strong>De onde vem:</strong>{" "}
                    {res.origem.cercada
                      ? "a fumaça cobre toda a região (quase todos os pontos a 250 km estão carregados)."
                      : `o lado mais carregado, a 250 km da cidade, é o ${res.origem.direcao} (linha tracejada no mapa).`}
                  </p>
                )}
                {res.c.clima && (
                  <p className="nota">
                    <strong>Umidade mínima:</strong> {res.c.clima.urMin}% (abaixo de 30% é ar muito seco).
                    {res.c.clima.tempMax != null && <> <strong>Máxima:</strong> {res.c.clima.tempMax} °C.</>}
                  </p>
                )}
              </section>
            </>
          )}

          <div className="replay">
            <span>Reviva 2024:</span>
            {EXEMPLOS.map((x) => (
              <button key={x.nome} type="button" className="sec" disabled={carregando} onClick={() => consultar(x, true)}>
                {x.nome.split(",")[0]}
              </button>
            ))}
          </div>
        </>
      )}

      <footer>
        <p>
          <strong>Tendência para a sua cidade nas próximas 48 horas.</strong> Previsão de qualidade do ar (Copernicus CAMS,
          via Open-Meteo) em áreas de cerca de 40 km: vale para a cidade e a região, não para o bairro. Fogo ainda não
          detectado só entra na previsão depois.
        </p>
        <p>Conselhos redigidos por IA a partir de uma lista fixa de condutas. Orientação informativa: não substitui alertas oficiais da Defesa Civil nem orientação médica.</p>
      </footer>
    </main>
  );
}
