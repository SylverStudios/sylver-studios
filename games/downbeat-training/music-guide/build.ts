import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pack } from "../bundle.ts";

const output = fileURLToPath(new URL("downbeat-music.html", import.meta.url));
const html = await pack(
  "music-guide/src/main.ts",
  "music-guide/index.html",
  "music-guide/src/style.css",
);

if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")) !== html) {
    throw new Error(
      "downbeat-music.html is out of date. Run: pnpm --filter downbeat-training build",
    );
  }
} else {
  await writeFile(output, html);
}
