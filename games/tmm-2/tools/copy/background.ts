import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GAME } from "./catalog.ts";
import type { Entry } from "./entries.ts";
import type { Swap } from "./rules.ts";

export const NOTES = join(GAME, "tools/copy/background");

export interface Link {
  what: string;
  url: string;
}

/** A quote that could stand where another one does, with what the game says about it. */
export interface Alternate extends Swap {
  /** What he was asked, and what it was about. */
  context: ReadonlyArray<string>;
  /** The words around it, as they were said, a speaker to a line. */
  full: ReadonlyArray<string>;
  why: string;
  /** What has to be known about a recording of it. */
  clip?: string;
}

/** One quote in the game, with the words around it. */
export interface Quoted {
  piece: string;
  context: ReadonlyArray<string>;
  full: ReadonlyArray<string>;
  instead: ReadonlyArray<Alternate>;
}

/** What really happened behind some of the copy, for somebody who has not read the sources. */
export interface Background {
  id: string;
  title: string;
  /** The pieces that it is about. An entry stands for everything in it, and a star for anything. */
  pieces: ReadonlyArray<string>;
  text: ReadonlyArray<string>;
  /** What one sentence of the game means, where the rest of the note leaves that open. */
  lines: ReadonlyArray<{ piece: string; text: string }>;
  /** Each quote of his that it is about, and what could stand there instead. */
  quotes: ReadonlyArray<Quoted>;
  /** What the sources do not agree on, or do not bear out. */
  doubts: ReadonlyArray<string>;
  sources: ReadonlyArray<Link>;
}

/** The parts of a note, in the order in which they are written. All but the lines, the quotes and the doubts have to be there. */
const PARTS = [
  "Pieces",
  "What happened",
  "Line by line",
  "In his words",
  "In doubt",
  "Sources",
] as const;
type Part = (typeof PARTS)[number];
const isPart = (name: string): name is Part => PARTS.some((each) => each === name);

/** Lines that belong together are one paragraph, or one item of a list. */
const blocks = (text: string, between: RegExp): ReadonlyArray<string> =>
  text
    .split(between)
    .map((each) => each.replaceAll(/\s+/g, " ").trim())
    .filter(Boolean);
const paragraphs = (text: string): ReadonlyArray<string> => blocks(text, /\n\s*\n/);
const items = (text: string): ReadonlyArray<string> => blocks(text, /^- /m);

/** Its name and what is under it, for each heading of this size. */
const headed = (text: string, mark: string): ReadonlyArray<readonly [name: string, body: string]> =>
  text
    .split(new RegExp(`^${mark} `, "m"))
    .slice(1)
    .map((each) => {
      const [name = "", ...body] = each.split("\n");
      return [name.trim(), body.join("\n")];
    });

/** What is told, and what was said, which has a > before it. */
function toldAndSaid(text: string): Pick<Quoted, "context" | "full"> {
  const all = text.split(/\n\s*\n/).map((each) => each.trim());
  return {
    context: all.filter((each) => each && !each.startsWith(">")).flatMap(paragraphs),
    full: all
      .filter((each) => each.startsWith(">"))
      .flatMap((each) => each.split("\n").map((line) => line.replace(/^>\s?/, "").trim()))
      .filter(Boolean),
  };
}
const isFact = (name: string): name is keyof typeof FACTS => name in FACTS;
const FACTS = {
  Date: "date",
  Where: "platform",
  Source: "source",
  Second: "second_source",
  Cut: "cut",
  Clip: "clip",
} as const;

function alternateIn(id: string, text: string, body: string): Alternate {
  const facts: Partial<Record<(typeof FACTS)[keyof typeof FACTS], string>> = {};
  let why = "";
  const rest = body
    .replaceAll(/^- (\w+): (.+)$/gm, (_, name: string, value: string) => {
      if (!isFact(name)) {
        throw new Error(`${id}: there is no "${name}" for a quote.`);
      }
      facts[FACTS[name]] = value.trim();
      return "";
    })
    .replace(/^Why it fits: ([\s\S]+?)(?:\n\s*\n|$(?![\s\S]))/m, (_, value: string) => {
      why = value.replaceAll(/\s+/g, " ").trim();
      return "\n";
    });
  const { date, source } = facts;
  if (!date || !source || !why) {
    throw new Error(`${id}: this needs a date, a source and why it fits: ${text}`);
  }
  return { ...facts, text, date, source, why, ...toldAndSaid(rest) };
}

/** Reads a note as it is written in its file, and stops at whatever is not in its place. */
export function readNote(id: string, source: string): Background {
  const [head = "", ...rest] = source.split(/^## /m);
  const title = /^# (.+)$/m.exec(head)?.[1];
  const parts = new Map<Part, string>();
  for (const each of rest) {
    const name = each.slice(0, each.indexOf("\n")).trim();
    if (!isPart(name)) {
      throw new Error(`${id}: there is no part called "${name}" in a note.`);
    }
    parts.set(name, each.slice(each.indexOf("\n")));
  }
  const all = (part: Part): string => parts.get(part) ?? "";
  const lines = items(all("Line by line")).map((each) => {
    const [, piece, text] = /^`([^`]+)`: (.+)$/.exec(each) ?? [];
    if (piece === undefined || text === undefined) {
      throw new Error(`${id}: this names no piece: ${each}`);
    }
    return { piece, text };
  });
  const sources = items(all("Sources")).map((each) => {
    const [, what, url] = /^\[(.+)\]\((https?:.+)\)$/.exec(each) ?? [];
    if (what === undefined || url === undefined) {
      throw new Error(`${id}: this is no link: ${each}`);
    }
    return { what, url };
  });
  const quotes = headed(all("In his words"), "###").flatMap(([names, body]): Array<Quoted> => {
    const [own = ""] = body.split(/^#### /m);
    const said = {
      ...toldAndSaid(own),
      instead: headed(body, "####").map(([text, about]) => alternateIn(id, text, about)),
    };
    return names.split(", ").map((name) => ({ piece: name.replaceAll("`", ""), ...said }));
  });
  const note = {
    id,
    title: title ?? "",
    pieces: [
      ...items(all("Pieces")).map((each) => each.replaceAll("`", "")),
      ...quotes.map(({ piece }) => piece),
    ],
    text: paragraphs(all("What happened")),
    lines,
    quotes,
    doubts: all("In doubt")
      .split(/\n\s*\n/)
      .flatMap(items),
    sources,
  };
  if (!note.title || [note.pieces, note.text, note.sources].some((each) => each.length === 0)) {
    throw new Error(`${id}: a note needs a title, its pieces, what happened and its sources.`);
  }
  return note;
}

export const readNotes = (): ReadonlyArray<Background> =>
  globSync("**/*.md", { cwd: NOTES })
    .toSorted()
    .map((file) =>
      readNote(file.replaceAll("\\", "/").slice(0, -3), readFileSync(join(NOTES, file), "utf8")),
    );

const patterns = new Map<string, RegExp>();
/** Whether a name in a note, which may have stars, is this piece or something that this piece is part of. */
export function isAbout(name: string, piece: string): boolean {
  let pattern = patterns.get(name);
  if (!pattern) {
    const parts = name
      .split("*")
      .map((each) => each.replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`));
    pattern = new RegExp(`^${parts.join(".*")}(?:$|[/#])`);
    patterns.set(name, pattern);
  }
  return pattern.test(piece);
}

/** The kinds that tell nothing that happened, and why each has no notes. */
export const NO_HISTORY = new Map([
  ["buffs", "They say what an answer does in the game."],
  ["tips", "They explain the game."],
  ["screens", "They are its buttons, labels and pages."],
  ["changelog", "It is about the game."],
  ["page", "It is what the browser shows before the game."],
]);

/** What has no history in a kind that has. */
const PLAIN: ReadonlyArray<RegExp> = [
  /^code\/economy\/eras\//,
  /^code\/mechanics\/cronies\//,
  /^code\/mechanics\/visitors\/words\/(?:tag|byline|KINDS|notices)$/,
];

export const hasHistory = ({ id, kind }: Pick<Entry, "id" | "kind">): boolean =>
  !NO_HISTORY.has(kind) && !PLAIN.some((each) => each.test(id));

export interface Coverage {
  kind: string;
  entries: number;
  pieces: number;
  lacking: ReadonlyArray<string>;
}

/** What tells of something that happened, by its kind, and which of it nobody has explained yet. */
export function coverageOf(entries: ReadonlyArray<Entry>): ReadonlyArray<Coverage> {
  const mine = entries.filter(({ tellsHistory }) => tellsHistory);
  return [...new Set(mine.map(({ kind }) => kind))].map((kind) => {
    const these = mine.filter((each) => each.kind === kind);
    return {
      kind,
      entries: these.length,
      pieces: these.reduce((sum, { lines }) => sum + lines.length, 0),
      lacking: these.flatMap(({ id, lines }) =>
        lines.some(({ background }) => background.length === 0) ? [id] : [],
      ),
    };
  });
}
