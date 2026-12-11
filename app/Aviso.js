"use client";

import { useEffect, useState } from "react";
import { PERFIL } from "@/lib/perfis";

const GUARDA = "respira-aviso";

function base64ParaBytes(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
}

function lerGuardado() {
  try {
    return JSON.parse(localStorage.getItem(GUARDA) || "null");
  } catch {
    return null;
  }
}

// Botão "Me avise": liga a notificação no celular para a cidade e o perfil da tela.
export default function Aviso({ lugar, perfil }) {
  const [modo, setModo] = useState("verificando"); // verificando | suportado | iphone | sem-suporte
  const [ligado, setLigado] = useState(null); // { cidade, perfil, endpoint }
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const instalado = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone;
    const temPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (ios && !instalado) setModo("iphone");
    else setModo(temPush ? "suportado" : "sem-suporte");
    if (temPush) navigator.serviceWorker.register("/sw.js").catch(() => {});
    setLigado(lerGuardado());
  }, []);

  async function ligar() {
    setOcupado(true);
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setMsg("Sem permissão de notificação. Libere nas configurações do navegador.");
        return;
      }
      const r = await fetch("/api/aviso/chave");
      if (!r.ok) throw new Error("chave");
      const { chave } = await r.json();
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let ass = await reg.pushManager.getSubscription();
      if (!ass) ass = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(chave) });
      const cidade = lugar.nome;
      const s = await fetch("/api/aviso", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assinatura: ass.toJSON(), lat: lugar.lat, lon: lugar.lon, cidade, perfil }),
      });
      if (!s.ok) throw new Error("salvar");
      const g = { cidade, perfil, endpoint: ass.endpoint };
      localStorage.setItem(GUARDA, JSON.stringify(g));
      setLigado(g);
      setMsg("Aviso ligado. Você recebe uma notificação quando a previsão indicar fumaça.");
    } catch {
      setMsg("Não consegui ligar o aviso agora. Tente de novo em instantes.");
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setOcupado(true);
    setMsg("");
    try {
      const r = await fetch("/api/aviso/testar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: ligado.endpoint }),
      });
      setMsg(r.ok ? "Aviso de teste enviado. Deve chegar em alguns segundos." : r.status === 429 ? "Aguarde alguns segundos e tente de novo." : "O teste não chegou ao servidor. Desligue e ligue o aviso de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function desligar() {
    setOcupado(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const ass = await reg?.pushManager.getSubscription();
      await fetch("/api/aviso", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: ligado.endpoint }),
      });
      await ass?.unsubscribe();
    } catch {}
    localStorage.removeItem(GUARDA);
    setLigado(null);
    setMsg("Aviso desligado.");
    setOcupado(false);
  }

  if (modo === "verificando") return null;

  if (modo === "iphone") {
    return (
      <div className="aviso">
        <p className="nota">
          <strong>🔔 Para receber o aviso no iPhone:</strong> toque em Compartilhar (quadrado com seta) → <em>Adicionar à Tela de
          Início</em>, abra o Respira pelo ícone e ligue o aviso.
        </p>
      </div>
    );
  }

  if (modo === "sem-suporte") {
    return <p className="nota">Este navegador não recebe notificações. Use o Chrome no Android ou o Respira na tela de início do iPhone.</p>;
  }

  const mesmo = ligado && ligado.cidade === lugar.nome && ligado.perfil === perfil;
  return (
    <div className="aviso">
      {mesmo ? (
        <>
          <p className="aviso-ligado">🔔 Aviso ligado: {ligado.cidade.split(",")[0]} · {PERFIL[ligado.perfil]?.rotulo}</p>
          <div className="aviso-botoes">
            <button type="button" className="sec" onClick={testar} disabled={ocupado}>Testar aviso</button>
            <button type="button" className="link" onClick={desligar} disabled={ocupado}>Desligar</button>
          </div>
        </>
      ) : (
        <button type="button" className="botao-aviso" onClick={ligar} disabled={ocupado}>
          🔔 {ligado ? `Trocar o aviso para ${lugar.nome.split(",")[0]} · ${PERFIL[perfil].rotulo}` : "Me avise quando a fumaça vier"}
        </button>
      )}
      {msg && <p className="nota">{msg}</p>}
    </div>
  );
}
