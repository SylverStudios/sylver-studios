import { expect, it } from "vite-plus/test";
import { BUSY } from "./busy.ts";
import { advance, createGame, rates } from "./economy.ts";
import type { Json, Slice } from "./mechanic.ts";
import { catchUp, deserialize, SAVE_VERSION } from "./save.ts";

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
  const { cash } = loaded.state;
  expect(catchUp(loaded.state, 0, 12 * 3_600_000).cash).toBeGreaterThan(cash);
  expect(performance.now() - start).toBeLessThan(500);
});
