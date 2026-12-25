import { readFile, writeFile } from "node:fs/promises";

const read = (name) => readFile(new URL(name, import.meta.url), "utf8");
const [shell, style, rules, sprites, ensemble, core, audio, view] = await Promise.all(
  [
    "shell.html",
    "style.css",
    "../core.mjs",
    "../night-sprites.js",
    "../night-score.js",
    "core.mjs",
    "audio.js",
    "game.js",
  ].map(read),
);
const inline = (source) => source.replaceAll(/^import .*?;\n/gm, "").replaceAll(/^export /gm, "");
const timing = rules.match(/^export const (BEAT_MS|EARLY_MS|LATE_MS|PERFECT_MS) = .*;$/gm);
if (timing?.length !== 4) {
  throw new Error("Downbeat timing constants have changed");
}
const script = [
  ensemble,
  sprites,
  "(() => {",
  inline(timing.join("\n")),
  inline(core),
  inline(audio),
  inline(view),
  "})();",
].join("\n");
const contents = shell
  .replace(/^<html/m, "<!-- prettier-ignore -->\n<html")
  .replace("/* STYLE */", () => style)
  .replace("/* SCRIPT */", () => script.replaceAll(/<\/script/gi, String.raw`<\/script`));
await writeFile(new URL("tank.html", import.meta.url), contents);
