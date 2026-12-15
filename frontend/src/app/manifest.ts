import { ACADEMY_NAME, VALECODE_ASSETS } from "@/lib/brand";
import type { MetadataRoute } from "next";
import { getPublicSettings } from "@/lib/public-seo";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getPublicSettings();
  const name = settings?.academyName || ACADEMY_NAME;
  return {
    name,
    short_name: name.slice(0, 12),
    description: settings?.description || "Campus virtual para aprender, enseñar y gestionar programas.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f5f8fb",
    theme_color: "#10243a",
    lang: "es",
    icons: [
      { src: VALECODE_ASSETS.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: VALECODE_ASSETS.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: VALECODE_ASSETS.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
