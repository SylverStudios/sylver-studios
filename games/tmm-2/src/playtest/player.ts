import { canGo, PEOPLE, person, placesIn, START } from "../economy/cronies.ts";
import {
  advance,
  canAfford,
  candidates,
  click,
  createGame,
  cronyOf,
  fire,
  has,
  hire,
  isFull,
  personPrice,
  raise,
  raisePrice,
  rates,
  rouse,
  secondsLeft,
  severance,
  standing,
  strengthOf,
  workingCronies,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { press } from "../mechanics/visitors/model.ts";
import { post } from "../mechanics/posting/model.ts";
import { RULES } from "../mechanics/visitors/rules.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { dilemmaOf } from "../mechanics/works/dilemmas.ts";
import { CLICK } from "../economy/balance.ts";
import { MORE, UPGRADE } from "../mechanics/works/balance.ts";
import { upgradeFor } from "../mechanics/works/upgrades.ts";
import { buffOf } from "../mechanics/works/buffs.ts";
import type { Answer, Effects, Outcome } from "../mechanics/works/dilemmas.ts";
import {
  answer,
  dollarsFor,
  fameOf,
  forSale,
  isHeld,
  moreOf,
  onTheTable,
  priceOf,
  putAway,
  runOf,
  sellsAgain,
  stakeIn,
  upgradePrice,
  works,
  yieldOf,
} from "../mechanics/works/model.ts";
import { moreOffers, multiplier, newOffers, take } from "../mechanics/works/offers.ts";
import type { Offer } from "../mechanics/works/offers.ts";
import { isThing, thingOf, thingsOf } from "../mechanics/works/things.ts";
import { fightCost, nextFight, pickFight, take as accept } from "../mechanics/second-term/model.ts";
import { isOffered } from "../mechanics/second-term/slot.ts";
import type { Thing } from "../mechanics/works/things.ts";

/** How somebody who clicks so often makes up his mind: the higher an answer scores, the sooner he gives it. */
export type Mind = (state: GameState, answer: Answer, clicksPerSecond: number) => number;

/** How long a change to what a thing pays goes on counting. */
const AHEAD = 120;
/** He sees this many of what is new, of what he can put more into, and of what happens once. */
const SHOWN = { build: 2, more: 3, once: 2 };

/** What a thing of his adds to his income in a second, all in all, over the next while. */
function gainOf(state: GameState, thing: Thing): number {
  const { kind, lump, seconds, income, fame } = thing;
  const famous = ((rates(state).mechanics[works.id] ?? 0) * fame) / (100 + fameOf(state));
  const pays = (kind === "product" ? income : yieldOf(state, thing)) * multiplier(state);
  return famous + lump / AHEAD + (kind === "product" ? (pays * seconds) / 2 / AHEAD : pays);
}

/** What his merchandise would bring if it sold all over again. */
function sales(state: GameState, { infamy = 0 }: Effects): number {
  const all = rates(state).mechanics[works.id] ?? 0;
  const { done } = works.of(state);
  const plain = done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  return infamy > 0 && plain > 0
    ? done
        .map(thingOf)
        .filter(sellsAgain)
        .reduce(
          (sum, each) =>
            sum + ((each.income * all) / plain) * (each.seconds / 2) * (1 - runOf(state, each)),
          0,
        )
    : 0;
}

/** What a buff is worth, in seconds of what he owns. */
function buffed({ buff }: Effects, clicked: number): number {
  if (!buff) {
    return 0;
  }
  const { target, multiplier: times } = buffOf(buff.id);
  const share = target === "click" ? clicked : ["all", "works"].includes(target) ? 1 + clicked : 0;
  return (times - 1) * buff.seconds * share;
}

/** What an outcome is worth to him, in dollars. What he owns pays once by itself, and again with every click. */
function worthOf(state: GameState, { effects }: Outcome, clicksPerSecond: number): number {
  const clicked = CLICK.share * clicksPerSecond;
  const { open } = works.of(state);
  const gains = open && isThing(open.thing) ? gainOf(state, thingOf(open.thing)) : 0;
  const lasting = sales(state, effects) + ((effects.pays ?? 1) - 1) * gains * AHEAD;
  const all = rates(state).mechanics[works.id] ?? 0;
  return dollarsFor(state, effects) + lasting * (1 + clicked) + buffed(effects, clicked) * all;
}

/** What an answer is worth on average, given its odds. */
export const chances: Mind = (state, { outcomes }, clicksPerSecond) =>
  outcomes.reduce(
    (sum, each) => sum + (each.odds / 100) * worthOf(state, each, clicksPerSecond),
    0,
  );

/** Answers everything the way he really did. */
export const AS_HE_DID: Mind = (_, { really }) => (really ? 1 : 0);
/** Always takes the best odds. */
export const SHREWD: Mind = chances;
/** Always takes the worst. */
export const HOPELESS: Mind = (state, each, clicksPerSecond) =>
  -chances(state, each, clicksPerSecond);
/** Never gambles, if there is another way. */
export const CAUTIOUS: Mind = (_, { outcomes }) => -outcomes.length;

/** Whatever earns its price back soonest, the first thing in the shop that he can pay for, whatever is new and cheapest, or no thing at all, only people. */
export type Buys = "best" | "order" | "new" | "nothing";

export interface Habits {
  clicksPerSecond: number;
  /** Seconds from when somebody has turned until he has fired them. */
  firesAfter: number;
  shopsEvery: number;
  reads: { every: number; seconds: number };
  /** Whether he fires anybody. If not, they all flip on him. */
  fires: boolean;
  /** Seconds to read a card before answering it, and then to read what came of it. */
  decides: number;
  buys: Buys;
  /** Whether he posts as soon as he has typed enough. */
  posts: boolean;
  /** For the players of `pnpm simulate` alone: how he shops instead, and whether he only looks at the moment. */
  shops?: (state: GameState, habits: Habits, seconds: number) => GameState;
  looks?: (seconds: number) => boolean;
  /** Seconds of reading that have come up, during which he does nothing else, and how long each card takes him. */
  reader?: (state: GameState) => number;
  readsCard?: (state: GameState) => number;
  /** For somebody who only clicks now and then: how often he does while he is at it. `clicksPerSecond` is what that comes to all in all. */
  pace?: number;
  /** How fast he clicks until he owns something, if that is not how fast he goes on. */
  begins?: number;
  /** False if he never gives a raise. */
  raises?: boolean;
}
/** One hand on one mouse, reading as it goes. */
export const HAND: Habits = {
  clicksPerSecond: 4,
  firesAfter: 4,
  fires: true,
  shopsEvery: 3,
  reads: { every: 5, seconds: 1.2 },
  decides: 6,
  buys: "best",
  posts: true,
};

export interface Run {
  /** Minutes in each era. Infinity if it never ended. */
  eras: Array<number>;
  state: GameState;
  /** The longest there was nothing he could buy or decide, and nobody to press, in seconds. */
  dull: number;
  /** Seconds he spent reading, for one who does. */
  read: number;
}

/** He likes to see something new. Once he has the money, he buys it as if it paid for itself in this many seconds. */
const CURIOUS = 60;
/** Putting more in has to earn its price back in this share of the time it would take to save up for the rest. */
const KEEN = 0.8;
const STEP = 0.5;
const NOON = 12;
const TOO_LONG = 12 * 60 * 60;
/** Of what he has he looks at golden upgrades first, and then at whatever adds most. Every row says how much. */
const byWorth = (a: Offer, b: Offer): number =>
  Number(b.how === "upgrade") - Number(a.how === "upgrade") || b.gain - a.gain;
/** What he looks at in the shop. */
export const onShow = (state: GameState): ReadonlyArray<Offer> => [
  ...newOffers(state, "build").slice(0, SHOWN.build),
  ...moreOffers(state).toSorted(byWorth).slice(0, SHOWN.more),
  ...newOffers(state, "once").slice(0, SHOWN.once),
];

/** Whether there is anything at all that he could press besides himself. */
export const isBusy = (state: GameState): boolean =>
  isHeld(state) ||
  visitors.of(state).now !== null ||
  isOffered(state) ||
  (nextFight(state) !== null && has(state, fightCost(state))) ||
  onShow(state).some(({ price }) => canAfford(state, price)) ||
  PEOPLE.some(({ id }) => standing(state, id) === "turned" || hire(state, id) !== null);

/** How soon more of a thing earns its price back, if its upgrade is what he is after. */
export function foresees(state: GameState, { thing, how, gain, back }: Offer): number {
  const { needs = 0 } = upgradeFor(thing.id) ?? {};
  const has = stakeIn(state, thing);
  if (how !== "more" || needs <= has) {
    return back;
  }
  let cost = upgradePrice(state, thing);
  for (let i = 0; i < needs - has; i++) {
    cost += moreOf(state, thing) * MORE.grows ** i;
  }
  return Math.min(back, cost / (gain * (needs * UPGRADE.times - has)));
}

/** Buys what he likes best, and saves up for it if he must. His people he hires for what they bring in, whatever else he does. */
export function shop(state: GameState, habits: Habits): GameState {
  const { buys } = habits;
  const income = (each: GameState): number => incomeOf(each, habits);
  let now = state;
  while (!isHeld(now)) {
    const was = income(now);
    const last = forSale(now, "build")[0]?.kind === "finale";
    const people = [...likes(now, habits)];
    if (habits.raises !== false) {
      people.push(...raises(now, habits));
    }
    const rest = thingsOf(now.era)
      .filter(({ id }) => !works.of(now).done.includes(id))
      .reduce((sum, thing) => sum + priceOf(now, thing), 0);
    const seen = onShow(now).filter(({ how }) => buys !== "new" || how === "new");
    const first = seen.find(({ price }) => canAfford(now, price));
    const liked =
      SIMULATED && buys === "nothing"
        ? []
        : buys === "best"
          ? seen.filter(({ how, back }) => how === "new" || back < (rest / was) * KEEN)
          : buys === "order"
            ? [first ?? seen[0]].filter((offer) => offer !== undefined)
            : seen.toSorted((a, b) => a.price - b.price).slice(0, 1);
    const things = liked.map((offer) => ({
      price: offer.price,
      buy: (from: GameState) => take(from, offer),
      back:
        offer.how === "new" && last
          ? 60
          : buys === "best"
            ? foresees(now, offer)
            : Math.min(CURIOUS, offer.back),
    }));
    const when = ({ back, price }: { back: number; price: number }): number =>
      back + Math.max(0, price - now.cash) / Math.max(was, 0.001);
    const best = [...things, ...people.filter(({ back }) => !last || back < 30)].toSorted(
      (a, b) => when(a) - when(b),
    )[0];
    if (!best || !canAfford(now, best.price)) {
      break;
    }
    const after = best.buy(now);
    if (!after) {
      break;
    }
    now = after;
  }
  return now;
}

/** What he makes in a second, with his clicks. */
export function incomeOf(state: GameState, { clicksPerSecond }: Habits): number {
  const { perClick, perSecond } = rates(state);
  return perClick * clicksPerSecond + perSecond;
}

/** Those who never go are worth having for about this long at a time. */
const LONG = 180;
/** What it is worth, as a share of what he makes, that firings pay more. */
const FIRINGS = 0.1;

/** What somebody is worth to him from now on, in dollars, whether he has them already or would have to pay. */
function worthOfCrony(state: GameState, id: string, habits: Habits): number {
  const def = person(id);
  const { job } = def;
  const has = state.working.includes(id);
  const without = { ...state, working: state.working.filter((each) => each !== id) };
  const plain = incomeOf(without, habits);
  const hired = {
    ...without,
    working: [...without.working, id],
    cronies: { ...state.cronies, [id]: { ...cronyOf(state, id), served: 0 } },
  };
  // Whoever makes things cheaper saves him that much of all that he spends, which is all that he makes.
  const adds =
    job.kind === "cuts"
      ? plain * (strengthOf(def, cronyOf(state, id).raises) - 1)
      : job.kind === "bursts"
        ? plain * FIRINGS * START.share
        : incomeOf(hired, habits) - plain;
  const stay = has ? Math.min(LONG, secondsLeft(state, id)) : Math.min(LONG, def.shelfLife);
  const share = canGo(def) ? 2 / Math.max(2, placesIn(state.era)) : 0;
  // Firing them now for a new one is worth less than waiting for the right moment.
  const early = has && canGo(def) ? severance(state, id) * 3 : 0;
  return adds * stay * (1 + share) + early - (has ? 0 : personPrice(state, id));
}

export type Wish = { price: number; back: number; buy: (state: GameState) => GameState | null };

/** Everybody who is worth it to him, as something to save up for. With no room left, somebody has to go for them. */
export function likes(state: GameState, habits: Habits): ReadonlyArray<Wish> {
  const [least] = isFull(state)
    ? workingCronies(state)
        .filter((def) => habits.fires && canGo(def) && standing(state, def.id) === "loyal")
        .map(({ id }) => ({ id, worth: worthOfCrony(state, id, habits) }))
        .toSorted((a, b) => a.worth - b.worth)
    : [];
  if (isFull(state) && !least) {
    return [];
  }
  const room = (from: GameState): GameState | null => (least ? fire(from, least.id) : from);
  return candidates(state)
    .filter(({ id }) => standing(state, id) === "available")
    .flatMap(({ id, shelfLife }) => {
      const net = worthOfCrony(state, id, habits) - (least?.worth ?? 0);
      const price = personPrice(state, id);
      const back = Math.min(CURIOUS, (price * Math.min(LONG, shelfLife)) / (net + price));
      const buy = (from: GameState): GameState | null => {
        const made = room(from);
        return made && !isFull(made) ? hire(made, id) : null;
      };
      return net > 0 ? [{ price, back, buy }] : [];
    });
}

/** Raises that pay for themselves in about the time that person stays, and is gone, and stays again. */
export const raises = (state: GameState, habits: Habits): ReadonlyArray<Wish> =>
  state.working.flatMap((id) => {
    const price = raisePrice(state, id);
    const after = raise({ ...state, cash: Infinity }, id);
    const gain = after ? incomeOf(after, habits) - incomeOf(state, habits) : 0;
    return price !== null && gain > 0 && price / gain < LONG * 2
      ? [{ price, back: price / gain, buy: (from: GameState) => raise(from, id) }]
      : [];
  });

/** Presses whatever is crossing the screen, the way a sensible player would. */
function catches(state: GameState): GameState {
  const { now, hits } = visitors.of(state);
  const rule = now === null ? undefined : RULES.get(now);
  return rule ? (press(state, rule.targets ? hits : (rule.sensible ?? 0)) ?? state) : state;
}

/** Gives the answer he likes best, whether he can pay for it or not, or puts the card away once he has seen the outcome. */
export function decide(state: GameState, mind: Mind, clicksPerSecond: number): GameState {
  const card = onTheTable(state);
  if (!card) {
    return state;
  }
  if (card.said) {
    return putAway(state) ?? state;
  }
  const { answers } = dilemmaOf(card.thing)!;
  const best = answers
    .map((each, i) => ({ i, each, likes: mind(state, each, clicksPerSecond) }))
    .toSorted((a, b) => b.likes - a.likes)[0];
  return (best && answer(state, best.i)) ?? state;
}

export function run(
  mind: Mind,
  habits: Habits,
  seed = 1,
  /** Sees every moment of it, and ends it there by returning true. */
  watch?: (state: GameState, seconds: number) => boolean,
): Run {
  const { clicksPerSecond, firesAfter, fires, shopsEvery, reads, decides } = habits;
  let state = works.put(visitors.put(createGame(), { seed }), { seed });
  let clicks = 0;
  let shopped = -Infinity;
  let reading = 0;
  let card = "";
  let [dull, bored] = [0, 0];
  let [owed, read] = [0, 0];
  const sweating = new Map<string, number>();
  for (let seconds = 0; seconds < TOO_LONG && works.of(state).won === null; seconds += STEP) {
    state = advance(state, STEP);
    if (watch?.(state, seconds)) {
      break;
    }
    const { open } = works.of(state);
    bored = isBusy(state) ? 0 : bored + STEP;
    dull = Math.max(dull, bored);
    const now = open ? `${open.thing} ${open.said ? 1 : 0}` : "";
    if (now !== card) {
      card = now;
      reading = SIMULATED && habits.readsCard && open ? habits.readsCard(state) : decides;
      read += SIMULATED && habits.readsCard && open ? reading : 0;
    }
    for (const { id } of PEOPLE) {
      const waited = standing(state, id) === "turned" ? (sweating.get(id) ?? 0) + STEP : 0;
      sweating.set(id, waited);
      if (fires && waited > firesAfter) {
        state = fire(state, id) ?? state;
      }
    }
    if (open) {
      reading -= STEP;
      state = reading > 0 ? state : decide(state, mind, clicksPerSecond);
      continue;
    }
    if (SIMULATED && habits.reader) {
      const more = habits.reader(state);
      owed += more;
      read += more;
    }
    // Somebody who never clicks still moves about, and opening a story counts, so he does not fall asleep.
    if (SIMULATED && (clicksPerSecond === 0 || habits.reader) && state.idle > 0) {
      state = rouse(state);
    }
    if (SIMULATED && owed > 0) {
      owed -= STEP;
      continue;
    }
    if (SIMULATED && habits.looks?.(seconds)) {
      continue;
    }
    if (seconds % (reads.every + reads.seconds) >= reads.every) {
      continue;
    }
    const owns = works.of(state).done.length > 0;
    const pace =
      SIMULATED && !owns ? (habits.begins ?? clicksPerSecond) : (habits.pace ?? clicksPerSecond);
    for (clicks += pace * STEP; clicks >= 1; clicks--) {
      state = click(state);
    }
    if (habits.posts) {
      state = post(state, NOON) ?? state;
    }
    state = catches(state);
    state = accept(state) ?? state;
    state = pickFight(state) ?? state;
    if (seconds - shopped >= shopsEvery) {
      shopped = seconds;
      state =
        SIMULATED && habits.shops ? habits.shops(state, habits, seconds) : shop(state, habits);
    }
  }
  const { eraStarts, seconds } = state;
  const eras = eraStarts.map((start, i) => ((eraStarts[i + 1] ?? seconds) - start) / 60);
  return {
    eras: works.of(state).won === null ? [...eras.slice(0, -1), Infinity] : eras,
    state,
    dull,
    read,
  };
}
