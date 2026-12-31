import type { NextConfig } from "next";

// The heart library (scripts/library/serve.py) runs on the developer's own computer. A build for the public site has no
// address for it, so the chat there searches in the browser and sends no question anywhere.
const library = process.env.LIBRARY_PROXY_TARGET ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8010" : "");

// What the pages may load and use. The site is prerendered, so its inline start-up scripts cannot carry a one-time code:
// that is why 'unsafe-inline' is allowed for scripts. 'wasm-unsafe-eval' lets the 3D heart unpack its model
// (meshopt); it does not let text run as code. Everything else has to come from this address. blob: is needed for the
// textures of the 3D heart and for Maya's live voice. The camera is for the pulse experiment, the microphone for talking to Maya.
const dev = process.env.NODE_ENV === "development";
const contentPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  `connect-src 'self' blob: data:${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  env: { LIBRARY_ON: library ? "1" : "" },
  serverExternalPackages: ["@prisma/client", "prisma"],
  async rewrites() {
    return [
      ...(process.env.API_PROXY_TARGET ? [{ source: "/api/:path*", destination: `${process.env.API_PROXY_TARGET}/api/:path*` }] : []),
      ...(library ? [{ source: "/library-api/:path*", destination: `${library}/:path*` }] : []),
    ];
  },
  async redirects() {
    // The former overview page only linked to this one.
    return [{ source: "/research-studio", destination: "/research", permanent: true }];
  },
  poweredByHeader: false,
  async headers() {
    // Static media in /public is not content-hashed, so browsers revalidate daily while Vercel's CDN keeps it
    // for a year; every deployment purges the CDN cache, so a changed file is picked up on the next deploy.
    const staticMedia = [
      { key: "Cache-Control", value: "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800" },
    ];
    return [
      { source: "/images/:path*", headers: staticMedia },
      { source: "/brand/:path*", headers: staticMedia },
      { source: "/videos/:path*", headers: staticMedia },
      // Explorer models carry a content hash in the file name (v3: in the address, ?v=, CanonicalViewport.tsx), so an
      // address never changes its content and can be cached for good.
      {
        source: "/models/explorer/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: contentPolicy },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), browsing-topics=()" },
        ],
      },
    ];
  },
};

export default nextConfig;

