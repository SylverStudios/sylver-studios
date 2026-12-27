import { canGo, isAround, leavingOf, person, stayOf } from "../economy/cronies.ts";
import type { PersonDef } from "../economy/cronies.ts";
import {
  clickShare,
  cronyOf,
  needsChair,
  nextDenomination,
  personPrice,
  rates,
  secondsLeft,
  severance,
  standing,
  strengthOf,
  worth,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { era, eraIndex, ERAS } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { clock, factor, rate, shortMoney } from "../economy/format.ts";

export interface Tip {
  /** For something that runs out: what it does to him now, how long it has left and where it came from. */
  running?: { icon: number; good: boolean; amount: string; left: string; from: string };
  title: string;
  body: string;
  /** What it looks like up close. */
  picture?: string;
}

export const PRONOUNS = {
  he: { They: "He", they: "he", them: "him", s: "s" },
  she: { They: "She", they: "she", them: "her", s: "s" },
  they: { They: "They", they: "they", them: "them", s: "" },
};

/** Says it the way people do: "$3.10 a second". */
const perSecond = (amount: number): string =>
  rate(Math.abs(amount)).toLowerCase().replace("/sec", " a second");

const PAYS = { click: "Clicks pay", property: "Income", all: "Everything pays" };

/** What a price drops by when it is divided by this. */
export const saving = (strength: number): string => `${Math.round((1 - 1 / strength) * 100)}%`;

/** What somebody does to how soon he falls asleep. */
const sleep = ({ wakes = 1 }: PersonDef): string =>
  wakes === 1
    ? ""
    : wakes < 1
      ? `, but you fall asleep ${factor(1 / wakes)} as fast`
      : `, and you stay awake ${factor(wakes)} as long`;

/** What someone does, in a few words. */
export function pitch(def: PersonDef): string {
  const { job } = def;
  const strength = strengthOf(def);
  switch (job.kind) {
    case "withdraw": {
      return "Clicks for you";
    }
    case "boost": {
      return `${PAYS[job.target]} ${factor(strength)}${sleep(def)}`;
    }
    case "cuts": {
      return `${job.target === "all" ? "Property and upgrades cost" : "Property costs"} ${saving(strength)} less`;
    }
    case "bursts": {
      return `Firing anybody else pays ${factor(strength)}`;
    }
  }
}

/** What someone is worth to you right now, or nothing if it does not show in the income. */
function gain(state: GameState, id: string): string {
  const made = worth(state, id);
  return made.perSecond > 1e-9
    ? `: ${perSecond(made.perSecond)}`
    : made.perClick > 1e-9
      ? `: ${shortMoney(made.perClick)} a click`
      : "";
}

/** One of the things they really did, and then the next one, for as long as they stay. */
function deedOf(state: GameState, { id, deeds = [], ...def }: PersonDef): string | undefined {
  const stay = stayOf({ id, ...def }, state.era);
  const each = (Number.isFinite(stay) ? stay : 300) / deeds.length;
  return deeds[Math.floor(cronyOf(state, id).served / each) % deeds.length]?.note;
}

export const TIPS = {
  clickPays: (state: GameState): Tip => {
    const next = nextDenomination(state);
    const { perClick } = rates(state);
    const now = `Clicking yourself pays ${shortMoney(perClick)} now`;
    const then = next
      ? `, and ${shortMoney(rates({ ...state, mintTier: state.mintTier + 1 }).perClick)} once you mint this.`
      : ".";
    const share = clickShare(state);
    const fame =
      share > 0 ? ` That includes ${Math.round(share * 100)}% of a second's income.` : "";
    return {
      title: "WHAT A CLICK PAYS",
      body: `${now}${then}${fame} Dad withdraws the same bills.`,
    };
  },

  /** Everything about one of his cronies: at work, for hire, or on a photograph. */
  crony: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them, s } = PRONOUNS[def.they];
    const place = standing(state, id);
    const { left, ended } = def;
    const truth = left
      ? `HOW ${They.toUpperCase()} REALLY LEFT\n${left.text}`
      : `WHAT REALLY HAPPENED\n${ended.text}`;
    if (place === "available") {
      return {
        title: def.name,
        body: `Hire ${them} for ${shortMoney(personPrice(state, id))}. ${pitch(def)}.${needsChair(state, id) ? " Every chair is taken, so somebody has to go first." : ""}`,
      };
    }
    if (place === "chance") {
      const seconds = clock(secondsLeft(state, id));
      return {
        title: def.name,
        body: `Fire ${them} for ${shortMoney(severance(state, id))}! It grows while you wait, but in ${seconds} ${they} walk${s} out and you get nothing.`,
      };
    }
    if (place === "working") {
      const deed = deedOf(state, def);
      const pays = canGo(def, state.era)
        ? ` Fire ${them} now for ${shortMoney(severance(state, id))}, or for much more in ${clock(secondsLeft(state, id))}.`
        : "";
      return {
        title: def.name,
        body: `${pitch(def)}${gain(state, id)}.${pays}\n\n${deed ?? truth}`,
      };
    }
    const next = ERAS[eraIndex(state.era) + 1];
    const early = !leavingOf(def, state.era) && next !== undefined && isAround(def, next.id);
    const fired = state.gone.some((each) => each.id === id && each.how === "fired");
    return {
      title: def.name,
      body: `${fired ? `You fired ${them}.` : def.family ? `${They} walked out.` : `${They} walked out before you could fire ${them}.`}${early ? ` ${They} will be back later in your life.` : ""}\n\n${truth}`,
    };
  },

  nextCrony: { title: "WHO IS THIS?", body: "Hire the one before, and then you will see." },

  era: (state: GameState): Tip => {
    const { name, years, signature } = era(state.era);
    const time = `You are ${clock(state.seconds)} into the run.`;
    return {
      title: `${name}, ${years}`,
      body: signature
        ? `Buy ${signature.name} for ${shortMoney(signature.price)} to move on to the next part of your life. ${time}`
        : `Turn all 50 states gold. ${time}`,
    };
  },

  locked: (opens: EraId): Tip => {
    const { name, years } = era(opens);
    return { title: "NOT YET", body: `This opens later in your life: ${name}, ${years}.` };
  },

  hotkey: (what: string, key: string): Tip => {
    return { title: `KEY ${key}`, body: `Press ${key} on your keyboard to buy ${what}.` };
  },
};
