import { readFile, writeFile } from "node:fs/promises";
import { BEAT_MS, EARLY_MS, LATE_MS, PERFECT_MS } from "../../core.mjs";
import { KITS } from "../core.mjs";

const read = (name) => readFile(new URL(name, import.meta.url), "utf8");
const [shell, style, sprites, ensemble, core, audio, game] = await Promise.all(
  [
    "shell.html",
    "style.css",
    "../../night-sprites.js",
    "../../night-score.js",
    "core.mjs",
    "audio.js",
    "game.js",
  ].map(read),
);
const inline = (source) => source.replaceAll(/^import .*?;\n/gm, "").replaceAll(/^export /gm, "");
const bindings = Object.entries({ BEAT_MS, EARLY_MS, LATE_MS, PERFECT_MS, KITS })
  .map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`)
  .join("\n");
const script = [
  ensemble,
  sprites,
  "(() => {",
  bindings,
  inline(core),
  inline(audio),
  inline(game),
  "})();",
].join("\n");
const output = shell
  .replace(/^<html/m, "<!-- prettier-ignore -->\n<html")
  .replace("/* STYLE */", () => style)
  .replace("/* SCRIPT */", () => script.replaceAll(/<\/script/gi, String.raw`<\/script`));
await writeFile(new URL("../tank-rolling.html", import.meta.url), output);
