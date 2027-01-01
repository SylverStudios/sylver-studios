import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { Plugin } from "vite-plus";
import { ERAS } from "../../src/economy/eras.ts";
import about from "../../package.json" with { type: "json" };
import { readNotes } from "./background.ts";
import { GAME, pieceOf, readCatalog } from "./catalog.ts";
import { entriesOf, KINDS } from "./entries.ts";
import { rewritten } from "./reader.ts";
import type { Found } from "./reader.ts";

/** What these say is only made as the desk is built. */
const CATALOG = join(GAME, "tools/copy/desk/given-pieces.ts");
const ENTRIES = join(GAME, "tools/copy/desk/given-entries.ts");
const HOOK = "window.copy";

const { version } = about;

/** How long the game leaves something up, where only the file that does it knows. */
const STAYS = new Map([
  ["src/ui/banner.ts", ["banner", "STAY_MS"]],
  ["src/mechanics/cronies/view.ts", ["arrival", "STAYS_MS"]],
]);

/** The code, but every piece asks the desk first what it says now. */
export const asking = (source: string, pieces: ReadonlyArray<Found>): string =>
  rewritten(source, pieces, ({ id, start, end, form, hold, holes, quote }, part, before) => {
    const name = JSON.stringify(id);
    if (form === "inside") {
      const asked = `${HOOK}.say(${name}, () => ${JSON.stringify(source.slice(start, end))})`;
      return quote === undefined ? `\${${asked}}` : `${quote} + ${asked} + ${quote}`;
    }
    const filled = [...new Set(holes.map((hole) => `${hole.name}: ${part(hole.start, hole.end)}`))];
    const fills = filled.length > 0 ? `, () => ({ ${filled.join(", ")} })` : "";
    const said = `${HOOK}.say(${name}, () => ${part(start, end)}${fills})`;
    const key = hold === "getter" ? /([\w$]+|"[^"]*")\s*:\s*$/.exec(before) : null;
    return key
      ? { from: start - key[0].length, text: `get ${key[1]}() { return ${said}; }` }
      : said;
  });

/** Gives the desk everything there is to read, and lets it change what the game says while it runs. No file of the game changes. */
export function copyPlugin(): Plugin {
  let pieces = readCatalog().pieces;
  const shown = (): string =>
    JSON.stringify(
      pieces.map(({ id, text, file, line, lock, hold }) => ({ id, text, file, line, lock, hold })),
    );
  return {
    name: "copy-desk",
    enforce: "pre",
    load(id) {
      if (id === ENTRIES) {
        const notes = readNotes();
        const all = entriesOf(readCatalog().pieces.map(pieceOf), GAME, notes);
        const rest = {
          notes,
          kinds: KINDS,
          eras: ERAS.map((each) => ({ id: each.id, name: each.name })),
          version,
        };
        return `export const DESK = JSON.parse(${JSON.stringify(JSON.stringify({ entries: all, ...rest }))});`;
      }
      if (id !== CATALOG) {
        return undefined;
      }
      pieces = readCatalog().pieces;
      return `export const PIECES = JSON.parse(${JSON.stringify(shown())});`;
    },
    transform(source, id) {
      const file = relative(GAME, id.split("?")[0] ?? "");
      const mine = pieces.filter(
        (each) => each.file === file && each.id.startsWith("code/") && !each.lock,
      );
      const [what, constant] = STAYS.get(file) ?? [];
      if (constant && !source.includes(`const ${constant} =`)) {
        throw new Error(
          `${file} has no ${constant} anymore. tools/copy/plugin.ts asks it how long things stay.`,
        );
      }
      if (mine.length === 0 && !constant) {
        return undefined;
      }
      const peek = constant ? `\n${HOOK}.stays.${what} = ${constant};\n` : "";
      return { code: asking(source, mine) + peek, map: null };
    },
    transformIndexHtml: {
      order: "pre",
      // The preview is the game's own page, but for the script that starts it.
      handler: (html, { filename }) =>
        filename.endsWith("copy-stage.html")
          ? readFileSync(join(GAME, "index.html"), "utf8").replace("/src/main.ts", "/start.ts")
          : html,
    },
  };
}
