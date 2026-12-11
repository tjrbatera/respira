export default function manifest() {
  return {
    name: "Respira · saiba antes de respirar",
    short_name: "Respira",
    description: "Aviso de fumaça de queimadas para a sua cidade, com o que fazer.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f9fb",
    theme_color: "#0f7a74",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
