/** @type {import('next').NextConfig} */
const nextConfig = { distDir: process.env.REVIEW_DIST_DIR || ".next", experimental: {cpus: 1},
  webpack(config) { config.cache = false; return config; },
  async redirects() {
    return [
      { source: "/favicon.ico", destination: "/icon.svg", permanent: true },
      // SEO: one URL per text. /terms and /privacy show the same CMS pages as /help/terms and /help/privacy
      // (lib/legal-pages.ts canonical); /packs was a temporary redirect to the single pack builder.
      { source: "/terms", destination: "/help/terms", statusCode: 301 },
      { source: "/privacy", destination: "/help/privacy", statusCode: 301 },
      { source: "/packs", destination: "/pack-builder", statusCode: 301 },
      // /products has no index page (only /products/[id]); the product listing lives at /search.
      { source: "/products", destination: "/search", statusCode: 301 },
    ];
  },
  compress: true,
  poweredByHeader: false, // do not advertise the framework (X-Powered-By)
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "ui-avatars.com" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
    ],
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      // `next dev` (React Refresh) needs eval; without it local dev/QA pages never hydrate (e2e-purchase 2026-12-13).
      // Production (`next build` / `next start`, NODE_ENV=production) keeps the strict policy unchanged.
      process.env.NODE_ENV === "development" ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "geolocation=(), microphone=(), camera=()",
          },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
      {source:"/admin/content/preview",headers:[{key:"X-Frame-Options",value:"SAMEORIGIN"},{key:"Content-Security-Policy",value:csp.replace("frame-ancestors 'none'","frame-ancestors 'self'")}]} 
    ];
  },
};

export default nextConfig;
