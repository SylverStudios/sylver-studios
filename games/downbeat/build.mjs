import { readFile, writeFile } from "node:fs/promises";

const root = new URL("./", import.meta.url);
const read = (name) => readFile(new URL(name, root), "utf8");
const [shell, css, core, art, score, audio, game] = await Promise.all([
  read("shell.html"),
  read("style.css"),
  read("core.mjs"),
  read("night-sprites.js"),
  read("night-score.js"),
  read("audio.js"),
  read("game.js"),
]);
const inline = (source) =>
  source.replaceAll(/^import [\s\S]*? from "[^"]+";\n/gm, "").replaceAll(/^export /gm, "");
const script = [score, art, "(() => {", inline(core), inline(audio), inline(game), "})();"].join(
  "\n",
);
const contents = shell
  .replace(/^<html/m, "<!-- prettier-ignore -->\n<html")
  .replace("/* STYLE */", () => css)
  .replace("/* SCRIPT */", () => script.replaceAll(/<\/script/gi, String.raw`<\/script`));
await writeFile(new URL("downbeat.html", root), contents);
process.stdout.write(
  `downbeat.html: ${Buffer.byteLength(contents).toLocaleString("en-US")} bytes, self-contained\n`,
);
