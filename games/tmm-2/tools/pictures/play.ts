// Bundled with the rules of the game by `pnpm pictures --play-saves`, which says where the saves go.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GameState } from "../../src/economy/economy.ts";
import { eraIndex, ERAS } from "../../src/economy/eras.ts";
import type { EraId } from "../../src/economy/eras.ts";
import { ACHIEVEMENTS } from "../../src/mechanics/achievements/list.ts";
import { achievements } from "../../src/mechanics/achievements/slot.ts";
import { posting } from "../../src/mechanics/posting/slot.ts";
import { reading } from "../../src/mechanics/reading/model.ts";
import { JUDGES } from "../../src/mechanics/second-term/facts.ts";
import { secondTerm } from "../../src/mechanics/second-term/slot.ts";
import { visitors } from "../../src/mechanics/visitors/slot.ts";
import { isHeld, works } from "../../src/mechanics/works/model.ts";
import { thingsOf } from "../../src/mechanics/works/things.ts";
import { HAND, run, SHREWD } from "../../src/playtest/player.ts";

/** Longer than anybody takes over a picture. */
const NEVER = 1e6;

/** The same game with nothing about to happen in it: nobody crosses the screen, asks, gives or turns. */
const calm = (state: GameState): GameState =>
  [
    (each: GameState) => works.put(each, { waiting: [], news: [], quiet: NEVER }),
    (each: GameState) => visitors.put(each, { ...visitors.initial, seed: 7, wait: NEVER }),
    (each: GameState) => posting.put(each, { typed: 0, left: 0 }),
    (each: GameState) => reading.put(each, { unread: [], news: [], told: 0, held: true }),
    (each: GameState) =>
      achievements.put(each, {
        earned: Object.fromEntries(ACHIEVEMENTS.map(({ id }) => [id, 1])),
        fresh: [],
        unopened: [],
      }),
    (each: GameState) =>
      secondTerm.put(each, {
        now: null,
        wait: NEVER,
        news: [],
        judges: Object.fromEntries(JUDGES.map(({ id }) => [id, NEVER])),
      }),
  ].reduce<GameState>((now, change) => change(now), {
    ...state,
    effects: [],
    idle: 0,
    cronies: Object.fromEntries(
      Object.entries(state.cronies).map(([id, crony]) => [
        id,
        state.working.includes(id) ? { ...crony, served: Math.min(crony.served, 5) } : crony,
      ]),
    ),
  });

/** One good player's game, halfway through each era. */
function halfway(): ReadonlyMap<EraId, GameState> {
  const found = new Map<EraId, GameState>();
  run(SHREWD, HAND, 1, (state) => {
    const { done, ending, count, returned } = works.of(state);
    const all = thingsOf(state.era);
    const has = all.filter(({ id }) => done.includes(id)).length;
    const busy = isHeld(state) || ending !== null || count !== null || returned !== null;
    if (!found.has(state.era) && has >= all.length / 2 && state.cash > 0 && !busy) {
      found.set(state.era, calm(state));
    }
    return found.size === ERAS.length;
  });
  return new Map([...found].toSorted(([a], [b]) => eraIndex(a) - eraIndex(b)));
}

for (const [era, state] of halfway()) {
  const save = join(process.argv[2] ?? ".", `${era}.json`);
  writeFileSync(save, `${JSON.stringify(state, null, 2)}\n`);
  process.stdout.write(`${save}\n`);
}
