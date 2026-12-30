import { join } from "node:path";
import { defineConfig } from "vite-plus";
import game from "../../vite.config.ts";
import { GAME } from "./catalog.ts";
import { copyPlugin } from "./plugin.ts";

const root = join(GAME, "tools/copy/desk");

/** The desk is two more pages beside the game's own. The game knows nothing of them. */
export default defineConfig({
  root,
  base: "./",
  publicDir: join(GAME, "public"),
  define: { ...game.define },
  plugins: [copyPlugin()],
  server: { host: "127.0.0.1", port: 5275, fs: { allow: [join(GAME, "../..")] } },
  build: {
    outDir: join(GAME, "tools/out/copy"),
    assetsDir: "copy",
    chunkSizeWarningLimit: 4000,
    rolldownOptions: { input: [join(root, "copy.html"), join(root, "copy-stage.html")] },
  },
});
