import type { Slice } from "./mechanic.ts";

/** Every mechanic in the middle of something, for tests. */
export const BUSY = {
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
