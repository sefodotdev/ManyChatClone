import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL(".", import.meta.url).pathname } },
  test: {
    include: [
      "convex-tests/**/*.test.ts",
      "client-tests/**/*.test.tsx",
      "docs/audits/2026-11-16/reproductions.test.mjs",
    ],
    fileParallelism: false,
  },
});
