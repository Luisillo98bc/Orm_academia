import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";
const isHttpsProduction =
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PUBLIC_API_URL?.startsWith("https://");
const apiOrigin = (() => {
  try {
    return new URL(
      process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3003/api/v1",
    ).origin;
  } catch {
    return "http://localhost:3003";
  }
})();
const websocketOrigin = apiOrigin.replace(/^http/, "ws");
const localApiOrigin = "http://localhost:3003";
const localWebsocketOrigin = "ws://localhost:3003";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Google Identity Services opens a cross-origin popup and needs the
  // opener relationship preserved for the callback handshake.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      // React's development runtime uses eval for enhanced error stacks.
      `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""} https://accounts.google.com/gsi/client https://static.cloudflareinsights.com https://js.culqi.com/checkout-js`,
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
      `img-src 'self' data: blob: ${apiOrigin} ${localApiOrigin} https:`,
      "font-src 'self' data: https:",
      `connect-src 'self' ${apiOrigin} ${websocketOrigin} ${localApiOrigin} ${localWebsocketOrigin} https://accounts.google.com/gsi/ https://api.culqi.com https://secure.culqi.com https://checkoutview.culqi.com`,
      "frame-src 'self' blob: https://accounts.google.com/gsi/ https://checkoutview.culqi.com",
      "worker-src 'self'",
      ...(isHttpsProduction ? ["upgrade-insecure-requests"] : []),
    ].join("; "),
  },
  ...(isHttpsProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  // Evita agotar la memoria al construir en una VM pequeña.
  experimental: { cpus: 2 },
  poweredByHeader: false,
  async redirects() {
    return [
      {
        source: "/courses",
        destination: "/cursos",
        permanent: true,
      },
    ];
  },
  async headers() {
    const publicStaticCache = [
      { key: "Cache-Control", value: "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400" },
      { key: "CDN-Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" },
    ];
    const publicPageCache = [
      { key: "Cache-Control", value: "public, max-age=0, s-maxage=120, stale-while-revalidate=600" },
      { key: "CDN-Cache-Control", value: "public, max-age=120, stale-while-revalidate=600" },
    ];
    const privateNoStore = [
      { key: "Cache-Control", value: "private, no-cache, no-store, must-revalidate" },
      { key: "CDN-Cache-Control", value: "no-store" },
    ];
    return [
      {
        source: "/course-images/:path*",
        headers: [
          ...securityHeaders,
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "CDN-Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      { source: "/landing/:path*", headers: [...securityHeaders, ...publicStaticCache] },
      { source: "/branding/:path*", headers: [...securityHeaders, ...publicStaticCache] },
      // Páginas públicas: el navegador revalida, pero Cloudflare puede servir desde el borde 2 min.
      { source: "/", headers: [...securityHeaders, ...publicPageCache] },
      { source: "/cursos", headers: [...securityHeaders, ...publicPageCache] },
      { source: "/programas/:path*", headers: [...securityHeaders, ...publicPageCache] },
      { source: "/cohorts/:path*", headers: [...securityHeaders, ...publicPageCache] },
      { source: "/terms", headers: [...securityHeaders, ...publicPageCache] },
      { source: "/privacy", headers: [...securityHeaders, ...publicPageCache] },
      // Rutas privadas, autenticación, pagos y verificación: jamás se cachean en CDN.
      { source: "/dashboard/:path*", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/login", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/register", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/forgot-password", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/reset-password", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/checkout/:path*", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/verify/:path*", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/verify-certificate/:path*", headers: [...securityHeaders, ...privateNoStore] },
      { source: "/(.*)", headers: securityHeaders },
    ];
  },
};

export default nextConfig;
