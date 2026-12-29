import type { VoiceMoment } from "../audio/voice.ts";
import { exitOf, leavingOf, partingOf, person } from "../economy/cronies.ts";
import type { Exit } from "../economy/cronies.ts";
import { eraNamed } from "../economy/eras.ts";
import { hiredLine } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { tightMoney } from "../economy/format.ts";
import { ACHIEVEMENTS } from "../mechanics/achievements/list.ts";
import { VISITORS } from "../mechanics/visitors/visitors.ts";
import { dateline } from "../mechanics/visitors/words.ts";
import { thingOf } from "./facts.ts";
import { MOMENT_KINDS } from "./moment-kinds.ts";
import type { Item } from "./readings.ts";
import { fightWith, judgeOf, tributeOf } from "./second-term/facts.ts";
import { spokenOn } from "./spoken.ts";
import { gave, offers } from "./words.ts";

/** What a moment points at. */
export type Place = "state" | "thing" | "crony" | "trophy" | "gear" | "crossing" | "till" | "map";

/** Something that is on the screen for a few seconds. */
export interface Moment {
  name: string;
  /** A few words at most. */
  words: string;
  at: Place;
  /** Which thing or crony that is. */
  which: string;
  seconds: number;
  /** What he may say about it out loud. His words are then printed on it. */
  speaks?: VoiceMoment;
}

const LEFT: Partial<Record<Exit, string>> = {
  fall: "WENT TO JAIL FOR YOU.",
  stiffed: "GAVE UP ON THE CHECK.",
};

/** Long enough for a few words, or for a sentence. */
const SHORT = 5;
const LONG = 7;
/** For the one thing that costs him something if he misses it. */
const WARNING = 14;

/** What the screen says when something happens. */
export function momentOf(state: GameState, { id, paid }: Item): Moment | null {
  const [name = "", which = "", era] = id.split("/");
  const kind = MOMENT_KINDS.find((each) => each === name);
  switch (kind) {
    case "thing": {
      const thing = thingOf(which);
      const words = thing.kind === "finale" ? "" : offers(state, thing);
      return { name: thing.name, words, at: "thing", which, seconds: SHORT, speaks: spokenOn(id) };
    }
    case "hired": {
      const { name, bark } = person(which);
      return {
        name,
        words: hiredLine(person(which))[1],
        at: "crony",
        which,
        seconds: LONG,
        speaks: bark,
      };
    }
    case "fired": {
      const def = person(which);
      const { name, farewell } = def;
      const { fired = "", promotion } = partingOf(def, eraNamed(era) ?? state.era);
      return {
        name,
        words: promotion ? `${promotion}. ${fired}` : fired,
        at: "crony",
        which,
        seconds: LONG,
        speaks: farewell,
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
        speaks: def.farewell,
      };
    }
    case "goodbye": {
      const { first, farewell } = person(which);
      const name = `Goodbye, ${first}`;
      return { name, words: "", at: "map", which, seconds: LONG, speaks: farewell };
    }
    case "clipping": {
      const { name, happened } = VISITORS.find((each) => each.id === which)!;
      const speaks = `visitors/${which}` as const;
      return { name, words: dateline(happened), at: "crossing", which, seconds: SHORT, speaks };
    }
    case "tribute":
      return {
        name: tributeOf(which).name,
        words: paid > 0 ? `+${tightMoney(paid)}` : gave(tributeOf(which)),
        at: "crossing",
        which,
        seconds: LONG,
        speaks: spokenOn(id),
      };
    case "fight": {
      const { name } = fightWith(which)!;
      return { name, words: `${which.toUpperCase()} IS GOLD`, at: "state", which, seconds: SHORT };
    }
    case "blocked": {
      const { thing, who, what, did } = judgeOf(which)!;
      const words = paid > 0 ? `-${tightMoney(paid)} A SECOND` : did;
      return { name: `${who} blocks ${what}`, words, at: "thing", which: thing, seconds: LONG };
    }
    case "ruled": {
      const { thing, what, end } = judgeOf(which)!;
      const name = `${what[0]!.toUpperCase()}${what.slice(1)} pays again`;
      return { name, words: end, at: "thing", which: thing, seconds: LONG };
    }
    case "achievement": {
      const { name } = ACHIEVEMENTS.find((each) => each.id === which)!;
      return { name, words: "ACHIEVEMENT", at: "trophy", which, seconds: SHORT };
    }
    case "honors": {
      const name = `${which} ${which === "1" ? "honor" : "honors"} for past work`;
      return { name, words: "BACKDATED", at: "trophy", which, seconds: SHORT };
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
        speaks: "woken",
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
