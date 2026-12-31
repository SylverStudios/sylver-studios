import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { safeParse } from "valibot";
import { GAME, readCatalog } from "./catalog.ts";
import { recordAround, rewritten, written } from "./reader.ts";
import type { Found } from "./reader.ts";
import { EXPORTED, tidy, wrongWith } from "./rules.ts";
import type { Exported, Swap } from "./rules.ts";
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

const GONE = "There is nothing by this name in the game anymore.";
const movedOn = (was: string, now: string): string =>
  `It has changed since. It was ${JSON.stringify(was)}, and is ${JSON.stringify(now)} now.`;

/** What each file calls a quote, its day and where it is from. A curtain has the day in its credit. */
const WORDS = ["text", "quote"];
const DAYS = ["date", "said", "where"];
const LINKS = ["source_url", "source", "url"];

/** A day as a reader has it, or as much of it as is known. */
function inWords(date: string): string {
  const [year = 0, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    ...(month && { month: "long" }),
    ...(day && { day: "numeric" }),
  });
}

const dayIn = (name: string, { platform, date }: Pick<Swap, "platform" | "date">): string =>
  name === "where" ? [platform, inWords(date)].filter(Boolean).join(", ") : date;

/** Puts another quote in place of one, with its day, its source and its credit. */
function swap(source: string, piece: Found, { text, date, ...rest }: Swap) {
  return recordAround(piece.file, source, piece, (keys) => {
    const [words, day, link] = [WORDS, DAYS, LINKS].map((names) =>
      names.find((name) => keys.has(name)),
    );
    if (words === undefined || day === undefined || link === undefined) {
      return {};
    }
    const { source: url, second_source, platform, cut } = rest;
    return {
      [words]: text,
      [day]: dayIn(day, { platform, date }),
      [link]: url,
      second_source,
      // The ticker keeps more about each.
      ...(keys.has("ticker") && {
        platform,
        excerpt: cut === undefined ? undefined : true,
        cut,
        note: undefined,
        date_note: undefined,
        verified_against: "the page at its source",
        length: text.length,
        long: text.length > LONG,
      }),
    };
  });
}
const LONG = 140;

/** Why another quote cannot go here, if it cannot. */
const cannotSwap = ({ id, lock }: Found): string | undefined =>
  id.startsWith("voice/")
    ? "This is a recording. Another quote needs a recording of its own."
    : id.startsWith("posts/")
      ? "A post has its own name, likes and reposts, so it has to be put in by hand."
      : lock === undefined
        ? "This is no quote."
        : undefined;

/** Writes what came back from the desk into the game's files. Whatever has changed there since stays as it is. */
export function apply({ pieces }: Exported, { folder = GAME, dry = false } = {}): Applied {
  const known = new Map(readCatalog(folder).pieces.map((each) => [each.id, each]));
  const [changed, already]: [Array<string>, Array<string>] = [[], []];
  /** What each is to say. */
  const now = new Map<string, string>();
  const refused: Array<{ id: string; why: string }> = [];
  const byFile = new Map<string, Array<Found>>();
  const picks = new Map<string, Swap>();
  for (const [id, { was, text: typed, pick }] of Object.entries(pieces)) {
    const piece = known.get(id);
    if (pick) {
      if (piece?.text === pick.text) {
        already.push(id);
        continue;
      }
      const why = !piece ? GONE : piece.text !== was ? movedOn(was, piece.text) : cannotSwap(piece);
      if (why !== undefined || !piece) {
        refused.push({ id, why: why ?? "" });
        continue;
      }
      changed.push(id);
      picks.set(id, pick);
      byFile.set(piece.file, byFile.get(piece.file) ?? []);
      continue;
    }
    const text = typed === undefined ? undefined : tidy({ text: was }, typed);
    if (text === undefined || text === was) {
      continue;
    }
    if (piece?.text === text) {
      already.push(id);
      continue;
    }
    const [wrong] = piece ? wrongWith(piece, text) : [];
    const why = !piece ? GONE : piece.text !== was ? movedOn(was, piece.text) : wrong;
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
    /** The days that go with the quotes he picked. */
    const days = new Map<string, string>();
    for (const [id, pick] of picks) {
      const piece = readCatalog(folder).pieces.find((each) => each.id === id);
      const source = piece && readFileSync(join(folder, piece.file), "utf8");
      const record = source && swap(source, piece, pick);
      if (record) {
        writeFileSync(
          join(folder, piece.file),
          source.slice(0, record.start) + record.text + source.slice(record.end),
        );
      }
      now.set(id, pick.text);
      DAYS.forEach((day) => days.set(id.replace(/[^/]+$/, day), dayIn(day, pick)));
    }
    // Reads it all again, so that nothing is ever left half right.
    const after = new Map(readCatalog(folder).pieces.map((each) => [each.id, each.text]));
    const lost = [...known.values()].filter(
      ({ id, text }) => after.get(id) !== (now.get(id) ?? days.get(id) ?? text),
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
