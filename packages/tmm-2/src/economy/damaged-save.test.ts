import { expect, it } from "vite-plus/test";
import { advance, createGame, rates } from "./economy.ts";
import type { Json, Slice } from "./mechanic.ts";
import { catchUp, deserialize, SAVE_VERSION } from "./save.ts";

/** Every mechanic in the middle of something. */
const BUSY = {
  posting: { typed: 90, posts: 4, nightPosts: 1, seen: ["https://x.com/a"], hushed: 20 },
  grift: { launches: { ties: 2 }, running: { ties: 3, "trump-ice": 5 }, collapses: 1 },
  heat: {
    heat: 80,
    trial: { id: "documents", seconds: 9, size: 1, delays: 0 },
    pending: { id: "hush-money", seconds: 9, size: 1.5, delays: 1 },
    shouting: 2,
    owed: 500,
    frozen: "casino",
    frozenFor: 12,
    inNews: "4000-lawsuits",
    heard: ["4000-lawsuits"],
    tried: ["documents"],
  },
  visitors: {
    seed: 9,
    now: "thirteen-cents",
    left: 5,
    hits: 1,
    stalled: 3,
    pen: 4,
    debt: 50,
    due: 6,
    caught: { "thirteen-cents": 1 },
    told: { n: 1, id: "thirteen-cents", words: "", pay: 1, good: true, times: 0 },
  },
  cabinet: { idle: 2, told: { n: 1, id: "roy-cohn", seconds: 4 } },
  bankruptcy: { filings: 1, stiffed: 9, runs: [{ seconds: 60, states: 3, finished: false }] },
  "golden-age": { named: ["seattle-tower"], crew: 5, won: null, seen: false },
} satisfies Record<string, Slice>;

const JUNK: ReadonlyArray<Json> = ["nobody", "constructor", "", -1, 0, 0.01, 1e300, null, [], {}];

const isSlice = (value: Json): value is Slice =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every copy of it with one thing replaced by junk, or one more thing in it than there should be. */
function* damaged(value: Json): Generator<Json> {
  yield* JUNK;
  if (isSlice(value)) {
    yield { ...value, nobody: 1 };
    for (const [key, each] of Object.entries(value)) {
      for (const worse of damaged(each)) {
        yield { ...value, [key]: worse };
      }
    }
  } else if (Array.isArray(value)) {
    yield [...value, "nobody"];
  }
}

const SAVES = Object.entries(BUSY).flatMap(([id, slice]) =>
  [...damaged(slice)].map((worse) => ({ ...BUSY, [id]: worse })),
);

/** Before any mechanic opens, while cases are heard, and once everything is open. */
it.each(["trust-fund-kid", "exile", "golden-age"])(
  "plays on from any damaged save in %s",
  (era) => {
    for (const mechanics of SAVES) {
      const state = { cash: 1e6, lifetimeEarned: 1e9, properties: { casino: { owned: 9 } } };
      const raw = JSON.stringify({
        version: SAVE_VERSION,
        savedAt: 0,
        state: { ...state, era, mechanics },
      });
      const loaded = deserialize(raw);
      const played = loaded && advance(advance(loaded.state, 1), 15);
      const what = JSON.stringify(mechanics);
      expect(played && rates(played).perSecond, what).toBeGreaterThanOrEqual(0);
      expect(played?.cash, what).toBeGreaterThanOrEqual(0);
    }
  },
);

/** Visitors were called events until version 4, and could be damaged then too. */
it("reads any damaged save from before visitors had their name", () => {
  const { visitors, ...others } = BUSY;
  for (const events of damaged(visitors)) {
    for (const mechanics of [{ ...others, events }, events]) {
      const state = { cash: 5, lifetimeEarned: 9, era: "casinos", effects: [events], mechanics };
      const loaded = deserialize(JSON.stringify({ version: 3, savedAt: 0, state }));
      expect(loaded?.state.cash, JSON.stringify(events)).toBe(5);
    }
  }
});

it("works out half a day away in a blink, whatever was going on", () => {
  const state = { ...createGame(), era: "exile", properties: { casino: { owned: 9 } } };
  const mechanics = {
    ...BUSY,
    heat: { ...BUSY.heat, trial: { id: "documents", seconds: 0.01, size: 1, delays: 0 } },
  };
  const loaded = deserialize(
    JSON.stringify({ version: SAVE_VERSION, state: { ...state, mechanics } }),
  )!;
  const start = performance.now();
  expect(catchUp(loaded.state, 0, 12 * 3_600_000).earned).toBeGreaterThan(0);
  expect(performance.now() - start).toBeLessThan(500);
});
