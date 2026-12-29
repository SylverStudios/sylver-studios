import {
  AWAY_SECONDS,
  canGo,
  exitOf,
  person,
  placesIn,
  RAISE,
  SEVERANCE,
  sweatFor,
  TRANSITION,
  UNPAID,
} from "../economy/cronies.ts";
import type { Exit, PersonDef } from "../economy/cronies.ts";
import {
  isBurst,
  percentOf,
  boost,
  raise,
  candidates,
  clickShare,
  cronyOf,
  flipCost,
  nextDenomination,
  personPrice,
  raisePrice,
  rates,
  secondsLeft,
  severance,
  standing,
  strengthOf,
  worth,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { era } from "../economy/eras.ts";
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
const COSTS = { property: "Property prices", all: "Property and upgrade prices" };

/** What somebody does to income or to prices, as it is printed everywhere: "+15%", "-5%", or "X11" for a burst. */
export function percent({ job }: PersonDef, strength: number): string {
  if (isBurst(job) && strength >= 1) {
    return factor(strength);
  }
  const much = percentOf(job, strength);
  return `${much < 0 ? "-" : "+"}${Math.abs(much).toLocaleString("en-US")}%`;
}

/** What somebody does to how soon he falls asleep. */
const sleep = ({ wakes = 1 }: PersonDef): string =>
  wakes === 1
    ? ""
    : wakes < 1
      ? `, but you fall asleep ${factor(1 / wakes)} as fast`
      : `, and you stay awake ${factor(wakes)} as long`;

/** What someone does, in a few words: on the first day, unless it is given how strong they are by now. */
export function pitch(def: PersonDef, strength = strengthOf(def)): string {
  const { job } = def;
  const much = percent(def, strength);
  switch (job.kind) {
    case "withdraw": {
      return strength === 1 ? "Clicks for you" : `Clicks for you, ${much}`;
    }
    case "boost": {
      return `${PAYS[job.target]} ${much}${sleep(def)}`;
    }
    case "cuts": {
      return `${COSTS[job.target]} ${much}`;
    }
    case "bursts": {
      return `Firing anybody else pays ${much}`;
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

/** What the next raise does: the money first, if it shows in the income, and then what the row will say. */
function raised(state: GameState, id: string): string {
  const def = person(id);
  const after = raise({ ...state, cash: Infinity }, id) ?? state;
  const [before, then] = [rates(state), rates(after)];
  const [seconds, clicks] = [then.perSecond - before.perSecond, then.perClick - before.perClick];
  const adds =
    seconds > 1e-9
      ? `Adds ${perSecond(seconds)}. `
      : clicks > 1e-9
        ? `Adds ${shortMoney(clicks)} a click. `
        : "";
  const [was, now] = [boost(state, def), boost(after, def)];
  if (was === now) {
    return "It adds nothing any more.";
  }
  return def.job.kind === "withdraw"
    ? adds.trim()
    : `${adds}${pitch(def, now).split(",")[0]} instead of ${percent(def, was)}.`;
}

/** What gets rid of them, as the button says it, and how it goes in a sentence. */
export const ENDS: Readonly<
  Record<Exit, { button: string; brief: string; verb: string; soon: string }>
> = {
  fired: { button: "FIRE", brief: "FIRE", verb: "Fire", soon: "FLIPS" },
  promoted: { button: "PROMOTE", brief: "UP", verb: "Promote", soon: "FLIPS" },
  fall: { button: "FIRE", brief: "FIRE", verb: "Fire", soon: "JAIL" },
  stiffed: { button: "STIFF", brief: "STIFF", verb: "Stiff", soon: "DONE" },
  fades: { button: "FIRE", brief: "FIRE", verb: "Fire", soon: "" },
  family: { button: "FIRE", brief: "FIRE", verb: "Fire", soon: "" },
  elected: { button: "FIRE", brief: "FIRE", verb: "Fire", soon: "" },
};

/** One of the things they really did, and then the next one, for as long as they stay. */
function deedOf(state: GameState, { id, deeds = [], ...def }: PersonDef): string | undefined {
  const each = (Number.isFinite(def.shelfLife) ? def.shelfLife : 300) / deeds.length;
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

  places: (state: GameState): Tip => {
    const open = placesIn(state.era) - state.working.length;
    const waiting = candidates(state).filter(({ id }) => standing(state, id) === "available");
    const names = waiting.slice(0, 4).map(({ name }) => name);
    const more = waiting.length - names.length;
    const list =
      names.length === 0
        ? ""
        : ` Waiting: ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`;
    return {
      title: "YOUR CRONIES",
      body: `${open > 0 ? `You have room for ${open} more.` : `Only ${placesIn(state.era)} people fit. To bring in somebody new, fire somebody.`}${list}`,
    };
  },

  /** Somebody at work: who they are, and what they really did or how it really ended. */
  crony: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They } = PRONOUNS[def.they];
    const { raises } = cronyOf(state, id);
    const truth = def.left
      ? `HOW ${They.toUpperCase()} REALLY LEFT\n${def.left.text}`
      : `WHAT REALLY HAPPENED\n${def.ended.text}`;
    const had =
      raises === 0
        ? "No raise yet"
        : `${raises} ${raises === 1 ? "raise" : "raises"} of ${RAISE.most} this time`;
    return { title: def.name, body: `${had}.\n\n${deedOf(state, def) ?? truth}` };
  },

  /** What somebody at work does for him, or to him. */
  job: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them, s } = PRONOUNS[def.they];
    const place = standing(state, id);
    if (place === "unpaid") {
      return {
        title: "WORKING FOR FREE",
        body: `Half as good as ${they} was${gain(state, id)}. ${They} still think${s} the check is coming.`,
      };
    }
    if (place === "turned") {
      const { verb } = ENDS[exitOf(def)];
      const lost = worth(state, id);
      const costs =
        lost.perSecond < -1e-9
          ? `That costs you ${perSecond(lost.perSecond)}.`
          : lost.perClick < -1e-9
            ? `That costs you ${shortMoney(-lost.perClick)} a click.`
            : exitOf(def) === "stiffed"
              ? `Half as good until ${they} get${s} paid.`
              : "";
      return {
        title: `${def.first} ${costs.startsWith("That") ? "WORKS AGAINST YOU" : "IS NO HELP"}`,
        body: `${costs}${costs ? " " : ""}${verb} ${them} to stop it.`,
      };
    }
    const changing =
      exitOf(def) === "fades"
        ? ` It gets weaker all the time.`
        : def.job.kind === "boost" && def.job.over === "grows"
          ? ` The longer ${they} stay${s}, the better it gets.`
          : "";
    return {
      title: `WHAT ${def.first} DO${def.they === "they" ? "" : "ES"}`,
      body: `${pitch(def, boost(state, def))}${gain(state, id)}.${changing}`,
    };
  },

  loyalty: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them, s } = PRONOUNS[def.they];
    const place = standing(state, id);
    const left = clock(secondsLeft(state, id));
    const exit = exitOf(def);
    const { verb } = ENDS[exit];
    if (!canGo(def)) {
      return exit === "family"
        ? {
            title: "FAMILY IS FOREVER",
            body: "They never turn on you, and you can never fire them.",
          }
        : {
            title: "HE WAS ELECTED",
            body: "He never turns on you while he is here, and you cannot fire him.",
          };
    }
    if (place === "unpaid") {
      return {
        title: "WAITING FOR THE CHECK",
        body: `In ${left} ${they} collapses. Until then ${they} works for nothing.`,
      };
    }
    if (place === "turned") {
      const body = {
        fades: `${They} still believes in you, so ${they} will never flip. ${They} is just no use.`,
        fall: `In ${left} ${they} goes to jail for you, and everybody else is loyal again. ${They} never flips. Or fire ${them} now, for more money.`,
        stiffed: `Stiff ${them}! ${They} works on for free. In ${left} ${they} gives up, and you get nothing.`,
      }[exit as string];
      return {
        title: `${def.first} ${def.they === "they" ? "HAVE" : "HAS"} TURNED`,
        body:
          body ??
          `${verb} ${them}! In ${left} ${they} flip${s}, and it costs you ${shortMoney(flipCost(state, id))}.`,
      };
    }
    const then = {
      fades: `It runs out in ${left}, and ${they} helps less and less until then. ${They} will never turn on you.`,
      fall: `In ${left} ${they} is indicted and stops helping. Do nothing then, and ${they} goes to jail for you.`,
      stiffed: `In ${left} ${they} asks to be paid. Stiff ${them} then: you keep all that ${they} made you, and ${they} keeps working.`,
    }[exit as string];
    return {
      title: `${def.first}'S LOYALTY`,
      body:
        then ??
        `In ${left} ${they} turn${s} on you and work${s} against you. ${verb} ${them} then, and it pays ${SEVERANCE.turned / SEVERANCE.loyal} times as much. You have ${sweatFor(def)} seconds to do it.`,
    };
  },

  /** The button that gets rid of somebody, and what it pays. */
  fire: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them, s } = PRONOUNS[def.they];
    const place = standing(state, id);
    const turned = place === "turned";
    const now = shortMoney(severance(state, id));
    const exit = exitOf(def);
    if (!canGo(def)) {
      return TIPS.loyalty(state, id);
    }
    if (place === "unpaid") {
      return {
        title: "ALREADY STIFFED",
        body: `${They} works for free. There is nothing left to save.`,
      };
    }
    const { button } = ENDS[exit];
    const title = turned ? `${button} ${them.toUpperCase()} NOW!` : `HOLD TO ${button}`;
    if (exit === "stiffed") {
      return {
        title,
        body: `Saves you ${now}. ${They} works on for free, half as well, for ${UNPAID.seconds} seconds.`,
      };
    }
    const what =
      exit === "promoted"
        ? `Gives ${them} a grander title somewhere else. That pays ${now} over ${TRANSITION.seconds} seconds.`
        : `Pays ${now}.`;
    const wait = turned
      ? ` That is all ${they} made you.`
      : ` Wait until ${they} turn${s}, and it pays ${SEVERANCE.turned / SEVERANCE.loyal} times as much.`;
    return {
      title,
      body: `${what}${wait} ${They} can be hired again after ${AWAY_SECONDS.left} seconds.`,
    };
  },

  /** The button with a price on it: it hires somebody, or raises whoever is at work. */
  hire: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, them } = PRONOUNS[def.they];
    const place = standing(state, id);
    const { away, raises, served } = cronyOf(state, id);
    if (place === "loyal") {
      const price = raisePrice(state, id);
      return price === null
        ? {
            title: "NO MORE RAISES",
            body: `${def.first} had all ${RAISE.most}. ${pitch(def, boost(state, def))}.`,
          }
        : {
            title: `RAISE ${raises + 1} OF ${RAISE.most}`,
            body: `${shortMoney(price)}. ${raised(state, id)} It lasts until ${PRONOUNS[def.they].they} leave${PRONOUNS[def.they].s}.`,
          };
    }
    if (place === "turned" || place === "unpaid") {
      return TIPS.loyalty(state, id);
    }
    if (away > 0) {
      return {
        title: "NOT TAKING YOUR CALLS",
        body: `${They} can be hired again in ${clock(away)}. Try somebody else.`,
      };
    }
    return {
      title: def.name,
      body: `${served > 0 ? "Rehire" : "Hire"} ${them} for ${shortMoney(personPrice(state, id))}. ${pitch(def)}.${def.intro ? ` ${def.intro.text}` : ""}`,
    };
  },

  next: (state: GameState): Tip => {
    const count = candidates(state).length;
    return {
      title: "WHO ELSE IS THERE",
      body: `${count} ${count === 1 ? "person wants" : "people want"} this place. This shows you the next one, and costs nothing.`,
    };
  },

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
