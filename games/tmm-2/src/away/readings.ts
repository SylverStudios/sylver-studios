import type { Quote } from "../economy/cabinet.ts";
import { PEOPLE } from "../economy/cabinet.ts";
import { dated, shortMoney } from "../economy/format.ts";
import { PRONOUNS } from "../content/tips.ts";
import { ACHIEVEMENTS } from "../mechanics/achievements/list.ts";
import { cite } from "../mechanics/statistics/rows.ts";
import { VISITORS } from "../mechanics/visitors/visitors.ts";
import { byline, dateline } from "../mechanics/visitors/words.ts";
import { dilemmaOf, subjectOf, withYears } from "./dilemmas.ts";
import { isThing, thingOf } from "./facts.ts";
import { inShop, upClose } from "./pictures.ts";
import { spokenOn } from "./spoken.ts";
import { aboutOf } from "./words.ts";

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

/** One thing to read, however long he takes over it. */
export interface Reading {
  /** Along the top: where or who it is about. */
  kicker: string;
  title: string;
  picture?: Picture;
  /** A joke of ours, in capitals. */
  note?: string;
  parts: ReadonlyArray<Part>;
}

/** What waits to be read, or has been. The name says all there is to know: "thing/mar-a-lago". */
export type Item = { id: string; paid: number };

export const pictureOf = (art: string): Picture => ({
  texture: upClose(art),
  small: inShop(art).icon,
});

const said = ({ text, date }: Quote): Part => ({
  text: `“${text}”`,
  by: `DONALD TRUMP, ${dated(date).toUpperCase()}`,
});

/** What he says out loud about it, if anything. */
const aloud = (about: string): ReadonlyArray<Part> => {
  const line = spokenOn(about);
  return line ? [said({ text: line.words, date: line.date, source: "" })] : [];
};

const NEVER_SAVED: Reading = {
  kicker: "THIS BROWSER",
  title: "Not saved",
  parts: [
    {
      text: "This browser refuses to save your fortune. Copy your save from Settings before you go.",
    },
  ],
};

const FIRST_CENT: Reading = {
  kicker: "YOUR FIRST CENT",
  title: "Self-made man!",
  note: "ONE WHOLE CENT. NOBODY HELPED YOU.",
  parts: [],
};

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
    };
  };
  /** The words on the paper are the ones he says out loud, if he says any. */
  const heard = (reading: Reading, about: "hired" | "fired"): Reading => {
    const line = aloud(`${about}/${id}`);
    return line.length > 0 ? { ...reading, parts: line } : reading;
  };
  /** Without a word from him, it tells the truth instead. */
  const truth: Part = { text: ended.text, by: `${name}, ${dated(ended.date)}`.toUpperCase() };
  const orTruth = (reading: Reading): Reading =>
    reading.parts.length > 0 ? reading : { ...reading, parts: [truth] };
  switch (what) {
    case "hired":
      return heard(about(`${name}, hired`, ...def.hired, welcome), "hired");
    case "turned":
      return def.turned ? about(name, ...def.turned) : null;
    case "stiffed":
    case "fired":
      return heard(orTruth(about(name, "YOU'RE FIRED!", def.fired ?? "", quote, later)), "fired");
    case "flipped":
    case "left": {
      const { They } = PRONOUNS[def.they];
      const really = left && {
        head: `HOW ${They.toUpperCase()} REALLY LEFT`,
        text: left.text,
        by: dated(left.date).toUpperCase(),
      };
      return left?.era === now && left && really
        ? { ...about(name, ...left.news), parts: [...aloud(`fired/${id}`), really] }
        : {
            ...about(name, `${def.first.toUpperCase()} WALKED OUT`, "TOO SLOW! YOU GET NOTHING."),
            parts: [...aloud(`fired/${id}`), really ?? truth],
          };
    }
    case "goodbye": {
      const last = heard(about(name, `GOODBYE, ${def.first.toUpperCase()}`, "", quote), "fired");
      return {
        ...last,
        note: paid > 0 ? `PAID YOU ${shortMoney(paid).toUpperCase()}` : "",
        parts: [{ text: ended.text }, ...last.parts],
      };
    }
    default:
      return null;
  }
}

/** Whether it is the postcard of a thing, or what was decided about it. */
export const isAbout = (id: string, thing: string): boolean =>
  id === `thing/${thing}` || id.startsWith(`decision/${thing}/`);

/** Finds what a name stands for. Null for something that is not in the game any more. */
export function readingOf({ id, paid }: Item): Reading | null {
  const [kind = "", which = "", ...rest] = id.split("/");
  const [first = 0, second = 0] = rest.map(Number);
  switch (kind) {
    case "unsaved":
      return NEVER_SAVED;
    case "first-cent":
      return FIRST_CENT;
    case "thing": {
      if (!isThing(which)) {
        return null;
      }
      const { name, place, year, text, art } = thingOf(which);
      return {
        kicker: (place === name || place === "" ? year : `${place}, ${year}`).toUpperCase(),
        title: name,
        picture: pictureOf(art),
        parts: [{ text }, ...aloud(id)],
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
        parts: [
          { text: isThing(which) ? thingOf(which).text : withYears(card, card.text) },
          {
            head: `YOU: ${withYears(card, answer.says).toUpperCase()}`,
            text: withYears(card, outcome.result),
          },
          ...aloud(`outcome/${which}/${first}/${second}`),
          { head: "WHAT REALLY HAPPENED", text: withYears(card, card.after), by: card.byline },
        ],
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
      };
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
          }
        : null;
    }
    case "honors":
      return {
        kicker: "ACHIEVEMENTS",
        title: `${which} ${which === "1" ? "honor" : "honors"} for past work`,
        parts: [{ text: "Backdated. Press the trophy to see them." }],
      };
    default:
      return aboutPerson(kind, which, rest[0], paid);
  }
}
