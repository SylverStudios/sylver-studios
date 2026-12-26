import { describe, expect, it } from "vite-plus/test";
import { load, md as mdEscape, parseArgs, render } from "./playtest-report.mjs";
import { ingest, openStore, validateBatch } from "./playtest-server.mjs";

const RUN = "run00000001";

function at(n) {
  return { at: n, run: RUN, stage: "dish" };
}

function gatedHit(t, cue, creditMs, need, visibleMs, railMs, inheritMs = 0) {
  return {
    type: "hit",
    ...at(5),
    t,
    src: "glia",
    phase: "feed",
    band: 1,
    cue,
    creditMs,
    need,
    visibleMs,
    railMs,
    inheritMs,
    reversal: 0.5625,
  };
}

function seeded(extra = []) {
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
    ...extra,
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

/** The first E2E run's stage totals and a few attacks, ingested through the real validator. */
function e2eRun() {
  const db = openStore(":memory:");
  const attack = (n, fields) => ({
    type: "attack",
    ...at(10 + n),
    t: 100 + n,
    id: n,
    actor: "rotifer",
    kind: "inhale",
    end: 100 + n,
    out: "nohit",
    gap: 10,
    ...fields,
  });
  const events = [
    { type: "runStart", ...at(1), t: 0, seed: 5, attempt: 1, tier: 0, debug: false, bot: false },
    { type: "stageStart", ...at(2), t: 0 },
    attack(1, { start: 10, rel: 11.5, readMs: 600, covMs: 0 }),
    attack(2, { start: 20, rel: 20.6, readMs: 400, covMs: 0 }),
    attack(3, { start: 30, rel: null, readMs: null, covMs: null, out: "gone" }),
    attack(4, { start: 40, rel: null, readMs: 13_833, covMs: 0, out: "gone" }),
    attack(5, { start: 50, rel: 50, readMs: 0, covMs: 0 }),
    {
      type: "stageEnd",
      ...at(90),
      t: 175.23,
      result: "death",
      dur: 175.23,
      feedS: 114.64,
      bossS: 60.58,
      dashes: 44,
      hits: 4,
      rimS: 36.38,
      wallS: 10.87,
      rimHits: 2,
      input: { touch: 175.22 },
    },
  ];
  const checked = validateBatch({
    v: 1,
    sid: "session0001",
    iid: "install0001",
    build: "d9ecf24",
    who: "E2E",
    seq: 0,
    events,
  });
  ingest(db, checked.batch);
  return { db, rejected: checked.rejected };
}

describe("playtest report", () => {
  it("measures wall and rim time against feed and boss time together", () => {
    const { db, rejected } = e2eRun();
    expect(rejected).toBe(0);
    const opts = parseArgs(["--db", ":memory:", "--only", "all"]);
    const md = render(load(db, opts), opts, ":memory:", new Date(0));
    expect(md).toContain("| dish | 21% | 6% | 3.30 | 0.86 |");
  });

  it("counts every short on-screen read among measured gated hits and names what else was credited", () => {
    const { inheritMs: _, ...older } = gatedHit(36, "visible", 1300, 1140, 100, 1200);
    const db = seeded([
      gatedHit(31, "visible", 1300, 1140, 600, 700),
      gatedHit(32, "visible", 1200, 1140, 1200, 0),
      gatedHit(33, "edge", 1300, 1250, 0, 1300),
      gatedHit(34, "visible", 1217, 1208, 417, 0, 800),
      gatedHit(35, "visible", 1300, 1140, 500, 300),
      gatedHit(37, "visible", 1217, 1208, 400, 0, 800),
      older,
    ]);
    const opts = parseArgs(["--db", ":memory:", "--only", "all"]);
    const md = render(load(db, opts), opts, ":memory:", new Date(0));
    expect(md).toContain("| dish | 6 | 5 | 83% | 1 | 2 | 2 |");
    expect(md).toContain("| dish | edge rail only | 1 | 0.00 | 1.30 | 0.00 / 1.30 / 1.30 / 1.25 |");
    expect(md).toContain("| dish | rail | 1 | 0.60 | 0.70 | 0.60 / 0.70 / 1.30 / 1.14 |");
    expect(md).toContain(
      "| dish | rail + earlier sight | 1 | 0.50 | 0.30 | 0.50 / 0.30 / 1.30 / 1.14 |",
    );
    expect(md).toContain("| dish | shooter's tell | 2 | 0.41 | 0.00 | 0.40 / 0.00 / 1.22 / 1.21 |");
    const plain = render(load(seeded(), opts), opts, ":memory:", new Date(0));
    expect(plain).toContain("No hits carry the gate's measured credit.");
  });

  it("reports tell length and readable tell only for tells that ran before a real release", () => {
    const { db } = e2eRun();
    const opts = parseArgs(["--db", ":memory:", "--only", "all"]);
    const md = render(load(db, opts), opts, ":memory:", new Date(0));
    expect(md).toContain("| dish | rotifer | inhale | 5 | 0% | 60% | 40% | 1.05 | 500 |");
  });

  it("summarizes runs per build and per tester", () => {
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
