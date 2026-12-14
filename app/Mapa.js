"use client";

import { useEffect, useRef } from "react";

export default function Mapa({ lat, lon, cor, rotulo, origem }) {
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
        L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
          subdomains: "abcd",
          attribution: "© OpenStreetMap © CARTO",
          maxZoom: 18,
        }).addTo(mapa.current);
      }
      if (camada.current) camada.current.remove();
      const itens = [];
      if (origem) {
        itens.push(
          L.polyline([[origem.lat, origem.lon], [lat, lon]], { color: "#a0a0a6", weight: 3, dashArray: "8 8" }),
          L.circleMarker([origem.lat, origem.lon], { radius: 6, color: "#a0a0a6", fillColor: "#f7e86a", fillOpacity: 1, weight: 2 })
            .bindTooltip(`fumaça vem daqui (${origem.direcao})`, { permanent: true, direction: "top", offset: [0, -6] })
        );
        mapa.current.fitBounds([[origem.lat, origem.lon], [lat, lon]], { padding: [50, 50] });
      } else {
        mapa.current.setView([lat, lon], 9);
      }
      camada.current = L.layerGroup([
        ...itens,
        L.circle([lat, lon], { radius: 25000, color: cor, fillColor: cor, fillOpacity: 0.35, weight: 2 }),
        L.circleMarker([lat, lon], { radius: 7, color: "#fff", fillColor: cor, fillOpacity: 1, weight: 2 })
          .bindTooltip(rotulo, { permanent: true, direction: "top", offset: [0, -8] }),
      ]).addTo(mapa.current);
    })();
    return () => { ativo = false; };
  }, [lat, lon, cor, rotulo, origem]);

  return <div id="mapa" ref={ref} />;
}
