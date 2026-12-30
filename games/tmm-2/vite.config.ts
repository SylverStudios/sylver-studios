import { defineConfig } from "vite-plus";
import about from "./package.json" with { type: "json" };

/** Whether the player may switch eras at will, to test the game: only while it is an alpha, and 0.x. */
export const isAlpha = ({ stage, version }: { stage: string; version: string }): boolean =>
  stage === "alpha" && version.startsWith("0.");

export default defineConfig({
  base: "./",
  // Where it is false, the build drops everything behind it.
  define: { PLAYTEST: JSON.stringify(isAlpha(about)), SIMULATED: "false" },
  server: { host: "127.0.0.1", port: 5274 },
  preview: { host: "127.0.0.1", port: 5274 },
  build: {
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ["src/**/*.test.ts", "tools/**/*.test.ts"],
    // Whole games are simulated here. A slow machine is not a failure.
    testTimeout: 30_000,
  },
});
