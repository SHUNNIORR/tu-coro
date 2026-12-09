import type { Metadata } from "next";
import { Barlow, Big_Shoulders } from "next/font/google";
import "./globals.css";

// Big Shoulders: letra de cartel/lineup, condensada para nombres largos y legible a 4 m. Barlow: grotesca de señalética para el texto.
const display = Big_Shoulders({ variable: "--font-big-shoulders", subsets: ["latin"], axes: ["opsz"] });
const text = Barlow({ variable: "--font-barlow", subsets: ["latin"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: "Tu Coro",
  icons: { icon: "/logo.svg" },
  description: "Tu Coro: salas de karaoke con amigos: encola canciones de YouTube desde el celular",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${display.variable} ${text.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-ink font-sans text-paper">{children}</body>
    </html>
  );
}
