import { lingerOf } from "../../audio/linger.ts";
import { exitOf, leavingOf, partingOf, person } from "../../economy/cronies.ts";
import type { Exit } from "../../economy/cronies.ts";
import { eraNamed } from "../../economy/eras.ts";
import { cronyOf, hiredLine } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { tightMoney } from "../../economy/format.ts";
import { ACHIEVEMENTS } from "../achievements/list.ts";
import { MOMENT_KINDS } from "./moment-kinds.ts";
import type { Item } from "./readings.ts";
import { judgeOf } from "../second-term/facts.ts";

/** What a moment points at. */
export type Place = "thing" | "crony" | "trophy" | "gear" | "till" | "map";

/** Something that is on the screen for a few seconds. */
export interface Moment {
  name: string;
  /** A few words at most. */
  words: string;
  at: Place;
  /** Which thing or crony that is. */
  which: string;
  seconds: number;
}

const LEFT: Partial<Record<Exit, string>> = {
  fall: "WENT TO JAIL FOR YOU.",
  stiffed: "GAVE UP ON THE CHECK.",
};

/** The least there is for a few words, and for a sentence. */
const SHORT = 5;
const LONG = 7;
/** For the one thing that costs him something if he misses it. */
const WARNING = 14;

/** What the screen says when something happens, for as long as something he says would stay. */
export function momentOf(state: GameState, item: Item): Moment | null {
  const moment = made(state, item);
  if (!moment) {
    return null;
  }
  const { name, words, seconds } = moment;
  return { ...moment, seconds: Math.max(seconds, lingerOf(name + words) / 1000) };
}

function made(state: GameState, { id, paid }: Item): Moment | null {
  const [name = "", which = "", era] = id.split("/");
  const kind = MOMENT_KINDS.find((each) => each === name);
  switch (kind) {
    case "hired": {
      const { name } = person(which);
      return {
        name,
        words: hiredLine(person(which), cronyOf(state, which).raises)[1],
        at: "crony",
        which,
        seconds: LONG,
      };
    }
    case "fired": {
      const def = person(which);
      const { name } = def;
      const { fired = "", promotion } = partingOf(def, eraNamed(era) ?? state.era);
      return {
        name,
        words: promotion ? `${promotion}. ${fired}` : fired,
        at: "crony",
        which,
        seconds: LONG,
      };
    }
    case "left": {
      const def = person(which);
      const words = era === state.era ? leavingOf(def, state.era)?.news[1] : undefined;
      return {
        name: def.name,
        words: words ?? LEFT[exitOf(def)] ?? "TOLD THE PRESS EVERYTHING.",
        at: "crony",
        which,
        seconds: LONG,
      };
    }
    case "goodbye": {
      const { first } = person(which);
      const name = `Goodbye, ${first}`;
      return { name, words: "", at: "map", which, seconds: LONG };
    }
    case "blocked": {
      const { thing, who, what, did } = judgeOf(which)!;
      const words = paid > 0 ? `-${tightMoney(paid)} A SECOND` : did;
      return { name: `${who} blocks ${what}`, words, at: "thing", which: thing, seconds: LONG };
    }
    case "achievement": {
      const { name } = ACHIEVEMENTS.find((each) => each.id === which)!;
      return { name, words: "ACHIEVEMENT", at: "trophy", which, seconds: SHORT };
    }
    case "first-cent":
      return {
        name: "Your first cent",
        words: "NOBODY HELPED YOU.",
        at: "till",
        which,
        seconds: SHORT,
      };
    case "woken":
      return {
        name: "You are awake",
        words: "NOTHING CAME IN MEANWHILE.",
        at: "till",
        which,
        seconds: SHORT,
      };
    case "unsaved":
      return {
        name: "Not saved",
        words: "COPY YOUR SAVE FROM SETTINGS BEFORE YOU GO.",
        at: "gear",
        which,
        seconds: WARNING,
      };
    case undefined:
      return null;
  }
}
