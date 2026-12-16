#!/usr/bin/env node
// GIGAVIRUS playtest server. Serves the built game (dist/) and stores the
// playtest telemetry the game posts to /api/playtest in SQLite (node:sqlite).
// Local playtesting only: see tools/PLAYTEST.md for how to run, what is stored,
// and how to tear it out.
//
//   PLAYTEST_PORT        port to listen on (default 4193)
//   PLAYTEST_HOST        address to bind (default 0.0.0.0, IPv4)
//   PLAYTEST_DIST        built game to serve (default packages/gigavirus/dist)
//   PLAYTEST_DB          live database (default ~/.capy/work/playtests/playtests.sqlite)
//   PLAYTEST_EXPORT_DIR  snapshot + runs.jsonl + runs.csv (default ~/.capy/work/playtests/export)

import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import {
  ID_PATTERN,
  LIMITS,
  PLAYTEST_PATH,
  SCHEMA_VERSION,
  TYPE_PATTERN,
} from "../src/game/telemetry/schema.ts";

const API = `/${PLAYTEST_PATH}`;
const SNAPSHOT = "playtests.sqlite";
const STAGE_PATTERN = /^[a-z0-9-]{1,24}$/;

export const QUOTAS = {
  /** Requests per client: a bucket of this many, refilled at `refillPerS`. */
  burst: 30,
  refillPerS: 0.5,
  sessionEvents: 50_000,
  dbBytes: 1024 * 1024 * 1024,
  snapshotDebounceMs: 15_000,
  snapshotEveryMs: 10 * 60_000,
};

const DB_SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  install TEXT NOT NULL,
  who TEXT NOT NULL DEFAULT '',
  build TEXT NOT NULL DEFAULT '',
  schema INTEGER NOT NULL,
  tuning TEXT,
  ua TEXT,
  vw INTEGER,
  vh INTEGER,
  dpr REAL,
  touch INTEGER,
  input TEXT,
  debug INTEGER,
  bot INTEGER,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  events INTEGER NOT NULL DEFAULT 0,
  raw TEXT
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  session TEXT NOT NULL,
  install TEXT NOT NULL,
  who TEXT NOT NULL DEFAULT '',
  build TEXT NOT NULL DEFAULT '',
  tuning TEXT,
  seed INTEGER,
  strain TEXT,
  resistance INTEGER,
  attempt INTEGER,
  tier INTEGER,
  input TEXT,
  vw INTEGER,
  vh INTEGER,
  debug INTEGER,
  bot INTEGER,
  started_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  ended_at TEXT,
  result TEXT,
  reached TEXT,
  cleared INTEGER,
  score INTEGER,
  cause TEXT,
  sim_s REAL,
  wall_s REAL,
  raw_start TEXT,
  raw_end TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  session TEXT NOT NULL,
  run TEXT,
  seq INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  type TEXT NOT NULL,
  stage TEXT,
  t REAL,
  at INTEGER,
  received_at TEXT NOT NULL,
  data TEXT NOT NULL,
  UNIQUE (session, seq, idx)
);
CREATE INDEX IF NOT EXISTS events_run ON events (run, type);
CREATE INDEX IF NOT EXISTS events_type ON events (type);
CREATE INDEX IF NOT EXISTS runs_session ON runs (session);
CREATE VIEW IF NOT EXISTS event_rows AS
SELECT
  e.id, e.session, e.run, e.seq, e.idx, e.type, e.stage, e.t, e.at, e.received_at,
  COALESCE(r.who, s.who) AS who,
  COALESCE(r.build, s.build) AS build,
  COALESCE(r.tuning, s.tuning) AS tuning,
  r.seed, r.attempt, r.tier, r.strain, r.resistance,
  COALESCE(r.input, s.input) AS input,
  COALESCE(r.vw, s.vw) AS vw,
  COALESCE(r.vh, s.vh) AS vh,
  s.dpr, s.touch,
  COALESCE(r.debug, s.debug) AS debug,
  COALESCE(r.bot, s.bot) AS bot,
  e.data
FROM events e
JOIN sessions s ON s.id = e.session
LEFT JOIN runs r ON r.id = e.run;
`;

export function config(env = process.env) {
  const work = path.join(os.homedir(), ".capy", "work", "playtests");
  return {
    port: Number.parseInt(env.PLAYTEST_PORT ?? "", 10) || 4193,
    host: env.PLAYTEST_HOST || "0.0.0.0",
    dist: path.resolve(env.PLAYTEST_DIST || path.join(import.meta.dirname, "..", "dist")),
    db: path.resolve(env.PLAYTEST_DB || path.join(work, "playtests.sqlite")),
    exportDir: path.resolve(env.PLAYTEST_EXPORT_DIR || path.join(work, "export")),
  };
}

export function openStore(file) {
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 2000;");
  db.exec(DB_SCHEMA);
  db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('schema', ?)").run(
    String(SCHEMA_VERSION),
  );
  return db;
}

function isObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function text(v, max) {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function num(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function int(v) {
  const n = num(v);
  return n === null ? null : Math.round(n);
}

function flag(v) {
  return typeof v === "boolean" ? Number(v) : null;
}

/** Checks one posted batch. Malformed events are dropped; a malformed envelope fails. */
export function validateBatch(body) {
  if (!isObject(body)) {
    return { error: "batch must be an object" };
  }
  const { v, sid, iid, seq, events } = body;
  if (!Number.isInteger(v) || v < 1 || v > SCHEMA_VERSION) {
    return { error: "unsupported schema version" };
  }
  if (typeof sid !== "string" || !ID_PATTERN.test(sid)) {
    return { error: "bad session id" };
  }
  if (typeof iid !== "string" || !ID_PATTERN.test(iid)) {
    return { error: "bad install id" };
  }
  if (!Number.isInteger(seq) || seq < 0 || seq > 1_000_000) {
    return { error: "bad sequence number" };
  }
  if (!Array.isArray(events) || events.length === 0 || events.length > LIMITS.batchEvents) {
    return { error: "bad event list" };
  }
  const kept = [];
  for (const [idx, e] of events.entries()) {
    if (validEvent(e)) {
      kept.push({ idx, e });
    }
  }
  return {
    batch: {
      v,
      sid,
      iid,
      seq,
      build: text(body.build, 40),
      who: text(body.who, 24).replaceAll(/[^\w .-]/g, ""),
      events: kept,
    },
    rejected: events.length - kept.length,
  };
}

function validEvent(e) {
  return (
    isObject(e) &&
    typeof e.type === "string" &&
    TYPE_PATTERN.test(e.type) &&
    typeof e.at === "number" &&
    Number.isFinite(e.at) &&
    (e.run === undefined || (typeof e.run === "string" && ID_PATTERN.test(e.run))) &&
    (e.stage === undefined || (typeof e.stage === "string" && STAGE_PATTERN.test(e.stage))) &&
    (e.t === undefined || e.t === null || num(e.t) !== null) &&
    JSON.stringify(e).length <= LIMITS.eventBytes
  );
}

function statements(db) {
  return {
    session: db.prepare(`
      INSERT INTO sessions (id, install, who, build, schema, first_seen, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        last_seen = excluded.last_seen,
        who = CASE WHEN excluded.who <> '' THEN excluded.who ELSE sessions.who END`),
    sessionCount: db.prepare("SELECT events FROM sessions WHERE id = ?"),
    sessionAdd: db.prepare("UPDATE sessions SET events = events + ? WHERE id = ?"),
    sessionInfo: db.prepare(`
      UPDATE sessions SET tuning = ?, ua = ?, vw = ?, vh = ?, dpr = ?, touch = ?, input = ?,
        debug = ?, bot = ?, raw = ? WHERE id = ?`),
    event: db.prepare(`
      INSERT OR IGNORE INTO events (session, run, seq, idx, type, stage, t, at, received_at, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    run: db.prepare(`
      INSERT INTO runs (id, session, install, who, build, started_at, last_at, reached)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET last_at = excluded.last_at`),
    runStart: db.prepare(`
      UPDATE runs SET tuning = ?, seed = ?, strain = ?, resistance = ?, attempt = ?, tier = ?,
        input = ?, vw = ?, vh = ?, debug = ?, bot = ?, raw_start = ? WHERE id = ?`),
    runStage: db.prepare("UPDATE runs SET reached = ? WHERE id = ?"),
    runEnd: db.prepare(`
      UPDATE runs SET ended_at = ?, result = ?, reached = ?, cleared = ?, score = ?, cause = ?,
        sim_s = ?, wall_s = ?, raw_end = ? WHERE id = ?`),
  };
}

const prepared = new WeakMap();

/**
 * Stores one validated batch in a single transaction. Events already stored
 * (a retried batch) are skipped by their (session, seq, idx) key.
 */
export function ingest(db, batch, now = new Date()) {
  let q = prepared.get(db);
  if (!q) {
    q = statements(db);
    prepared.set(db, q);
  }
  const at = now.toISOString();
  const used = q.sessionCount.get(batch.sid)?.events ?? 0;
  if (used + batch.events.length > QUOTAS.sessionEvents) {
    return { error: "session quota reached", status: 429 };
  }
  let stored = 0;
  let duplicates = 0;
  let runEnded = false;
  db.exec("BEGIN IMMEDIATE");
  try {
    q.session.run(batch.sid, batch.iid, batch.who, batch.build, batch.v, at, at);
    for (const { idx, e } of batch.events) {
      const data = JSON.stringify(e);
      const res = q.event.run(
        batch.sid,
        e.run ?? null,
        batch.seq,
        idx,
        e.type,
        e.stage ?? null,
        num(e.t),
        Math.round(e.at),
        at,
        data,
      );
      if (res.changes === 0) {
        duplicates++;
        continue;
      }
      stored++;
      if (e.run) {
        q.run.run(e.run, batch.sid, batch.iid, batch.who, batch.build, at, at, e.stage ?? null);
      }
      switch (e.type) {
        case "session":
          q.sessionInfo.run(
            text(e.tuning, 16),
            text(e.ua, 160),
            int(e.vw),
            int(e.vh),
            num(e.dpr),
            flag(e.touch),
            text(e.input, 16),
            flag(e.debug),
            flag(e.bot),
            data,
            batch.sid,
          );
          break;
        case "runStart":
          q.runStart.run(
            text(e.tuning, 16),
            int(e.seed),
            text(e.strain, 24),
            int(e.resistance),
            int(e.attempt),
            int(e.tier),
            text(e.input, 16),
            int(e.vw),
            int(e.vh),
            flag(e.debug),
            flag(e.bot),
            data,
            e.run ?? "",
          );
          break;
        case "stageStart":
          q.runStage.run(e.stage ?? null, e.run ?? "");
          break;
        case "runEnd":
          runEnded = true;
          q.runEnd.run(
            at,
            text(e.result, 16),
            text(e.reached, 24) || (e.stage ?? null),
            int(e.cleared),
            int(e.score),
            text(e.cause, 32),
            num(e.simS),
            num(e.wallClockS),
            data,
            e.run ?? "",
          );
          break;
        default:
          break;
      }
    }
    q.sessionAdd.run(stored, batch.sid);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { stored, duplicates, runEnded };
}

/** A token bucket per client address. */
export function rateLimiter(quota = QUOTAS, clock = () => Date.now()) {
  const buckets = new Map();
  return {
    take(key) {
      const now = clock();
      const b = buckets.get(key) ?? { tokens: quota.burst, at: now };
      b.tokens = Math.min(quota.burst, b.tokens + ((now - b.at) / 1000) * quota.refillPerS);
      b.at = now;
      buckets.set(key, b);
      if (b.tokens < 1) {
        return false;
      }
      b.tokens -= 1;
      return true;
    },
    prune() {
      const now = clock();
      for (const [key, b] of buckets) {
        if (now - b.at > (quota.burst / quota.refillPerS) * 1000) {
          buckets.delete(key);
        }
      }
    },
  };
}

const CSV_COLUMNS = [
  "run",
  "session",
  "who",
  "install",
  "build",
  "tuning",
  "started_at",
  "ended_at",
  "result",
  "reached",
  "cleared",
  "score",
  "cause",
  "sim_s",
  "wall_s",
  "seed",
  "strain",
  "resistance",
  "attempt",
  "tier",
  "input",
  "vw",
  "vh",
  "bot",
  "debug",
  "dashes",
  "hits",
  "eats",
  "feed_s",
  "boss_s",
  "rim_s",
  "wall_slide_s",
];

/**
 * One record per run, with its stage and boss summaries, for runs.jsonl and
 * runs.csv. A stage that never sent stageEnd (the tab was closed) uses its last
 * stagePart.
 */
export function runRecords(db) {
  const runs = db.prepare("SELECT * FROM runs ORDER BY started_at").all();
  const detail = db.prepare(
    "SELECT type, stage, data FROM events WHERE run = ? AND type IN ('stageEnd', 'stagePart', 'bossEnd', 'death') ORDER BY id",
  );
  return runs.map((r) => {
    const byStage = new Map();
    const bosses = [];
    let death = null;
    for (const row of detail.all(r.id)) {
      const d = JSON.parse(row.data);
      if (row.type === "stageEnd" || row.type === "stagePart") {
        if (byStage.get(row.stage)?.type !== "stageEnd") {
          byStage.set(row.stage, d);
        }
      } else if (row.type === "bossEnd") {
        bosses.push(d);
      } else {
        death = d;
      }
    }
    const stages = [...byStage.values()];
    const sum = (k) => stages.reduce((a, s) => a + (num(s[k]) ?? 0), 0);
    return {
      run: r.id,
      session: r.session,
      who: r.who,
      install: r.install,
      build: r.build,
      tuning: r.tuning,
      started_at: r.started_at,
      ended_at: r.ended_at,
      result: r.result ?? "abandoned",
      reached: r.reached,
      cleared: r.cleared,
      score: r.score,
      cause: r.cause || death?.cause || "",
      sim_s: r.sim_s,
      wall_s: r.wall_s,
      seed: r.seed,
      strain: r.strain,
      resistance: r.resistance,
      attempt: r.attempt,
      tier: r.tier,
      input: r.input,
      vw: r.vw,
      vh: r.vh,
      bot: r.bot,
      debug: r.debug,
      dashes: sum("dashes"),
      hits: sum("hits"),
      eats: sum("eats"),
      feed_s: Math.round(sum("feedS") * 10) / 10,
      boss_s: Math.round(sum("bossS") * 10) / 10,
      rim_s: Math.round(sum("rimS") * 10) / 10,
      wall_slide_s: Math.round(sum("wallS") * 10) / 10,
      stages,
      bosses,
      death,
    };
  });
}

function csvCell(v) {
  if (v === null || v === undefined) {
    return "";
  }
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function writeAtomic(file, data) {
  const part = path.join(path.dirname(file), `.${path.basename(file)}.part`);
  fs.writeFileSync(part, data);
  fs.renameSync(part, file);
}

/**
 * Writes a consistent copy of the database (VACUUM INTO a local temp file, then
 * copied and renamed into place) and the runs.jsonl / runs.csv exports.
 */
export function snapshot(db, dbFile, exportDir) {
  fs.mkdirSync(exportDir, { recursive: true });
  const tmp = path.join(path.dirname(dbFile), `.snapshot-${process.pid}.sqlite`);
  fs.rmSync(tmp, { force: true });
  db.prepare("VACUUM INTO ?").run(tmp);
  const part = path.join(exportDir, `.${SNAPSHOT}.part`);
  fs.copyFileSync(tmp, part);
  fs.renameSync(part, path.join(exportDir, SNAPSHOT));
  fs.rmSync(tmp, { force: true });
  const records = runRecords(db);
  writeAtomic(
    path.join(exportDir, "runs.jsonl"),
    records.map((r) => JSON.stringify(r)).join("\n") + (records.length > 0 ? "\n" : ""),
  );
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of records) {
    lines.push(CSV_COLUMNS.map((c) => csvCell(r[c])).join(","));
  }
  writeAtomic(path.join(exportDir, "runs.csv"), lines.join("\n") + "\n");
  return records.length;
}

/** Copies the newest snapshot back when the live database is missing (a fresh machine). */
export function restore(dbFile, exportDir) {
  const snap = path.join(exportDir, SNAPSHOT);
  if (fs.existsSync(dbFile) || !fs.existsSync(snap)) {
    return false;
  }
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  fs.copyFileSync(snap, dbFile);
  return true;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".map", ".svg", ".txt"]);

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "x-content-type-options": "nosniff",
    ...headers,
  });
  res.end(body);
}

function json(res, status, body) {
  send(res, status, JSON.stringify(body), {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
}

function clientKey(req) {
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.socket.remoteAddress || "unknown";
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"] ?? 0);
    if (declared > limit) {
      reject(Object.assign(new Error("too large"), { status: 413 }));
      return;
    }
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function dbBytes(file) {
  let total = 0;
  for (const f of [file, `${file}-wal`]) {
    try {
      total += fs.statSync(f).size;
    } catch {
      total += 0;
    }
  }
  return total;
}

/** The HTTP handler: static files from dist plus the playtest API. */
export function createHandler({ db, dbFile, dist, onRunEnd = () => {}, limiter = rateLimiter() }) {
  const root = path.resolve(dist);
  const gz = new Map();
  let tooBig = false;
  let checks = 0;
  const serve = async (req, res) => {
    let url;
    try {
      url = new URL(req.url ?? "/", "http://local");
    } catch {
      send(res, 400, "bad url");
      return;
    }
    const route = url.pathname.replace(/\/+$/, "");
    if (route === API) {
      if (req.method === "GET" || req.method === "HEAD") {
        json(res, 200, { ok: true, v: SCHEMA_VERSION });
        return;
      }
      if (req.method !== "POST") {
        send(res, 405, "method not allowed", { allow: "GET, HEAD, POST" });
        return;
      }
      if (!limiter.take(clientKey(req))) {
        json(res, 429, { ok: false, error: "rate limited" });
        return;
      }
      if (checks++ % 50 === 0) {
        tooBig = dbFile !== ":memory:" && dbBytes(dbFile) > QUOTAS.dbBytes;
      }
      if (tooBig) {
        json(res, 507, { ok: false, error: "storage full" });
        return;
      }
      let body;
      try {
        body = JSON.parse(await readBody(req, LIMITS.batchBytes));
      } catch (error) {
        const status = error.status ?? 400;
        json(res, status, { ok: false, error: status === 413 ? "too large" : "bad json" });
        return;
      }
      const checked = validateBatch(body);
      if (!checked.batch) {
        json(res, 400, { ok: false, error: checked.error });
        return;
      }
      if (checked.batch.events.length === 0) {
        json(res, 400, { ok: false, error: "no valid events" });
        return;
      }
      try {
        const out = ingest(db, checked.batch);
        if (out.error) {
          json(res, out.status, { ok: false, error: out.error });
          return;
        }
        if (out.runEnded) {
          onRunEnd();
        }
        json(res, 200, {
          ok: true,
          stored: out.stored,
          duplicates: out.duplicates,
          rejected: checked.rejected,
        });
      } catch (error) {
        process.stderr.write(`playtest: ingest failed: ${error.message}\n`);
        json(res, 500, { ok: false, error: "store failed" });
      }
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, "method not allowed", { allow: "GET, HEAD" });
      return;
    }
    let rel;
    try {
      rel = decodeURIComponent(url.pathname);
    } catch {
      rel = "\0";
    }
    if (rel.includes("\0")) {
      send(res, 400, "bad path");
      return;
    }
    let file = path.resolve(root, `.${rel}`);
    if (file !== root && !file.startsWith(root + path.sep)) {
      send(res, 404, "not found");
      return;
    }
    let stat;
    try {
      stat = fs.statSync(file);
      if (stat.isDirectory()) {
        file = path.join(file, "index.html");
        stat = fs.statSync(file);
      }
    } catch {
      send(res, 404, "not found");
      return;
    }
    if (!stat.isFile()) {
      send(res, 404, "not found");
      return;
    }
    const etag = `W/"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}"`;
    const ext = path.extname(file).toLowerCase();
    const headers = {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": rel.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      etag,
    };
    if (req.headers["if-none-match"] === etag) {
      send(res, 304, "", headers);
      return;
    }
    let data = fs.readFileSync(file);
    const accepts = String(req.headers["accept-encoding"] ?? "").includes("gzip");
    if (accepts && COMPRESSIBLE.has(ext) && data.length > 1024) {
      const key = `${file}:${etag}`;
      let packed = gz.get(key);
      if (!packed) {
        packed = gzipSync(data);
        gz.set(key, packed);
      }
      data = packed;
      headers["content-encoding"] = "gzip";
      headers.vary = "accept-encoding";
    }
    headers["content-length"] = String(data.length);
    send(res, 200, req.method === "HEAD" ? "" : data, headers);
  };
  return async (req, res) => {
    try {
      await serve(req, res);
    } catch (error) {
      process.stderr.write(`playtest: ${error.message}\n`);
      if (!res.headersSent) {
        send(res, 500, "error");
      }
    }
  };
}

function log(line) {
  process.stdout.write(`${new Date().toISOString()} playtest: ${line}\n`);
}

export function start(cfg = config()) {
  if (!fs.existsSync(path.join(cfg.dist, "index.html"))) {
    throw new Error(`no built game at ${cfg.dist} (run vp build first)`);
  }
  if (restore(cfg.db, cfg.exportDir)) {
    log(`restored ${cfg.db} from ${path.join(cfg.exportDir, SNAPSHOT)}`);
  }
  const db = openStore(cfg.db);
  let dirty = false;
  let timer = null;
  const save = (why) => {
    timer = null;
    try {
      const runs = snapshot(db, cfg.db, cfg.exportDir);
      dirty = false;
      log(`snapshot (${why}): ${runs} runs -> ${cfg.exportDir}`);
    } catch (error) {
      process.stderr.write(`playtest: snapshot failed: ${error.message}\n`);
    }
  };
  const limiter = rateLimiter();
  const handler = createHandler({
    db,
    dbFile: cfg.db,
    dist: cfg.dist,
    limiter,
    onRunEnd: () => {
      dirty = true;
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => save("run end"), QUOTAS.snapshotDebounceMs);
    },
  });
  const server = createServer((req, res) => {
    if (req.method === "POST") {
      dirty = true;
    }
    void handler(req, res);
  });
  const periodic = setInterval(() => {
    limiter.prune();
    if (dirty && !timer) {
      save("periodic");
    }
  }, QUOTAS.snapshotEveryMs);
  const stop = (signal) => {
    clearInterval(periodic);
    if (timer) {
      clearTimeout(timer);
    }
    if (dirty) {
      save(signal);
    }
    server.close();
    db.close();
    process.exit(0);
  };
  process.once("SIGINT", () => stop("SIGINT"));
  process.once("SIGTERM", () => stop("SIGTERM"));
  server.listen(cfg.port, cfg.host, () => {
    log(
      `serving ${cfg.dist} on http://${cfg.host}:${cfg.port}, db ${cfg.db}, exports ${cfg.exportDir}`,
    );
  });
  return { server, db };
}

if (import.meta.main) {
  start();
}
