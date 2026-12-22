import type { Metadata } from "next";
import { Space_Grotesk, Ubuntu, Space_Mono } from "next/font/google";
import Script from "next/script";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-space-grotesk",
});

const ubuntu = Ubuntu({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-ubuntu",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
});

export const metadata: Metadata = {
  title: "WARVIS — Sistem Kasir & Asisten Multi-Agent AI Toko Sembako",
  description:
    "Sistem kasir web responsif dan asisten keputusan multi-agent AI berbasis Human-in-the-Loop untuk toko sembako. Warvis Pixel Edition.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${spaceGrotesk.variable} ${ubuntu.variable} ${spaceMono.variable}`}
    >
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
          rel="stylesheet"
        />
      </head>
      <body className="bg-[var(--bg-page)] text-[var(--text-primary)] font-body antialiased">
        <Script id="warvis-theme-init" strategy="beforeInteractive">
          {`if (window.localStorage.getItem("warvis-theme") === "dark") document.documentElement.classList.add("dark");`}
        </Script>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
