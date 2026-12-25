import type { NextConfig } from "next";

// The heart library (scripts/library/serve.py) runs on the developer's own computer. A build for the public site has no
// address for it, so the chat there searches in the browser and sends no question anywhere.
const library = process.env.LIBRARY_PROXY_TARGET ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8010" : "");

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
          { key: "X-XSS-Protection", value: "1; mode=block" },
        ],
      },
    ];
  },
};

export default nextConfig;

