import { CLICK_SHARE, PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import {
  AWAY_SECONDS,
  FLIP_LIMIT,
  person,
  SEATS,
  SECONDS_PER_WITHDRAWAL,
  SEVERANCE,
  SWEAT_SECONDS,
} from "../economy/cabinet.ts";
import type { PersonDef } from "../economy/cabinet.ts";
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
  worth,
  yieldOf,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { era } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { gildedCount } from "../economy/territory.ts";
import { FACTS } from "./story.ts";
import { clock, factor, money, rate, shortMoney } from "../economy/format.ts";

export interface Tip {
  title: string;
  body: string;
}

const PRONOUNS = {
  he: { They: "He", they: "he", them: "him" },
  she: { They: "She", they: "she", them: "her" },
};

/** Says it the way people do: "$3.10 a second". */
const perSecond = (amount: number): string =>
  rate(Math.abs(amount)).toLowerCase().replace("/sec", " a second");

const levelName = ({ deeds, level }: PersonDef, at: number): string =>
  deeds?.[at - 1]?.name ?? `${level} ${at}`;

/** What someone does, in a few words. */
export function pitch({ job }: PersonDef, level: number): string {
  if (job.kind === "withdraw") {
    return "Clicks for you";
  }
  const target = { click: "Clicks pay", property: "Rent pays", all: "Everything pays" }[
    job.target as string
  ];
  return `${target} ${factor(1 + job.perLevel * level)}`;
}

/** What every compact label on the screen means, and what it is doing for you right now. */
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
    const now = `A click on Trump pays you ${shortMoney(perClick)} now`;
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

  gilded: (state: GameState): Tip => ({
    title: "GILDING AMERICA",
    body: `A state turns gold when something of yours has really been there. ${gildedCount(state.gilded)} of 50 so far, and together they raise every rent by ${Math.round((statesBonus(state) - 1) * 100)}%.`,
  }),

  seats: (state: GameState): Tip => {
    const waiting = applicants(state).filter(({ id }) => standing(state, id) === "available");
    const open = state.seats.filter((id) => id === null).length;
    const list = waiting
      .map((def) => `${def.name}: ${pitch(def, member(state, def.id).level + 1).toLowerCase()}`)
      .join(". ");
    const room = open
      ? `${open} of your ${SEATS} seats ${open === 1 ? "is" : "are"} empty.`
      : `Only ${SEATS} people fit. To bring in someone new, fire someone.`;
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
    const what = { click: "Clicks", property: "Rent", all: "All your income" }[
      def.job.target as string
    ];
    const effect = [
      Math.abs(made.perSecond) > 1e-9 && perSecond(made.perSecond),
      Math.abs(made.perClick) > 1e-9 && `${shortMoney(Math.abs(made.perClick))} a click`,
    ].filter(Boolean);
    const size = effect.length > 0 ? effect.join(" and ") : "nothing yet";
    return turned
      ? {
          title: `${def.first} IS COSTING YOU`,
          body: `${what} should be higher. While ${they} sweats you lose ${size}. Fire ${them} to stop it.`,
        }
      : {
          title: `${what} ${factor(boost(state, def))}`,
          body: `${what} ${what === "Clicks" ? "are" : "is"} multiplied by ${boost(state, def)} while ${def.first} is here. That earns you ${size} more. ${They} gets better with every ${def.level.toLowerCase()}.`,
        };
  },

  level: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { level } = member(state, id);
    const deed = def.deeds?.[level - 1];
    const story = deed
      ? `${deed.name}: ${deed.note}`
      : def.job.kind === "withdraw"
        ? "The New York Times counted 295 streams of money from Fred to Donald."
        : `Each ${def.level.toLowerCase()} makes ${PRONOUNS[def.they].them} stronger.`;
    return {
      title: `${def.level} ${level}`,
      body: `${story} Next: ${levelName(def, level + 1)}, ${shortMoney(personPrice(state, id))}. ${def.first} keeps the level if you fire ${PRONOUNS[def.they].them}.`,
    };
  },

  loyalty: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They, they, them } = PRONOUNS[def.they];
    const left = clock(secondsLeft(state, id));
    if (standing(state, id) === "turned") {
      const cost = shortMoney(member(state, id).earned);
      return {
        title: `${def.first} HAS TURNED`,
        body: `Fire ${them} now! In ${left} ${they} flips on you and takes ${cost}, or ${FLIP_LIMIT * 100}% of your cash if that is less.`,
      };
    }
    return {
      title: `${def.first}'S LOYALTY`,
      body: `It always runs out. In ${left} ${they} turns on you and starts costing you money. That is the moment to fire ${them}: it pays ${SEVERANCE.turned / SEVERANCE.loyal} times more. ${They} gives you ${SWEAT_SECONDS} seconds to do it.`,
    };
  },

  payout: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { them, they } = PRONOUNS[def.they];
    const earned = shortMoney(member(state, id).earned);
    const now = shortMoney(severance(state, id));
    return {
      title: `FIRE ${them} FOR ${now}`,
      body:
        standing(state, id) === "turned"
          ? `The full amount ${they} made you, ${earned}, paid all over again. It will not get better than this.`
          : `${def.first} has made you ${earned} since you hired ${them}. Fire ${them} now for a quarter of it, or wait until ${they} turns and get all of it.`,
    };
  },

  fire: (state: GameState, id: string): Tip => {
    const def = person(id);
    const { They } = PRONOUNS[def.they];
    const turned = standing(state, id) === "turned";
    const now = shortMoney(severance(state, id));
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
