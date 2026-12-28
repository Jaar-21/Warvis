import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ubuntu",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-space-mono",
});

export const metadata: Metadata = {
  title: "WARVIS | Sistem Kasir & Pengelolaan Toko Sembako",
  description:
    "Sistem kasir web responsif untuk pengelolaan stok, pengadaan, dan promo toko sembako.",
  openGraph: {
    title: "WARVIS | Sistem Kasir & Pengelolaan Toko Sembako",
    description:
      "Sistem kasir web responsif untuk pengelolaan stok, pengadaan, dan promo toko sembako.",
    type: "website",
    locale: "id_ID",
    siteName: "WARVIS",
  },
  icons: {
    icon: [{ url: "/images/mascots/chat.png", type: "image/png" }],
    shortcut: "/images/mascots/chat.png",
    apple: "/images/mascots/chat.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${plusJakarta.variable} ${inter.variable} ${jetbrainsMono.variable}`}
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
