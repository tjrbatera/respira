import "leaflet/dist/leaflet.css";
import "./globals.css";

export const viewport = { themeColor: "#0b0b0c", colorScheme: "dark" };

export const metadata = {
  metadataBase: new URL("https://respira-tjrbat.vercel.app"),
  title: "Respira · saiba antes de respirar",
  description: "Previsão de fumaça de queimadas na sua cidade, em linguagem simples.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
