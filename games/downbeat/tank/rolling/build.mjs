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
const mobile = process.argv.includes("--mobile");
const touch = mobile ? await read("touch.js") : "";
const touchStyle = mobile ? await read("touch.css") : "";
const installMobile = `installTouch({
  $, KITS, frame, picked, press, renderScore, scene, silence, sound, voice,
  state: () => ({ kit, live, paused, run, token }),
  restart: () => start(rehearsal),
  nextGeneration: () => ++token,
  resumeClock: (cursor) => { musicCursor = cursor; live = true; },
});`;
const script = [
  ensemble,
  sprites,
  "(() => {",
  bindings,
  inline(core),
  inline(audio),
  inline(game),
  ...(mobile ? [inline(touch), installMobile] : []),
  "})();",
].join("\n");
const output = shell
  .replace(/^<html/m, "<!-- prettier-ignore -->\n<html")
  .replace('content="width=device-width, initial-scale=1"', (viewport) =>
    mobile ? 'content="width=device-width, initial-scale=1, viewport-fit=cover"' : viewport,
  )
  .replace("/* STYLE */", () => (mobile ? `${style}\n${touchStyle}` : style))
  .replace("/* SCRIPT */", () => script.replaceAll(/<\/script/gi, String.raw`<\/script`));
await writeFile(
  new URL(mobile ? "../tank-mobile.html" : "../tank-rolling.html", import.meta.url),
  output,
);
