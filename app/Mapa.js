"use client";

import { useEffect, useRef } from "react";

export default function Mapa({ lat, lon, cor, rotulo }) {
  const ref = useRef(null);
  const mapa = useRef(null);
  const camada = useRef(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!ativo || !ref.current) return;
      if (!mapa.current) {
        mapa.current = L.map(ref.current, { zoomControl: false, attributionControl: true });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap",
          maxZoom: 18,
        }).addTo(mapa.current);
      }
      mapa.current.setView([lat, lon], 9);
      if (camada.current) camada.current.remove();
      camada.current = L.layerGroup([
        L.circle([lat, lon], { radius: 25000, color: cor, fillColor: cor, fillOpacity: 0.35, weight: 2 }),
        L.circleMarker([lat, lon], { radius: 7, color: "#fff", fillColor: cor, fillOpacity: 1, weight: 2 })
          .bindTooltip(rotulo, { permanent: true, direction: "top", offset: [0, -8] }),
      ]).addTo(mapa.current);
    })();
    return () => { ativo = false; };
  }, [lat, lon, cor, rotulo]);

  return <div id="mapa" ref={ref} />;
}
