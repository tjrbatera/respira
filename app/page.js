"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { buscarCidade, previsao, replay, conselho, nivel, NIVEIS } from "@/lib/ar";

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
      setRes({ lugar, janela: dados.janela, origem: dados.origem, c, modoReplay });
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
          <section className="card alerta" style={{ borderColor: res.c.nivel.cor }}>
            <div className="lugar">
              {res.lugar.nome}
              {res.modoReplay && <span className="tag-replay">REPLAY · dados reais de 2024</span>}
            </div>
            <span className="selo" style={{ background: res.c.nivel.cor }}>
              {res.c.nivel.emoji} Ar {res.c.nivel.nome.toLowerCase()}
            </span>
            {res.c.seco && <span className="selo seco">Ar muito seco</span>}
            <h2>{res.c.titulo}</h2>
            <p>{res.c.texto}</p>
            <ul>{res.c.dicas.map((d) => <li key={d}>{d}</li>)}</ul>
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
        Orientação informativa baseada em dados públicos de previsão de qualidade do ar (Copernicus CAMS, via Open-Meteo).
        Não substitui alertas oficiais da Defesa Civil nem orientação médica.
      </footer>
    </main>
  );
}
