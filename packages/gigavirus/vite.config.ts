import { defineConfig } from "vite-plus";
import { gitBuild } from "./src/game/telemetry/build.ts";

export default defineConfig({
  base: "./",
  define: { __GV_BUILD__: JSON.stringify(gitBuild()) },
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  server: { host: "0.0.0.0" },
  preview: { host: "0.0.0.0" },
  test: {
    include: ["src/**/*.test.ts", "tools/**/*.test.mjs"],
    environment: "node",
  },
});
