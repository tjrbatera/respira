"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { buscarCidade, previsao, replay, conselho, nivel } from "@/lib/ar";

const Mapa = dynamic(() => import("./Mapa"), { ssr: false });

const EXEMPLOS = [
  { nome: "Porto Velho, Rondônia", lat: -8.7612, lon: -63.9004 },
  { nome: "São Paulo, São Paulo", lat: -23.5475, lon: -46.6361 },
  { nome: "Manaus, Amazonas", lat: -3.1019, lon: -60.025 },
];

function rotuloHora(t) {
  const [, m, d] = t.slice(0, 10).split("-");
  return `${d}/${m} ${t.slice(11, 13)}h`;
}

export default function Home() {
  const [texto, setTexto] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [res, setRes] = useState(null);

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
            <h2>{res.c.titulo}</h2>
            <p>{res.c.texto}</p>
            <ul>{res.c.dicas.map((d) => <li key={d}>{d}</li>)}</ul>
          </section>

          <Mapa
            lat={res.lugar.lat}
            lon={res.lugar.lon}
            cor={res.c.nivel.cor}
            rotulo={`Ar ${res.c.nivel.nome.toLowerCase()} no pico`}
          />

          <section className="card grafico">
            <h3>Fumaça hora a hora</h3>
            <div className="barras">
              {res.janela.map((x) => (
                <div
                  key={x.t}
                  title={`${rotuloHora(x.t)}: ar ${nivel(x.pm).nome.toLowerCase()}`}
                  style={{ height: `${(x.pm / max) * 100}%`, background: nivel(x.pm).cor }}
                />
              ))}
            </div>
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
