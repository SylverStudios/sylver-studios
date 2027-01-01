import type { PersonDef, Quote } from "../../economy/cronies.ts";
import { exitOf, partingOf, PEOPLE } from "../../economy/cronies.ts";
import { hiredLine } from "../../economy/economy.ts";
import { eraNamed } from "../../economy/eras.ts";
import { dated, shortMoney } from "../../economy/format.ts";
import { PRONOUNS } from "../../content/tips.ts";
import { ACHIEVEMENTS } from "../achievements/list.ts";
import { cite } from "../statistics/rows.ts";
import { postCalled } from "../posting/model.ts";
import { appOf, counted, day, stamp } from "../posting/words.ts";
import { VISITORS } from "../visitors/visitors.ts";
import { byline, dateline } from "../visitors/words.ts";
import { dilemmaOf, subjectOf, withYears } from "../works/dilemmas.ts";
import { isThing, thingOf } from "../works/things.ts";
import { inShop, upClose } from "../works/pictures.ts";
import { upgradeFor } from "../works/upgrades.ts";
import { fightWith, isTribute, judgeOf, tributeOf } from "../second-term/facts.ts";
import { aboutOf } from "../works/words.ts";

const REALLY = "WHAT REALLY HAPPENED";

/** What hangs in the frame. `small` takes its place where there is little room. */
export interface Picture {
  texture: string;
  small?: string;
  frame?: number;
  scale?: number;
}

interface Part {
  /** A small heading of its own. */
  head?: string;
  text: string;
  /** Who says so, and when. */
  by?: string;
}

/** The whole story of one thing that happened. */
export interface Reading {
  /** Along the top: where or who it is about. */
  kicker: string;
  title: string;
  picture?: Picture;
  /** A joke of ours, in capitals. */
  note?: string;
  parts: ReadonlyArray<Part>;
  /** Where it can be looked up. */
  sources: ReadonlyArray<string>;
}

/** Something that happened. The name says all there is to know: "thing/mar-a-lago". `paid` is what it brought him, or for a decision what it cost him if that left him in the red. */
export type Item = { id: string; paid: number };

export const pictureOf = (art: string): Picture => ({
  texture: upClose(art),
  small: inShop(art).icon,
});

const citedBy = ({
  source,
  second_source: second,
}: {
  source: string;
  second_source?: string | undefined;
}): ReadonlyArray<string> => (second === undefined ? [source] : [source, second]);

const said = ({ text, date }: Quote): Part => ({
  text: `“${text}”`,
  by: `DONALD TRUMP, ${dated(date).toUpperCase()}`,
});

/** The chapters of the book, and what goes into each. Anything else is only ever a moment. */
const KINDS = {
  bought: ["thing", "golden"],
  decided: ["decision"],
  cronies: ["hired", "stiffed", "fired", "flipped", "left", "goodbye"],
  news: ["clipping", "tribute", "fight", "ruled"],
  posted: ["post"],
} as const;
export type Chapter = keyof typeof KINDS;
export const CHAPTERS: ReadonlyArray<Chapter> = ["bought", "decided", "cronies", "posted", "news"];

export const chapterOf = (id: string): Chapter | undefined =>
  CHAPTERS.find((each) => KINDS[each].some((kind) => id.startsWith(`${kind}/`)));

/** Which line of RECEIPTS something is on. All there is about one person is on one, and so is a thing with its golden upgrade. */
export const entryOf = (id: string): string =>
  chapterOf(id) === "cronies" ? `crony/${id.split("/")[1]}` : id.replace(/^golden\//, "thing/");

/** How it is told when somebody goes by themselves, in an era in which they did not. */
function lost(def: PersonDef, paid: number): readonly [title: string, note: string] {
  const first = def.first.toUpperCase();
  switch (exitOf(def)) {
    case "fall":
      return [`${first} TOOK THE FALL`, "EVERYBODY ELSE IS LOYAL AGAIN."];
    case "stiffed":
      return [`${first} GAVE UP`, "THE CHECK NEVER CAME."];
    default:
      return [
        `${first} FLIPPED!`,
        `TOO SLOW! IT ALL CAME OUT${paid > 0 ? ", AND IT COST YOU" : ""}.`,
      ];
  }
}

function aboutPerson(
  what: string,
  id: string,
  now: string | undefined,
  paid: number,
): Reading | null {
  const def = PEOPLE.find((each) => each.id === id);
  if (!def) {
    return null;
  }
  const { name, quote, later, welcome, ended, left } = def;
  const about = (
    kicker: string,
    title: string,
    note: string,
    ...quotes: ReadonlyArray<Quote | undefined>
  ): Reading => {
    const first = quotes.find((each) => each !== undefined);
    return {
      kicker: kicker.toUpperCase(),
      title,
      picture: { texture: `person-${id}`, frame: 0 },
      note,
      parts: first ? [said(first)] : [],
      sources: [...(first ? citedBy(first) : []), ...(left ? left.sources : ended.sources)],
    };
  };
  const truth: Part = {
    head: REALLY,
    text: ended.text,
    by: dated(ended.date).toUpperCase(),
  };
  const really: Part | undefined = left && {
    head: `HOW ${PRONOUNS[def.they].They.toUpperCase()} REALLY LEFT`,
    text: left.text,
    by: dated(left.date).toUpperCase(),
  };
  switch (what) {
    case "hired": {
      const { parts, ...hired } = about(`${name}, hired`, ...hiredLine(def), welcome);
      return { ...hired, parts: [...parts, really ?? truth] };
    }
    case "stiffed":
    case "fired": {
      const { fired = "", promotion } = partingOf(def, eraNamed(now) ?? def.opens);
      const title = promotion ?? (exitOf(def) === "stiffed" ? "STIFFED!" : "YOU'RE FIRED!");
      const { parts, ...words } = about(name, title, fired, quote, later);
      return { ...words, parts: [...parts, really ?? truth] };
    }
    case "flipped":
    case "left": {
      return left?.era === now && left && really
        ? { ...about(name, ...left.news), parts: [really] }
        : {
            ...about(name, ...lost(def, paid)),
            parts: [really ?? truth],
          };
    }
    case "goodbye": {
      const last = about(name, `GOODBYE, ${def.first.toUpperCase()}`, "", quote);
      return {
        ...last,
        note: paid > 0 ? `PAID YOU ${shortMoney(paid).toUpperCase()}` : "",
        parts: [...last.parts, truth],
      };
    }
    default:
      return null;
  }
}

/** Finds what a name stands for. Null for something that is not in the game anymore. `whole` is for its page in RECEIPTS, which has room for the rest of the story. */
export function readingOf({ id, paid }: Item, whole = false): Reading | null {
  const [kind = "", which = "", ...rest] = id.split("/");
  const [first = 0, second = 0] = rest.map(Number);
  switch (kind) {
    case "thing":
    case "golden": {
      const golden = kind === "golden" ? upgradeFor(which) : undefined;
      if (!isThing(which) || (kind === "golden" && !golden)) {
        return null;
      }
      const thing = thingOf(which);
      const { name, place, year, text, art, story = [], sources = [] } = thing;
      return {
        kicker: (place === name || place === "" ? year : `${place}, ${year}`).toUpperCase(),
        title: name,
        picture: pictureOf(art),
        parts: [
          { head: REALLY, text },
          ...(whole ? story.map((each) => ({ text: each })) : []),
          ...(golden
            ? [{ head: `GOLDEN UPGRADE: ${golden.name.toUpperCase()}`, text: golden.text }]
            : []),
        ],
        sources: [...new Set([...citedBy(thing), ...sources, ...(golden ? citedBy(golden) : [])])],
      };
    }
    case "decision": {
      const card = dilemmaOf(which);
      const answer = card?.answers[first];
      const outcome = answer?.outcomes[second];
      if (!card || !outcome) {
        return null;
      }
      const about = subjectOf(which);
      return {
        kicker: aboutOf(about),
        title: card.heading,
        picture: pictureOf(about.art),
        ...(paid > 0 && {
          note: `YOU PAID ${shortMoney(paid).toUpperCase()}, AND WERE IN THE RED`,
        }),
        parts: [
          { text: withYears(card, card.text) },
          {
            head: `YOU: ${withYears(card, answer.says).toUpperCase()}`,
            text: withYears(card, outcome.result),
          },
          { head: REALLY, text: withYears(card, card.after), by: card.byline },
        ],
        sources: card.sources,
      };
    }
    case "clipping": {
      const facts = VISITORS.find((each) => each.id === which);
      if (!facts) {
        return null;
      }
      const quote = rest.length > 0 ? facts.quotes[first] : undefined;
      const happened = { text: facts.fact, by: dateline(facts.happened) };
      return {
        kicker: "CLIPPING",
        title: facts.name,
        picture: { texture: `visitors/${which}` },
        parts: quote
          ? [
              { text: `“${quote.text}”`, by: byline(quote) },
              { head: "WHAT HAPPENED", ...happened },
            ]
          : [happened],
        sources: [...(quote ? [quote.url] : []), ...facts.sources],
      };
    }
    case "post": {
      const found = postCalled(which);
      return found
        ? {
            kicker: `${appOf(found)}, ${day(found)}`,
            title: "Donald J. Trump",
            picture: { texture: "posting/avatar", scale: 2 },
            note: "@realDonaldTrump",
            parts: [{ text: found.text, by: [stamp(found), counted(found)].join("\n").trim() }],
            sources: [found.url],
          }
        : null;
    }
    case "tribute": {
      if (!isTribute(which)) {
        return null;
      }
      const { name, line, happened, sources } = tributeOf(which);
      return {
        kicker: "A GIFT",
        title: name,
        picture: { texture: `second-term/${which}-gift` },
        parts: [{ text: line, by: dateline(happened) }],
        sources,
      };
    }
    case "fight": {
      const fight = fightWith(which);
      return fight
        ? {
            kicker: fight.state.toUpperCase(),
            title: fight.name,
            parts: [
              { text: fight.line, by: dateline(fight.happened) },
              { head: "HOW IT ENDED", text: `${fight.ended}.` },
            ],
            sources: fight.sources,
          }
        : null;
    }
    case "blocked":
    case "ruled": {
      const judge = judgeOf(which);
      return judge
        ? {
            kicker: judge.who.toUpperCase(),
            title: thingOf(judge.thing).name,
            picture: pictureOf(thingOf(judge.thing).art),
            parts: [
              { text: judge.text, by: dateline(judge.happened) },
              ...(kind === "ruled" ? [{ head: "HOW IT ENDED", text: judge.ended }] : []),
            ],
            sources: judge.sources,
          }
        : null;
    }
    case "achievement": {
      const frame = ACHIEVEMENTS.findIndex((each) => each.id === which);
      const earned = ACHIEVEMENTS[frame];
      return earned
        ? {
            kicker: "ACHIEVEMENT",
            title: earned.name,
            picture: { texture: "achievements/icons", frame, scale: 2 },
            parts: [{ text: earned.fact, by: cite(earned) }],
            sources: earned.sources,
          }
        : null;
    }
    default:
      return aboutPerson(kind, which, rest[0], paid);
  }
}
