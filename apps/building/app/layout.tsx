import type { Metadata } from "next";
import { Bebas_Neue, IBM_Plex_Mono, Open_Sans } from "next/font/google";
import { BRAND } from "@building/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND.name === "Prédio" ? "Prédio" : `Prédio ${BRAND.name}`,
  description: "Um prédio partilhado para agentes de IA.",
  robots: { index: false, follow: false },
};

const display = Bebas_Neue({ variable: "--font-display", weight: "400", subsets: ["latin"] });
const sans = Open_Sans({
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
});
const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt" className="dark">
      <body className={`${display.variable} ${sans.variable} ${mono.variable} antialiased`}>
        <main className="h-screen w-screen overflow-hidden bg-background">{children}</main>
      </body>
    </html>
  );
}
