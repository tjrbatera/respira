import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata = {
  title: "Respira · saiba antes de respirar",
  description: "Previsão de fumaça de queimadas no seu bairro, em linguagem simples.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
