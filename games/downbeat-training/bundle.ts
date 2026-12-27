import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "vite-plus";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const PAGES = ["shield", "allies", "fx", "foundry.tall", "foundry.wide"];

type Art = [Array<number>, Array<[string, object | null]>];
const isArt = (value: unknown): value is Art =>
  Array.isArray(value) && value.length === 2 && value.every((part) => Array.isArray(part));

/**
 * The main game ships its art inside its stage kit, which only draws a whole boss fight. This lifts
 * out the art pages the training room needs, so there is one copy of the pixels in the repository.
 */
async function atlas() {
  const source = await readFile(at("../downbeat-live/src/stage/stage.js"), "utf8");
  const from = source.indexOf("\n// src/atlas.gen.js\n");
  const to = source.indexOf("\n// src/atlas.js\n", from);
  if (from < 0 || to < 0) {
    throw new Error("The stage kit no longer has its art where it was");
  }
  // The data is plain literals: run it apart and read back the pages this game draws.
  const pick = `;JSON.stringify([PALETTE, ${JSON.stringify(PAGES)}.map((name) => [name, PAGES[name]])])`;
  const found: unknown = runInNewContext(source.slice(from, to) + pick);
  const parsed: unknown = JSON.parse(String(found));
  if (!isArt(parsed)) {
    throw new Error("The stage kit's art is not the shape it was");
  }
  const [palette, pages] = parsed;
  const missing = pages.filter(([, page]) => !page).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`The stage kit has no art page called ${missing.join(", ")}`);
  }
  return `export const PALETTE = ${JSON.stringify(palette)};
export const PAGES = ${JSON.stringify(Object.fromEntries(pages))};`;
}

/**
 * Everything in one HTML file that runs from disk with no network. Downbeat Live builds it too, to
 * carry the training room inside its own page.
 */
export const bundle = () => pack("src/main.ts", "index.html", "src/style.css");

/** A page of this folder that draws with the game's art, packed into one file. */
export async function pack(script: string, page: string, sheet: string) {
  const result = await build({
    configFile: false,
    root: at("."),
    logLevel: "warn",
    plugins: [
      {
        name: "atlas",
        resolveId: (id: string) => (id === "virtual:atlas" ? id : null),
        load: (id: string) => (id === "virtual:atlas" ? atlas() : null),
      },
      // The main game's weapon art imports Pixi for a part nothing here calls. Leave Pixi out.
      {
        name: "no-pixi",
        enforce: "pre",
        resolveId: (id: string) => (id === "pixi.js" ? "virtual:no-pixi" : null),
        load: (id: string) =>
          id === "virtual:no-pixi"
            ? "export const BufferImageSource = null, Texture = null;"
            : null,
      },
    ],
    build: {
      write: false,
      minify: true,
      target: "es2022",
      modulePreload: false,
      rolldownOptions: {
        input: at(script),
        output: { format: "es", codeSplitting: false },
      },
    },
  });
  const [built] = Array.isArray(result) ? result : [result];
  if (!("output" in built) || built.output.length !== 1) {
    throw new Error("Expected one script and nothing else");
  }
  const { code } = built.output[0];
  const [shell, style] = await Promise.all([page, sheet].map((path) => readFile(at(path), "utf8")));
  return shell
    .replace("/* STYLE */", () => style)
    .replace("/* SCRIPT */", () => code.replaceAll(/<\/script/gi, String.raw`<\/script`));
}
