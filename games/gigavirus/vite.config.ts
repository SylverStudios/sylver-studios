import { defineConfig } from "vite-plus";
import { gitBuild } from "./src/game/telemetry/build.ts";

/**
 * The default build is the public one. `vp build --mode playtest` makes the play
 * link's build, with the playtest client and the debug and unlock switches.
 */
export default defineConfig(({ command, mode }) => {
  const playtest = command === "serve" || mode === "playtest";
  return {
    base: "./",
    define: {
      __GV_PLAYTEST__: JSON.stringify(playtest),
      __GV_BUILD__: JSON.stringify(playtest ? gitBuild() : "public"),
    },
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
  };
});
