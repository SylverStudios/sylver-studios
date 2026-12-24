import { CLICK_SHARE, PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import {
  AWAY_SECONDS,
  FLIP_LIMIT,
  person,
  SECONDS_PER_WITHDRAWAL,
  SEVERANCE,
  sweatFor,
  TRANSITION,
  TROUBLE,
  UNPAID,
} from "../economy/cabinet.ts";
import type { Job, PersonDef } from "../economy/cabinet.ts";
import {
  applicants,
  boost,
  denomination,
  member,
  clickShare,
  nextDenomination,
  nextSite,
  nextUpgrade,
  personPrice,
  rates,
  secondsLeft,
  severance,
  standing,
  statesBonus,
  strengthAt,
  visited,
  worth,
  yieldOf,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { era, reached } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { gildedCount } from "../economy/territory.ts";
import { DROPS_OFF } from "../mechanics/cabinet/model.ts";
import { FACTS } from "./story.ts";
import { clock, factor, money, rate, shortMoney } from "../economy/format.ts";

export interface Tip {
  title: string;
  body: string;
}

const PRONOUNS = {
  he: { They: "He", they: "he", them: "him", s: "s" },
  she: { They: "She", they: "she", them: "her", s: "s" },
  they: { They: "They", they: "they", them: "them", s: "" },
};

/** Says it the way people do: "$3.10 a second". */
const perSecond = (amount: number): string =>
  rate(Math.abs(amount)).toLowerCase().replace("/sec", " a second");

const levelName = ({ deeds, level }: PersonDef, at: number): string =>
  deeds?.[at - 1]?.name ?? `${level} ${at}`;

const PAYS = {
  click: "Clicks pay",
  property: "Rent pays",
  all: "Everything pays",
};
const EARNS = {
  click: "Clicks",
  property: "Rent",
  all: "All your income",
};

/** What a price drops by when it is divided by this. */
export const saving = (strength: number): string => `${Math.round((1 - 1 / strength) * 100)}%`;

/** What someone does, in a few words. */
export function pitch(def: PersonDef, level: number): string {
  const { job } = def;
  const strength = strengthAt(def, level);
  switch (job.kind) {
    case "withdraw": {
      return "Clicks for you";
    }
    case "boost": {
      return `${PAYS[job.target]} ${factor(strength)}`;
    }
    case "sleep": {
      return `Everything pays ${factor(strength)} when you stop clicking`;
    }
    case "cuts": {
      return `${job.target === "all" ? "Property and upgrades cost" : "Property costs"} ${saving(strength)} less`;
    }
    case "hush": {
      return `Everybody else stays loyal ${factor(strength)} as long`;
    }
    case "bursts": {
      return `Firing anybody else pays ${factor(strength)}`;
    }
    case "frenzy": {
      return `Every frenzy lasts ${job.seconds * level} seconds longer`;
    }
  }
}

/** What happens to those jobs once whoever does them has turned. */
const BACKFIRES: Readonly<Record<Exclude<Job["kind"], "withdraw" | "boost">, string>> = {
  sleep: "It pays nothing extra to sleep now.",
  cuts: "Prices have gone up instead.",
  hush: "Everybody else's loyalty is running out faster.",
  bursts: "Firing anybody else pays less.",
  frenzy: "Every frenzy is over sooner.",
};

/** What every compact label/** What every compact label on the screen means, and what it is doing for you right now. */
/** What somebody keeps doing to Heat, once there is any. */
function heating({ habit, they }: PersonDef, state: GameState): string {
  if (!habit || !reached(state.era, "first-term")) {
    return "";
  }
  const { They } = PRONOUNS[they];
  return habit.what === "hushed"
    ? ` ${They} also takes ${habit.amount} off the Heat every ${habit.every} seconds.`
    : ` ${They} also adds ${habit.amount} Heat every ${habit.every} seconds.`;
}

export const TIPS = {
  cashRate: (state: GameState): Tip => {
    const { perSecond: total, withdrawal } = rates(state);
    const rent = Object.values(rates(state).properties).reduce((sum, each) => sum + each, 0);
    const hands = withdrawal / SECONDS_PER_WITHDRAWAL;
    const title = "INCOME WITHOUT CLICKING";
    if (total === 0 && rent === 0) {
      return {
        title,
        body: "None yet. Hire Fred or buy a tenement, and money comes in on its own.",
      };
    }
    const parts = [
      rent > 0 && `${perSecond(rent)} in rent`,
      hands > 0 && `${perSecond(hands)} from Dad`,
      hands < 0 && `minus ${perSecond(hands)} that Dad is taking back`,
    ].filter(Boolean);
    return { title, body: `Right now: ${parts.join(", ")}. Clicks are extra.` };
  },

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

  propertyRate: (state: GameState, id: PropertyId): Tip => {
    const { plural, name } = PROPERTIES[id];
    const { owned } = state.properties[id];
    const each = yieldOf(state, id);
    const total = owned > 0 ? ` Your ${owned} bring in ${perSecond(each * owned)}.` : "";
    return {
      title: name,
      body: `${FACTS[id].paid.text} One more of your ${plural} earns ${perSecond(each)}.${total}`,
    };
  },

  propertyCount: (state: GameState, id: PropertyId): Tip => {
    const { owned, revenue } = state.properties[id];
    const { name, state: where } = nextSite(state, id);
    const dearer = Math.round((PROPERTIES[id].priceRatio - 1) * 100);
    const gilds = state.gilded.includes(where) ? "" : `, which turns ${where} gold`;
    return {
      title: `YOU OWN ${owned}`,
      body: `They have made you ${money(revenue)}. Each one makes the next cost ${dearer}% more. Next stop: ${name}${gilds}.`,
    };
  },

  upgrade: (state: GameState, id: PropertyId): Tip => {
    const next = nextUpgrade(state, id);
    const fact = FACTS[id].upgrades[next?.step ?? 0]!;
    return { title: `${fact.name}, ${fact.date.slice(0, 4)}`, body: fact.text };
  },

  /** A building on the map. */
  building: (state: GameState, id: PropertyId): Tip => {
    const { name } = PROPERTIES[id];
    const { owned, revenue } = state.properties[id];
    return {
      title: owned === 1 ? name : `${name} x${owned}`,
      body: `${owned === 1 ? "It earns" : "Together they earn"} ${perSecond(yieldOf(state, id) * owned)}, and ${owned === 1 ? "has" : "have"} made you ${money(revenue)}.`,
    };
  },

  /** A state on the map. */
  ground: (state: GameState, name: string): Tip => {
    const sites = visited(state).filter(({ site }) => site.state === name);
    const what = [...new Set(sites.map(({ site }) => site.name))].join(", ");
    return {
      title: name,
      body: state.gilded.includes(name)
        ? `Gold${what ? `: ${what}` : ""}.`
        : "Not gold yet. That takes something of yours that was really there.",
    };
  },

  gilded: (state: GameState): Tip => ({
    title: "GILDING AMERICA",
    body: `A state turns gold when something of yours has really been there. ${gildedCount(state.gilded)} of 50 so far, and together they raise every rent by ${Math.round((statesBonus(state) - 1) * 100)}%.`,
  }),

  seats: (state: GameState): Tip => {
    const waiting = applicants(state).filter(({ id }) => standing(state, id) === "available");
    const open = state.seats.filter((id) => id === null).length;
    const list = waiting
      .slice(0, 4)
      .map((def) => `${def.name}: ${pitch(def, member(state, def.id).level + 1).toLowerCase()}`)
      .join(". ");
    const room = open
      ? `${open} of your ${state.seats.length} seats ${open === 1 ? "is" : "are"} empty.`
      : `Only ${state.seats.length} people fit. To bring in someone new, fire someone.`;
    return { title: "CABINET SEATS", body: list ? `${room} Waiting: ${list}.` : room };
  },

  perk: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them } = PRONOUNS[def.they];
    const turned = standing(state, id) === "turned";
    const { level } = member(state, id);
    const made = worth(state, id);
    if (def.job.kind === "withdraw") {
      const each = shortMoney(Math.abs(rates(state).withdrawal));
      return turned
        ? {
            title: `${def.first} IS TAKING IT BACK`,
            body: `Every ${SECONDS_PER_WITHDRAWAL} seconds ${they} takes ${each} from you. Fire ${them} to stop it.`,
          }
        : {
            title: `WHAT ${def.first} BRINGS IN`,
            body: `Every ${SECONDS_PER_WITHDRAWAL} seconds ${they} takes ${each} out of the trust fund for you: one click for each of ${they === "he" ? "his" : "her"} ${level} ${def.level.toLowerCase()}${level === 1 ? "" : "s"}.`,
          };
    }
    if (def.job.kind !== "boost") {
      return turned
        ? {
            title: `${def.first} IS NO HELP`,
            body: `${BACKFIRES[def.job.kind]} Fire ${them} to stop it.`,
          }
        : {
            title: `WHAT ${def.first} DOES`,
            body: `${pitch(def, level)}.${def.job.kind === "sleep" ? ` ${DROPS_OFF} seconds without a click and you are asleep. Closing the game counts too.` : ""}${def.exit === "fades" ? ` It gets weaker every day.` : ` ${They} get${PRONOUNS[def.they].s} better with every ${def.level.toLowerCase()}.`}${heating(def, state)}`,
          };
    }
    const what = EARNS[def.job.target];
    const better =
      def.job.over === "grows"
        ? `The longer ${they} stays, the better it gets.`
        : def.job.perLevel > 0
          ? `${They} get${PRONOUNS[def.they].s} better with every ${def.level.toLowerCase()}.`
          : `It never gets better.`;
    const effect = [
      Math.abs(made.perSecond) > 1e-9 && perSecond(made.perSecond),
      Math.abs(made.perClick) > 1e-9 && `${shortMoney(Math.abs(made.perClick))} a click`,
    ].filter(Boolean);
    const size = effect.length > 0 ? effect.join(" and ") : "nothing yet";
    if (standing(state, id) === "unpaid") {
      return {
        title: "WORKING FOR FREE",
        body: `${what} still pay${what === "Clicks" ? "" : "s"} ${factor(boost(state, def))}, which is half of what ${they} did. ${They} think${PRONOUNS[def.they].s} the check is coming.`,
      };
    }
    if (turned && def.exit === "stiffed") {
      return {
        title: `${def.first} WANTS TO BE PAID`,
        body: `${They} only work${PRONOUNS[def.they].s} half as hard until ${they} is. Stiff ${them}, and ${they} will go on like this for free.`,
      };
    }
    return turned
      ? {
          title: `${def.first} IS COSTING YOU`,
          body: `${what} should be higher. While ${they} sweats you lose ${size}. Fire ${them} to stop it.`,
        }
      : {
          title: `${what} ${factor(boost(state, def))}`,
          body: `${what} ${what === "Clicks" ? "are" : "is"} multiplied by ${Math.round(boost(state, def) * 100) / 100} while ${def.first} ${def.they === "they" ? "are" : "is"} here. That earns you ${size} more. ${better}${heating(def, state)}`,
        };
  },

  level: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { level } = member(state, id);
    const deed = def.deeds?.[level - 1];
    const story = deed
      ? `${deed.name}: ${deed.note}`
      : def.job.kind === "withdraw"
        ? "The New York Times counted 295 streams of money from Fred to you."
        : `A new ${def.level.toLowerCase()}, and ${PRONOUNS[def.they].they} come${PRONOUNS[def.they].s} back as good as ever.`;
    return {
      title: `${def.level} ${level}`,
      body: `${story} Next: ${levelName(def, level + 1)}, ${shortMoney(personPrice(state, id))}.${def.exit === "family" ? "" : ` ${def.first} keeps the level if you fire ${PRONOUNS[def.they].them}.`}`,
    };
  },

  loyalty: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them } = PRONOUNS[def.they];
    const left = secondsLeft(state, id);
    const place = standing(state, id);
    const turned = place === "turned";
    if (def.exit === "family") {
      return {
        title: "FAMILY IS FOREVER",
        body: "They never turn on you, and you can never fire them. That chair is theirs for the rest of the game.",
      };
    }
    if (place === "unpaid") {
      return {
        title: "WAITING FOR THE CHECK",
        body: `In ${clock(left)} ${they} collapses and the seat is empty. Until then ${they} works for nothing.`,
      };
    }
    if (def.exit === "fades") {
      return turned
        ? {
            title: `${def.first} HAS NOTHING LEFT`,
            body: `${They} still believes in you, so ${they} will never flip. ${They} is just no use. Fire ${them} for everything ${they} made you.`,
          }
        : {
            title: `${def.first}'S MONEY`,
            body: `It runs out in ${clock(left)}, and ${they} helps less and less until then. ${They} will never turn on you.`,
          };
    }
    if (def.exit === "fall") {
      return turned
        ? {
            title: `${def.first} IS INDICTED`,
            body: `Wait ${clock(left)} and ${they} goes to jail for you, and takes ${TROUBLE.fall} off the Heat. ${They} never flips. Or fire ${them} now, for more money.`,
          }
        : {
            title: `${def.first}'S FREEDOM`,
            body: `In ${clock(left)} ${they} is indicted and stops helping. ${They} will not flip. If you do nothing, ${they} goes to jail for you.`,
          };
    }
    if (def.exit === "stiffed") {
      return turned
        ? {
            title: `${def.first} SENT YOU A BILL`,
            body: `Stiff ${them}! ${They} works on for free, at half strength. If you do nothing, ${they} gives up in ${clock(left)} and you get nothing.`,
          }
        : {
            title: `${def.first}'S PATIENCE`,
            body: `In ${clock(left)} ${they} asks to be paid. That is the moment to stiff ${them}: you keep everything ${they} made you, and ${they} keeps working.`,
          };
    }
    if (turned) {
      const cost = shortMoney(member(state, id).earned);
      return {
        title: `${def.first} HAS TURNED`,
        body: `${def.exit === "promoted" ? "Promote" : "Fire"} ${them} now! In ${clock(left)} ${they} flips on you and takes ${cost}, or ${FLIP_LIMIT * 100}% of your cash if that is less.`,
      };
    }
    return {
      title: `${def.first}'S LOYALTY`,
      body: `It always runs out. In ${clock(left)} ${they} turns on you and starts costing you money. That is the moment to ${def.exit === "promoted" ? "promote" : "fire"} ${them}: it pays ${SEVERANCE.turned / SEVERANCE.loyal} times more. ${They} gives you ${sweatFor(def)} seconds to do it.`,
    };
  },

  payout: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { them, they } = PRONOUNS[def.they];
    const earned = shortMoney(member(state, id).earned);
    const now = shortMoney(severance(state, id));
    const verb = {
      promoted: "PROMOTE",
      stiffed: "STIFF",
      fired: "FIRE",
      fall: "FIRE",
      fades: "FIRE",
      family: "FIRE",
    }[def.exit];
    return {
      title: `${verb} ${them} FOR ${now}`,
      body:
        standing(state, id) === "turned"
          ? `The full amount ${they} made you, ${earned}, paid all over again. It will not get better than this.`
          : `${def.first} has made you ${earned} since you hired ${them}. ${verb[0]}${verb.slice(1).toLowerCase()} ${them} now for a quarter of it, or wait until ${they} turns and get all of it.`,
    };
  },

  fire: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them } = PRONOUNS[def.they];
    const turned = standing(state, id) === "turned";
    const now = shortMoney(severance(state, id));
    if (def.exit === "family") {
      return { title: "YOU CAN TRY", body: "You cannot fire family. A judge might, one day." };
    }
    if (def.exit === "stiffed") {
      return {
        title: turned ? "DO NOT PAY!" : "HOLD TO STIFF",
        body: `Saves you ${now}. ${They} works on for free, at half strength, for ${UNPAID.seconds} seconds. Then ${they} collapses and the seat is empty.`,
      };
    }
    if (def.exit === "promoted") {
      return {
        title: turned ? "PROMOTE NOW!" : "HOLD TO PROMOTE",
        body: `You do not fire this one. You promote. Give ${them} a grander title somewhere else. It pays ${now} over ${TRANSITION.seconds} seconds, as a transition, and frees the seat.`,
      };
    }
    return {
      title: turned ? "FIRE NOW!" : "HOLD TO FIRE",
      body: `Pays ${now} and frees the seat. ${turned ? "" : `${def.first} is still loyal, so there is no hurry. `}${They} takes your calls again after ${AWAY_SECONDS.fired} seconds, no worse than before.`,
    };
  },

  hire: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { level } = member(state, id);
    const { They, them } = PRONOUNS[def.they];
    const price = shortMoney(personPrice(state, id));
    const place = standing(state, id);
    if (place === "turned") {
      return TIPS.loyalty(state, id);
    }
    if (place === "away") {
      return {
        title: "NOT TAKING YOUR CALLS",
        body: `${They} will be back in ${clock(member(state, id).away)}. Try someone else.`,
      };
    }
    const deed = def.deeds?.[level];
    const title = place === "loyal" ? levelName(def, level + 1) : `HIRE ${def.name}`;
    const story = place === "loyal" && deed ? `${deed.note} ` : "";
    const gain =
      def.job.kind === "withdraw"
        ? `Withdraws ${shortMoney((level + 1) * denomination(state).value)} every ${SECONDS_PER_WITHDRAWAL} seconds.`
        : `${pitch(def, level + 1)}.`;
    const back = place === "available" && level > 0 ? ` You already know ${them}.` : "";
    return { title, body: `${story}${gain} Costs ${price}.${back}` };
  },

  next: (state: GameState): Tip => {
    const count = applicants(state).length;
    return {
      title: "SEE WHO ELSE IS WAITING",
      body: `${count} ${count === 1 ? "person wants" : "people want"} a seat. This shows you the next one.`,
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

  signature: (state: GameState): Tip => {
    const { name, signature } = era(state.era);
    return {
      title: signature?.name ?? name,
      body: `${signature?.note ?? ""} Ends this era, opens new things to buy, and every click pays another ${CLICK_SHARE * 100}% of a second's income.`,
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
