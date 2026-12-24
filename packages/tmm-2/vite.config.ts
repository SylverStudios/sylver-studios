import { defineConfig } from "vite-plus";

export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", port: 5274 },
  preview: { host: "127.0.0.1", port: 5274 },
  build: {
    chunkSizeWarningLimit: 2000,
    // The usual game, and beside it the one in which you need not pay.
    rollupOptions: { input: ["index.html", "away.html"] },
  },
  test: {
    include: ["src/**/*.test.ts"],
    // Whole games are simulated here. A slow machine is not a failure.
    testTimeout: 30_000,
  },
});
