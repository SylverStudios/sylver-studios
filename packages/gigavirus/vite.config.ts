import { defineConfig } from "vite-plus";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  server: { host: "0.0.0.0" },
  preview: { host: "0.0.0.0" },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
