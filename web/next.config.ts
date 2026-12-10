import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle (.next/standalone) so the Docker
  // runtime image can ship just that plus static assets — no full node_modules.
  output: "standalone",

  // cacheComponents (experimental Partial Prerendering) is intentionally off.
  // Our pages are request-time dynamic (they read searchParams/params and call
  // a live API), which is exactly what classic App Router SSR does well. PPR
  // added strict prerender rules that fought those uncached calls without
  // buying us anything for an internal, always-dynamic staff tool.
  turbopack: {
    // Pin the workspace root to web/ so a stray lockfile elsewhere doesn't
    // confuse Turbopack's root inference.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
