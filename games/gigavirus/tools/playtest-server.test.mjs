import fs from "node:fs";
import { createServer, request } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  checkPaths,
  clientKey,
  createHandler,
  csvCell,
  ingest,
  latestSave,
  openStore,
  postSave,
  rateLimiter,
  restore,
  runRecords,
  sameOrigin,
  snapshot,
  snapshotTimer,
  storeSave,
  validateBatch,
  validateSave,
} from "./playtest-server.mjs";
import { SaveSync, keepUnsent, parseConfirmed, storageStash } from "../src/game/telemetry/saves.ts";
import { buildEvent } from "../src/game/telemetry/schema.ts";
import { PlaytestTracker } from "../src/game/telemetry/tracker.ts";
import { botInput, viewFor } from "../src/sim/bot.ts";
import { Sim } from "../src/sim/sim.ts";
import { buyGene } from "../src/sim/meta/genes.ts";
import { RJ_SERVER_LATEST, RJ_SERVER_OTHER_INSTALL } from "../src/sim/meta/rjSaves.fixture.ts";
import { LEGACY_SAVE_KEY, SAVE_KEY, SaveStore, parseSave } from "../src/sim/save.ts";

const SID = "session0001";
const IID = "install0001";
const SYNC_KEY = "gigavirus.save.sync";
const RUN = "run00000001";

function batch(seq, events, extra = {}) {
  return { v: 1, sid: SID, iid: IID, build: "abc1234", who: "RJ", seq, events, ...extra };
}

function runEvents() {
  return [
    {
      type: "session",
      at: 5,
      build: "abc1234",
      tuning: "deadbeef",
      device: "ios-safari",
      vw: 390,
      vh: 844,
      dpr: 3,
      touch: true,
      input: "touch",
      debug: false,
      bot: false,
    },
    {
      type: "runStart",
      at: 900,
      run: RUN,
      stage: "dish",
      t: 0,
      seed: 7,
      tuning: "deadbeef",
      strain: "classic",
      resistance: 0,
      attempt: 3,
      tier: 2,
      input: "touch",
      vw: 390,
      vh: 844,
      debug: false,
      bot: false,
    },
    { type: "stageStart", at: 901, run: RUN, stage: "dish", t: 0, index: 1, r: 10 },
    { type: "hit", at: 5000, run: RUN, stage: "dish", t: 4.1, src: "vibrio", atk: "fan", pips: 2 },
    {
      type: "stageEnd",
      at: 9000,
      run: RUN,
      stage: "dish",
      t: 8,
      result: "death",
      dashes: 4,
      hits: 1,
      eats: 20,
      feedS: 8,
      bossS: 0,
      rimS: 2,
      wallS: 1,
    },
    {
      type: "runEnd",
      at: 9001,
      run: RUN,
      stage: "dish",
      t: 8,
      result: "death",
      score: 1234,
      cleared: 0,
      reached: "dish",
      cause: "vibrio",
      simS: 8,
      wallClockS: 9.5,
    },
  ];
}

function stagePart(at, dashes) {
  return { type: "stagePart", at, run: RUN, stage: "dish", t: at / 1000, dashes, hits: 0, eats: 3 };
}

/** A GET that sends the path exactly as written, without fetch's normalizing. */
function rawStatus(base, rawPath) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    request({ hostname, port, path: rawPath }, (res) => {
      res.resume();
      resolve(res.statusCode);
    })
      .on("error", reject)
      .end();
  });
}

function peerReq(peer, headers) {
  return { socket: { remoteAddress: peer }, headers };
}

function pageReq(headers) {
  return { headers: { host: "localhost:4193", ...headers } };
}

function count(db, table) {
  return db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
}

describe("playtest batch validation", () => {
  it("accepts the review's Cortex seed 11 procs batch", () => {
    const body = JSON.parse(
      fs.readFileSync(path.join(import.meta.dirname, "procs-cortex11.fixture.json"), "utf8"),
    );
    const out = validateBatch(body);
    expect(out.problems).toEqual({});
    expect(out.rejected).toBe(0);
    expect(out.batch.events).toHaveLength(body.events.length);
  });

  it("accepts a fully loaded stage's procs row from every stage", () => {
    const load = {
      chain: 3,
      singularity: 1,
      mitosis: 2,
      spores: 3,
      aura: 3,
      molt: 1,
      enzymes: 3,
      fever: 1,
      swarm: 1,
      titan: 1,
    };
    for (const stageId of ["dish", "vein", "cortex"]) {
      const sim = new Sim({ seed: 11, stageId });
      sim.godMode = true;
      for (const [id, n] of Object.entries(load)) {
        for (let i = 0; i < n; i++) {
          sim.applyMutation(id);
        }
      }
      const events = [];
      const tracker = new PlaytestTracker((type, fields) => {
        events.push(
          buildEvent(type, fields, { t: sim.time, at: 1, run: "run000001", stage: stageId }),
        );
      });
      tracker.begin(sim);
      for (let f = 0; f < 90 * 60 && sim.phase === "feed"; f++) {
        sim.setView(viewFor(sim, 0.46));
        sim.step(1 / 60, botInput(sim, { skill: 1 }));
        sim.drainEvents();
      }
      tracker.end(sim, "quit");
      const procs = events.filter((e) => e.type === "procs");
      expect(procs).toHaveLength(1);
      expect(procs[0].cards.chain.rolls).toBeGreaterThan(0);
      const out = validateBatch(batch(0, procs));
      expect([stageId, out.problems]).toEqual([stageId, {}]);
      expect(out.batch.events).toHaveLength(1);
    }
  }, 20_000);

  it("drops only a bad procs row and keeps the rest of its batch", () => {
    const procs = {
      type: "procs",
      at: 2,
      run: "run000001",
      stage: "dish",
      t: 3,
      cards: { chain: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, i])) },
    };
    const out = validateBatch(
      batch(0, [
        { type: "page", at: 1, state: "hidden" },
        procs,
        { type: "page", at: 3, state: "visible" },
      ]),
    );
    expect(out.rejected).toBe(1);
    expect(out.problems).toEqual({ "bad cards": 1 });
    expect(out.batch.events.map((e) => e.idx)).toEqual([0, 2]);
  });

  it("accepts a well-formed batch and drops events the schema does not allow", () => {
    const out = validateBatch(
      batch(0, [
        { type: "page", at: 1, state: "hidden" },
        { type: "Bad Type", at: 1 },
        { type: "page", at: "soon" },
        { type: "page", at: 1, run: "../../x" },
        { type: "page", at: 1, data: "x".repeat(5000) },
        { type: "madeUp", at: 1 },
        { type: "page", at: 1, state: { nested: true } },
        { type: "hit", at: 1, src: "=HYPERLINK(1)" },
        { type: "dash", at: 1, r: 1e20 },
      ]),
    );
    expect(out.rejected).toBe(7);
    expect(out.batch.events.map((e) => e.idx)).toEqual([0, 4]);
    expect(out.batch.events[1].e).toEqual({ type: "page", at: 1 });
    expect(out.problems).toEqual({
      "unknown type": 2,
      "bad at": 1,
      "bad run": 1,
      "bad state": 1,
      "bad src": 1,
      "bad r": 1,
    });
    expect(out.dropped).toEqual({ "page.data": 1 });
  });

  it("keeps a newer client's events and drops only the fields this server does not know", () => {
    const hit = {
      type: "hit",
      at: 5,
      run: "run000001",
      stage: "vein",
      t: 30,
      src: "neutrophil",
      phase: "feed",
      band: 1,
    };
    const out = validateBatch(
      batch(0, [
        {
          ...hit,
          cue: "visible",
          creditMs: 1300,
          need: 1208,
          visibleMs: 600,
          railMs: 700,
          inheritMs: 0,
        },
        { ...hit, laterField: 3, cue: "visible" },
        { ...hit, laterField: 3, r: "12" },
        hit,
      ]),
    );
    expect(out.rejected).toBe(1);
    expect(out.problems).toEqual({ "bad r": 1 });
    expect(out.batch.events.map((e) => e.idx)).toEqual([0, 1, 3]);
    expect(out.batch.events[0].e).toMatchObject({ visibleMs: 600, railMs: 700, inheritMs: 0 });
    expect(out.batch.events[1].e).toEqual({ ...hit, cue: "visible" });
    expect(out.dropped).toEqual({ "hit.laterField": 1 });
  });

  it("rejects bad envelopes", () => {
    expect(validateBatch(null).error).toBeTruthy();
    expect(validateBatch(batch(0, [], {})).error).toBe("bad event list");
    expect(validateBatch(batch(0, [{ type: "page", at: 1 }], { v: 99 })).error).toBe(
      "unsupported schema version",
    );
    expect(validateBatch(batch(0, [{ type: "page", at: 1 }], { sid: "x" })).error).toBe(
      "bad session id",
    );
    expect(validateBatch(batch(-1, [{ type: "page", at: 1 }])).error).toBe("bad sequence number");
    const many = Array.from({ length: 201 }, () => ({ type: "page", at: 1 }));
    expect(validateBatch(batch(0, many)).error).toBe("bad event list");
  });

  it("refuses a tester alias or build with anything but plain name characters", () => {
    const one = [{ type: "page", at: 1 }];
    expect(validateBatch(batch(0, one, { who: "<b>Mo</b>" })).error).toBe("bad tester alias");
    expect(validateBatch(batch(0, one, { who: "x".repeat(25) })).error).toBe("bad tester alias");
    expect(validateBatch(batch(0, one, { build: "abc;rm" })).error).toBe("bad build");
    expect(validateBatch(batch(0, one, { who: " Mo " })).batch.who).toBe("Mo");
  });
});

function left(at) {
  return {
    type: "runLeft",
    at,
    run: RUN,
    stage: "vein",
    t: 40,
    reached: "vein",
    score: 900,
    cleared: 1,
    simS: 140,
    wallClockS: 150,
  };
}

function page(at, state) {
  return { type: "page", at, run: RUN, stage: "vein", t: 40, state };
}

describe("playtest ingestion", () => {
  it("writes the session, the run and every event, keeping raw JSON", () => {
    const db = openStore(":memory:");
    const out = ingest(db, validateBatch(batch(0, runEvents())).batch);
    expect(out).toEqual({ stored: 6, duplicates: 0, foreign: 0, runEnded: true });
    expect(
      db
        .prepare("SELECT install, who, build, tuning, device, vw, touch, events FROM sessions")
        .get(),
    ).toEqual({
      install: IID,
      who: "RJ",
      build: "abc1234",
      tuning: "deadbeef",
      device: "ios-safari",
      vw: 390,
      touch: 1,
      events: 6,
    });
    const run = db.prepare("SELECT * FROM runs").get();
    expect(run).toMatchObject({
      id: RUN,
      session: SID,
      seed: 7,
      attempt: 3,
      tier: 2,
      result: "death",
      reached: "dish",
      score: 1234,
      cause: "vibrio",
      sim_s: 8,
      wall_s: 9.5,
    });
    const hit = db.prepare("SELECT type, stage, t, data FROM events WHERE type = 'hit'").get();
    expect(hit).toMatchObject({ type: "hit", stage: "dish", t: 4.1 });
    expect(JSON.parse(hit.data)).toMatchObject({ src: "vibrio", atk: "fan", pips: 2 });
  });

  it("puts the session and run context on every event row through the event_rows view", () => {
    const db = openStore(":memory:");
    ingest(db, validateBatch(batch(0, runEvents())).batch);
    const hit = db
      .prepare(
        "SELECT who, build, tuning, seed, attempt, tier, input, vw, vh, dpr, stage, t FROM event_rows WHERE type = 'hit'",
      )
      .get();
    expect(hit).toEqual({
      who: "RJ",
      build: "abc1234",
      tuning: "deadbeef",
      seed: 7,
      attempt: 3,
      tier: 2,
      input: "touch",
      vw: 390,
      vh: 844,
      dpr: 3,
      stage: "dish",
      t: 4.1,
    });
    const session = db.prepare("SELECT build, seed FROM event_rows WHERE type = 'session'").get();
    expect(session).toEqual({ build: "abc1234", seed: null });
  });

  it("skips a batch it already stored, so retries are safe", () => {
    const db = openStore(":memory:");
    const b = validateBatch(batch(0, runEvents())).batch;
    ingest(db, b);
    expect(ingest(db, b)).toEqual({ stored: 0, duplicates: 6, foreign: 0, runEnded: false });
    expect(count(db, "events")).toBe(6);
    expect(db.prepare("SELECT events FROM sessions").get().events).toBe(6);
  });

  it("takes a late batch after a newer one, keeping the run's end", () => {
    const db = openStore(":memory:");
    const events = runEvents();
    expect(ingest(db, validateBatch(batch(1, events.slice(3))).batch).stored).toBe(3);
    expect(ingest(db, validateBatch(batch(0, events.slice(0, 3))).batch).stored).toBe(3);
    expect(ingest(db, validateBatch(batch(1, events.slice(3))).batch).duplicates).toBe(3);
    expect(count(db, "events")).toBe(6);
    expect(db.prepare("SELECT result, reached, score, seed FROM runs").get()).toEqual({
      result: "death",
      reached: "dish",
      score: 1234,
      seed: 7,
    });
  });

  it("ends a run the page left, reopens it when the run carries on, and lets a real end win", () => {
    const db = openStore(":memory:");
    const start = runEvents().slice(0, 2);
    const run = () =>
      db.prepare("SELECT result, reached, score, ended_at IS NOT NULL AS ended FROM runs").get();
    ingest(db, validateBatch(batch(0, [...start, page(1000, "hidden"), left(1001)])).batch);
    expect(run()).toEqual({ result: "left", reached: "vein", score: 900, ended: 1 });
    ingest(db, validateBatch(batch(1, [page(5000, "visible")])).batch);
    expect(run()).toMatchObject({ result: null, ended: 0 });
    ingest(db, validateBatch(batch(2, [runEvents()[5]])).batch);
    ingest(db, validateBatch(batch(3, [left(9000)])).batch);
    expect(run()).toMatchObject({ result: "death", ended: 1 });
  });

  it("orders leaving and coming back by the client's clock, whatever order the batches land in", () => {
    const db = openStore(":memory:");
    const result = () => db.prepare("SELECT result FROM runs").get().result;
    ingest(db, validateBatch(batch(0, runEvents().slice(0, 2))).batch);
    ingest(db, validateBatch(batch(2, [page(6000, "visible")])).batch);
    ingest(db, validateBatch(batch(1, [left(3000)])).batch);
    expect(result()).toBeNull();
    ingest(db, validateBatch(batch(4, [left(11_000)])).batch);
    expect(result()).toBe("left");
    ingest(db, validateBatch(batch(3, [left(9000)])).batch);
    expect(JSON.parse(db.prepare("SELECT raw_end FROM runs").get().raw_end).at).toBe(11_000);
    ingest(db, validateBatch(batch(5, [page(9999, "visible")])).batch);
    expect(result()).toBe("left");
    ingest(db, validateBatch(batch(6, [page(12_000, "visible")])).batch);
    expect(result()).toBeNull();
  });

  it("keeps a run whose runStart never arrived, as an open run", () => {
    const db = openStore(":memory:");
    ingest(db, validateBatch(batch(3, [runEvents()[3]])).batch);
    expect(db.prepare("SELECT id, result, reached FROM runs").get()).toEqual({
      id: RUN,
      result: null,
      reached: "dish",
    });
  });

  it("keeps a run with the session that opened it, and a session with its install", () => {
    const db = openStore(":memory:");
    ingest(db, validateBatch(batch(0, runEvents())).batch);
    const other = validateBatch(
      batch(0, [{ type: "page", at: 2, run: RUN, stage: "dish", state: "hidden" }], {
        sid: "session0002",
      }),
    ).batch;
    expect(ingest(db, other)).toMatchObject({ stored: 0, foreign: 1 });
    expect(count(db, "events")).toBe(6);
    const stolen = validateBatch(batch(9, [{ type: "page", at: 3 }], { iid: "install0002" })).batch;
    expect(ingest(db, stolen)).toMatchObject({ status: 409 });
  });

  it("refuses a session that has used its quota", () => {
    const db = openStore(":memory:");
    db.prepare(
      "INSERT INTO sessions (id, install, schema, first_seen, last_seen, events) VALUES (?, ?, 1, '', '', 50000)",
    ).run(SID, IID);
    expect(ingest(db, validateBatch(batch(0, [{ type: "page", at: 1 }])).batch)).toMatchObject({
      status: 429,
    });
  });
});

describe("playtest rate limit", () => {
  it("allows a burst, then refills over time", () => {
    let now = 0;
    const limit = rateLimiter({ burst: 3, refillPerS: 0.5 }, () => now);
    expect([1, 2, 3, 4].map(() => limit.take("a"))).toEqual([true, true, true, false]);
    expect(limit.take("b")).toBe(true);
    now += 2000;
    expect(limit.take("a")).toBe(true);
    expect(limit.take("a")).toBe(false);
  });

  it("trusts a client-address header only from a local or private proxy", () => {
    expect(clientKey(peerReq("10.12.14.222", { "x-real-ip": "67.213.120.5" }))).toBe(
      "67.213.120.5",
    );
    expect(clientKey(peerReq("::ffff:127.0.0.1", { "x-real-ip": "1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientKey(peerReq("8.8.8.8", { "x-real-ip": "1.2.3.4" }))).toBe("8.8.8.8");
    expect(clientKey(peerReq("10.0.0.2", { "x-real-ip": "not an ip" }))).toBe("10.0.0.2");
    expect(clientKey(peerReq("10.0.0.2", { "x-forwarded-for": "6.6.6.6, 5.5.5.5" }))).toBe(
      "10.0.0.2",
    );
    expect(
      clientKey(peerReq("10.0.0.2", { "x-forwarded-for": "6.6.6.6, 5.5.5.5" }), "x-forwarded-for"),
    ).toBe("5.5.5.5");
    expect(clientKey(peerReq("10.0.0.2", { "x-real-ip": "1.2.3.4" }), "")).toBe("10.0.0.2");
  });

  it("takes browser writes only from the game's own pages", () => {
    expect(sameOrigin(pageReq({}))).toBe(true);
    expect(sameOrigin(pageReq({ "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(
      sameOrigin(pageReq({ "sec-fetch-site": "cross-site", origin: "http://localhost:4193" })),
    ).toBe(false);
    expect(sameOrigin(pageReq({ "sec-fetch-site": "same-site" }))).toBe(false);
    expect(sameOrigin(pageReq({ origin: "https://evil.example" }))).toBe(false);
    expect(sameOrigin(pageReq({ origin: "null" }))).toBe(false);
    expect(sameOrigin(pageReq({ origin: "http://localhost:4193" }))).toBe(true);
    const preview = "https://4193-abc.capysandbox.net";
    expect(sameOrigin(pageReq({ origin: preview }))).toBe(false);
    expect(sameOrigin(pageReq({ origin: preview }), new Set([preview]))).toBe(true);
  });
});

describe("playtest snapshot and restore", () => {
  let dir;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "playtest-"));
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("writes a consistent copy plus runs.jsonl and runs.csv, and restores it on a fresh machine", () => {
    const live = path.join(dir, "live", "playtests.sqlite");
    const exportDir = path.join(dir, "export");
    const db = openStore(live);
    ingest(db, validateBatch(batch(0, runEvents())).batch);
    expect(snapshot(db, live, exportDir)).toBe(1);
    db.close();
    const copy = new DatabaseSync(path.join(exportDir, "playtests.sqlite"), { readOnly: true });
    expect(count(copy, "events")).toBe(6);
    copy.close();
    const jsonl = fs.readFileSync(path.join(exportDir, "runs.jsonl"), "utf8").trim().split("\n");
    expect(jsonl).toHaveLength(1);
    expect(JSON.parse(jsonl[0])).toMatchObject({
      run: RUN,
      who: "RJ",
      result: "death",
      dashes: 4,
      hits: 1,
    });
    const csv = fs.readFileSync(path.join(exportDir, "runs.csv"), "utf8").trim().split("\n");
    expect(csv[0]?.startsWith("run,session,who,install,build")).toBe(true);
    expect(csv[1]?.startsWith(`${RUN},${SID},RJ,${IID},abc1234`)).toBe(true);
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell(-2)).toBe("-2");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(fs.readdirSync(exportDir).filter((f) => f.endsWith(".part"))).toEqual([]);

    expect(restore(live, exportDir)).toBe(false);
    fs.rmSync(path.dirname(live), { recursive: true });
    expect(restore(live, exportDir)).toBe(true);
    const back = openStore(live);
    expect(count(back, "runs")).toBe(1);
    back.close();
  });

  it("snapshots 15 s after the last run end, and within 10 min however often runs end", () => {
    let now = 0;
    const pending = new Map();
    let next = 1;
    const timers = {
      setTimeout: (fn, ms) => {
        pending.set(next, { fn, at: now + ms });
        return next++;
      },
      clearTimeout: (id) => pending.delete(id),
    };
    const advance = (ms) => {
      now += ms;
      for (const [id, t] of pending) {
        if (t.at <= now) {
          pending.delete(id);
          t.fn();
        }
      }
    };
    const saves = [];
    const timer = snapshotTimer(
      (why) => {
        saves.push([now, why]);
        return true;
      },
      { clock: () => now, timers },
    );
    timer.runEnd();
    advance(15_000);
    expect(saves).toEqual([[15_000, "run end"]]);
    for (let i = 0; i < 70; i++) {
      timer.runEnd();
      advance(10_000);
      timer.tick();
    }
    expect(saves.length).toBeGreaterThanOrEqual(2);
    expect(saves[1]?.[1]).toBe("max delay");
    expect(Number(saves[1]?.[0]) - 15_000).toBeLessThanOrEqual(10 * 60_000 + 10_000);
    advance(20_000);
    expect(saves.at(-1)?.[1]).toBe("run end");
    const before = saves.length;
    timer.write();
    advance(9 * 60_000);
    timer.tick();
    expect(saves).toHaveLength(before);
    advance(60_000);
    timer.tick();
    expect(saves.at(-1)?.[1]).toBe("max delay");
  });

  it("refuses to keep the database or exports inside the served folder", () => {
    const dist = path.join(dir, "dist");
    expect(() => checkPaths({ dist, db: path.join(dist, "p.sqlite"), exportDir: dir })).toThrow();
    expect(() => checkPaths({ dist, db: path.join(dir, "p.sqlite"), exportDir: dist })).toThrow();
    expect(() =>
      checkPaths({ dist, db: path.join(dir, "p.sqlite"), exportDir: path.join(dir, "x") }),
    ).not.toThrow();
  });

  it("sums a closed tab's run from its last stagePart, and a stageEnd wins over any stagePart", () => {
    const db = openStore(":memory:");
    const events = runEvents().filter((e) => e.type !== "stageEnd" && e.type !== "runEnd");
    ingest(db, validateBatch(batch(0, [...events, stagePart(6000, 2), stagePart(7000, 3)])).batch);
    expect(runRecords(db)[0]).toMatchObject({
      result: "abandoned",
      dashes: 3,
      eats: 3,
      stages: [{ dashes: 3 }],
    });
    ingest(db, validateBatch(batch(1, runEvents().slice(-2))).batch);
    ingest(db, validateBatch(batch(2, [stagePart(9500, 9)])).batch);
    expect(runRecords(db)[0]).toMatchObject({ result: "death", dashes: 4, eats: 20 });
  });
});

function at(h) {
  return new Date(`2026-12-17T0${h}:00:00Z`);
}

function savePost(save, extra = {}) {
  return { v: 1, iid: IID, who: "RJ", seq: 1, save: JSON.stringify(save), ...extra };
}

describe("tester saves", () => {
  it("accept a versioned JSON save under an alias and a valid install id only", () => {
    expect(validateSave(savePost({ version: 2, stats: { runs: 3 } })).save).toEqual({
      who: "RJ",
      iid: IID,
      seq: 1,
      save: JSON.stringify({ version: 2, stats: { runs: 3 } }),
      promote: false,
      archive: false,
    });
    expect(validateSave(savePost({ version: 2 }, { seq: -1 })).error).toBe("bad sequence");
    expect(validateSave(savePost({ version: 2 }, { seq: 1.5 })).error).toBe("bad sequence");
    expect(validateSave(savePost({ version: 2 }, { seq: undefined })).error).toBe("bad sequence");
    expect(validateSave(savePost({ version: 2 }, { who: "" })).error).toBe("bad alias");
    expect(validateSave(savePost({ version: 2 }, { who: "  " })).error).toBe("bad alias");
    expect(validateSave(savePost({ version: 2 }, { who: "R<J>" })).error).toBe("bad alias");
    expect(validateSave(savePost({ version: 2 }, { iid: "x" })).error).toBe("bad install id");
    expect(validateSave(savePost({ version: 2 }, { v: 2 })).error).toBe(
      "unsupported schema version",
    );
    expect(validateSave(savePost({ stats: {} })).error).toBe("bad save");
    expect(validateSave(savePost([1, 2])).error).toBe("bad save");
    expect(validateSave({ v: 1, iid: IID, who: "RJ", seq: 1, save: "{nope" }).error).toBe(
      "bad save",
    );
    expect(validateSave(savePost({ version: 2, pad: "x".repeat(33 * 1024) })).error).toBe(
      "bad save",
    );
  });

  it("keep one row per alias and install and hand back the alias's latest", () => {
    const db = openStore(":memory:");
    expect(latestSave(db, "RJ")).toBeNull();
    storeSave(db, { who: "RJ", iid: "installA01", seq: 1, save: "a1" }, at(1));
    storeSave(db, { who: "RJ", iid: "installB01", seq: 1, save: "b1" }, at(2));
    storeSave(db, { who: "Emma", iid: "installC01", seq: 1, save: "c1" }, at(3));
    expect(latestSave(db, "RJ")).toEqual({ save: "b1", at: "2026-12-17T02:00:00.000Z", rev: 0 });
    storeSave(db, { who: "RJ", iid: "installA01", seq: 2, save: "a2" }, at(4));
    expect(latestSave(db, "RJ")).toEqual({ save: "a2", at: "2026-12-17T04:00:00.000Z", rev: 0 });
    expect(db.prepare("SELECT count(*) AS n FROM saves WHERE who = 'RJ'").get().n).toBe(2);
    expect(latestSave(db, "Emma").save).toBe("c1");
    expect(latestSave(db, "rj")).toBeNull();
  });

  it("never let a delayed older post from an install overwrite its newer save", () => {
    const db = openStore(":memory:");
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 8, save: "eight" }, at(1))).toBe(true);
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 7, save: "seven" }, at(2))).toBe(false);
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 8, save: "again" }, at(3))).toBe(false);
    expect(latestSave(db, "RJ")).toEqual({
      save: "eight",
      at: "2026-12-17T01:00:00.000Z",
      rev: 0,
    });
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 9, save: "nine" }, at(4))).toBe(true);
    expect(latestSave(db, "RJ").save).toBe("nine");
  });
});

function memStorage() {
  const mem = new Map();
  return {
    mem,
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
    removeItem: (k) => void mem.delete(k),
  };
}

function v2(runs) {
  return JSON.stringify({ version: 2, stats: { runs } });
}

function v3(runs) {
  return JSON.stringify({ version: 3, stats: { runs } });
}

const SPENT = { dna: 51, genes: { quick: 1, reroll: 1, membrane: 1 } };

/**
 * The playtest server plus page loads of the current build: each load imports
 * the legacy key into a SaveStore, settles it with SaveSync.restore applied in
 * place (no reload), then posts the loaded save, as the page does. `holdGets`
 * makes that many GETs wait for each other, and `postDelay` delays an install's
 * posts, to interleave two loads.
 */
function saveWorld() {
  const db = openStore(":memory:");
  let tick = 0;
  let waiting = [];
  const world = {
    db,
    offline: false,
    getsFail: false,
    dropReplies: 0,
    answerDelay: {},
    holdReplies: 0,
    held: [],
    release(i = 0) {
      const [go] = world.held.splice(i, 1);
      go?.();
    },
    posts: 0,
    holdGets: 0,
    postDelay: {},
    io: {
      get: async (url) => {
        if (world.offline || world.getsFail) {
          throw new Error("offline");
        }
        if (world.holdGets > 0) {
          await new Promise((resolve) => {
            waiting.push(resolve);
            if (waiting.length >= world.holdGets) {
              world.holdGets = 0;
              for (const go of waiting) {
                go();
              }
              waiting = [];
            }
          });
        }
        const row = latestSave(db, new URL(url).searchParams.get("who"));
        return row
          ? { ok: true, status: 200, text: JSON.stringify({ ok: true, ...row }) }
          : { ok: false, status: 404, text: '{"rev":0}' };
      },
      post: async (_url, body) => {
        if (world.offline) {
          throw new Error("offline");
        }
        const post = JSON.parse(body);
        const delay = world.postDelay[post.iid] ?? 0;
        if (delay) {
          await new Promise((resolve) => {
            setTimeout(resolve, delay);
          });
        }
        world.posts++;
        const checked = validateSave(post);
        const drop = world.dropReplies > 0;
        if (drop) {
          world.dropReplies--;
        }
        const out = checked.save
          ? postSave(db, checked.save, new Date(Date.UTC(2026, 11, 17, 0, ++tick)))
          : { stored: false, winner: null };
        const answer = { ok: true, stored: out.stored, rev: out.rev };
        if (out.winner) {
          answer.winner = out.winner;
        }
        if (world.holdReplies > 0) {
          world.holdReplies--;
          await new Promise((resolve) => {
            world.held.push(resolve);
          });
        }
        const late = world.answerDelay[post.iid] ?? 0;
        if (late) {
          await new Promise((resolve) => {
            setTimeout(resolve, late);
          });
        }
        if (drop) {
          throw new Error("reply lost");
        }
        return { ok: Boolean(checked.save), status: 200, text: JSON.stringify(answer) };
      },
    },
    devices: new Map(),
    ledger(storage) {
      return {
        read: () => parseConfirmed(storage.getItem(SYNC_KEY)),
        write: (confirmed) => storage.setItem(SYNC_KEY, JSON.stringify(confirmed)),
      };
    },
    pages: new Map(),
    sync: (iid, opts) => {
      if (!opts && world.pages.has(iid)) {
        return world.pages.get(iid);
      }
      const storage = world.devices.get(iid);
      return new SaveSync(
        "http://local/api/playtest/save",
        world.io,
        { iid, who: "RJ" },
        {
          clock: () => ++tick,
          ledger: storage ? world.ledger(storage) : undefined,
          stash: storage ? storageStash(storage) : undefined,
          ...opts,
        },
      );
    },
    oldClientPost(iid, save) {
      postSave(
        db,
        { who: "RJ", iid, seq: ++tick, save: JSON.stringify(save), promote: false },
        new Date(Date.UTC(2026, 11, 17, 0, ++tick)),
      );
    },
    open(storage, conflicts = []) {
      const store = new SaveStore(storage, {
        onConflict: () => {
          keepUnsent(storageStash(storage), store.data);
          conflicts.push(1);
        },
      });
      return store;
    },
    async load(storage, iid, opts = {}) {
      world.devices.set(iid, storage);
      const page = { running: false, reloads: 0 };
      const store = world.open(storage, {
        push: () => {
          page.reloads++;
        },
      });
      store.page = page;
      page.recheck = () =>
        sync.restore(
          {
            read: () => storage.getItem(SAVE_KEY),
            write: (text) => {
              store.adopt(parseSave(text));
              page.reloads++;
              return true;
            },
          },
          () => page.running,
        );
      const disk = {
        read: () => storage.getItem(SAVE_KEY),
        write: (text) => {
          store.adopt(parseSave(text));
          return true;
        },
      };
      const sync = world.sync(iid, {
        diskMatches: () => store.inSync(),
        conflict: () => page.reloads++,
        current: () => store.data,
        disk: { read: () => storage.getItem(SAVE_KEY), write: () => false },
        replace: (text) => {
          if (page.running) {
            return false;
          }
          store.adopt(parseSave(text));
          page.reloads++;
          return true;
        },
        ...opts.sync,
      });
      world.pages.set(iid, sync);
      store.sync = sync;
      await sync.restore(disk, opts.busy ?? (() => false));
      await sync.push(store.data);
      return store;
    },
  };
  return world;
}

async function spentWorld() {
  const world = saveWorld();
  const phone = memStorage();
  phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
  const store = await world.load(phone, "phoneA0001");
  buyGene(store.data.meta, "membrane");
  store.save();
  await world.sync("phoneA0001").push(store.data);
  expect(JSON.parse(latestSave(world.db, "RJ").save)).toMatchObject({ version: 3, meta: SPENT });
  return world;
}

describe("tester saves across save versions", () => {
  it("never let an older save version replace a newer one from the same install", () => {
    const db = openStore(":memory:");
    const v3 = JSON.stringify({ version: 3, stats: { runs: 7 } });
    const v2 = JSON.stringify({ version: 2, stats: { runs: 1 } });
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 5, save: v3 }, at(1))).toBe(true);
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 9, save: v2 }, at(2))).toBe(false);
    expect(latestSave(db, "RJ").save).toBe(v3);
    const v4 = JSON.stringify({ version: 4, stats: { runs: 8 } });
    expect(storeSave(db, { who: "RJ", iid: IID, seq: 10, save: v4 }, at(3))).toBe(true);
    expect(latestSave(db, "RJ").save).toBe(v4);
  });

  it("restore the newest save of the highest version across installs, whatever the timestamps", () => {
    const db = openStore(":memory:");
    const v3 = JSON.stringify({ version: 3, stats: { runs: 7 } });
    storeSave(db, { who: "RJ", iid: "installA01", seq: 1, save: v3 }, at(1));
    storeSave(
      db,
      { who: "RJ", iid: "installB01", seq: 1, save: JSON.stringify({ version: 2 }) },
      at(5),
    );
    expect(latestSave(db, "RJ")).toEqual({ save: v3, at: "2026-12-17T01:00:00.000Z", rev: 0 });
    const newer = JSON.stringify({ version: 3, stats: { runs: 9 } });
    storeSave(db, { who: "RJ", iid: "installC01", seq: 1, save: newer }, at(3));
    expect(latestSave(db, "RJ").save).toBe(newer);
  });

  it("keeps RJ's migrated, spent save through an old client's run start and another install", async () => {
    const world = saveWorld();
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const store = await world.load(phone, "phoneA0001");
    expect(store.data.meta.dna).toBe(71);
    expect(buyGene(store.data.meta, "membrane")).toMatchObject({ ok: true, cost: 20 });
    store.save();
    expect(await world.sync("phoneA0001").push(store.data)).toBe(true);

    const fresh = { version: 2, stats: { runs: 1, deaths: 0 }, meta: { dna: 0 } };
    phone.setItem(LEGACY_SAVE_KEY, JSON.stringify(fresh));
    world.oldClientPost("phoneA0001", fresh);
    world.oldClientPost("tabletB001", fresh);

    const reopened = await world.load(phone, "phoneA0001");
    expect(reopened.data.meta).toMatchObject(SPENT);
    expect(reopened.data.stats.runs).toBe(7);
    const blank = await world.load(memStorage(), "laptopC001");
    expect(blank.data.meta).toMatchObject(SPENT);
    expect(blank.data.stats.runs).toBe(7);
  });

  it("lets the server's v3 replace a fresh old-build profile promoted on a second install", async () => {
    const world = await spentWorld();
    const second = memStorage();
    const fresh = { version: 2, stats: { runs: 1, deaths: 1 }, meta: { dna: 0 } };
    second.setItem(LEGACY_SAVE_KEY, JSON.stringify(fresh));
    world.oldClientPost("secondB001", fresh);
    const upgraded = await world.load(second, "secondB001");
    expect(upgraded.data).toMatchObject({ imported: false, meta: SPENT, stats: { runs: 7 } });
    const third = await world.load(memStorage(), "thirdC0001");
    expect(third.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
    expect(await world.load(second, "secondB001")).toMatchObject({ data: { meta: SPENT } });
  });

  it("lets the server's v3 replace RJ's older real v2 promoted on a second install", async () => {
    const world = await spentWorld();
    const second = memStorage();
    second.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    const upgraded = await world.load(second, "secondB001");
    expect(upgraded.data.meta).toMatchObject(SPENT);
    expect(upgraded.data.meta.dna).not.toBe(58);
    const third = await world.load(memStorage(), "thirdC0001");
    expect(third.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
  });

  it("keeps an import provisional and unposted while the check fails on the network", async () => {
    const world = saveWorld();
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    world.offline = true;
    const store = await world.load(phone, "phoneA0001");
    expect(store.data.imported).toBe(true);
    expect(await world.sync("phoneA0001").push(store.data)).toBe(false);
    expect(new SaveStore(phone).data.imported).toBe(true);
    expect(world.posts).toBe(0);
    expect(latestSave(world.db, "RJ")).toBeNull();
    world.offline = false;
    const online = await world.load(phone, "phoneA0001");
    expect(online.data).toMatchObject({ imported: false, meta: { dna: 71 } });
    expect(world.posts).toBe(1);
  });

  it("confirms RJ's own phone, with only v2 saves anywhere, and posts the migrated save once", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    world.oldClientPost("tabletB001", JSON.parse(RJ_SERVER_OTHER_INSTALL));
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const before = world.posts;
    const store = await world.load(phone, "phoneA0001");
    expect(store.data).toMatchObject({
      imported: false,
      meta: { dna: 71, genes: { quick: 1, reroll: 1 } },
    });
    expect(world.posts - before).toBe(1);
    const row = JSON.parse(latestSave(world.db, "RJ").save);
    expect(row).toMatchObject({
      version: 3,
      imported: false,
      meta: { dna: 71, genes: { quick: 1, reroll: 1 } },
    });
    const again = await world.load(phone, "phoneA0001");
    expect(again.data.meta).toMatchObject({ dna: 71, genes: { quick: 1, reroll: 1 } });
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta.dna).toBe(71);
  });

  it("clears the provisional flag on reset", () => {
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const store = new SaveStore(phone);
    expect(store.data.imported).toBe(true);
    store.reset();
    expect(new SaveStore(phone).data).toMatchObject({ imported: false, stats: { runs: 0 } });
  });

  it("decides the first promotion per alias and keeps every post as history", () => {
    const db = openStore(":memory:");
    const post = (iid, seq, save, promote, h, base) =>
      postSave(db, { who: "RJ", iid, seq, save, promote, base }, at(h));
    post("phoneA0001", 1, v2(7), false, 1);
    post("tabletB001", 1, v2(3), false, 2);
    expect(latestSave(db, "RJ").save).toBe(v2(7));
    expect(post("tabletB001", 2, v3(3), true, 3)).toEqual({ stored: false, rev: 0, winner: v2(7) });
    expect(post("phoneA0001", 2, v3(7), true, 4)).toEqual({ stored: true, rev: 1, winner: null });
    expect(post("tabletB001", 3, v3(8), true, 5)).toEqual({ stored: false, rev: 1, winner: v3(7) });
    expect(post("tabletB001", 4, v3(8), false, 6, 1)).toEqual({
      stored: true,
      rev: 2,
      winner: null,
    });
    expect(post("phoneA0001", 3, v2(1), false, 7)).toEqual({
      stored: false,
      rev: 2,
      winner: v3(8),
    });
    const history = db
      .prepare("SELECT install, version, runs, stored FROM save_history ORDER BY id")
      .all();
    expect(history.map((r) => [r.install, r.version, r.runs, r.stored])).toEqual([
      ["phoneA0001", 2, 7, 1],
      ["tabletB001", 2, 3, 1],
      ["tabletB001", 3, 3, 0],
      ["phoneA0001", 3, 7, 1],
      ["tabletB001", 3, 8, 0],
      ["tabletB001", 3, 8, 1],
      ["phoneA0001", 2, 1, 0],
    ]);
    expect(
      db.prepare("SELECT save FROM save_history WHERE runs = 7 AND version = 2").get().save,
    ).toBe(v2(7));
  });

  it("backfills the history from existing rows when the table is new", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saves-"));
    const file = path.join(dir, "playtest.sqlite");
    const old = openStore(file);
    storeSave(
      old,
      { who: "RJ", iid: IID, seq: 1, save: JSON.stringify({ version: 2, stats: { runs: 4 } }) },
      at(1),
    );
    old.exec("DELETE FROM save_history");
    old.close();
    const db = openStore(file);
    expect(db.prepare("SELECT install, version, runs, stored FROM save_history").all()).toEqual([
      { install: IID, version: 2, runs: 4, stored: 1 },
    ]);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("piece 2: a confirming install takes the stored legacy save that beats its own import", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const tablet = memStorage();
    tablet.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    const store = await world.load(tablet, "tabletB001");
    expect(store.data).toMatchObject({
      imported: false,
      meta: { dna: 71, genes: { quick: 1, reroll: 1 } },
    });
    expect(store.data.stats.runs).toBe(7);
  });

  it("piece 3: settles the import in place, and leaves it provisional when the answer comes too late", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const tablet = memStorage();
    tablet.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    let closed = false;
    const late = await world.load(tablet, "tabletB001", {
      busy: () => {
        closed = true;
        return closed;
      },
    });
    expect(late.data).toMatchObject({ imported: true, meta: { dna: 58 } });
    expect(new SaveStore(tablet).data.imported).toBe(true);
    const store = world.open(tablet);
    const disk = {
      read: () => tablet.getItem(SAVE_KEY),
      write: (text) => {
        store.adopt(parseSave(text));
        return true;
      },
    };
    expect(await world.sync("tabletB001").restore(disk, () => false)).not.toBeNull();
    expect(store.data).toMatchObject({ imported: false, meta: { dna: 71 } });
  });

  it("SLOP-19 order 1: the older install upgrades first, then the newer; a third restore gets 7 runs / 71", async () => {
    const world = saveWorld();
    world.oldClientPost("tabletB001", JSON.parse(RJ_SERVER_OTHER_INSTALL));
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const tablet = memStorage();
    tablet.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    expect((await world.load(tablet, "tabletB001")).data.meta.dna).toBe(71);
    expect((await world.load(phone, "phoneA0001")).data.meta.dna).toBe(71);
    const third = await world.load(memStorage(), "thirdC0001");
    expect(third.data).toMatchObject({
      meta: { dna: 71, genes: { quick: 1, reroll: 1 } },
      stats: { runs: 7 },
    });
  });

  it("SLOP-19 order 2: both installs check before either posts, the older posting last", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const tablet = memStorage();
    tablet.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    world.holdGets = 2;
    world.postDelay = { tabletB001: 30 };
    const [a, b] = await Promise.all([
      world.load(tablet, "tabletB001"),
      world.load(phone, "phoneA0001"),
    ]);
    expect(a.data.meta.dna).toBe(71);
    expect(b.data.meta.dna).toBe(71);
    const third = await world.load(memStorage(), "thirdC0001");
    expect(third.data).toMatchObject({ meta: { dna: 71 }, stats: { runs: 7 } });
  });

  it("SLOP-19 order 2b: an older install that checked before the newer legacy save arrived loses at the server", async () => {
    const world = saveWorld();
    const tablet = memStorage();
    tablet.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    world.oldClientPost("tabletB001", JSON.parse(RJ_SERVER_OTHER_INSTALL));
    world.postDelay = { tabletB001: 30 };
    const pending = world.load(tablet, "tabletB001");
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const upgraded = await pending;
    expect(upgraded.data).toMatchObject({ imported: false, meta: { dna: 71 }, stats: { runs: 7 } });
    const refused = world.db
      .prepare(
        "SELECT stored FROM save_history WHERE install = 'tabletB001' AND version = 3 ORDER BY id",
      )
      .all();
    expect(refused[0].stored).toBe(0);
    const third = await world.load(memStorage(), "thirdC0001");
    expect(third.data).toMatchObject({ meta: { dna: 71 }, stats: { runs: 7 } });
  });

  it("piece 4 and SLOP-19 order 3: a stale tab starting a run never writes its provisional copy back", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
    const conflicts = [];
    const first = world.open(phone);
    const stale = world.open(phone, conflicts);
    expect(stale.data).toMatchObject({ imported: true, meta: { dna: 58 } });
    const disk = {
      read: () => phone.getItem(SAVE_KEY),
      write: (text) => {
        first.adopt(parseSave(text));
        return true;
      },
    };
    await world.sync("phoneA0001").restore(disk, () => false);
    const settledText = phone.getItem(SAVE_KEY);
    expect(parseSave(settledText)).toMatchObject({ imported: false, meta: { dna: 71 } });
    stale.data.stats.runs++;
    stale.save();
    expect(conflicts).toHaveLength(1);
    expect(phone.getItem(SAVE_KEY)).toBe(settledText);
    expect(await world.sync("phoneA0001").push(stale.data)).toBe(false);
    first.data.stats.runs++;
    first.save();
    expect(parseSave(phone.getItem(SAVE_KEY)).stats.runs).toBe(8);
  });
});

function heldRuns(world) {
  return JSON.parse(latestSave(world.db, "RJ").save).stats.runs;
}

function historyOf(world, iid) {
  return world.db
    .prepare("SELECT version, runs, stored, save FROM save_history WHERE install = ? ORDER BY id")
    .all(iid);
}

/** Tablet (older v2, 3 runs / 58) opens first and promotes the stored 7 / 71; then the phone opens and buys Membrane. */
async function boughtOnPhone() {
  const world = saveWorld();
  world.oldClientPost("tabletB001", JSON.parse(RJ_SERVER_OTHER_INSTALL));
  world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
  const tablet = memStorage();
  tablet.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
  const phone = memStorage();
  phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
  expect((await world.load(tablet, "tabletB001")).data.meta.dna).toBe(71);
  const store = await world.load(phone, "phoneA0001");
  expect(store.data.meta.dna).toBe(71);
  expect(buyGene(store.data.meta, "membrane")).toMatchObject({ ok: true, cost: 20 });
  store.save();
  expect(await store.sync.push(store.data)).toBe(true);
  expect(JSON.parse(latestSave(world.db, "RJ").save).meta).toMatchObject(SPENT);
  return { world, tablet, phone, store };
}

describe("tester saves by alias revision", () => {
  it("SLOP-19 close/reopen: reopening the older confirmed install takes the purchase made on the other one", async () => {
    const { world, tablet } = await boughtOnPhone();
    const before = world.posts;
    const reopened = await world.load(tablet, "tabletB001");
    expect(reopened.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
    expect(world.posts).toBe(before);
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta).toMatchObject(SPENT);
    const third = await world.load(memStorage(), "thirdC0001");
    expect(third.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
  });

  it("an install that changed its save and missed another's loses to the server, its copy kept in history", async () => {
    const { world, tablet } = await boughtOnPhone();
    const stale = world.open(tablet);
    stale.data.stats.runs = 8;
    stale.data.meta.dna = 90;
    stale.save();
    const reopened = await world.load(tablet, "tabletB001");
    expect(reopened.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
    const refused = historyOf(world, "tabletB001").at(-1);
    expect(refused).toMatchObject({ version: 3, runs: 8, stored: 0 });
    expect(JSON.parse(refused.save).meta.dna).toBe(90);
    expect(heldRuns(world)).toBe(7);
  });

  it("a page left open that misses another install's save is refused and loads the current save when no run is on", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const open = await world.load(phone, "phoneA0001");
    const laptop = await world.load(memStorage(), "laptopC001");
    buyGene(laptop.data.meta, "membrane");
    laptop.save();
    expect(await laptop.sync.push(laptop.data)).toBe(true);
    const sync = open.sync;
    open.page.running = true;
    open.data.stats.runs = 8;
    open.save();
    expect(await sync.push(open.data)).toBe(false);
    expect(heldRuns(world)).toBe(7);
    open.data.stats.runs = 9;
    expect(await sync.push(open.data)).toBe(false);
    expect(
      historyOf(world, "phoneA0001")
        .filter((r) => r.runs >= 8)
        .map((r) => [r.runs, r.stored]),
    ).toEqual([
      [8, 0],
      [9, 0],
    ]);
    open.page.running = false;
    expect(await sync.push(open.data)).toBe(false);
    expect(open.page.reloads).toBe(1);
    expect(historyOf(world, "phoneA0001").filter((r) => r.runs >= 8)).toHaveLength(2);
    expect(open.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
    open.data.stats.runs = 8;
    open.save();
    expect(await sync.push(open.data)).toBe(true);
    expect(heldRuns(world)).toBe(8);
  });

  it("a blank address whose check failed never posts its fresh game, and later loses it to the stored save", async () => {
    const { world } = await boughtOnPhone();
    const blank = memStorage();
    world.getsFail = true;
    const fresh = await world.load(blank, "blankD0001");
    expect(fresh.data.stats.runs).toBe(0);
    fresh.data.stats.runs = 1;
    fresh.save();
    expect(await fresh.sync.push(fresh.data)).toBe(false);
    expect(await world.sync("blankD0001").push(fresh.data)).toBe(false);
    expect(heldRuns(world)).toBe(7);
    world.getsFail = false;
    const back = await world.load(blank, "blankD0001");
    expect(back.data).toMatchObject({ meta: SPENT, stats: { runs: 7 } });
    expect(historyOf(world, "blankD0001").map((r) => [r.runs, r.stored])).toEqual([[1, 0]]);
    expect(heldRuns(world)).toBe(7);
  });

  it("progress made offline on a confirmed save is posted when the server is back", async () => {
    const { world, phone, store } = await boughtOnPhone();
    world.offline = true;
    store.data.stats.runs = 8;
    store.save();
    expect(await store.sync.push(store.data)).toBe(false);
    const offline = await world.load(phone, "phoneA0001");
    expect(offline.data.stats.runs).toBe(8);
    world.offline = false;
    const online = await world.load(phone, "phoneA0001");
    expect(online.data.stats.runs).toBe(8);
    expect(heldRuns(world)).toBe(8);
    const tablet = await world.load(memStorage(), "tabletE0001");
    expect(tablet.data.stats.runs).toBe(8);
  });

  it("a post whose answer was lost does not lock its own install out", async () => {
    const { world, store } = await boughtOnPhone();
    const sync = store.sync;
    store.data.stats.runs = 8;
    store.save();
    world.dropReplies = 1;
    expect(await sync.push(store.data)).toBe(false);
    expect(heldRuns(world)).toBe(8);
    store.data.stats.runs = 9;
    store.save();
    expect(await sync.push(store.data)).toBe(true);
    expect(heldRuns(world)).toBe(9);
  });

  it("refuses an old build's posts once the alias is migrated, with an ordinary answer", async () => {
    const { world } = await boughtOnPhone();
    const out = postSave(
      world.db,
      { who: "RJ", iid: "tabletB001", seq: 99, save: v2(1), promote: false },
      at(9),
    );
    expect(out).toMatchObject({ stored: false });
    expect(validateSave(savePost({ version: 2, stats: { runs: 1 } })).save).toBeTruthy();
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta).toMatchObject(SPENT);
    expect(historyOf(world, "tabletB001").at(-1)).toMatchObject({ version: 2, runs: 1, stored: 0 });
  });

  it("refuses a current-version save against a revision the alias has moved past", () => {
    const db = openStore(":memory:");
    const post = (iid, seq, save, base) =>
      postSave(db, { who: "RJ", iid, seq, save, base }, at(seq));
    expect(post("phoneA0001", 1, v3(1), 0)).toMatchObject({ stored: true, rev: 1 });
    expect(post("tabletB001", 2, v3(5), 0)).toEqual({ stored: false, rev: 1, winner: v3(1) });
    expect(post("tabletB001", 3, v3(5))).toMatchObject({ stored: false, rev: 1 });
    expect(post("tabletB001", 4, v3(5), 1)).toEqual({ stored: true, rev: 2, winner: null });
    expect(post("phoneA0001", 5, v3(2), 1)).toEqual({ stored: false, rev: 2, winner: v3(5) });
    expect(latestSave(db, "RJ")).toMatchObject({ save: v3(5), rev: 2 });
    expect(validateSave(savePost({ version: 3 }, { base: -1 })).error).toBe("bad base");
  });
});

function token(data, name) {
  data.meta.seenSpecies.push(name);
}

function tokensOf(text) {
  try {
    return parseSave(text).meta.seenSpecies;
  } catch {
    return [];
  }
}

describe("tester saves: SLOP-19's HOLD at 035cb07", () => {
  it("keeps a run's final save in the history when a stale page is refused mid-run, even with the network down at run end", async () => {
    for (const down of [false, true]) {
      const world = saveWorld();
      world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
      const phone = memStorage();
      phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
      const a = await world.load(phone, "phoneA0001");
      const b = await world.load(memStorage(), "laptopB001");
      buyGene(b.data.meta, "membrane");
      b.save();
      expect(await b.sync.push(b.data)).toBe(true);
      a.page.running = true;
      a.data.stats.runs = 8;
      a.save();
      expect(await a.sync.push(a.data)).toBe(false);
      a.data.meta.dna += 60;
      a.save();
      a.page.running = false;
      world.offline = down;
      expect(await a.sync.push(a.data)).toBe(false);
      expect(a.page.reloads).toBe(1);
      expect(a.data.meta).toMatchObject(SPENT);
      const kept = () =>
        historyOf(world, "phoneA0001").some(
          (r) => r.runs === 8 && JSON.parse(r.save).meta.dna === 131,
        );
      expect(kept()).toBe(!down);
      world.offline = false;
      const reopened = await world.load(phone, "phoneA0001");
      expect(reopened.data.meta).toMatchObject(SPENT);
      expect(kept()).toBe(true);
      expect(JSON.parse(phone.getItem("gigavirus.save.unsent") ?? "[]")).toEqual([]);
    }
  });

  it("never lets a hidden tab post its stale copy over the other tab's purchase", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const a = await world.load(phone, "phoneA0001");
    const b = await world.load(phone, "phoneA0001");
    buyGene(a.data.meta, "membrane");
    a.save();
    expect(await a.sync.push(a.data)).toBe(true);
    const before = world.posts;
    expect(await b.sync.push(b.data)).toBe(false);
    expect(world.posts).toBe(before);
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta).toMatchObject(SPENT);
    b.data.stats.runs = 8;
    b.save();
    expect(b.page.reloads).toBe(1);
    expect(await b.sync.push(b.data)).toBe(false);
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta).toMatchObject(SPENT);
    const reopened = await world.load(phone, "phoneA0001");
    expect(reopened.data.meta).toMatchObject(SPENT);
    expect(historyOf(world, "phoneA0001").some((r) => r.runs === 8 && r.stored === 0)).toBe(true);
  });

  it("rechecks after this page's own posts, so a delayed or lost answer never rolls a purchase back", async () => {
    for (const lose of [false, true]) {
      const world = saveWorld();
      world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
      const phone = memStorage();
      phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
      const a = await world.load(phone, "phoneA0001");
      buyGene(a.data.meta, "membrane");
      a.save();
      world.answerDelay = { phoneA0001: 20 };
      world.dropReplies = lose ? 1 : 0;
      const first = a.sync.push(a.data);
      const check = a.page.recheck();
      expect(buyGene(a.data.meta, "agility")).toMatchObject({ ok: true, cost: 20 });
      a.save();
      const dna = a.data.meta.dna;
      expect(dna).toBe(31);
      await first;
      expect(await check).toBeNull();
      expect(a.page.reloads).toBe(0);
      expect(a.data.meta.dna).toBe(31);
      world.answerDelay = {};
      expect(await a.page.recheck()).toBeNull();
      expect(a.data.meta.dna).toBe(31);
      expect(await a.sync.push(a.data)).toBe(true);
      expect(JSON.parse(latestSave(world.db, "RJ").save).meta.dna).toBe(31);
      expect(a.page.reloads).toBe(0);
    }
  });
});

function agility(text) {
  const d = JSON.parse(text);
  return d.meta.dna === 31 && d.meta.genes.agility === 1;
}

async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
}

describe("tester saves: SLOP-19's HOLD at b41f622", () => {
  it("keeps work done while a refusal was on its way: B's Head Start wins, A's later Agility is in the history", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const a = await world.load(phone, "phoneA0001");
    const b = await world.load(memStorage(), "laptopB001");
    expect(buyGene(b.data.meta, "headstart")).toMatchObject({ ok: true, cost: 25 });
    b.save();
    expect(await b.sync.push(b.data)).toBe(true);
    buyGene(a.data.meta, "membrane");
    a.save();
    world.holdReplies = 1;
    const hidden = a.sync.push(a.data);
    await settle();
    expect(world.held).toHaveLength(1);
    expect(buyGene(a.data.meta, "agility")).toMatchObject({ ok: true, cost: 20 });
    a.save();
    expect(a.data.meta.dna).toBe(31);
    world.offline = true;
    world.release();
    expect(await hidden).toBe(false);
    expect(a.page.reloads).toBe(1);
    expect(a.data.meta.dna).toBe(46);
    expect(JSON.parse(phone.getItem("gigavirus.save.unsent")).some(agility)).toBe(true);
    world.offline = false;
    const reopened = await world.load(phone, "phoneA0001");
    expect(reopened.data.meta.dna).toBe(46);
    expect(historyOf(world, "phoneA0001").some((r) => agility(r.save))).toBe(true);
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta.dna).toBe(46);
  });

  it("never lets a post queued before an adoption go out under the new revision", async () => {
    const world = saveWorld();
    world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
    const phone = memStorage();
    phone.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
    const a = await world.load(phone, "phoneA0001");
    const b = await world.load(memStorage(), "laptopB001");
    buyGene(b.data.meta, "membrane");
    b.save();
    expect(await b.sync.push(b.data)).toBe(true);
    a.page.running = true;
    a.data.stats.runs = 8;
    a.save();
    world.holdReplies = 1;
    const start = a.sync.push(a.data);
    await settle();
    a.data.meta.dna += 60;
    a.save();
    a.page.running = false;
    const end = a.sync.push(a.data);
    world.release();
    expect(await start).toBe(false);
    expect(await end).toBe(false);
    expect(a.page.reloads).toBe(1);
    const latest = JSON.parse(latestSave(world.db, "RJ").save);
    expect(latest.meta).toMatchObject(SPENT);
    expect(latest.stats.runs).toBe(7);
    expect(historyOf(world, "phoneA0001").filter((r) => r.stored === 1 && r.runs === 8)).toEqual(
      [],
    );
    await world.load(phone, "phoneA0001");
    expect(
      historyOf(world, "phoneA0001").some(
        (r) => r.runs === 8 && JSON.parse(r.save).meta.dna === 131 && r.stored === 0,
      ),
    ).toBe(true);
    expect(JSON.parse(latestSave(world.db, "RJ").save).meta).toMatchObject(SPENT);
  });
});

function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d_2b_79_f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe("tester saves: nothing earned is ever lost", () => {
  it("keeps every save state any page held in the alias's current save, the history or a live copy, across random play", async () => {
    for (let seed = 1; seed <= 24; seed++) {
      const random = rng(seed);
      const pick = (list) => list[Math.floor(random() * list.length)];
      const world = saveWorld();
      world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
      world.oldClientPost("tabletB001", JSON.parse(RJ_SERVER_OTHER_INSTALL));
      const devices = [
        { iid: "phoneA0001", storage: memStorage(), tabs: 2 },
        { iid: "tabletB001", storage: memStorage(), tabs: 1 },
      ];
      devices[0].storage.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
      devices[1].storage.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
      const tabs = [];
      for (const d of devices) {
        for (let i = 0; i < d.tabs; i++) {
          tabs.push({ device: d, store: await world.load(d.storage, d.iid) });
        }
      }
      const earned = new Set();
      let n = 0;
      const reloadFlagged = async () => {
        for (const tab of tabs) {
          if (tab.store.page.reloads > 0) {
            tab.store = await world.load(tab.device.storage, tab.device.iid);
          }
        }
      };
      const covered = () => {
        const all = new Set();
        const add = (text) => {
          for (const t of tokensOf(text)) {
            all.add(t);
          }
        };
        add(latestSave(world.db, "RJ")?.save ?? null);
        for (const r of world.db.prepare("SELECT save FROM save_history").all()) {
          add(r.save);
        }
        for (const tab of tabs) {
          for (const t of tab.store.data.meta.seenSpecies) {
            all.add(t);
          }
        }
        for (const d of devices) {
          add(d.storage.getItem(SAVE_KEY));
          for (const text of JSON.parse(d.storage.getItem("gigavirus.save.unsent") ?? "[]")) {
            add(text);
          }
        }
        return all;
      };
      for (let step = 0; step < 120; step++) {
        const tab = pick(tabs);
        const { store } = tab;
        const action = pick(["reload", "buy", "start", "end", "end", "hide", "show", "net", "net"]);
        if (action === "reload") {
          store.page.reloads++;
        } else if (action === "buy" && !store.page.running) {
          const name = `t${n++}`;
          token(store.data, name);
          earned.add(name);
          store.data.meta.dna = Math.max(0, store.data.meta.dna - 5);
          store.save();
        } else if (action === "start" && !store.page.running) {
          store.page.running = true;
          await store.sync.push(store.data);
        } else if (action === "end" && store.page.running) {
          const name = `t${n++}`;
          token(store.data, name);
          earned.add(name);
          store.data.stats.runs++;
          store.data.meta.dna += 10;
          store.save();
          store.page.running = false;
          await store.sync.push(store.data);
        } else if (action === "hide") {
          await store.sync.push(store.data);
        } else if (action === "show" && !store.page.running) {
          await store.page.recheck();
        } else if (action === "net") {
          const net = pick(["up", "up", "down", "getsFail", "drop"]);
          world.offline = net === "down";
          world.getsFail = net === "getsFail";
          world.dropReplies = net === "drop" ? 1 : 0;
        }
        await reloadFlagged();
        const have = covered();
        for (const t of earned) {
          if (!have.has(t)) {
            throw new Error(`seed ${seed} step ${step} (${action}): ${t} was lost`);
          }
        }
      }
      world.offline = false;
      world.getsFail = false;
      world.dropReplies = 0;
      for (const tab of tabs) {
        tab.store.page.running = false;
        tab.store = await world.load(tab.device.storage, tab.device.iid);
      }
      const server = new Set();
      for (const r of world.db.prepare("SELECT save FROM save_history").all()) {
        for (const t of tokensOf(r.save)) {
          server.add(t);
        }
      }
      for (const t of tokensOf(latestSave(world.db, "RJ").save)) {
        server.add(t);
      }
      const missing = [...earned].filter((t) => !server.has(t));
      expect({ seed, missing }).toEqual({ seed, missing: [] });
    }
  });
});

describe("tester saves: nothing earned is lost, with replies delayed and reordered", () => {
  it(
    "keeps every token any page earned while posts, refusals and checks answer late and out of order",
    { timeout: 120_000 },
    async () => {
      const seeds = Number(process.env.SAVE_FUZZ_SEEDS ?? 30);
      for (let seed = 1; seed <= seeds; seed++) {
        const random = rng(seed * 7919);
        const pick = (list) => list[Math.floor(random() * list.length)];
        const world = saveWorld();
        world.oldClientPost("phoneA0001", JSON.parse(RJ_SERVER_LATEST));
        world.oldClientPost("tabletB001", JSON.parse(RJ_SERVER_OTHER_INSTALL));
        const devices = [
          { iid: "phoneA0001", storage: memStorage(), tabs: 2 },
          { iid: "tabletB001", storage: memStorage(), tabs: 1 },
        ];
        devices[0].storage.setItem(LEGACY_SAVE_KEY, RJ_SERVER_LATEST);
        devices[1].storage.setItem(LEGACY_SAVE_KEY, RJ_SERVER_OTHER_INSTALL);
        const tabs = [];
        for (const d of devices) {
          for (let i = 0; i < d.tabs; i++) {
            tabs.push({ device: d, store: await world.load(d.storage, d.iid) });
          }
        }
        const flying = [];
        const earned = new Set();
        let n = 0;
        const covered = () => {
          const all = new Set();
          const add = (text) => {
            for (const t of tokensOf(text)) {
              all.add(t);
            }
          };
          add(latestSave(world.db, "RJ")?.save ?? null);
          for (const r of world.db.prepare("SELECT save FROM save_history").all()) {
            add(r.save);
          }
          for (const tab of tabs) {
            for (const t of tab.store.data.meta.seenSpecies) {
              all.add(t);
            }
          }
          for (const d of devices) {
            add(d.storage.getItem(SAVE_KEY));
            for (const text of JSON.parse(d.storage.getItem("gigavirus.save.unsent") ?? "[]")) {
              add(text);
            }
          }
          return all;
        };
        for (let step = 0; step < 90; step++) {
          const tab = pick(tabs);
          const { store } = tab;
          const action = pick([
            "reload",
            "buy",
            "buy",
            "start",
            "end",
            "end",
            "hide",
            "hide",
            "show",
            "hold",
            "release",
            "release",
            "net",
          ]);
          if (action === "reload") {
            store.page.reloads++;
          } else if (action === "buy" && !store.page.running) {
            const name = `t${n++}`;
            token(store.data, name);
            earned.add(name);
            store.data.meta.dna = Math.max(0, store.data.meta.dna - 5);
            store.save();
          } else if (action === "start" && !store.page.running) {
            store.page.running = true;
            flying.push(store.sync.push(store.data));
          } else if (action === "end" && store.page.running) {
            const name = `t${n++}`;
            token(store.data, name);
            earned.add(name);
            store.data.stats.runs++;
            store.data.meta.dna += 10;
            store.save();
            store.page.running = false;
            flying.push(store.sync.push(store.data));
          } else if (action === "hide") {
            flying.push(store.sync.push(store.data));
          } else if (action === "show" && !store.page.running) {
            flying.push(store.page.recheck());
          } else if (action === "hold") {
            world.holdReplies += 1 + Math.floor(random() * 2);
          } else if (action === "release" && world.held.length > 0) {
            world.release(Math.floor(random() * world.held.length));
          } else if (action === "net") {
            const net = pick(["up", "up", "down", "getsFail", "drop"]);
            world.offline = net === "down";
            world.getsFail = net === "getsFail";
            world.dropReplies = net === "drop" ? 1 : 0;
          }
          await settle();
          for (const t of tabs) {
            if (t.store.page.reloads > 0) {
              t.store = await Promise.race([
                world.load(t.device.storage, t.device.iid),
                settle().then(() => t.store),
              ]);
            }
          }
          const have = covered();
          for (const t of earned) {
            if (!have.has(t)) {
              throw new Error(`seed ${seed} step ${step} (${action}): ${t} was lost`);
            }
          }
        }
        world.offline = false;
        world.getsFail = false;
        world.dropReplies = 0;
        world.holdReplies = 0;
        while (world.held.length > 0) {
          world.release(0);
          await settle();
        }
        await Promise.allSettled(flying);
        for (const tab of tabs) {
          tab.store.page.running = false;
          tab.store = await world.load(tab.device.storage, tab.device.iid);
        }
        while (world.held.length > 0) {
          world.release(0);
          await settle();
        }
        const server = new Set();
        for (const r of world.db.prepare("SELECT save FROM save_history").all()) {
          for (const t of tokensOf(r.save)) {
            server.add(t);
          }
        }
        for (const t of tokensOf(latestSave(world.db, "RJ").save)) {
          server.add(t);
        }
        const missing = [...earned].filter((t) => !server.has(t));
        expect({ seed, missing }).toEqual({ seed, missing: [] });
      }
    },
  );
});

describe("playtest server", () => {
  let outer;
  let dir;
  let server;
  let base;
  beforeAll(async () => {
    outer = fs.mkdtempSync(path.join(os.tmpdir(), "playtest-dist-"));
    dir = path.join(outer, "dist");
    fs.mkdirSync(path.join(dir, "assets", "art"), { recursive: true });
    fs.writeFileSync(path.join(outer, "secret.txt"), "no");
    fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Gigavirus</title>");
    fs.writeFileSync(path.join(dir, "assets", "index-Cg78u_VM.js"), "console.log(1);".repeat(200));
    fs.writeFileSync(path.join(dir, "assets", "art", "manifest.json"), "{}");
    fs.writeFileSync(path.join(dir, "assets", "art", "cell-membrane.png"), "png");
    const handler = createHandler({
      db: openStore(":memory:"),
      dbFile: ":memory:",
      dist: dir,
      limiter: rateLimiter({ burst: 4, refillPerS: 0 }),
    });
    server = createServer((req, res) => void handler(req, res));
    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => {
    server.close();
    fs.rmSync(outer, { recursive: true, force: true });
  });

  it("serves the game with long caching for hashed assets only", async () => {
    const page = await fetch(`${base}/`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(page.headers.get("cache-control")).toBe("no-cache");
    const js = await fetch(`${base}/assets/index-Cg78u_VM.js`);
    expect(js.headers.get("cache-control")).toContain("immutable");
    expect(js.headers.get("content-encoding")).toBe("gzip");
    for (const stable of ["/assets/art/manifest.json", "/assets/art/cell-membrane.png"]) {
      const res = await fetch(`${base}${stable}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-cache");
    }
    const again = await fetch(`${base}/`, {
      headers: { "if-none-match": page.headers.get("etag") },
    });
    expect(again.status).toBe(304);
  });

  it("never serves files outside dist", async () => {
    for (const p of [
      "/../secret.txt",
      "/../dist/../secret.txt",
      "/%2e%2e/secret.txt",
      "/assets/..%2f..%2fsecret.txt",
      "/index.html%00.js",
      "/%E0%A4%A",
    ]) {
      expect([400, 404]).toContain(await rawStatus(base, p));
    }
  });

  it("answers the probe and stores posted batches, then rate-limits a flood", async () => {
    const probe = await fetch(`${base}/api/playtest`);
    expect(await probe.json()).toEqual({ service: "gigavirus-playtest", v: 1 });
    const post = (body, headers = {}) =>
      fetch(`${base}/api/playtest`, { method: "POST", body, headers });
    const cross = await post(JSON.stringify(batch(0, runEvents())), {
      "sec-fetch-site": "cross-site",
    });
    expect(cross.status).toBe(403);
    const foreign = await post(JSON.stringify(batch(0, runEvents())), {
      origin: "https://evil.example",
    });
    expect(foreign.status).toBe(403);
    const ok = await post(JSON.stringify(batch(0, runEvents())), {
      "sec-fetch-site": "same-origin",
    });
    expect(await ok.json()).toEqual({
      ok: true,
      stored: 6,
      duplicates: 0,
      rejected: 0,
      problems: {},
    });
    expect((await post("{not json")).status).toBe(400);
    expect((await post("x".repeat(70 * 1024))).status).toBe(413);
    expect((await post(JSON.stringify(batch(1, [{ type: "page", at: 1 }])))).status).toBe(200);
    expect((await post(JSON.stringify(batch(2, [{ type: "page", at: 1 }])))).status).toBe(429);
  });

  it("stores and restores a tester's save same-origin only, inside the rate limits", async () => {
    const handler = createHandler({
      db: openStore(":memory:"),
      dbFile: ":memory:",
      dist: dir,
      limiter: rateLimiter({ burst: 6, refillPerS: 0 }),
    });
    const host = createServer((req, res) => void handler(req, res));
    await new Promise((resolve) => {
      host.listen(0, "127.0.0.1", resolve);
    });
    const url = `http://127.0.0.1:${host.address().port}/api/playtest/save`;
    const same = { "sec-fetch-site": "same-origin" };
    const post = (body, headers = same) =>
      fetch(url, { method: "POST", body: JSON.stringify(body), headers });
    const save = { version: 2, stats: { runs: 3 } };
    expect((await fetch(`${url}?who=RJ`, { headers: same })).status).toBe(404);
    expect((await post(savePost(save), { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(savePost(save), { origin: "https://evil.example" })).status).toBe(403);
    expect(
      (await fetch(`${url}?who=RJ`, { headers: { origin: "https://evil.example" } })).status,
    ).toBe(403);
    expect(await (await post(savePost(save))).json()).toEqual({ ok: true, stored: true, rev: 0 });
    expect((await post(savePost(save, { who: "" }))).status).toBe(400);
    const back = await fetch(`${url}?who=RJ`, { headers: same });
    expect(await back.json()).toMatchObject({ ok: true, save: JSON.stringify(save), rev: 0 });
    expect((await fetch(`${url}?who=`, { headers: same })).status).toBe(400);
    expect((await fetch(url, { method: "DELETE", headers: same })).status).toBe(405);
    expect((await fetch(`${url}?who=RJ`, { headers: same })).status).toBe(200);
    expect((await fetch(`${url}?who=RJ`, { headers: same })).status).toBe(429);
    host.close();
  });

  it("caps writes from everyone together", async () => {
    const handler = createHandler({
      db: openStore(":memory:"),
      dbFile: ":memory:",
      dist: dir,
      everyone: rateLimiter({ burst: 2, refillPerS: 0 }),
    });
    const capped = createServer((req, res) => void handler(req, res));
    await new Promise((resolve) => {
      capped.listen(0, "127.0.0.1", resolve);
    });
    const url = `http://127.0.0.1:${capped.address().port}/api/playtest`;
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      const body = JSON.stringify(batch(i, [{ type: "page", at: 1 }], { sid: `session000${i}` }));
      statuses.push((await fetch(url, { method: "POST", body })).status);
    }
    capped.close();
    expect(statuses).toEqual([200, 200, 429]);
  });
});
