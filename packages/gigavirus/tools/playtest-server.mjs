#!/usr/bin/env node
// GIGAVIRUS playtest server. Serves the built game (dist/) and stores the
// playtest telemetry the game posts to /api/playtest, and aliased testers' saves
// posted to /api/playtest/save, in SQLite (node:sqlite).
// Local playtesting only: see tools/PLAYTEST.md for how to run, what is stored,
// and how to tear it out.
//
//   PLAYTEST_PORT        port to listen on (default 4193)
//   PLAYTEST_HOST        address to bind (default 0.0.0.0, IPv4)
//   PLAYTEST_DIST        built game to serve (default packages/gigavirus/dist)
//   PLAYTEST_DB          live database (default ~/.capy/work/playtests/playtests.sqlite)
//   PLAYTEST_EXPORT_DIR  snapshot + runs.jsonl + runs.csv (default ~/.capy/work/playtests/export)
//   PLAYTEST_ORIGINS     extra page origins allowed to post, comma-separated (optional)
//   PLAYTEST_IP_HEADER   client-address header a local or private proxy sets (default x-real-ip)

import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import {
  eventProblem,
  ID_PATTERN,
  knownFields,
  LIMITS,
  NAME_PATTERN,
  PLAYTEST_PATH,
  PLAYTEST_SERVICE,
  SAVE_PATH,
  SCHEMA_VERSION,
} from "../src/game/telemetry/schema.ts";

const API = `/${PLAYTEST_PATH}`;
const SAVE_API = `/${SAVE_PATH}`;
const SNAPSHOT = "playtests.sqlite";
const BUILD_PATTERN = /^[\w.+-]{0,40}$/;
/** Vite's content-hashed bundles; nothing else may be cached as immutable. */
const FINGERPRINTED = /^\/assets\/[^/]+-[\w-]{8,}\.(?:js|mjs|css|map)$/;
const PRIVATE_PEER = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(?:1[6-9]|2\d|3[01])\./,
  /^::1$/,
  /^f[cd][0-9a-f]{2}:/i,
  /^fe80:/i,
];
const IP_PATTERN = /^[0-9a-f:.]{2,45}$/i;

export const QUOTAS = {
  /** Requests per client: a bucket of this many, refilled at `refillPerS`. */
  burst: 30,
  refillPerS: 0.5,
  /** Requests from everyone together. */
  globalBurst: 120,
  globalRefillPerS: 4,
  sessionEvents: 50_000,
  dbBytes: 1024 * 1024 * 1024,
  snapshotDebounceMs: 15_000,
  /** Unsaved data never waits longer than this for a snapshot. */
  snapshotEveryMs: 10 * 60_000,
  snapshotCheckMs: 30_000,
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
  device TEXT,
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
  raw_end TEXT,
  seen_at INTEGER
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
CREATE TABLE IF NOT EXISTS saves (
  who TEXT NOT NULL,
  install TEXT NOT NULL,
  seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  save TEXT NOT NULL,
  PRIMARY KEY (who, install)
);
CREATE TABLE IF NOT EXISTS save_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  who TEXT NOT NULL,
  install TEXT NOT NULL,
  seq INTEGER NOT NULL,
  version REAL NOT NULL,
  runs INTEGER NOT NULL,
  received_at TEXT NOT NULL,
  stored INTEGER NOT NULL,
  save TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS save_history_who ON save_history (who, id);
CREATE TABLE IF NOT EXISTS save_heads (
  who TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  install TEXT NOT NULL,
  updated_at TEXT NOT NULL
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
    origins: new Set(
      (env.PLAYTEST_ORIGINS ?? "")
        .split(",")
        .map((o) => o.trim().replace(/\/+$/, ""))
        .filter(Boolean),
    ),
    ipHeader: (env.PLAYTEST_IP_HEADER ?? "x-real-ip").trim().toLowerCase(),
  };
}

function inside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** The database and its exports must never be served as part of the game. */
export function checkPaths(cfg) {
  if (inside(cfg.db, cfg.dist) || inside(cfg.exportDir, cfg.dist)) {
    throw new Error("keep PLAYTEST_DB and PLAYTEST_EXPORT_DIR outside PLAYTEST_DIST");
  }
}

export function openStore(file) {
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 2000;");
  db.exec(DB_SCHEMA);
  if (
    !db
      .prepare("PRAGMA table_info(runs)")
      .all()
      .some((c) => c.name === "seen_at")
  ) {
    db.exec("ALTER TABLE runs ADD COLUMN seen_at INTEGER");
  }
  db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('schema', ?)").run(
    String(SCHEMA_VERSION),
  );
  if (db.prepare("SELECT count(*) AS n FROM save_history").get().n === 0) {
    db.exec(`INSERT INTO save_history (who, install, seq, version, runs, received_at, stored, save)
      SELECT who, install, seq, ${saveVersion("save")}, ${saveRuns("save")}, updated_at, 1, save
      FROM saves ORDER BY updated_at`);
  }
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

/**
 * Checks one posted batch against the shared schema. Events of unknown types or with
 * values outside their bounds are dropped; a bad envelope fails. Fields the spec does
 * not know are stripped and counted in `dropped`, and the rest of the event is kept,
 * so a newer client keeps its events whichever side deploys first.
 */
export function validateBatch(body) {
  if (!isObject(body)) {
    return { error: "batch must be an object" };
  }
  const { v, sid, iid, seq, events, build, who } = body;
  if (v !== SCHEMA_VERSION) {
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
  if (typeof build !== "string" || !BUILD_PATTERN.test(build)) {
    return { error: "bad build" };
  }
  if (typeof who !== "string" || !NAME_PATTERN.test(who)) {
    return { error: "bad tester alias" };
  }
  if (!Array.isArray(events) || events.length === 0 || events.length > LIMITS.batchEvents) {
    return { error: "bad event list" };
  }
  const kept = [];
  const problems = {};
  const dropped = {};
  for (const [idx, raw] of events.entries()) {
    const { event: e, dropped: lost } = knownFields(raw);
    const problem = eventProblem(e);
    if (problem === null) {
      kept.push({ idx, e });
      for (const key of lost) {
        const name = `${e.type}.${key.slice(0, 32)}`;
        dropped[name] = (dropped[name] ?? 0) + 1;
      }
    } else {
      problems[problem] = (problems[problem] ?? 0) + 1;
    }
  }
  return {
    batch: { v, sid, iid, seq, build, who: who.trim(), events: kept },
    rejected: events.length - kept.length,
    problems,
    dropped,
  };
}

/**
 * Checks one posted save: an alias is required (a save is restored by alias), the
 * install id must be valid, the sequence number a non-negative integer, and the
 * save a JSON object with a version, no larger than LIMITS.saveBytes. Its contents
 * are the game's to parse on restore.
 */
export function validateSave(body) {
  if (!isObject(body)) {
    return { error: "save must be an object" };
  }
  const { v, iid, who, seq, save, promote, base, archive } = body;
  if (v !== SCHEMA_VERSION) {
    return { error: "unsupported schema version" };
  }
  if (typeof iid !== "string" || !ID_PATTERN.test(iid)) {
    return { error: "bad install id" };
  }
  if (!Number.isSafeInteger(seq) || seq < 0) {
    return { error: "bad sequence" };
  }
  if (typeof who !== "string" || who.trim() === "" || !NAME_PATTERN.test(who)) {
    return { error: "bad alias" };
  }
  if (typeof save !== "string" || Buffer.byteLength(save) > LIMITS.saveBytes) {
    return { error: "bad save" };
  }
  let data;
  try {
    data = JSON.parse(save);
  } catch {
    return { error: "bad save" };
  }
  if (!isObject(data) || typeof data.version !== "number") {
    return { error: "bad save" };
  }
  if (promote !== undefined && typeof promote !== "boolean") {
    return { error: "bad promote" };
  }
  if (base !== undefined && (!Number.isSafeInteger(base) || base < 0)) {
    return { error: "bad base" };
  }
  if (archive !== undefined && typeof archive !== "boolean") {
    return { error: "bad archive" };
  }
  return {
    save: { who, iid, seq, save, promote: promote === true, base, archive: archive === true },
  };
}

function saveVersion(column) {
  return `(CASE WHEN json_valid(${column}) THEN coalesce(json_extract(${column}, '$.version'), 0) ELSE 0 END)`;
}

function saveRuns(column) {
  return `(CASE WHEN json_valid(${column}) THEN coalesce(json_extract(${column}, '$.stats.runs'), 0) ELSE 0 END)`;
}

function parsedSave(save) {
  try {
    const data = JSON.parse(save);
    return isObject(data) ? data : {};
  } catch {
    return {};
  }
}

function savedVersion(save) {
  return num(parsedSave(save).version) ?? 0;
}

function savedRuns(save) {
  const stats = parsedSave(save).stats;
  return isObject(stats) ? (num(stats.runs) ?? 0) : 0;
}

/** The save version a migrated client writes; older rows are legacy saves. */
export const CURRENT_SAVE_VERSION = 3;

/**
 * One row per alias and install. A post replaces the install's row only when its
 * sequence number is higher, so a delayed older post never overwrites a newer
 * save, and only when its save version is not lower, so an old client still
 * writing an earlier save format can never replace a migrated save. Returns
 * whether the post was stored.
 */
export function storeSave(db, { who, iid, seq, save }, now = new Date()) {
  const out = db
    .prepare(
      `INSERT INTO saves (who, install, seq, updated_at, save) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (who, install) DO UPDATE
       SET seq = excluded.seq, updated_at = excluded.updated_at, save = excluded.save
       WHERE excluded.seq > saves.seq
         AND ${saveVersion("excluded.save")} >= ${saveVersion("saves.save")}`,
    )
    .run(who, iid, seq, now.toISOString(), save);
  return out.changes > 0;
}

/**
 * The save restored under an alias, with the alias's revision. Once a save of
 * the current version has been accepted, it is the alias's head: the install
 * whose save was accepted last, and `rev` counts the accepted saves. Before that
 * (rev 0) it is the newest save of the highest save version, so an install still
 * on an older client never beats a migrated save whatever the timestamps; among
 * legacy saves only, the one with the most runs wins, then the newest.
 */
export function latestSave(db, who) {
  const head = db
    .prepare(
      `SELECT s.save, s.updated_at AS at, h.rev FROM save_heads h
       JOIN saves s ON s.who = h.who AND s.install = h.install WHERE h.who = ?`,
    )
    .get(who);
  if (head) {
    return { save: head.save, at: head.at, rev: head.rev };
  }
  const row = db
    .prepare(
      `SELECT save, updated_at AS at FROM saves WHERE who = ?
       ORDER BY ${saveVersion("save")} DESC,
         (CASE WHEN ${saveVersion("save")} < ${CURRENT_SAVE_VERSION} THEN ${saveRuns("save")} ELSE 0 END) DESC,
         updated_at DESC
       LIMIT 1`,
    )
    .get(who);
  return row ? { save: row.save, at: row.at, rev: 0 } : null;
}

function headRev(db, who) {
  return db.prepare("SELECT rev FROM save_heads WHERE who = ?").get(who)?.rev ?? 0;
}

/**
 * Takes one checked save post. Every post is appended to save_history, stored or
 * not, and nothing there is ever changed or deleted, so any save can be put back
 * by hand (tools/PLAYTEST.md).
 * - A post marked `promote` is a client's first migrated save for the alias: it
 *   is stored only while the alias has no save of the current version yet and
 *   only if it has at least as many runs as the best legacy save.
 * - Any other save of the current version names in `base` the alias revision
 *   its device last had confirmed, and is stored only if that is still the
 *   alias's revision: a device that missed another device's save can never
 *   write over it. Before the alias's first migrated save it must also pass the
 *   promotion check.
 * - A legacy save (an old client) is never stored once the alias has a save of
 *   the current version.
 * - A post marked `archive` is a copy the client is about to replace with the
 *   alias's current save: it is only kept in the history, never stored.
 * Each stored save of the current version becomes the alias's head and bumps its
 * revision. The answer carries the alias's revision, and when nothing was stored,
 * `winner`: the alias's current save, which the client loads instead.
 */
export function postSave(db, post, now = new Date()) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const version = savedVersion(post.save);
    const runs = savedRuns(post.save);
    const migrated = db
      .prepare(`SELECT 1 FROM saves WHERE who = ? AND ${saveVersion("save")} >= ? LIMIT 1`)
      .get(post.who, CURRENT_SAVE_VERSION);
    const best = db
      .prepare(
        `SELECT max(${saveRuns("save")}) AS runs FROM saves WHERE who = ? AND ${saveVersion("save")} < ?`,
      )
      .get(post.who, CURRENT_SAVE_VERSION).runs;
    const first = !migrated && (best === null || runs >= best);
    let allowed;
    if (post.archive) {
      allowed = false;
    } else if (version < CURRENT_SAVE_VERSION) {
      allowed = !post.promote && !migrated;
    } else if (post.promote) {
      allowed = first;
    } else {
      allowed = post.base === headRev(db, post.who) && (Boolean(migrated) || first);
    }
    const stored = allowed && storeSave(db, post, now);
    if (stored && version >= CURRENT_SAVE_VERSION) {
      db.prepare(
        `INSERT INTO save_heads (who, rev, install, updated_at) VALUES (?, 1, ?, ?)
         ON CONFLICT (who) DO UPDATE
         SET rev = save_heads.rev + 1, install = excluded.install, updated_at = excluded.updated_at`,
      ).run(post.who, post.iid, now.toISOString());
    }
    db.prepare(
      `INSERT INTO save_history (who, install, seq, version, runs, received_at, stored, save)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      post.who,
      post.iid,
      post.seq,
      version,
      runs,
      now.toISOString(),
      stored ? 1 : 0,
      post.save,
    );
    const latest = latestSave(db, post.who);
    db.exec("COMMIT");
    return { stored, rev: latest?.rev ?? 0, winner: stored ? null : (latest?.save ?? null) };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function statements(db) {
  return {
    session: db.prepare(`
      INSERT INTO sessions (id, install, who, build, schema, first_seen, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        last_seen = excluded.last_seen,
        who = CASE WHEN excluded.who <> '' THEN excluded.who ELSE sessions.who END`),
    sessionCount: db.prepare("SELECT events, install FROM sessions WHERE id = ?"),
    runOwner: db.prepare("SELECT session FROM runs WHERE id = ?"),
    sessionAdd: db.prepare("UPDATE sessions SET events = events + ? WHERE id = ?"),
    sessionInfo: db.prepare(`
      UPDATE sessions SET tuning = ?, device = ?, vw = ?, vh = ?, dpr = ?, touch = ?, input = ?,
        debug = ?, bot = ?, raw = ? WHERE id = ?`),
    event: db.prepare(`
      INSERT OR IGNORE INTO events (session, run, seq, idx, type, stage, t, at, received_at, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    run: db.prepare(`
      INSERT INTO runs (id, session, install, who, build, started_at, last_at, reached)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET last_at = excluded.last_at`),
    runLeft: db.prepare(`
      UPDATE runs SET ended_at = ?, result = 'left', reached = ?, cleared = ?, score = ?,
        sim_s = ?, wall_s = ?, raw_end = ?
      WHERE id = ? AND (result IS NULL OR result = 'left') AND seen_at <= ?`),
    runSeen: db.prepare(`UPDATE runs SET seen_at = max(coalesce(seen_at, ?), ?) WHERE id = ?`),
    runBack: db.prepare(`
      UPDATE runs SET ended_at = NULL, result = NULL
      WHERE id = ? AND result = 'left' AND json_extract(raw_end, '$.at') < ?`),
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
 * (a retried batch) are skipped by their (session, seq, idx) key. A session
 * stays with the install that opened it, and a run with the session that
 * opened it; events claiming someone else's run are refused.
 */
export function ingest(db, batch, now = new Date()) {
  let q = prepared.get(db);
  if (!q) {
    q = statements(db);
    prepared.set(db, q);
  }
  const at = now.toISOString();
  const known = q.sessionCount.get(batch.sid);
  if (known && known.install !== batch.iid) {
    return { error: "session belongs to another install", status: 409 };
  }
  if ((known?.events ?? 0) + batch.events.length > QUOTAS.sessionEvents) {
    return { error: "session quota reached", status: 429 };
  }
  let stored = 0;
  let duplicates = 0;
  let foreign = 0;
  let runEnded = false;
  const owners = new Map();
  const ownedHere = (run) => {
    if (!owners.has(run)) {
      owners.set(run, q.runOwner.get(run)?.session ?? batch.sid);
    }
    return owners.get(run) === batch.sid;
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    q.session.run(batch.sid, batch.iid, batch.who, batch.build, batch.v, at, at);
    for (const { idx, e } of batch.events) {
      if (e.run && !ownedHere(e.run)) {
        foreign++;
        continue;
      }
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
        q.runSeen.run(Math.round(e.at), Math.round(e.at), e.run);
        if (e.type !== "runLeft" && e.type !== "runEnd") {
          q.runBack.run(e.run, Math.round(e.at));
        }
      }
      switch (e.type) {
        case "session":
          q.sessionInfo.run(
            text(e.tuning, 16),
            text(e.device, 32),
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
        case "runLeft":
          runEnded = true;
          q.runLeft.run(
            at,
            text(e.reached, 24) || (e.stage ?? null),
            int(e.cleared),
            int(e.score),
            num(e.simS),
            num(e.wallClockS),
            data,
            e.run ?? "",
            Math.round(e.at),
          );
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
  return { stored, duplicates, foreign, runEnded };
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

/** A CSV cell; text that a spreadsheet would run as a formula is quoted out first. */
export function csvCell(v) {
  if (v === null || v === undefined) {
    return "";
  }
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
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

function header(req, name) {
  const v = req.headers[name];
  return Array.isArray(v) ? v.at(-1) : v;
}

/**
 * Who a request comes from, for rate limits. A proxy on a loopback or private
 * address (the Capy preview proxy sets X-Real-IP) is trusted to name the client;
 * anyone else is their socket address. For X-Forwarded-For only the entry the
 * nearest proxy appended counts, never the first.
 */
export function clientKey(req, ipHeader = "x-real-ip") {
  const peer = req.socket?.remoteAddress ?? "unknown";
  const bare = peer.replace(/^::ffff:/, "");
  if (ipHeader && PRIVATE_PEER.some((re) => re.test(bare))) {
    const named = header(req, ipHeader)?.split(",").at(-1)?.trim();
    if (named && IP_PATTERN.test(named)) {
      return named;
    }
  }
  return peer;
}

/**
 * Browser writes must come from the game's own pages. Fetch metadata decides when
 * the browser sends it; otherwise the Origin must be an allowed origin or name
 * the host the request reached. Requests with neither header are not from a
 * browser page and fall to the limits and the schema like everything else.
 */
export function sameOrigin(req, origins = new Set()) {
  const site = header(req, "sec-fetch-site");
  if (site) {
    return site === "same-origin";
  }
  const origin = header(req, "origin");
  if (!origin) {
    return true;
  }
  if (origins.has(origin)) {
    return true;
  }
  try {
    const host = new URL(origin).host;
    return host === header(req, "host") || host === header(req, "x-forwarded-host");
  } catch {
    return false;
  }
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
export function createHandler({
  db,
  dbFile,
  dist,
  onRunEnd = () => {},
  onWrite = () => {},
  limiter = rateLimiter(),
  everyone = rateLimiter({ burst: QUOTAS.globalBurst, refillPerS: QUOTAS.globalRefillPerS }),
  origins = new Set(),
  ipHeader = "x-real-ip",
}) {
  const root = path.resolve(dist);
  const gz = new Map();
  let tooBig = false;
  let checks = 0;
  const saves = async (req, res, url) => {
    if (req.method !== "GET" && req.method !== "POST") {
      send(res, 405, "method not allowed", { allow: "GET, POST" });
      return;
    }
    if (!sameOrigin(req, origins)) {
      json(res, 403, { ok: false, error: "cross-origin request" });
      return;
    }
    if (!limiter.take(clientKey(req, ipHeader)) || !everyone.take("all")) {
      json(res, 429, { ok: false, error: "rate limited" });
      return;
    }
    if (req.method === "GET") {
      const who = url.searchParams.get("who") ?? "";
      if (who.trim() === "" || !NAME_PATTERN.test(who)) {
        json(res, 400, { ok: false, error: "bad alias" });
        return;
      }
      const row = latestSave(db, who);
      if (!row) {
        json(res, 404, { ok: false, error: "no save", rev: 0 });
        return;
      }
      json(res, 200, { ok: true, save: row.save, at: row.at, rev: row.rev });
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
      body = JSON.parse(await readBody(req, LIMITS.saveBytes + 1024));
    } catch (error) {
      const status = error.status ?? 400;
      json(res, status, { ok: false, error: status === 413 ? "too large" : "bad json" });
      return;
    }
    const checked = validateSave(body);
    if (!checked.save) {
      json(res, 400, { ok: false, error: checked.error });
      return;
    }
    try {
      const { stored, rev, winner } = postSave(db, checked.save);
      onWrite();
      json(res, 200, winner ? { ok: true, stored, rev, winner } : { ok: true, stored, rev });
    } catch (error) {
      process.stderr.write(`playtest: save failed: ${error.message}\n`);
      json(res, 500, { ok: false, error: "store failed" });
    }
  };
  const serve = async (req, res) => {
    let url;
    try {
      url = new URL(req.url ?? "/", "http://local");
    } catch {
      send(res, 400, "bad url");
      return;
    }
    const route = url.pathname.replace(/\/+$/, "");
    if (route === SAVE_API) {
      await saves(req, res, url);
      return;
    }
    if (route === API) {
      if (req.method === "GET" || req.method === "HEAD") {
        json(res, 200, { service: PLAYTEST_SERVICE, v: SCHEMA_VERSION });
        return;
      }
      if (req.method !== "POST") {
        send(res, 405, "method not allowed", { allow: "GET, HEAD, POST" });
        return;
      }
      if (!sameOrigin(req, origins)) {
        json(res, 403, { ok: false, error: "cross-origin write" });
        return;
      }
      if (!limiter.take(clientKey(req, ipHeader)) || !everyone.take("all")) {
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
        if (out.stored > 0) {
          onWrite();
        }
        if (out.runEnded) {
          onRunEnd();
        }
        json(res, 200, {
          ok: true,
          stored: out.stored,
          duplicates: out.duplicates,
          rejected: checked.rejected + out.foreign,
          problems:
            out.foreign > 0
              ? { ...checked.problems, "foreign run": out.foreign }
              : checked.problems,
          ...(Object.keys(checked.dropped).length > 0 ? { dropped: checked.dropped } : null),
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
      "cache-control": FINGERPRINTED.test(rel) ? "public, max-age=31536000, immutable" : "no-cache",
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

/**
 * When to snapshot: 15 s after the latest run end, and never more than 10 min
 * after the first write that is not in a snapshot yet, however often runs end.
 */
export function snapshotTimer(
  save,
  { quota = QUOTAS, clock = Date.now, timers = globalThis } = {},
) {
  let since = 0;
  let timer = null;
  const fire = (why) => {
    if (timer) {
      timers.clearTimeout(timer);
      timer = null;
    }
    if (save(why)) {
      since = 0;
    }
  };
  const write = () => {
    since ||= clock();
  };
  return {
    write,
    runEnd() {
      write();
      if (clock() - since >= quota.snapshotEveryMs) {
        fire("max delay");
        return;
      }
      if (timer) {
        timers.clearTimeout(timer);
      }
      timer = timers.setTimeout(() => {
        timer = null;
        fire("run end");
      }, quota.snapshotDebounceMs);
    },
    tick() {
      if (since && clock() - since >= quota.snapshotEveryMs) {
        fire("max delay");
      }
    },
    flush(why) {
      if (since) {
        fire(why);
      }
    },
  };
}

export function start(cfg = config()) {
  if (!fs.existsSync(path.join(cfg.dist, "index.html"))) {
    throw new Error(`no built game at ${cfg.dist} (run vp build first)`);
  }
  checkPaths(cfg);
  if (restore(cfg.db, cfg.exportDir)) {
    log(`restored ${cfg.db} from ${path.join(cfg.exportDir, SNAPSHOT)}`);
  }
  const db = openStore(cfg.db);
  const snapshots = snapshotTimer((why) => {
    try {
      const runs = snapshot(db, cfg.db, cfg.exportDir);
      log(`snapshot (${why}): ${runs} runs -> ${cfg.exportDir}`);
      return true;
    } catch (error) {
      process.stderr.write(`playtest: snapshot failed: ${error.message}\n`);
      return false;
    }
  });
  const limiter = rateLimiter();
  const everyone = rateLimiter({ burst: QUOTAS.globalBurst, refillPerS: QUOTAS.globalRefillPerS });
  const handler = createHandler({
    db,
    dbFile: cfg.db,
    dist: cfg.dist,
    limiter,
    everyone,
    origins: cfg.origins,
    ipHeader: cfg.ipHeader,
    onWrite: () => snapshots.write(),
    onRunEnd: () => snapshots.runEnd(),
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  const periodic = setInterval(() => {
    limiter.prune();
    snapshots.tick();
  }, QUOTAS.snapshotCheckMs);
  const stop = (signal) => {
    clearInterval(periodic);
    snapshots.flush(signal);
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
