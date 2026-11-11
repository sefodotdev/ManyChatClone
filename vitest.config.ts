import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL(".", import.meta.url).pathname } },
  test: {
    include: ["convex-tests/**/*.test.ts", "client-tests/**/*.test.tsx"],
    fileParallelism: false,
  },
});
