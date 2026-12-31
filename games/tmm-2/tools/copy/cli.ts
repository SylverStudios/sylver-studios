import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "vite-plus";
import { Mistake, print, read, reason } from "../command.ts";
import { apply, readExport } from "./apply.ts";
import { coverageOf, readNotes } from "./background.ts";
import { GAME, pieceOf, readCatalog } from "./catalog.ts";
import { entriesOf, KINDS } from "./entries.ts";
import { find, make } from "./find.ts";

const HELP = `Every word in the game, to read and rewrite as the game draws it.

  pnpm copy                     opens the desk at http://127.0.0.1:5275/copy.html
  pnpm copy build [folder]      makes the desk as two pages, beside a build of the game. The folder is dist if none is given
  pnpm copy apply <file>        writes what the desk exported into the game's files
  pnpm copy notes               says which copy that tells of something real has no note yet about what happened, and what is in doubt
  pnpm copy find                plays the game to find where everything that the code says comes up. It takes about half an hour

  --dry    with apply: says what it would do, and changes nothing`;

async function desk(): Promise<void> {
  const server = await createServer({ configFile: join(GAME, "tools/copy/vite.config.ts") });
  await server.listen();
  print(`The copy desk is at http://127.0.0.1:${server.config.server.port}/copy.html`);
}

function bringIn(file: string, dry: boolean): void {
  const { changed, already, refused, notes, files } = apply(
    readExport(readFileSync(file, "utf8")),
    { dry },
  );
  print(
    `${dry ? "Would write" : "Wrote"} ${changed.length} ${changed.length === 1 ? "piece" : "pieces"}${files.length > 0 ? ` in ${files.join(", ")}` : ""}.`,
  );
  changed.forEach((id) => print(`  ${id}`));
  if (already.length > 0) {
    print(`${already.length} already said so.`);
  }
  if (refused.length > 0) {
    print(`\nRefused ${refused.length}:`);
    refused.forEach(({ id, why }) => print(`  ${id}\n    ${why}`));
    process.exitCode = 1;
  }
  if (notes.length > 0) {
    print("\nFlags and notes:");
    notes.forEach(({ id, status, note }) =>
      print(`  ${id}${status ? ` (${status})` : ""}${note ? `: ${note}` : ""}`),
    );
  }
}

function report(): void {
  const notes = readNotes();
  const entries = entriesOf(readCatalog().pieces.map(pieceOf), GAME, notes);
  const coverage = coverageOf(entries);
  const explained = entries.flatMap(({ lines }) =>
    lines.filter(({ background }) => background.length > 0),
  ).length;
  print(`${notes.length} notes, about ${explained} pieces.`);
  coverage.forEach(({ kind, entries: all, pieces, lacking }) =>
    print(
      `  ${KINDS[kind] ?? kind}: ${all - lacking.length} of ${all} entries, which have ${pieces} pieces`,
    ),
  );
  const doubted = notes.filter(({ doubts }) => doubts.length > 0);
  print(`\nSomething is in doubt in ${doubted.length}:`);
  doubted.forEach(({ id, doubts }) => print(`  ${id}\n    ${doubts.join("\n    ")}`));
  const lacking = coverage.flatMap((each) => each.lacking);
  print(`\n${lacking.length} have no note yet:`);
  lacking.forEach((id) => print(`  ${id}`));
}

async function main(): Promise<void> {
  const { values, positionals } = read({ dry: { type: "boolean" } }, HELP);
  const [what, where] = positionals;
  if (what === undefined) {
    await desk();
  } else if (what === "build") {
    const folder = resolve(where ?? join(GAME, "dist"));
    await make(folder, false);
    print(`The desk is in ${folder}, as copy.html.`);
  } else if (what === "apply") {
    if (where === undefined) {
      throw new Mistake("Which file? The desk's Export button makes one");
    }
    bringIn(where, values.dry === true);
  } else if (what === "notes") {
    report();
  } else if (what === "find") {
    const missing = await find();
    print(`${readCatalog().pieces.length} pieces. ${missing.length} have no place:`);
    missing.forEach((id) => print(`  ${id}`));
    process.exitCode = missing.length > 0 ? 1 : 0;
  } else {
    throw new Mistake(`There is no ${what} here. Try --help`);
  }
}

try {
  await main();
} catch (error) {
  process.stderr.write(`${reason(error)}\n`);
  process.exitCode = 1;
}
