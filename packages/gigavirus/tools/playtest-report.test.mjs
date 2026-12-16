import { describe, expect, it } from "vite-plus/test";
import { load, md as mdEscape, parseArgs, render } from "./playtest-report.mjs";
import { ingest, openStore, validateBatch } from "./playtest-server.mjs";

const RUN = "run00000001";

function at(n) {
  return { at: n, run: RUN, stage: "dish" };
}

function seeded() {
  const db = openStore(":memory:");
  const events = [
    {
      type: "runStart",
      ...at(1),
      t: 0,
      seed: 7,
      attempt: 1,
      tier: 0,
      input: "touch",
      vw: 390,
      vh: 844,
      debug: false,
      bot: false,
    },
    { type: "stageStart", ...at(2), t: 0 },
    { type: "bandEnd", ...at(3), t: 20, band: 0, end: "grew", activeS: 20 },
    { type: "bandEnd", ...at(3), t: 40, band: 1, end: "death", activeS: 20 },
    { type: "dash", ...at(4), t: 21, phase: "feed", band: 1 },
    { type: "hit", ...at(5), t: 30, src: "amoeba", phase: "feed", band: 1 },
    { type: "death", ...at(6), t: 40, cause: "amoeba", atk: "claim", phase: "feed", band: 1 },
    {
      type: "stageEnd",
      ...at(7),
      t: 40,
      result: "death",
      feedS: 40,
      bossS: 0,
      dashes: 1,
      hits: 1,
      rimS: 10,
      wallS: 2,
      rimHits: 0,
      input: { touch: 40 },
    },
    {
      type: "runEnd",
      ...at(8),
      t: 40,
      result: "death",
      score: 99,
      cleared: 0,
      reached: "dish",
      cause: "amoeba",
      simS: 40,
    },
  ];
  ingest(
    db,
    validateBatch({
      v: 1,
      sid: "session0001",
      iid: "install0001",
      build: "abc1234",
      who: "Mo",
      seq: 0,
      events,
    }).batch,
  );
  return db;
}

describe("playtest report", () => {
  it("summarises runs per build and per tester", () => {
    const opts = parseArgs(["--db", ":memory:"]);
    const md = render(load(seeded(), opts), opts, ":memory:", new Date(0));
    expect(md).toContain("## Build abc1234 (1 runs)");
    expect(md).toContain("## Tester Mo (1 runs)");
    expect(md).toContain("| dish b1 | amoeba | claim | 1 |");
    expect(md).toContain("| dish | amoeba | 1 | 1.50 |");
    expect(md).toContain("| dish | touch | 1 | 1.50 | 1/1 |");
    expect(md).toContain("| dish | 25% | 5% | 0.00 | 2.00 |");
    expect(md).toContain("| dish | 20.0 (1) | –, 1 cut short | – | – | – |");
  });

  it("escapes text from the database before it reaches the Markdown", () => {
    expect(mdEscape("a|b")).toBe(String.raw`a\|b`);
    expect(mdEscape("<img src=x>")).toBe(String.raw`\<img src=x\>`);
    expect(mdEscape("[x](http://y)")).toBe(String.raw`\[x\](http://y)`);
    expect(mdEscape("two\nlines")).toBe("two lines");
    expect(mdEscape(4.5)).toBe("4.5");
  });

  it("leaves bot and debug runs out unless asked", () => {
    const db = seeded();
    db.prepare("UPDATE runs SET bot = 1").run();
    expect(load(db, parseArgs(["--db", "x"]))).toHaveLength(0);
    expect(load(db, parseArgs(["--db", "x", "--bots"]))).toHaveLength(1);
  });
});
