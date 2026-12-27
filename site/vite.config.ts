import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";
import { catalog } from "./build/catalog.ts";
import { content } from "./build/content.ts";

// The site is an Effect UI app (src/), rendered to one HTML file per address at build time.
export default defineConfig({
  build: {
    // Vite's own files go to /_app. /assets belongs to the pictures, fonts and classic games in public/.
    assetsDir: "_app",
  },
  plugins: [
    catalog(),
    ...content(),
    // Builds the browser's bundle, then asks src/entry.server.ts for every address it lists in
    // `prerender` and writes each answer to dist/. The server entry is kept in dist-server/ for
    // build/static.ts, which writes the feed and the sitemap with it.
    htmlServer({
      entry: "/src/entry.server.ts",
      origin: "https://sylverstudios.dev",
      serverOutDir: "dist-server",
    }),
  ],
});
