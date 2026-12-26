import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Oeuvralis — Place de marché québécoise d'œuvres d'art propulsée par l'IA",
  description:
    "Découvrez, analysez par IA et simulez en 3D sur votre mur des œuvres d'art du marché secondaire québécois. Entiercement sécurisé, conformité Loi 25 et module B2B pour notaires, liquidateurs et assureurs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="antialiased selection:bg-[#c9a86a]/30 selection:text-[#f4f1ea]">
        {children}
      </body>
    </html>
  );
}
