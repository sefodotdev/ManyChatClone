import type { NextConfig } from "next";
const config: NextConfig = {
  // Validate without replacing artifacts used by a running production server.
  distDir:
    process.env.NEXT_VALIDATION_BUILD === "true" ? ".next-validation" : ".next",
  experimental: { optimizePackageImports: ["@phosphor-icons/react"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      ...["/fonts/InterVariable.woff2", "/dm-sans.woff2"].map((source) => ({
        source,
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      })),
    ];
  },
};
export default config;
