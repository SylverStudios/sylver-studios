import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { array, boolean, looseObject, object, optional, parse as checked, string } from "valibot";
import type { InferOutput } from "valibot";
import states from "../../src/map/states.json" with { type: "json" };
import { DATA, LOCKS, NO_WORDS, PERSON } from "./fields.ts";
import type { Rule, Source } from "./fields.ts";
import { readCode } from "./read-code.ts";
import {
  fromHtml,
  isText,
  lineAt,
  nameIn,
  nodeAt,
  parse,
  parseJson,
  plain,
  readTemplate,
  under,
  wordOf,
} from "./reader.ts";
import type { Found, Node, Piece } from "./reader.ts";

export const GAME = fileURLToPath(new URL("../..", import.meta.url));

/** Everything there is to read in the game, and whatever is wrong with how it was found. */
export interface Catalog {
  pieces: ReadonlyArray<Found>;
  /** Strings in the data that nobody has said anything about: is this copy, or not? */
  unknown: ReadonlyArray<string>;
}

type Read = (file: string) => string;

/** A path with a star for each thing that is one of many: "answers/0/says" is "answers/*\/says". */
function ruleFor(fields: Source["fields"], path: ReadonlyArray<string>): Rule | undefined {
  return Object.entries(fields).find(([field]) => {
    const parts = field.split("/");
    return (
      parts.length === path.length && parts.every((part, i) => part === "*" || part === path[i])
    );
  })?.[1];
}

interface Told {
  found: Array<Found>;
  unknown: Array<string>;
}

/** Everything in one record: a thing, a card, a person. `path` is where in it this is. */
function readRecord(
  node: Node,
  about: { id: string; fields: Source["fields"]; file: string; source: string; json: boolean },
  told: Told,
  path: ReadonlyArray<string> = [],
  parent: Node | null = null,
): void {
  const it = plain(node);
  const { id, fields, file, source, json } = about;
  if (isText(it)) {
    const rule = ruleFor(fields, path);
    if (rule === undefined) {
      told.unknown.push(`${file}: ${path.join("/")} (${wordOf(it)})`);
    } else if (rule !== "not") {
      const { start, end } = it;
      const template = it.type === "TemplateLiteral" ? readTemplate(it, source) : null;
      told.found.push({
        id: [id, ...path].join("/"),
        text: template?.text ?? wordOf(it) ?? "",
        file,
        // The bracket that JSON is read in is on the first line, so it changes nothing here.
        line: lineAt(source, start),
        ...(rule !== "copy" && { lock: LOCKS[rule] }),
        start,
        end,
        form: json ? "json" : template ? "template" : "string",
        hold: parent?.type === "ArrayExpression" ? "element" : "getter",
        holes: template?.holes ?? [],
      });
    }
  } else if (it.type === "ObjectExpression") {
    for (const [, property] of under(it)) {
      const name = wordOf(nodeAt(property, "key"));
      const value = nodeAt(property, "value");
      if (name !== null && value) {
        readRecord(value, about, told, [...path, name], property);
      }
    }
  } else if (it.type === "ArrayExpression") {
    [...under(it)].forEach(([, each], i) =>
      readRecord(each, about, told, [...path, path.length === 0 ? "" : String(i)], it),
    );
  }
}

/** A file with a list of records. */
function readData({ name, file, fields }: Source, read: Read, told: Told): void {
  const source = read(file);
  const [, statement] = [...under(parseJson(file, source))][0]!;
  const list = plain(nodeAt(statement, "expression")!);
  const before = told.found.length;
  [...under(list)].forEach(([, each], i) =>
    readRecord(each, { id: `${name}/${nameIn(list, i)}`, fields, file, source, json: true }, told),
  );
  // It was read with a bracket in front of it.
  for (let i = before; i < told.found.length; i++) {
    const { start, end, ...rest } = told.found[i]!;
    told.found[i] = { ...rest, start: start - 1, end: end - 1 };
  }
}

/** The lists at the top of a file in the code, by their names. */
function listsIn(root: Node): ReadonlyArray<readonly [name: string, list: Node]> {
  return [...under(root)].flatMap(([, statement]) => {
    const declared = nodeAt(statement, "declaration") ?? statement;
    return [...under(declared)].flatMap(([, each]) => {
      const init = each.type === "VariableDeclarator" ? nodeAt(each, "init") : null;
      const list = init && plain(init);
      return list?.type === "ArrayExpression"
        ? [[wordOf(nodeAt(each, "id")) ?? "", list] as const]
        : [];
    });
  });
}

/** His cronies, each with what they did, which may be in a list of its own above them. */
function readRoster(file: string, read: Read, told: Told): void {
  const source = read(file);
  const lists = new Map(listsIn(parse(file, source)));
  const [people] = [...lists].filter(([, list]) =>
    [...under(list)].some(([, each]) =>
      [...under(plain(each))].some(([, one]) => wordOf(nodeAt(one, "key")) === "hotkey"),
    ),
  );
  const [, list] = people!;
  [...under(list)].forEach(([, each], i) => {
    const about = { id: `cronies/${nameIn(list, i)}`, fields: PERSON, file, source, json: false };
    readRecord(each, about, told);
    for (const [, property] of under(plain(each))) {
      const elsewhere = lists.get(wordOf(nodeAt(property, "value")) ?? "");
      if (wordOf(nodeAt(property, "key")) === "deeds" && elsewhere) {
        readRecord(elsewhere, about, told, ["deeds"]);
      }
    }
  });
}

/** It is in a script, so the quotation marks go with it. */
const quoted = (it: Found): Found => ({
  ...it,
  start: it.start - 1,
  end: it.end + 1,
  form: "json",
});

/** What the page around the game says: its name, and what comes before the game does. */
function readPage(read: Read): ReadonlyArray<Found> {
  const file = "index.html";
  const source = read(file);
  const at = (id: string, pattern: RegExp): Found => {
    const match = pattern.exec(source);
    const text = match?.[1];
    if (!match || text === undefined) {
      throw new Error(`${file} has no ${id} where it used to be.`);
    }
    const start = match.index + match[0].indexOf(text);
    const spot = {
      start,
      end: start + text.length,
      form: "html",
      hold: "value",
      holes: [],
    } as const;
    return { id: `page/${id}`, text: fromHtml(text), file, line: lineAt(source, start), ...spot };
  };
  return [
    at("title", /<title>([^<]+)</),
    at("description", /name="description"\s+content="([^"]+)"/),
    at("shared", /property="og:description"\s+content="([^"]+)"/),
    at("loading", /<p>([^<]+)<\/p>/),
    quoted(at("broken", /textContent =\s+"([^"]+)"/)),
  ];
}

/** Names that would be the same get a number, in the order in which they are in the file. */
function numbered(pieces: ReadonlyArray<Found>): ReadonlyArray<Found> {
  const count = new Map<string, number>();
  for (const { id } of pieces) {
    count.set(id, (count.get(id) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return pieces.map((piece) => {
    const { id } = piece;
    if (count.get(id) === 1) {
      return piece;
    }
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return { ...piece, id: `${id}#${n}` };
  });
}

const VOICE = object({
  clips: array(looseObject({ file: string(), transcript: string() })),
});
/** Every recording that a list of them has. */
export const clipsIn = (source: string): InferOutput<typeof VOICE>["clips"] =>
  checked(VOICE, JSON.parse(source)).clips;

const BANK = array(object({ id: string(), ticker: optional(boolean()) }));
/** The quotes that the ticker runs. The rest of the bank is there for whoever writes the next ones. */
function ran(read: Read): ReadonlySet<string> {
  const bank = checked(BANK, JSON.parse(read("public/content/news-bank.json")));
  return new Set(bank.flatMap(({ id, ticker }) => (ticker ? [`ticker/${id}/text`] : [])));
}

/** What he says aloud, out of the lists of where every recording is from. */
function readVoice(folder: string, read: Read): ReadonlyArray<Found> {
  const files = globSync("public/audio/voice/*.json", { cwd: folder }).toSorted();
  const all = files.flatMap((file) => {
    const source = read(file);
    return clipsIn(source).map(({ file: clip, transcript }): Found => {
      const words = JSON.stringify(transcript);
      const start = source.indexOf(words, source.indexOf(JSON.stringify(clip)));
      const spot = {
        start,
        end: start + words.length,
        form: "json",
        hold: "value",
        holes: [],
      } as const;
      return {
        id: `voice/${clip.replace(/\.mp3$/, "")}`,
        text: transcript,
        file,
        line: lineAt(source, start),
        lock: LOCKS.quote,
        ...spot,
      };
    });
  });
  return [...new Map(all.map((each) => [each.id, each])).values()];
}

const STATES = new Set(states);

/** Reads all of the game's copy out of its files. */
export function readCatalog(folder = GAME): Catalog {
  const read: Read = (file) => readFileSync(join(folder, file), "utf8");
  const told: Told = { found: [], unknown: [] };
  DATA.forEach((source) => readData(source, read, told));
  const runs = ran(read);
  told.found = told.found.filter(({ id }) => !id.startsWith("ticker/") || runs.has(id));
  told.found.push(...readVoice(folder, read));
  const code = globSync("src/**/*.ts", { cwd: folder })
    .filter((file) => !/\.(test|d)\.ts$/.test(file))
    .toSorted();
  for (const file of code) {
    if (file.includes("economy/roster/")) {
      readRoster(file, read, told);
    } else {
      told.found.push(...readCode(file, read(file)).filter(({ text }) => !STATES.has(text)));
    }
  }
  told.found.push(...readPage(read));
  const strange = globSync("src/**/*.json", { cwd: folder }).filter(
    (file) => !(file in NO_WORDS) && !DATA.some((each) => each.file === file),
  );
  return {
    pieces: numbered(told.found),
    unknown: [...told.unknown, ...strange.map((file) => `${file}: the whole file`)],
  };
}

/** What the desk has to know about each. */
export const pieceOf = ({ id, text, file, line, lock }: Found): Piece => ({
  id,
  text,
  file,
  line,
  ...(lock !== undefined && { lock }),
});
