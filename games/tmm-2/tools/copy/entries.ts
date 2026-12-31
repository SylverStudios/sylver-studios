import { readFileSync } from "node:fs";
import { join } from "node:path";
import { person, PEOPLE } from "../../src/economy/cronies.ts";
import { ERAS } from "../../src/economy/eras.ts";
import { hasHistory, isAbout } from "./background.ts";
import type { Background } from "./background.ts";
import { clipsIn } from "./catalog.ts";
import { DATA } from "./fields.ts";
import { placesOf, unseen } from "./places.ts";
import earlier from "./earlier.json" with { type: "json" };
import type { Place } from "./places.ts";
import type { Piece } from "./reader.ts";

/** One thing in the game with everything that it says: a building, a card, somebody, a corner of the code. */
export interface Entry {
  id: string;
  kind: string;
  title: string;
  /** The names of the eras that it is in. Empty where it is in all of them. */
  eras: ReadonlyArray<string>;
  /** When it comes up, and what is before and after it. */
  when: string;
  sources: ReadonlyArray<{ what: string; url: string }>;
  /** Whether it tells of something that really happened. */
  tellsHistory: boolean;
  lines: ReadonlyArray<Line>;
}

export interface Line extends Piece {
  /** What it is in the entry: "answer 2, outcome 1: result". */
  part: string;
  places: ReadonlyArray<Place>;
  /** Why nobody ever sees it. */
  unseen?: string;
  /** What it said before the copy was rewritten from the sources, if that was something else. */
  earlier?: string;
  /** The notes about what is behind it, by their names. */
  background: ReadonlyArray<string>;
}

/** What each rewritten piece said before, by its name. `earlier.json` is written once, when a rewrite lands. */
const EARLIER: Readonly<Record<string, string>> = earlier;

/** What each kind is called on the desk. */
export interface Kinds {
  readonly [kind: string]: string;
}

/** The kinds of things to read, what he is most concerned with first. */
export const KINDS: Kinds = {
  eras: "Eras and curtain",
  things: "Buildings and deals",
  cards: "Decisions",
  cases: "Cases and moments",
  cronies: "Cronies",
  visitors: "Who crosses the screen",
  tributes: "Gifts",
  fights: "Fights with states",
  judges: "Judges",
  achievements: "Achievements",
  facts: "Statistics: facts",
  upgrades: "Golden upgrades",
  buffs: "What lasts a while",
  tips: "Tooltips and hints",
  screens: "Buttons, labels, pages",
  changelog: "What's New",
  page: "Before the game",
  posts: "Posts (locked)",
  ticker: "News ticker (locked)",
  voice: "His voice (locked)",
};

type Json =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Json>
  | { readonly [name: string]: Json };
type Row = { readonly [name: string]: Json };

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");
const eraName = (id: string): string => ERAS.find((each) => each.id === id)?.name ?? id;

/** Every link in a record, with whatever beside it says who and when. */
function sourcesOf(
  value: unknown,
  path: ReadonlyArray<string> = [],
  beside: Row = {},
): Array<{ what: string; url: string }> {
  if (typeof value === "string") {
    if (!/^https?:/.test(value)) {
      return [];
    }
    const by = [
      "outlet",
      "speaker",
      "event",
      "platform",
      "date",
      "said",
      "happened",
      "recordedDate",
      "posted",
    ].flatMap((field) => textOf(beside[field]) || []);
    const about = path
      .filter((step) => !/^(\d+|sources?|second_source|source_url|url|sourceUrl)$/.test(step))
      .join(" ");
    return [{ what: [about, ...by].filter(Boolean).join(", "), url: value }];
  }
  if (Array.isArray(value)) {
    return value.flatMap((each, i) => sourcesOf(each, [...path, String(i)], beside));
  }
  return typeof value === "object" && value !== null
    ? Object.entries(value).flatMap(([name, each]) =>
        sourcesOf(each, [...path, name], { ...value }),
      )
    : [];
}

const spaced = (name: string): string =>
  name
    .replaceAll(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll(/[-_]/g, " ")
    .toLowerCase();

/** "answers/1/outcomes/0/result" as "answer 2, outcome 1: result". */
function partOf(path: ReadonlyArray<string>): string {
  const counted: Array<string> = [];
  const rest: Array<string> = [];
  path.forEach((step, i) => {
    if (/^\d+$/.test(step)) {
      const what = rest.pop() ?? "line";
      counted.push(`${what.replace(/s$/, "")} ${Number(step) + 1}`);
    } else {
      rest.push(spaced(step) || String(i));
    }
  });
  return [counted.join(", "), rest.join(", ")].filter(Boolean).join(": ");
}

/** What a corner of the code is about, by the beginning of its name. */
const CODE: ReadonlyArray<readonly [begins: string, kind: string]> = [
  ["content/story", "eras"],
  ["economy/eras", "eras"],
  ["content/news", "ticker"],
  ["content/tips", "tips"],
  ["loading", "page"],
  ["mechanics/works/words", "tips"],
  ["mechanics/visitors", "visitors"],
  ["mechanics/posting/words", "tips"],
  ["mechanics/cronies", "cronies"],
];
const kindOfCode = (id: string): string =>
  CODE.find(([begins]) => id.startsWith(`code/${begins}`))?.[1] ??
  (/tip|hint/i.test(id) ? "tips" : "screens");

/** With a period, unless it ends in one already. */
const ended = (name: string): string => (name.endsWith(".") ? name : `${name}.`);
const cardAt = (place: ReadonlyArray<Row>, i: number): string => textOf(place[i]?.["name"]);

/** When something in the data comes up. */
function whenOf(
  kind: string,
  row: Row,
  rows: Readonly<Record<string, ReadonlyArray<Row>>>,
): Pick<Entry, "eras" | "when"> {
  const things = rows["things"] ?? [];
  const thing = things.find(({ id }) => id === (row["thing"] ?? row["id"]));
  const era = textOf(row["era"]) || textOf(thing?.["era"]);
  const eras = era ? [era] : [];
  const about = textOf(thing?.["name"]);
  switch (kind) {
    case "things": {
      const all = things.filter((each) => each["era"] === era);
      // They cost more and more in the order of the file, and each tab of the shop has its own.
      const mine = all.filter((each) => each["group"] === row["group"]);
      const i = mine.indexOf(row);
      const [before, after] = [cardAt(mine, i - 1), cardAt(mine, i + 1)];
      // An era with only one list has no tabs.
      const where =
        mine.length < all.length ? `under ${textOf(row["group"]).toUpperCase()}` : "for sale";
      return {
        eras,
        when: [
          `Number ${i + 1} of the ${mine.length} things ${where} in ${eraName(era)}, from the cheapest.`,
          before && `Before it: ${ended(before)}`,
          after && `After it: ${ended(after)}`,
          row["kind"] === "finale" &&
            "It is hidden until he has everything else, and ends the era.",
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    case "upgrades":
      return {
        eras,
        when: `Takes over the row of ${about} in the shop once he has put enough money into it.`,
      };
    case "cards":
      return { eras, when: `Dealt soon after he buys ${about}. ${about} has a story of its own.` };
    case "cases":
      return { eras, when: `Dealt in ${eraName(era)}, whatever he owns.` };
    case "tributes":
      return {
        eras: ["second-term"],
        when: "Carried across the room in his second term. He takes it, or it goes by.",
      };
    case "fights":
      return {
        eras: ["second-term"],
        when: `When he presses the map to pick a fight with ${textOf(row["state"])}.`,
      };
    case "judges":
      return {
        eras: ["second-term"],
        when: `A while after he buys ${about}, until the block runs out.`,
      };
    case "visitors": {
      const all = Array.isArray(row["eras"]) ? row["eras"].map(textOf) : [];
      return {
        eras: all,
        when: `Crosses the screen now and then in ${all.map(eraName).join(", ")}. Pressing it makes something of it.`,
      };
    }
    case "achievements":
      return { eras, when: `Earned like this: ${textOf(row["hint"])}` };
    case "facts":
      return { eras, when: "In the statistics, under the number that it is about." };
    case "posts":
      return { eras, when: `One of the posts that he may send in ${eraName(era)}.` };
    case "ticker":
      return { eras, when: `Runs along the bottom in ${eraName(era)}.` };
    case "buffs":
      return {
        eras: [],
        when: "While what an answer has left behind is running. It is a small picture with a clock.",
      };
    case "changelog":
      return { eras: [], when: `In What's New, under version ${textOf(row["version"])}.` };
    default:
      return { eras: [], when: "" };
  }
}

const KEYS = ["id", "thing", "state", "posted", "version"];

/** Puts everything there is to read together by what it is about. */
export function entriesOf(
  pieces: ReadonlyArray<Piece>,
  folder: string,
  notes: ReadonlyArray<Background>,
): ReadonlyArray<Entry> {
  const rows: Record<string, ReadonlyArray<Row>> = {};
  for (const { name, file } of DATA) {
    const found: unknown = JSON.parse(readFileSync(join(folder, file), "utf8"));
    rows[name] = Array.isArray(found) ? found.filter(isRow) : [];
  }
  const groups = new Map<string, Array<Piece>>();
  for (const piece of pieces) {
    const [kind = "", ...rest] = (piece.id.split("#")[0] ?? "").split("/");
    const code = /^src\/(.*)\.ts$/.exec(piece.file)?.[1] ?? "";
    const inside = rest.slice(code.split("/").length);
    const id =
      kind === "code"
        ? ["code", code, ...inside.slice(0, Math.min(2, Math.max(1, inside.length - 1)))].join("/")
        : kind === "page"
          ? "page"
          : `${kind}/${rest[0]}`;
    groups.set(id, [...(groups.get(id) ?? []), piece]);
  }
  const all = [...groups].map(([id, mine]): Omit<Entry, "tellsHistory"> => {
    const [kind = "", which = ""] = id.split("/");
    const lines = mine.map((piece): Line => {
      const why = unseen(piece.id);
      const path = piece.id.startsWith(`${id}/`)
        ? piece.id.slice(id.length + 1)
        : piece.id.slice(id.length);
      const number = /#(\d+)$/.exec(path)?.[1];
      const part = partOf(path.replace(/#\d+$/, "").split("/").filter(Boolean));
      return {
        ...piece,
        part: [part, number].filter(Boolean).join(" ") || "text",
        places: placesOf(piece.id),
        background: notes.flatMap((note) =>
          note.pieces.some((name) => isAbout(name, piece.id)) ? [note.id] : [],
        ),
        ...(why !== undefined && { unseen: why }),
        ...(EARLIER[piece.id] !== undefined &&
          EARLIER[piece.id] !== piece.text && { earlier: EARLIER[piece.id] }),
      };
    });
    if (kind === "code") {
      const names = id.split("/").slice(-2).map(spaced).join(": ");
      const [era] =
        kindOfCode(id) === "eras" ? ERAS.filter((each) => id.includes(`/${each.id}`)) : [];
      const title = era
        ? `The curtain before ${era.name}`
        : id.endsWith("/ERAS")
          ? "What the eras are called"
          : id.endsWith("/OPENING")
            ? "The curtain of a new game"
            : names;
      return {
        id,
        kind: kindOfCode(id),
        title: title.charAt(0).toUpperCase() + title.slice(1),
        eras: era ? [era.id] : [],
        when: `Made up in ${mine[0]?.file}, line ${mine[0]?.line}. Words between braces are filled in by the game.`,
        sources: [],
        lines,
      };
    }
    if (kind === "cronies") {
      const def = person(which);
      const i = PEOPLE.indexOf(def);
      const thing = def.comes?.[def.opens];
      const by = rows["things"]?.find((each) => each["id"] === thing)?.["name"];
      return {
        id,
        kind,
        title: def.name,
        eras: [def.opens],
        when: `Can be hired from ${eraName(def.opens)} on${by ? `, once he has bought ${textOf(by)}` : ""}. Before: ${PEOPLE[i - 1]?.name ?? "nobody"}. After: ${PEOPLE[i + 1]?.name ?? "nobody"}.`,
        sources: sourcesOf(def),
        lines,
      };
    }
    if (kind === "voice") {
      const clip = clipsIn(readFileSync(join(folder, mine[0]!.file), "utf8")).find(
        (each) => each.file === `${which}.mp3`,
      );
      return {
        id,
        kind,
        title: mine[0]?.text ?? which,
        eras: [],
        when: "He says it aloud, with the words in a bubble.",
        sources: sourcesOf(clip),
        lines,
      };
    }
    const row = rows[kind]?.find((each) => KEYS.some((key) => String(each[key]) === which));
    if (!row) {
      return {
        id,
        kind,
        title: "The page around the game",
        eras: [],
        when: "Before the game has loaded, or if it cannot run.",
        sources: [],
        lines,
      };
    }
    const thing = rows["things"]?.find((each) => each["id"] === row["thing"]);
    const title =
      [row["name"], kind === "cards" && thing?.["name"], row["heading"], row["text"], which]
        .map(textOf)
        .find(Boolean) ?? which;
    return {
      id,
      kind,
      title: kind === "changelog" ? `Version ${which}` : title,
      ...whenOf(kind, row, rows),
      sources: sourcesOf(row),
      lines,
    };
  });
  return all.map((entry) => ({ ...entry, tellsHistory: hasHistory(entry) }));
}
