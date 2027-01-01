// One worker of `pnpm simulate`: plays whole games, one after the other, and measures them.
import { parentPort } from "node:worker_threads";
import { canAfford, rates } from "../../src/economy/economy.ts";
import type { GameState } from "../../src/economy/economy.ts";
import { eraIndex, ERAS } from "../../src/economy/eras.ts";
import { mechanics } from "../../src/economy/mechanics.ts";
import { isHeld, works } from "../../src/mechanics/works/model.ts";
import { incomeOf, onShow, run } from "../../src/playtest/player.ts";
import { remember, RENT } from "./memory.ts";
import { player } from "./players.ts";
import type { PlayerId } from "./roster.ts";
import { watchTake } from "./watched.ts";

export interface Job {
  player: PlayerId;
  seed: number;
}

/** One era of one game. */
export interface EraFigures {
  /** Minutes from its start to its end. Null when it never ended. */
  minutes: number | null;
  /** Things bought a minute, of the minutes in which anything was for sale. */
  purchases: number;
  /** Things bought a minute in the first, the second and the last third of it. */
  thirds: ReadonlyArray<number>;
  /** After a purchase, the median seconds until he can pay for something in the shop. */
  wait: number;
  /** The median price of a purchase, in seconds of all that he makes. */
  price: number;
  /** The share of the money he makes that his own clicks bring in, from 0 to 1. */
  clicked: number;
}

export interface Game extends Job {
  won: boolean;
  /** Minutes in all. Null when it never ended. */
  minutes: number | null;
  /** The longest there was nothing to buy, decide or press, in seconds. */
  dull: number;
  clicks: number;
  /** How often he had clicked when he bought his first thing. */
  opening: number;
  /** Minutes in which he was clicking. */
  clicking: number;
  /** Minutes he spent reading, for one who does. */
  read: number;
  eras: ReadonlyArray<EraFigures>;
}

const STEP = 0.5;

const median = (all: ReadonlyArray<number>): number => {
  const sorted = all.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

for (const mechanic of MEMORY ? mechanics() : []) {
  const income = mechanic.income?.bind(mechanic);
  if (mechanic.slot.id === works.id && income) {
    const known = remember("income in mechanics/works/model.ts", income, RENT);
    mechanic.income = (state) => known(state, works.id);
  }
}

function play({ player: id, seed }: Job): Game {
  const [mind, habits] = player(id, seed);
  const tally = ERAS.map(() => ({
    free: 0,
    waits: Array<number>(),
    prices: Array<number>(),
    at: Array<number>(),
    clicked: 0,
    made: 0,
  }));
  /** The last moment, and what a click brought in then. */
  let was: { state: GameState; perClick: number } | null = null;
  /** The last purchase, while he has not been able to pay for anything since. */
  let opening: number | null = null;
  let clicking = 0;
  let since: { era: number; waited: number } | null = null;
  watchTake((before, { price }) => {
    const era = eraIndex(before.era);
    opening ??= before.clicks;
    tally[era]!.at.push(before.seconds);
    tally[era]!.prices.push(price / incomeOf(before, habits));
    since = { era, waited: 0 };
  });
  const { eras, dull, read, state } = run(mind, habits, seed, (now) => {
    const his = tally[eraIndex((was?.state ?? now).era)]!;
    if (was) {
      clicking += now.clicks > was.state.clicks ? STEP : 0;
      his.clicked += (now.clicks - was.state.clicks) * was.perClick;
      his.made += now.lifetimeEarned - was.state.lifetimeEarned;
    }
    was = { state: now, perClick: rates(now).perClick };
    const { ending, count, returned } = works.of(now);
    if (isHeld(now)) {
      return false;
    }
    if (ending !== null || count !== null || returned !== null) {
      since = null;
      return false;
    }
    tally[eraIndex(now.era)]!.free += STEP;
    if (since && onShow(now).some(({ price }) => canAfford(now, price))) {
      tally[since.era]!.waits.push(since.waited);
      since = null;
    } else if (since) {
      since.waited += STEP;
    }
    return false;
  });
  const won = works.of(state).won !== null;
  return {
    player: id,
    seed,
    won,
    minutes: won ? eras.reduce((sum, each) => sum + each, 0) : null,
    dull,
    clicks: state.clicks,
    opening: opening ?? 0,
    clicking: clicking / 60,
    read: read / 60,
    eras: eras.map((minutes, i) => {
      const { free, waits, prices, at, clicked, made } = tally[i]!;
      const start = state.eraStarts[i]!;
      return {
        minutes: Number.isFinite(minutes) ? minutes : null,
        purchases: prices.length / (free / 60),
        thirds: [0, 1, 2].map(
          (third) =>
            at.filter(
              (when) => Math.min(2, Math.floor(((when - start) / 60 / minutes) * 3)) === third,
            ).length /
            (minutes / 3),
        ),
        wait: median(waits),
        price: median(prices),
        clicked: made > 0 ? clicked / made : 0,
      };
    }),
  };
}

parentPort?.on("message", (job: Job) => parentPort?.postMessage(play(job)));
