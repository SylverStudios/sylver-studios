import { raise, raisePrice, canAfford } from "../../src/economy/economy.ts";
import type { GameState } from "../../src/economy/economy.ts";
import {
  hire,
  candidates,
  cronyOf,
  isFull,
  personPrice,
  standing,
} from "../../src/economy/economy.ts";
import { isHeld, priceOf, works } from "../../src/mechanics/works/model.ts";
import { moreOffers, newOffers, take } from "../../src/mechanics/works/offers.ts";
import { thingsOf } from "../../src/mechanics/works/things.ts";
import {
  AS_HE_DID,
  foresees,
  HAND,
  HOPELESS,
  incomeOf,
  likes,
  onShow,
  raises,
  shop,
  SHREWD,
} from "../../src/playtest/player.ts";
import type { Habits, Mind, Wish } from "../../src/playtest/player.ts";
import { readerOf } from "./reader.ts";
import type { PlayerId } from "./roster.ts";

/** How he handles his people: what he pays for more of their work, and whether he takes anybody back. */
interface Boss {
  raises: "worthwhile" | "none" | "all";
  rehires: boolean;
}
const CAREFUL: Boss = { raises: "worthwhile", rehires: true };

/** How many new rows of each list somebody who thinks looks at. */
const ROWS = 4;
/** What he buys on top has to earn its price back in this share of the time that the rest of the era takes. */
const KEEN = 0.8;
/** Seconds somebody who stops to think stands still for each thing he buys. */
const PONDERS = 10;

type Choice = Wish & { must: boolean; isThing: boolean };

/** Those who have left do not take his calls. */
const withoutReturns = (state: GameState): GameState => ({
  ...state,
  cronies: Object.fromEntries(
    Object.entries(state.cronies).map(([id, crony]) => [
      id,
      state.gone.some((each) => each.id === id) ? { ...crony, away: Infinity } : crony,
    ]),
  ),
});

const everyRaise = (state: GameState): ReadonlyArray<Wish> =>
  state.working.flatMap((id) => {
    const price = raisePrice(state, id);
    return price === null || !canAfford(state, price)
      ? []
      : [{ price, back: 0, buy: (from: GameState) => raise(from, id) }];
  });

/** Everything he could want now, with how soon it earns its price back. */
function choices(state: GameState, habits: Habits, boss: Boss): ReadonlyArray<Choice> {
  const things = [
    ...newOffers(state, "build").slice(0, ROWS),
    ...newOffers(state, "once").slice(0, ROWS),
    ...moreOffers(state),
  ].map((offer) => ({
    price: offer.price,
    back:
      offer.how !== "new"
        ? foresees(state, offer)
        : offer.thing.kind === "finale"
          ? 1e9
          : offer.back,
    must: offer.how === "new",
    isThing: true,
    buy: (from: GameState) => take(from, offer),
  }));
  const others = [
    ...likes(boss.rehires ? state : withoutReturns(state), habits),
    ...{ worthwhile: () => raises(state, habits), none: () => [], all: () => everyRaise(state) }[
      boss.raises
    ](),
  ];
  return [...things, ...others.map((each) => ({ ...each, must: false, isThing: false }))];
}

/**
 * Reads every figure. Of any two things he takes first whichever gets him both of them sooner, and he
 * leaves out what would not earn its price back before the era is over.
 */
function think(state: GameState, habits: Habits, boss: Boss, once = false) {
  let now = state;
  let bought = false;
  while (!isHeld(now) && !(once && bought)) {
    const { cash } = now;
    const was = Math.max(0.001, incomeOf(now, habits));
    const { done } = works.of(now);
    const rest = thingsOf(now.era)
      .filter(({ id }) => !done.includes(id))
      .reduce((sum, thing) => sum + priceOf(now, thing), 0);
    const horizon = (Math.max(0, rest - cash) / was) * KEEN;
    const both = (a: Choice, b: Choice): number =>
      Math.max(0, a.price - cash) / was +
      Math.max(0, b.price - Math.max(0, cash - a.price)) / (was + a.price / a.back);
    const best = choices(now, habits, boss)
      .filter(({ must, back }) => must || back < horizon)
      .reduce<Choice | null>((had, each) => {
        if (!had) {
          return each;
        }
        const [first, second] = [both(each, had), both(had, each)];
        const sooner = Math.abs(first - second) < 1e-9 ? each.back < had.back : first < second;
        return sooner ? each : had;
      }, null);
    const after = best && canAfford(now, best.price) ? best.buy(now) : null;
    if (!best || !after) {
      break;
    }
    now = after;
    bought = best.isThing;
  }
  return { state: now, bought };
}

/** Everything that he could pay for this minute. */
function payable(state: GameState, peopleToo: boolean): ReadonlyArray<Omit<Wish, "back">> {
  const things = onShow(state).map((offer) => ({
    price: offer.price,
    buy: (from: GameState) => take(from, offer),
  }));
  const others = peopleToo
    ? [
        ...(isFull(state) ? [] : candidates(state))
          .filter(({ id }) => standing(state, id) === "available")
          .map(({ id }) => ({
            price: personPrice(state, id),
            buy: (from: GameState) => hire(from, id),
          })),
        ...everyRaise(state),
      ]
    : [];
  return [...things, ...others].filter(({ price }) => canAfford(state, price));
}

/** Buys whatever comes to hand, and never saves up. */
function grab(state: GameState, luck: () => number, peopleToo: boolean): GameState {
  let now = state;
  while (!isHeld(now)) {
    const all = payable(now, peopleToo);
    const after = all[Math.floor(luck() * all.length)]?.buy(now);
    if (!after) {
      break;
    }
    now = after;
  }
  return now;
}

/** The same numbers from 0 to 1 every time for the same seed. */
function luckFrom(seed: number): () => number {
  let dice = seed * 7919 + 1;
  return () => {
    dice = (Math.imul(dice, 1_103_515_245) + 12_345) >>> 0;
    return (dice >>> 8) / 2 ** 24;
  };
}

/** How somebody overlooks his people. All of it is in seconds but the share of them that he notices at all. */
interface Neglect {
  notices: number;
  late: number;
  again: number;
}

/** Buys well, and hires only those he has noticed and got round to. */
function neglecter(seed: number, given: Partial<Neglect>, habits: Partial<Habits> = {}): Player {
  const { notices, late, again }: Neglect = { notices: 1, late: 0, again: 0, ...given };
  const luck = luckFrom(seed + 1000);
  const up = new Map<string, number>();
  return [
    SHREWD,
    {
      ...habits,
      shops(state, his, seconds) {
        const free = candidates(state).filter(({ id }) => standing(state, id) === "available");
        const ids = new Set(free.map(({ id }) => id));
        for (const id of up.keys()) {
          if (!ids.has(id)) {
            up.delete(id);
          }
        }
        for (const id of ids) {
          if (!up.has(id)) {
            const back = state.gone.some((each) => each.id === id);
            up.set(id, back ? seconds + again : luck() < notices ? seconds + late : Infinity);
          }
        }
        const unseen = [...ids].filter((id) => seconds < up.get(id)!);
        const { cronies } = state;
        const hidden = Object.fromEntries(
          unseen.map((id) => [id, { ...cronyOf(state, id), away: Infinity }]),
        );
        const before = { ...state, cronies: { ...cronies, ...hidden } };
        const after = shop(before, his);
        if (after === before) {
          return state;
        }
        const shown = Object.entries(after.cronies).flatMap(([id, crony]) =>
          id in hidden
            ? id in cronies
              ? [[id, cronies[id]!] as const]
              : []
            : [[id, crony] as const],
        );
        return { ...after, cronies: Object.fromEntries(shown) };
      },
    },
  ];
}

/** A new player who has not understood how much they are worth. */
const NEGLECT: Neglect = { notices: 0.5, late: 90, again: 270 };

type Player = readonly [mind: Mind, habits: Partial<Habits>];

const thinker = (boss: Partial<Boss> = {}, habits: Partial<Habits> = {}): Player => [
  SHREWD,
  {
    ...habits,
    shops: (state, his) => think(state, his, { ...CAREFUL, ...boss }).state,
  },
];

function ponderer(): Player {
  let until = -Infinity;
  return [
    SHREWD,
    {
      looks: (seconds) => seconds < until,
      shops(state, habits, seconds) {
        const after = think(state, habits, CAREFUL, true);
        until = after.bought ? seconds + PONDERS : until;
        return after.state;
      },
    },
  ];
}

/** Clicks as fast as anybody until he owns something, and not once after that. */
const PATIENT: Partial<Habits> = { clicksPerSecond: 0, begins: HAND.clicksPerSecond };

/** Seconds that somebody who does one thing at a time takes to buy what he wants. */
const BUYS = 2;

/** The share of a game in which nothing is left to read or to buy. */
const GAPS = 0.33;

/** Does one thing at a time: he reads, or he buys, or he clicks this often because there is nothing else to do. */
function single(
  pace = 0,
  { skips = false, longer = 1, like }: { skips?: boolean; longer?: number; like?: Player } = {},
): Player {
  let until = -Infinity;
  const buys = like?.[1].shops ?? shop;
  const story = skips ? null : readerOf(longer);
  return [
    SHREWD,
    {
      ...like?.[1],
      clicksPerSecond: pace * (skips ? 1 : GAPS),
      pace,
      begins: pace || 3,
      ...story,
      looks: (seconds) => seconds < until,
      shops(state, habits, seconds) {
        const after = buys(state, habits, seconds);
        until = after === state ? until : seconds + BUYS;
        return after;
      },
    },
  ];
}

/** Who plays. Somebody who remembers or rolls dice starts afresh in every game. */
const MAKE: Readonly<Record<PlayerId, (seed: number) => Player>> = {
  good: () => [SHREWD, {}],
  thinks: () => thinker(),
  ponders: ponderer,
  grabs(seed) {
    const luck = luckFrom(seed);
    const well = (state: GameState, habits: Habits) =>
      grab(shop(state, { ...habits, buys: "nothing" }), luck, false);
    return [SHREWD, { shops: well }];
  },
  careless(seed) {
    const luck = luckFrom(seed);
    return [SHREWD, { shops: (state) => grab(state, luck, true) }];
  },
  "no-raises": () => thinker({ raises: "none" }),
  "all-raises": () => thinker({ raises: "all" }),
  "no-rehires": () => thinker({ rehires: false }),
  neglects: (seed) => neglecter(seed, NEGLECT, { raises: false, firesAfter: 15 }),
  ignores: (seed) => neglecter(seed, { notices: 0 }),
  "late-hires": (seed) => neglecter(seed, { late: NEGLECT.late }),
  "misses-half": (seed) => neglecter(seed, { notices: NEGLECT.notices }),
  "slow-rehires": (seed) => neglecter(seed, { again: NEGLECT.again }),
  "gives-no-raise": () => [SHREWD, { raises: false }],
  "lets-them-flip": () => [SHREWD, { fires: false }],
  fast: () => thinker({}, { clicksPerSecond: 10 }),
  "never-clicks": () => [SHREWD, PATIENT],
  reads: () => single(),
  "reads-more": () => single(0, { longer: 1.5 }),
  "reads-clicks-two": () => single(2),
  "reads-clicks-three": () => single(3),
  "reads-clicks-four": () => single(4),
  "skips-clicks-three": () => single(3, { skips: true }),
  "reads-grabs": (seed) => single(3, { like: MAKE.grabs(seed) }),
  "reads-careless": (seed) => single(3, { like: MAKE.careless(seed) }),
  "reads-all-raises": (seed) => single(3, { like: MAKE["all-raises"](seed) }),
  "reads-no-raises": (seed) => single(3, { like: MAKE["gives-no-raise"](seed) }),
  "reads-neglects": (seed) => single(3, { like: MAKE.neglects(seed) }),
  "reads-ignores": (seed) => single(3, { like: MAKE.ignores(seed) }),
  "reads-no-posts": () => single(3, { like: [SHREWD, { posts: false }] }),
  "in-order": () => [SHREWD, { buys: "order" }],
  "only-new": () => [SHREWD, { buys: "new" }],
  "as-he-did": () => [AS_HE_DID, {}],
  hopeless: () => [HOPELESS, { fires: false }],
};

export function player(id: PlayerId, seed: number): readonly [mind: Mind, habits: Habits] {
  const [mind, habits] = MAKE[id](seed);
  return [mind, { ...HAND, ...habits }];
}
