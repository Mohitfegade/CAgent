import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

const LAST_MODIFIED = new Date("2026-11-11T00:00:00.000Z");

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = siteConfig.url.replace(/\/+$/, "");

  return [
    {
      url: baseUrl,
      lastModified: LAST_MODIFIED,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: LAST_MODIFIED,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: LAST_MODIFIED,
    },
  ];
}
