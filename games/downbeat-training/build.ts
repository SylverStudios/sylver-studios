import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { bundle } from "./bundle.ts";

const output = fileURLToPath(new URL("downbeat-training.html", import.meta.url));
const html = await bundle();

if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")) !== html) {
    throw new Error(
      "downbeat-training.html is out of date. Run: pnpm --filter downbeat-training build",
    );
  }
} else {
  await writeFile(output, html);
}
