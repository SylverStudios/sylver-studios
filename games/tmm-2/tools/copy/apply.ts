import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { safeParse } from "valibot";
import { GAME, readCatalog } from "./catalog.ts";
import { rewritten, written } from "./reader.ts";
import type { Found } from "./reader.ts";
import { EXPORTED, tidy, wrongWith } from "./rules.ts";
import type { Exported } from "./rules.ts";
import { Mistake } from "../command.ts";

export interface Applied {
  /** The names of what was written, and of what said so already. */
  changed: ReadonlyArray<string>;
  already: ReadonlyArray<string>;
  /** What was left alone, and why. */
  refused: ReadonlyArray<{ id: string; why: string }>;
  notes: ReadonlyArray<{ id: string; status: string; note: string }>;
  files: ReadonlyArray<string>;
}

export function readExport(raw: string): Exported {
  const { success, output } = safeParse(EXPORTED, JSON.parse(raw));
  if (!success) {
    throw new Mistake("This is not a file that the copy desk has written");
  }
  return output;
}

/** Writes what came back from the desk into the game's files. Whatever has changed there since stays as it is. */
export function apply({ pieces }: Exported, { folder = GAME, dry = false } = {}): Applied {
  const known = new Map(readCatalog(folder).pieces.map((each) => [each.id, each]));
  const [changed, already]: [Array<string>, Array<string>] = [[], []];
  /** What each is to say. */
  const now = new Map<string, string>();
  const refused: Array<{ id: string; why: string }> = [];
  const byFile = new Map<string, Array<Found>>();
  for (const [id, { was, text: typed }] of Object.entries(pieces)) {
    const piece = known.get(id);
    const text = typed === undefined ? undefined : tidy({ text: was }, typed);
    if (text === undefined || text === was) {
      continue;
    }
    if (piece?.text === text) {
      already.push(id);
      continue;
    }
    const [wrong] = piece ? wrongWith(piece, text) : [];
    const why = !piece
      ? "There is nothing by this name in the game anymore."
      : piece.text !== was
        ? `It has changed since. It was ${JSON.stringify(was)}, and is ${JSON.stringify(piece.text)} now.`
        : wrong;
    if (why !== undefined || !piece) {
      refused.push({ id, why: why ?? "" });
      continue;
    }
    changed.push(id);
    now.set(id, text);
    byFile.set(piece.file, [...(byFile.get(piece.file) ?? []), piece]);
  }
  if (!dry) {
    const before = new Map<string, string>();
    for (const [file, mine] of byFile) {
      const source = readFileSync(join(folder, file), "utf8");
      before.set(file, source);
      const mended = rewritten(source, mine, (piece, part) =>
        written(piece, now.get(piece.id) ?? piece.text, part),
      );
      writeFileSync(join(folder, file), mended);
    }
    // Reads it all again, so that nothing is ever left half right.
    const after = new Map(readCatalog(folder).pieces.map((each) => [each.id, each.text]));
    const lost = [...known.values()].filter(
      ({ id, text }) => after.get(id) !== (now.get(id) ?? text),
    );
    if (lost[0]) {
      before.forEach((source, file) => writeFileSync(join(folder, file), source));
      throw new Mistake(
        `Nothing was written, because ${lost[0].id} would not have come out as it was typed`,
      );
    }
  }
  return {
    changed,
    already,
    refused,
    notes: Object.entries(pieces).flatMap(([id, { status, note }]) =>
      note || status === "flagged" ? [{ id, status: status ?? "", note: note ?? "" }] : [],
    ),
    files: [...byFile.keys()],
  };
}
