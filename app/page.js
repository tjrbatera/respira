"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { buscarCidade, previsao, replay, conselho, nivel, NIVEIS } from "@/lib/ar";
import { PERFIS, PERFIL, COMPARAR } from "@/lib/perfis";

const Mapa = dynamic(() => import("./Mapa"), { ssr: false });

const EXEMPLOS = [
  { nome: "Porto Velho, Rondônia", lat: -8.7612, lon: -63.9004 },
  { nome: "São Paulo, São Paulo", lat: -23.5475, lon: -46.6361 },
  { nome: "Manaus, Amazonas", lat: -3.1019, lon: -60.025 },
];

const FAIXAS = ["até 15", "16 a 35", "36 a 55", "56 a 150", "acima de 150"];

function rotuloHora(t) {
  const [, m, d] = t.slice(0, 10).split("-");
  return `${d}/${m} ${t.slice(11, 13)}h`;
}

export default function Home() {
  const [texto, setTexto] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [res, setRes] = useState(null);
  const [detalhes, setDetalhes] = useState(false);
  const [barra, setBarra] = useState(null);
  const [perfil, setPerfil] = useState("crianca_asma");
  const [comparar, setComparar] = useState(false);
  const [ia, setIa] = useState({}); // chave "consulta|perfil" -> { estado, dados }
  const [copiado, setCopiado] = useState(false);

  // Modo demonstração: em dezembro não há fumaça, então a tela abre no replay de São Paulo.
  useEffect(() => {
    consultar(EXEMPLOS[1], true);
  }, []);

  async function consultar(lugar, modoReplay = false) {
    setErro("");
    setCarregando(true);
    try {
      const dados = modoReplay ? await replay(lugar.lat, lugar.lon) : await previsao(lugar.lat, lugar.lon);
      const c = conselho(dados);
      if (!c) throw new Error("Sem dados para este local.");
      setRes({ id: Date.now(), lugar, janela: dados.janela, origem: dados.origem, c, modoReplay });
      setBarra(null);
    } catch (e) {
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
  const dicasRegra = res ? res.c.dicas.filter((d) => !d.startsWith("Falta de ar")) : [];

  // Texto do aviso para compartilhar no WhatsApp (sem número: a pessoa escolhe o contato ou grupo).
  function linkWhatsApp() {
    const cidade = res.lugar.nome.split(",")[0];
    const ok = atual?.estado === "ok";
    const titulo = ok ? atual.dados.titulo : res.c.titulo;
    const itens = ok ? atual.dados.conselhos : dicasRegra.slice(0, 4);
    const linhas = [
      `${res.c.nivel.emoji} *Respira · ${cidade}* — ar ${res.c.nivel.nome.toLowerCase()}${res.c.seco ? ", muito seco" : ""}`,
      res.modoReplay ? "_Simulação com dados reais da fumaça de 2024_" : "",
      `Para: ${PERFIL[perfil].rotulo}`,
      "",
      `*${titulo}*`,
      res.c.texto,
      "",
      ...itens.map((x) => `• ${x}`),
      "",
      `Procure atendimento se: ${PERFIL[perfil].atendimento} Emergência: SAMU 192.`,
      "",
      "Veja o ar da sua cidade: https://respira-tjrbat.vercel.app",
    ].filter((x, i, arr) => x !== "" || arr[i - 1] !== "");
    return `https://wa.me/?text=${encodeURIComponent(linhas.join("\n"))}`;
  }

  function copiar(txt) {
    navigator.clipboard?.writeText(txt).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    });
  }

  const max = res ? Math.max(60, ...res.janela.map((x) => x.pm)) : 60;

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
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Digite sua cidade"
          aria-label="Cidade"
        />
        <button type="submit" disabled={carregando}>{carregando ? "Buscando..." : "Ver o ar"}</button>
        <button type="button" className="sec" onClick={porGps} disabled={carregando}>📍 Onde estou</button>
      </form>

      <div className="replay">
        <span>Reviva setembro de 2024:</span>
        {EXEMPLOS.map((x) => (
          <button key={x.nome} type="button" className="sec" disabled={carregando} onClick={() => consultar(x, true)}>
            {x.nome.split(",")[0]}
          </button>
        ))}
      </div>

      {erro && <p className="erro">{erro}</p>}

      {res && (
        <>
          {res.modoReplay && (
            <p className="demo">
              <strong>Modo demonstração.</strong> É isso que o Respira diria em {res.lugar.nome.split(",")[0]} na
              fumaça de 2024. Digite sua cidade ou toque em “Onde estou” para ver o ar de hoje.
            </p>
          )}
          <div className="perfis" role="group" aria-label="Para quem é o alerta">
            <span>Para quem é o alerta?</span>
            {PERFIS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip ${perfil === p.id ? "on" : ""}`}
                aria-pressed={perfil === p.id}
                onClick={() => setPerfil(p.id)}
              >
                {p.rotulo}
              </button>
            ))}
          </div>

          <section className="card alerta" style={{ borderColor: res.c.nivel.cor }}>
            <div className="lugar">
              {res.lugar.nome}
              {res.modoReplay && <span className="tag-replay">REPLAY · dados reais de 2024</span>}
            </div>
            <span className="selo" style={{ background: res.c.nivel.cor }}>
              {res.c.nivel.emoji} Ar {res.c.nivel.nome.toLowerCase()}
            </span>
            {res.c.seco && <span className="selo seco">Ar muito seco</span>}
            <h2>{atual?.estado === "ok" ? atual.dados.titulo : res.c.titulo}</h2>
            <p>{res.c.texto}</p>

            {atual?.estado === "ok" && (
              <>
                <div className="ia-tag">✨ Conselho escrito por IA para: {PERFIL[perfil].rotulo}</div>
                <ul>{atual.dados.conselhos.map((d) => <li key={d}>{d}</li>)}</ul>
                {atual.dados.mensagem_familias && (
                  <div className="msg-familias">
                    <div className="msg-titulo">Mensagem pronta para o grupo das famílias</div>
                    <p>{atual.dados.mensagem_familias}</p>
                    <button type="button" className="sec" onClick={() => copiar(atual.dados.mensagem_familias)}>
                      {copiado ? "Copiada ✓" : "Copiar mensagem"}
                    </button>
                  </div>
                )}
              </>
            )}
            {(!atual || atual.estado === "carregando") && (
              <div className="ia-carregando">
                ✨ Escrevendo o conselho para: {PERFIL[perfil].rotulo}…
                <span className="barra-carga" /><span className="barra-carga curta" /><span className="barra-carga" />
              </div>
            )}
            {atual?.estado === "erro" && (
              <>
                <div className="ia-tag neutro">Conselhos padrão (a IA não respondeu agora)</div>
                <ul>{dicasRegra.map((d) => <li key={d}>{d}</li>)}</ul>
              </>
            )}

            <div className="atendimento">
              <strong>Procure atendimento se:</strong> {PERFIL[perfil].atendimento} <strong>Emergência: SAMU 192.</strong>
            </div>
            <a className="botao-whats" href={linkWhatsApp()} target="_blank" rel="noopener noreferrer">
              Compartilhar este aviso no WhatsApp
            </a>

            <button type="button" className="link" onClick={() => setDetalhes(!detalhes)} aria-expanded={detalhes}>
              {detalhes ? "Ocultar legenda e números ▲" : "Ver legenda e números ▼"}
            </button>
            {detalhes && (
              <div className="detalhes">
                <h4>Legenda</h4>
                <p className="nota">
                  Partículas finas de fumaça (PM2.5), em microgramas por metro cúbico de ar (µg/m³), média por hora.
                  Limite diário recomendado pela OMS: 15 µg/m³.
                </p>
                <ul className="legenda">
                  {NIVEIS.map((n, i) => (
                    <li key={n.nome} className={n.nome === res.c.nivel.nome ? "atual" : ""}>
                      <span className="cor" style={{ background: n.cor }} />
                      <span className="nome">{n.nome}</span>
                      <span className="faixa">{FAIXAS[i]} µg/m³</span>
                    </li>
                  ))}
                </ul>
                {res.origem && (
                  <>
                    <h4>De onde vem a fumaça</h4>
                    <p className="nota">
                      {res.origem.cercada
                        ? "A fumaça cobre toda a região: quase todos os pontos medidos a 250 km da cidade estão carregados."
                        : `O lado mais carregado de fumaça, medido a 250 km da cidade nas 24 horas antes do pico, é o ${res.origem.direcao}. A linha tracejada no mapa mostra esse ponto.`}
                    </p>
                  </>
                )}
                {res.c.clima && (
                  <>
                    <h4>Umidade e calor</h4>
                    <p className="nota">
                      Umidade mínima do ar no período: {res.c.clima.urMin}% (abaixo de 30% o ar é considerado muito seco
                      {" "}e a Defesa Civil costuma declarar estado de atenção).
                      {res.c.clima.tempMax != null && ` Temperatura máxima: ${res.c.clima.tempMax} °C.`}
                    </p>
                  </>
                )}
                <p className="nota">Toque numa barra do gráfico para ver o valor de cada hora.</p>
              </div>
            )}
          </section>

          <button type="button" className="sec comparar" onClick={() => setComparar(!comparar)} aria-expanded={comparar}>
            {comparar ? "Fechar comparação" : "A mesma fumaça, conselhos diferentes: comparar perfis"}
          </button>
          {comparar && (
            <section className="comparacao">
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
                    ) : r?.estado === "erro" ? (
                      <p className="nota">A IA não respondeu agora.</p>
                    ) : (
                      <p className="nota">✨ Escrevendo…</p>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          <Mapa
            lat={res.lugar.lat}
            lon={res.lugar.lon}
            cor={res.c.nivel.cor}
            rotulo={detalhes ? `${Math.round(res.c.pico.pm)} µg/m³ no pico` : `Ar ${res.c.nivel.nome.toLowerCase()} no pico`}
            origem={detalhes && res.origem && !res.origem.cercada ? res.origem : null}
          />

          <section className="card grafico">
            <h3>Fumaça hora a hora</h3>
            <div className="barras">
              {res.janela.map((x) => (
                <div
                  key={x.t}
                  className={barra?.t === x.t ? "sel" : ""}
                  title={detalhes ? `${rotuloHora(x.t)}: ${Math.round(x.pm)} µg/m³` : `${rotuloHora(x.t)}: ar ${nivel(x.pm).nome.toLowerCase()}`}
                  onClick={() => detalhes && setBarra(x)}
                  onMouseEnter={() => detalhes && setBarra(x)}
                  style={{ height: `${(x.pm / max) * 100}%`, background: nivel(x.pm).cor }}
                />
              ))}
            </div>
            {detalhes && (
              <p className="leitura">
                {barra
                  ? `${rotuloHora(barra.t)} · ${Math.round(barra.pm)} µg/m³ · ar ${nivel(barra.pm).nome.toLowerCase()}`
                  : "Toque numa barra para ver o valor da hora."}
              </p>
            )}
            <div className="eixo">
              <span>{rotuloHora(res.janela[0].t)}</span>
              <span>{rotuloHora(res.janela.at(-1).t)}</span>
            </div>
          </section>
        </>
      )}

      <footer>
        <p>
          <strong>Tendência para a sua cidade nas próximas 48 horas.</strong> A previsão de qualidade do ar (Copernicus
          CAMS, via Open-Meteo) é calculada em áreas de cerca de 40 km: vale para a cidade e a região, não para o bairro.
          Fogo que ainda não foi detectado só entra na previsão depois.
        </p>
        <p>
          Os conselhos são redigidos por IA a partir de uma lista fixa de condutas. Orientação informativa: não substitui
          alertas oficiais da Defesa Civil nem orientação médica.
        </p>
      </footer>
    </main>
  );
}
