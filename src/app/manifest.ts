import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WARVIS — Sistem Kasir Toko Sembako",
    short_name: "WARVIS",
    description: "Sistem kasir web responsif untuk pengelolaan stok, pengadaan, dan promo toko sembako.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#00142F",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
