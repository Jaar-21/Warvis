import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://warvis.vercel.app/", lastModified: new Date() },
    { url: "https://warvis.vercel.app/login", lastModified: new Date() },
    { url: "https://warvis.vercel.app/daftar", lastModified: new Date() },
  ];
}
