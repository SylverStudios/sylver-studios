import fs from "node:fs";
import { createServer, request } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  createHandler,
  ingest,
  openStore,
  rateLimiter,
  restore,
  runRecords,
  snapshot,
  validateBatch,
} from "./playtest-server.mjs";

const SID = "session0001";
const IID = "install0001";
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
      ua: "phone",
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

/** A GET that sends the path exactly as written, without fetch's normalising. */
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

function count(db, table) {
  return db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
}

describe("playtest batch validation", () => {
  it("accepts a well-formed batch and drops malformed events", () => {
    const out = validateBatch(
      batch(0, [
        { type: "page", at: 1, state: "hidden" },
        { type: "Bad Type", at: 1 },
        { type: "page", at: "soon" },
        { type: "page", at: 1, run: "../../x" },
        { type: "page", at: 1, data: "x".repeat(5000) },
      ]),
    );
    expect(out.rejected).toBe(4);
    expect(out.batch.events.map((e) => e.idx)).toEqual([0]);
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

  it("strips anything but plain name characters from the tester name", () => {
    const out = validateBatch(batch(0, [{ type: "page", at: 1 }], { who: "<b>Mo</b>" }));
    expect(out.batch.who).toBe("bMob");
  });
});

describe("playtest ingestion", () => {
  it("writes the session, the run and every event, keeping raw JSON", () => {
    const db = openStore(":memory:");
    const out = ingest(db, validateBatch(batch(0, runEvents())).batch);
    expect(out).toEqual({ stored: 6, duplicates: 0, runEnded: true });
    expect(
      db.prepare("SELECT install, who, build, tuning, ua, vw, touch, events FROM sessions").get(),
    ).toEqual({
      install: IID,
      who: "RJ",
      build: "abc1234",
      tuning: "deadbeef",
      ua: "phone",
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
    expect(ingest(db, b)).toEqual({ stored: 0, duplicates: 6, runEnded: false });
    expect(count(db, "events")).toBe(6);
    expect(db.prepare("SELECT events FROM sessions").get().events).toBe(6);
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
    expect(fs.readdirSync(exportDir).filter((f) => f.endsWith(".part"))).toEqual([]);

    expect(restore(live, exportDir)).toBe(false);
    fs.rmSync(path.dirname(live), { recursive: true });
    expect(restore(live, exportDir)).toBe(true);
    const back = openStore(live);
    expect(count(back, "runs")).toBe(1);
    back.close();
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

describe("playtest server", () => {
  let outer;
  let dir;
  let server;
  let base;
  beforeAll(async () => {
    outer = fs.mkdtempSync(path.join(os.tmpdir(), "playtest-dist-"));
    dir = path.join(outer, "dist");
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(outer, "secret.txt"), "no");
    fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Gigavirus</title>");
    fs.writeFileSync(path.join(dir, "assets", "index-abc.js"), "console.log(1);".repeat(200));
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
    const js = await fetch(`${base}/assets/index-abc.js`);
    expect(js.headers.get("cache-control")).toContain("immutable");
    expect(js.headers.get("content-encoding")).toBe("gzip");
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
    expect(await probe.json()).toEqual({ ok: true, v: 1 });
    const post = (body) => fetch(`${base}/api/playtest`, { method: "POST", body });
    const ok = await post(JSON.stringify(batch(0, runEvents())));
    expect(await ok.json()).toEqual({ ok: true, stored: 6, duplicates: 0, rejected: 0 });
    expect((await post("{not json")).status).toBe(400);
    expect((await post("x".repeat(70 * 1024))).status).toBe(413);
    expect((await post(JSON.stringify(batch(1, [{ type: "page", at: 1 }])))).status).toBe(200);
    expect((await post(JSON.stringify(batch(2, [{ type: "page", at: 1 }])))).status).toBe(429);
  });
});
