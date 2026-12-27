import { describe, expect, it, vi } from "vite-plus/test";
import { CALM } from "../../sim/behaviors.ts";
import type { SimEvent } from "../../sim/events.ts";
import { HUNT_CHASE } from "../../sim/behaviors.ts";
import { botInput, viewFor } from "../../sim/bot.ts";
import { Director } from "../../sim/director.ts";
import { defaultSave, parseSave, serializeSave } from "../../sim/save.ts";
import type { SaveData } from "../../sim/save.ts";
import { Sim } from "../../sim/sim.ts";
import { stageById } from "../../sim/stages.ts";
import type { Creature, ViewZone } from "../../sim/types.ts";
import { FLUSH_AT, MAX_QUEUE, PlaytestClient, withKeepaliveCopy } from "./client.ts";
import type { Reply, Transport } from "./client.ts";
import { SaveSync, memoryLedger } from "./saves.ts";
import type { SaveDisk, SaveTransport } from "./saves.ts";
import {
  LIMITS,
  PLAYTEST_SERVICE,
  SCHEMA_VERSION,
  buildEvent,
  clean,
  eventProblem,
} from "./schema.ts";
import type { Batch, EventFields, EventName, TelemetryEvent } from "./schema.ts";
import { PlaytestTracker, SAMPLE_EVERY } from "./tracker.ts";
import {
  DISPLAY_FRAMES,
  FrameDiagnostics,
  HITCH_CAP,
  HITCH_MS,
  SLOW_FPS,
  SLOW_WINDOW_MS,
  SlowWatch,
  displayRow,
  glInfo,
} from "./display.ts";
import type { DiagnosticFrame, RendererInfo } from "./display.ts";
import { pinUnstagedDish } from "../../sim/stagedEntrances.ts";

const dt = 1 / 60;
const ctx = { t: 12.3456, at: 1500.4, run: "run000001", stage: "dish" };

type Row = TelemetryEvent;

function tracked(sim: Sim) {
  const rows: Array<Row> = [];
  const emit = <K extends EventName>(type: K, fields: EventFields[K]) => {
    rows.push(buildEvent(type, fields, { t: sim.time, at: 0, run: "run000001", stage: "dish" }));
  };
  return { rows, tracker: new PlaytestTracker(emit) };
}

interface Flight {
  rows: Array<Row>;
  stream: Array<string>;
  sim: Sim;
  events: Array<SimEvent>;
}

/** Flies the skill-1 bot through the Dish, taking the first card at each level. */
/** A save still in the Dish has not met the Colony, so the cards that open on meeting her stay closed. */
const NOT_MET_COLONY: ReadonlySet<string> = new Set(["tail", "pup"]);
/** The draft pool these flights were recorded on: before Lytic Payload, Outgrowth Rush and Budding joined it. */
const REPLAY_BLOCKED: ReadonlySet<string> = new Set([
  ...NOT_MET_COLONY,
  "payload",
  "rush",
  "budding",
]);

function fly(
  seed: number,
  seconds: number,
  opts: { track: boolean; god?: boolean; zones?: Array<ViewZone> },
): Flight {
  const sim = new Sim({ seed, stageId: "dish", blocked: REPLAY_BLOCKED });
  sim.godMode = opts.god ?? false;
  const { rows, tracker } = tracked(sim);
  if (opts.track) {
    tracker.begin(sim);
  }
  const zones: Array<ViewZone> = opts.zones ?? [{ x: 0.8, y: 0.85, r: 0.12 }];
  const stream: Array<string> = [];
  const events: Array<SimEvent> = [];
  for (let i = 0; i < seconds * 60; i++) {
    while (sim.pendingLevels > 0) {
      const card = sim.rollDraft()[0];
      if (card) {
        sim.applyMutation(card.id);
      }
      sim.consumeLevel();
    }
    sim.setView(viewFor(sim, 0.46));
    sim.setControlZones(zones);
    sim.step(dt, botInput(sim, { skill: 1 }));
    const drained = sim.drainEvents();
    stream.push(JSON.stringify(drained));
    events.push(...drained);
    if (opts.track) {
      tracker.frame(sim, drained, dt, "touch", zones);
    }
    if (sim.phase === "dead" || sim.phase === "outbreak" || sim.phase === "complete") {
      break;
    }
  }
  if (opts.track) {
    tracker.end(sim, "quit");
  }
  return { rows, stream, sim, events };
}

function of(rows: ReadonlyArray<Row>, type: string): Array<Row> {
  return rows.filter((r) => r.type === type);
}

describe("telemetry event builder", () => {
  it("adds the run context, rounds numbers and keeps the context over field names", () => {
    const e = buildEvent("dash", { phase: "feed", band: 2, r: 17.1234, left: 1 }, ctx);
    expect(e).toEqual({
      type: "dash",
      at: 1500,
      run: "run000001",
      stage: "dish",
      t: 12.35,
      phase: "feed",
      band: 2,
      r: 17.12,
      left: 1,
    });
    const fields: EventFields["page"] = Object.assign({ state: "hidden" }, { type: "x", at: -5 });
    const sneaky = buildEvent("page", fields, ctx);
    expect(sneaky.type).toBe("page");
    expect(sneaky.at).toBe(1500);
  });

  it("leaves run and stage off session-level events", () => {
    const e = buildEvent("page", { state: "hidden" }, { t: 0, at: 10, run: "", stage: "" });
    expect(e).toEqual({ type: "page", at: 10, state: "hidden" });
  });

  it("caps strings, arrays and depth, drops undefined and turns non-finite numbers into null", () => {
    expect(clean("x".repeat(500))).toHaveLength(LIMITS.stringChars);
    expect(clean(Array.from({ length: 100 }, (_, i) => i))).toHaveLength(LIMITS.arrayItems);
    expect(clean({ a: 1, b: undefined, c: Number.NaN, d: () => 1 })).toEqual({ a: 1, c: null });
    expect(clean({ a: { b: { c: { d: 1 } } } })).toEqual({ a: { b: { c: null } } });
  });

  it("replaces an event that is still too large with a truncated marker", () => {
    const species = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [
        `species-with-a-long-name-${i}`,
        {
          visMs: 123_456.78,
          redMs: 123_456.78,
          redBodyMs: 123_456.78,
          first: 99.99,
          held: 3,
        },
      ]),
    );
    const e = buildEvent("exposure", { band: 1, species }, ctx);
    expect(e).toEqual({ type: "exposure", at: 1500, run: "run000001", truncated: true });
  });
});

function isBatch(v: unknown): v is Batch {
  return typeof v === "object" && v !== null && "seq" in v && "events" in v;
}

function parseBatch(text: string): Batch {
  const v: unknown = JSON.parse(text);
  if (!isBatch(v)) {
    throw new Error("not a batch");
  }
  return v;
}

interface ProbeAnswer {
  ok?: boolean;
  service?: string;
  v?: number;
}

class FakeServer implements Transport {
  up = true;
  /** While set, the probe gets this instead of an answer: a status, or "offline" for a failed request. */
  outage: number | "offline" | null = null;
  answer: ProbeAnswer = { service: PLAYTEST_SERVICE, v: SCHEMA_VERSION };
  status = 200;
  clock = 0;
  readonly posts: Array<Batch> = [];
  readonly beacons: Array<Batch> = [];

  get(): Promise<Reply> {
    if (this.outage === "offline") {
      return Promise.reject(new Error("offline"));
    }
    if (this.outage !== null) {
      return Promise.resolve({ ok: false, status: this.outage, text: "<html>bad gateway</html>" });
    }
    return this.up
      ? Promise.resolve({
          ok: true,
          status: 200,
          text: JSON.stringify(this.answer),
        })
      : Promise.resolve({ ok: false, status: 404, text: "<!doctype html>" });
  }

  post(_url: string, body: string): Promise<Reply> {
    const batch = parseBatch(body);
    if (this.status !== 200) {
      return Promise.resolve({ ok: false, status: this.status, text: "" });
    }
    this.posts.push(batch);
    return Promise.resolve({ ok: true, status: 200, text: "{}" });
  }

  beacon(_url: string, body: string): boolean {
    this.beacons.push(parseBatch(body));
    return true;
  }

  defer(work: () => void): void {
    setTimeout(work, 0);
  }

  now(): number {
    return this.clock;
  }
}

function ev(i: number): TelemetryEvent {
  return buildEvent("page", { state: `s${i}` }, { t: 0, at: i, run: "", stage: "" });
}

const base = { sid: "session01", build: "abc1234" };

function ready() {
  return { iid: "install01", who: "RJ" };
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

describe("telemetry client", () => {
  it("turns itself off and drops everything when there is no playtest server", async () => {
    const io = new FakeServer();
    io.up = false;
    const c = new PlaytestClient("/api/playtest", base, io);
    c.record(ev(1));
    let asked = false;
    expect(
      await c.probe(() => {
        asked = true;
        return ready();
      }),
    ).toBe(false);
    expect(asked).toBe(false);
    c.record(ev(2));
    await c.flush();
    c.beacon();
    expect(c.state).toBe("off");
    expect(c.pending).toBe(0);
    expect(io.posts).toHaveLength(0);
    expect(io.beacons).toHaveLength(0);
  });

  it("takes only the playtest server's own answer at this schema version as permission", async () => {
    for (const answer of [
      { ok: true },
      { ok: true, v: SCHEMA_VERSION },
      { service: PLAYTEST_SERVICE, v: SCHEMA_VERSION + 1 },
      { service: "something-else", v: SCHEMA_VERSION },
    ]) {
      const io = new FakeServer();
      io.answer = answer;
      const c = new PlaytestClient("/api/playtest", base, io);
      c.record(ev(1));
      expect(await c.probe(ready)).toBe(false);
      expect(c.state).toBe("off");
      expect(io.posts).toHaveLength(0);
    }
  });

  it("flushes a full queue outside the frame that filled it", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    for (let i = 0; i < FLUSH_AT; i++) {
      c.record(ev(i));
    }
    expect(io.posts).toHaveLength(0);
    await settle();
    await settle();
    expect(io.posts.map((b) => b.events.length)).toEqual([FLUSH_AT]);
  });

  it("holds events until the probe answers, then sends them in sequenced batches", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    for (let i = 0; i < FLUSH_AT + 5; i++) {
      c.record(ev(i));
    }
    expect(io.posts).toHaveLength(0);
    await c.probe(ready);
    expect(io.posts.map((b) => b.events.length)).toEqual([FLUSH_AT + 5]);
    const b = io.posts[0];
    expect(b).toMatchObject({
      v: SCHEMA_VERSION,
      sid: "session01",
      iid: "install01",
      build: "abc1234",
      who: "RJ",
      seq: 0,
    });
    for (let i = 0; i < LIMITS.batchEvents * 2; i++) {
      c.record(ev(i));
    }
    await settle();
    await settle();
    await c.flush();
    const later = io.posts.slice(1);
    expect(later.map((x) => x.seq)).toEqual(later.map((_, i) => i + 1));
    expect(later.every((x) => x.events.length <= LIMITS.batchEvents)).toBe(true);
    expect(later.reduce((n, x) => n + x.events.length, 0)).toBe(LIMITS.batchEvents * 2);
    expect(c.pending).toBe(0);
  });

  it("retries a failed batch with the same sequence number after a backoff, and drops a rejected one", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    io.status = 503;
    c.record(ev(1));
    await c.flush();
    expect(c.pending).toBe(1);
    io.status = 200;
    await c.flush();
    expect(io.posts).toHaveLength(0);
    io.clock = 5000;
    c.record(ev(2));
    await c.flush();
    expect(io.posts.map((b) => [b.seq, b.events.map((e) => e.state)])).toEqual([
      [0, ["s1"]],
      [1, ["s2"]],
    ]);
    io.status = 400;
    c.record(ev(3));
    await c.flush();
    expect(c.pending).toBe(0);
  });

  it("keeps probing with a backoff while the server is briefly down, holding its events", async () => {
    for (const outage of ["offline", 502, 503, 429] as const) {
      const io = new FakeServer();
      io.outage = outage;
      const c = new PlaytestClient("/api/playtest", base, io);
      c.record(ev(1));
      expect(await c.probe(ready)).toBe(false);
      expect(c.state).toBe("probing");
      c.record(ev(2));
      io.outage = null;
      await c.flush();
      expect(io.posts).toHaveLength(0);
      io.clock = 2000;
      await c.flush();
      expect(c.state).toBe("on");
      expect(io.posts.map((b) => [b.seq, b.iid, b.events.map((e) => e.state)])).toEqual([
        [0, "install01", ["s1", "s2"]],
      ]);
    }
  });

  it("retries a batch the server or a proxy refused for now, and drops only what it can never take", async () => {
    for (const status of [403, 404, 502, 507]) {
      const io = new FakeServer();
      const c = new PlaytestClient("/api/playtest", base, io);
      await c.probe(ready);
      io.status = status;
      c.record(ev(1));
      await c.flush();
      expect(c.pending).toBe(1);
      io.status = 200;
      io.clock = 2000;
      await c.flush();
      expect(io.posts.map((b) => b.seq)).toEqual([0]);
    }
    for (const status of [400, 409, 413]) {
      const io = new FakeServer();
      const c = new PlaytestClient("/api/playtest", base, io);
      await c.probe(ready);
      io.status = status;
      c.record(ev(1));
      await c.flush();
      expect(c.pending).toBe(0);
    }
  });

  it("answers the probe without waiting for a stalled first event post, which still lands once", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    c.record(ev(1));
    const post = io.post.bind(io);
    let release: (() => void) | undefined;
    const stalled = new Promise<void>((resolve) => {
      release = resolve;
    });
    io.post = async (url, body) => {
      await stalled;
      return post(url, body);
    };
    const on = await c.probe(ready);
    expect(on).toBe(true);
    expect(io.posts).toHaveLength(0);
    c.record(ev(2));
    await c.flush();
    release?.();
    await settle();
    await c.flush();
    await settle();
    expect(io.posts.flatMap((b) => b.events.map((e) => e.state))).toEqual(["s1", "s2"]);
    expect(c.pending).toBe(0);
  });

  it("sends a keepalive copy only beside an accepted beacon, and keeps a refused beacon's batch for the retrying sender", async () => {
    const io = new FakeServer();
    const copies: Array<Batch> = [];
    let accept = false;
    const sent: Array<Batch> = [];
    io.beacon = withKeepaliveCopy(
      (_url, body) => {
        if (accept) {
          sent.push(parseBatch(body));
        }
        return accept;
      },
      (_url, body) => {
        copies.push(parseBatch(body));
      },
    );
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    io.status = 503;
    c.record(ev(1));
    c.beacon();
    await settle();
    expect(copies).toHaveLength(0);
    expect(c.pending).toBe(1);
    io.status = 200;
    io.clock = 2000;
    await c.flush();
    expect(io.posts.map((b) => [b.seq, b.events.map((e) => e.state)])).toEqual([[0, ["s1"]]]);
    expect(c.pending).toBe(0);
    accept = true;
    c.record(ev(2));
    c.beacon();
    expect(sent.map((b) => b.seq)).toEqual([1]);
    expect(copies.map((b) => b.seq)).toEqual([1]);
    expect(c.pending).toBe(0);
  });

  it("keeps a beaconed batch whose fallback post fails, and sends it on the next flush", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    io.beacon = () => false;
    io.status = 503;
    c.record(ev(1));
    c.beacon();
    await settle();
    expect(c.pending).toBe(1);
    io.status = 200;
    io.clock = 2000;
    await c.flush();
    expect(io.posts.map((b) => [b.seq, b.events.map((e) => e.state)])).toEqual([[0, ["s1"]]]);
    expect(c.pending).toBe(0);
  });

  it("sends a refused beacon's batches through the one serialized sender, once per retry step, until they land once", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    let step: Array<number> = [];
    const tries = [step];
    const post = io.post.bind(io);
    io.post = (url, body) => {
      step.push(parseBatch(body).seq);
      return post(url, body);
    };
    const offered: Array<number> = [];
    io.beacon = (_url, body) => {
      offered.push(parseBatch(body).seq);
      return false;
    };
    io.status = 503;
    for (let i = 0; i < 9; i++) {
      c.record(ev(i));
      c.beacon();
      await settle();
    }
    c.record(ev(9));
    c.beacon();
    c.beacon();
    await settle();
    expect(tries).toEqual([[0]]);
    expect(offered).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(c.pending).toBe(10);
    step = [];
    tries.push(step);
    io.clock = 2000;
    c.beacon();
    await settle();
    expect(tries[1]).toEqual([0]);
    expect(offered.slice(10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    step = [];
    tries.push(step);
    io.status = 200;
    io.clock = 6000;
    await c.flush();
    expect(tries[2]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(io.posts.map((b) => b.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(io.posts.flatMap((b) => b.events.map((e) => e.state))).toEqual(
      Array.from({ length: 10 }, (_, i) => `s${i}`),
    );
    expect(c.pending).toBe(0);
  });

  it("keeps at most MAX_QUEUE events pending while batches are held, dropping the oldest", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    io.beacon = () => false;
    io.status = 503;
    for (let i = 0; i < MAX_QUEUE + 300; i++) {
      c.record(ev(i));
      if (i % 100 === 99) {
        c.beacon();
        await settle();
      }
    }
    expect(c.pending).toBe(MAX_QUEUE);
    io.status = 200;
    io.clock = 120_000;
    await c.flush();
    const states = io.posts.flatMap((b) => b.events.map((e) => e.state));
    expect(states).toHaveLength(MAX_QUEUE);
    expect(states.at(-1)).toBe(`s${MAX_QUEUE + 299}`);
    expect(new Set(states).size).toBe(states.length);
  });

  it("sends what is left with sendBeacon when the page goes away", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", base, io);
    await c.probe(ready);
    c.record(ev(1));
    c.record(ev(2));
    c.beacon();
    expect(io.beacons.map((b) => b.events.length)).toEqual([2]);
    expect(c.pending).toBe(0);
  });
});

function played(runs: number, dna = 40): SaveData {
  const save = defaultSave();
  save.stats.runs = runs;
  save.meta.dna = dna;
  return save;
}

interface Posted {
  v: number;
  iid: string;
  who: string;
  seq: number;
  save: string;
  base?: number;
}

class SaveServer implements SaveTransport {
  readonly gets: Array<string> = [];
  readonly posts: Array<Posted> = [];
  stored: string | null = null;
  rev = 0;
  fail = false;
  hold: Array<() => void> | null = null;
  onGet: () => void = () => {};

  get(url: string): Promise<Reply> {
    this.gets.push(url);
    this.onGet();
    return Promise.resolve(
      this.stored === null
        ? { ok: false, status: 404, text: '{"ok":false,"error":"no save","rev":0}' }
        : {
            ok: true,
            status: 200,
            text: JSON.stringify({ ok: true, save: this.stored, rev: this.rev }),
          },
    );
  }

  post(_url: string, body: string): Promise<Reply> {
    if (this.fail) {
      return Promise.reject(new Error("offline"));
    }
    const sent: Posted = JSON.parse(body);
    const land = (): Reply => {
      this.posts.push(sent);
      this.stored = sent.save;
      this.rev++;
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({ ok: true, stored: true, rev: this.rev }),
      };
    };
    if (this.hold) {
      return new Promise((resolve) => {
        this.hold?.push(() => {
          resolve(land());
        });
      });
    }
    return Promise.resolve(land());
  }
}

/** A device's save key: null when absent, undefined when unreadable; `full` refuses writes. */
class Disk implements SaveDisk {
  text: string | null | undefined;
  full = false;
  writes = 0;

  constructor(text: string | null) {
    this.text = text;
  }

  read(): string | null | undefined {
    return this.text;
  }

  write(text: string): boolean {
    if (this.full || this.text === undefined) {
      return false;
    }
    this.writes++;
    this.text = text;
    return true;
  }
}

/** What the playtest server keeps for one install: the post with the highest sequence. */
function newest(posts: ReadonlyArray<Posted>): Posted | undefined {
  return posts.reduce<Posted | undefined>((a, b) => (a && a.seq >= b.seq ? a : b), undefined);
}

function idle(): boolean {
  return false;
}

function unreadable(): Disk {
  const disk = new Disk(null);
  disk.text = undefined;
  return disk;
}

describe("telemetry saves", () => {
  const url = "https://play.example/api/playtest/save";

  it("restore the alias's stored save onto a device with no save, written and read back first", async () => {
    const io = new SaveServer();
    io.stored = serializeSave(played(9, 120));
    const disk = new Disk(null);
    const sync = new SaveSync(url, io, { iid: "installnew1", who: "R J" });
    const back = await sync.restore(disk, idle);
    expect(back?.stats.runs).toBe(9);
    expect(back?.meta.dna).toBe(120);
    expect(io.gets).toEqual([`${url}?who=R%20J`]);
    expect(parseSave(disk.text).stats.runs).toBe(9);
    expect(await sync.restore(disk, idle)).toBeNull();
    expect(io.gets).toHaveLength(2);
    expect(disk.writes).toBe(1);
  });

  it("never restore over a confirmed save that is up to date, even one storage can read but not write", async () => {
    const io = new SaveServer();
    io.stored = serializeSave(played(9));
    io.rev = 4;
    const full = new Disk(serializeSave(played(9)));
    full.full = true;
    const ledger = memoryLedger({ who: "RJ", rev: 4, text: serializeSave(played(9)) });
    const sync = new SaveSync(url, io, { iid: "installnew1", who: "RJ" }, { ledger });
    expect(await sync.restore(full, idle)).toBeNull();
    const reset = new Disk(serializeSave(defaultSave()));
    expect(await sync.restore(reset, idle)).toBeNull();
    expect(parseSave(reset.text).stats.runs).toBe(0);
    expect(await sync.restore(unreadable(), idle)).toBeNull();
    expect(io.gets).toHaveLength(2);
    expect(io.posts).toHaveLength(0);
  });

  it("leave the disk alone when another tab saves or a run starts while the stored save is on its way", async () => {
    const io = new SaveServer();
    io.stored = serializeSave(played(9));
    const disk = new Disk(null);
    io.onGet = () => {
      disk.text = serializeSave(played(27));
    };
    const sync = new SaveSync(url, io, { iid: "installnew1", who: "RJ" });
    expect(await sync.restore(disk, idle)).toBeNull();
    expect(parseSave(disk.text).stats.runs).toBe(27);
    expect(disk.writes).toBe(0);
    let running = false;
    io.onGet = () => {
      running = true;
    };
    const clean = new Disk(null);
    expect(await sync.restore(clean, () => running)).toBeNull();
    expect(clean.text).toBeNull();
  });

  it("restore nothing when the disk refuses the write, without an alias, or from an empty or missing save", async () => {
    const io = new SaveServer();
    io.stored = serializeSave(played(4));
    const full = new Disk(null);
    full.full = true;
    expect(await new SaveSync(url, io, { iid: "installnew1", who: "RJ" }).restore(full, idle)).toBe(
      null,
    );
    expect(full.text).toBeNull();
    expect(
      await new SaveSync(url, io, { iid: "installnew1", who: "" }).restore(new Disk(null), idle),
    ).toBeNull();
    expect(io.gets).toHaveLength(1);
    io.stored = null;
    expect(
      await new SaveSync(url, io, { iid: "installnew1", who: "RJ" }).restore(new Disk(null), idle),
    ).toBeNull();
    io.stored = serializeSave(defaultSave());
    const empty = new Disk(null);
    expect(
      await new SaveSync(url, io, { iid: "installnew1", who: "RJ" }).restore(empty, idle),
    ).toBe(null);
    expect(empty.text).toBeNull();
  });

  it("post nothing by any path while the alias is unreconciled", async () => {
    const io = new SaveServer();
    io.stored = serializeSave(played(7));
    io.rev = 3;
    io.get = () => Promise.reject(new Error("offline"));
    const ledgers = [memoryLedger(), memoryLedger({ who: "SomeoneElse", rev: 3, text: null })];
    for (const ledger of ledgers) {
      const replaced: Array<string> = [];
      const sync = new SaveSync(
        url,
        io,
        { iid: "blankD0001", who: "RJ" },
        {
          ledger,
          replace: (text) => {
            replaced.push(text);
            return true;
          },
        },
      );
      const one = played(1);
      const imported = { ...played(9), imported: true };
      for (const disk of [
        new Disk(null),
        new Disk(serializeSave(one)),
        new Disk(serializeSave(imported)),
        new Disk(serializeSave(defaultSave())),
        unreadable(),
      ]) {
        expect(await sync.restore(disk, idle)).toBeNull();
      }
      for (const save of [one, played(2), imported, defaultSave(), played(1, 999)]) {
        expect(await sync.push(save)).toBe(false);
      }
      expect(await Promise.all([sync.push(played(3)), sync.push(played(4))])).toEqual([
        false,
        false,
      ]);
      expect(replaced).toEqual([]);
    }
    expect(io.posts).toEqual([]);
    expect(parseSave(io.stored).stats.runs).toBe(7);
  });

  it("post a played save under the alias and install once per change, and retry after a failure", async () => {
    const io = new SaveServer();
    const ledger = memoryLedger({ who: "RJ", rev: 0, text: null });
    const sync = new SaveSync(
      url,
      io,
      { iid: "installold1", who: "RJ" },
      { clock: () => 0, ledger },
    );
    expect(await sync.push(played(3))).toBe(false);
    expect(io.posts).toHaveLength(0);
    expect(await sync.restore(new Disk(null), idle)).toBeNull();
    expect(await sync.push(defaultSave())).toBe(false);
    const save = played(3);
    expect(await sync.push(save)).toBe(true);
    expect(io.posts[0]).toMatchObject({
      v: SCHEMA_VERSION,
      iid: "installold1",
      who: "RJ",
      seq: 1,
      base: 0,
    });
    expect(parseSave(io.posts[0].save)).toEqual(parseSave(serializeSave(save)));
    expect(await sync.push(save)).toBe(false);
    save.stats.runs = 4;
    io.fail = true;
    expect(await sync.push(save)).toBe(false);
    io.fail = false;
    expect(await sync.push(save)).toBe(true);
    expect(io.posts.map((p) => p.seq)).toEqual([1, 3]);
    expect(io.posts.map((p) => p.base)).toEqual([0, 1]);
    expect(
      await new SaveSync(url, io, { iid: "installold1", who: "" }, { ledger }).push(played(5)),
    ).toBe(false);
    expect(await new SaveSync(url, io, { iid: "installold1", who: "RJ" }).push(played(5))).toBe(
      false,
    );
    expect(io.posts).toHaveLength(2);
  });

  it("post one save at a time, numbered so a delayed older one cannot replace a newer save", async () => {
    const io = new SaveServer();
    io.hold = [];
    let now = 1000;
    const ledger = memoryLedger({ who: "RJ", rev: 0, text: null });
    const sync = new SaveSync(
      url,
      io,
      { iid: "installold1", who: "RJ" },
      { clock: () => now, ledger },
    );
    await sync.restore(new Disk(null), idle);
    const seven = sync.push(played(7));
    now = 999;
    const eight = sync.push(played(8));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(io.hold).toHaveLength(1);
    io.hold[0]();
    await seven;
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(io.hold).toHaveLength(2);
    io.hold[1]();
    expect(await eight).toBe(true);
    io.hold = null;
    expect(await sync.push(played(8))).toBe(false);
    expect(io.posts.map((p) => parseSave(p.save).stats.runs)).toEqual([7, 8]);
    expect(io.posts.map((p) => p.base)).toEqual([0, 1]);
    expect(parseSave(newest(io.posts)?.save).stats.runs).toBe(8);
    const later = new SaveSync(
      url,
      io,
      { iid: "installold1", who: "RJ" },
      { clock: () => 2000, ledger },
    );
    expect(await later.restore(new Disk(serializeSave(played(8))), idle)).toBeNull();
    expect(await later.push(played(9))).toBe(true);
    expect(io.posts.at(-1)?.seq).toBe(2000);
  });
});

/** Runs `f` with the Dish's original jittery prey, staging and feed pace, for flights picked on that Dish. */
function jitteryPrey<T>(f: () => T): T {
  const dish = stageById("dish");
  const pace = dish.feedPace!;
  const gains = pace.gains;
  const scale = dish.feedGrowthScale;
  CALM.on = false;
  const unstage = pinUnstagedDish();
  pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
  dish.feedGrowthScale = 1.28;
  try {
    return f();
  } finally {
    CALM.on = true;
    unstage();
    pace.gains = gains;
    dish.feedGrowthScale = scale;
  }
}

describe("telemetry tracker", () => {
  const flight = jitteryPrey(() => fly(6, 135, { track: true }));
  const rows = flight.rows;

  it("leaves the sim's event stream exactly as it was", () => {
    const plain = jitteryPrey(() => fly(6, 135, { track: false }));
    expect(plain.stream).toEqual(flight.stream);
  });

  it("opens with stageStart and closes with one stageEnd", () => {
    expect(rows[0]?.type).toBe("stageStart");
    expect(rows[0]).toMatchObject({ index: 1, r: 10, edges: [15, 22.5, 32.5, 47.5] });
    expect(of(rows, "stageEnd")).toHaveLength(1);
    expect(rows.at(-1)?.type === "stageEnd" || rows.at(-2)?.type === "stageEnd").toBe(true);
  });

  it("closes each feed band once, in order, with radius in and out", () => {
    const bands = of(rows, "bandEnd");
    const edges = [15, 22.5, 32.5, 47.5];
    expect(bands.length).toBeGreaterThanOrEqual(3);
    expect(bands.map((b) => b.band)).toEqual(bands.map((_, i) => i));
    for (const [i, b] of bands.entries()) {
      expect(Number(b.rOut)).toBeGreaterThanOrEqual(Number(b.rIn));
      if (i > 0) {
        expect(b.t0).toBeCloseTo(Number(bands[i - 1]?.t), 6);
      }
      if (b.end === "grew") {
        expect(Number(b.rOut)).toBeGreaterThanOrEqual(edges[i] ?? 0);
      }
    }
    expect(of(rows, "exposure").length).toBeGreaterThan(0);
  });

  it("charges the meal that crosses an edge to the band it closes", () => {
    const later = of(rows, "bandEnd").slice(1);
    expect(later.length).toBeGreaterThanOrEqual(2);
    for (const b of later) {
      expect(b.firstMeal === null || Number(b.firstMeal) > 0).toBe(true);
    }
  });

  it("reports hits in the band they were counted in", () => {
    for (const b of of(rows, "bandEnd")) {
      const inBand = of(rows, "hit").filter((h) => h.phase === "feed" && h.band === b.band);
      expect(inBand).toHaveLength(Number(b.hits));
    }
  });

  it("produces only events the server's schema accepts", () => {
    const problems = rows
      .map((r) => [r.type, eventProblem(r)])
      .filter(([, problem]) => problem !== null);
    expect(problems).toEqual([]);
  });

  it("closes an abandoned stage with a final procs row just before its stageEnd", () => {
    const types = rows.map((r) => r.type);
    const end = types.lastIndexOf("stageEnd");
    expect(rows[end]?.result).toBe("quit");
    expect(types[end - 1]).toBe("procs");
    expect(rows[end - 1]?.final).toBe(true);
    expect(rows[end - 1]?.feedMeals).toBeDefined();
  });

  it("records every hit and DASH the sim reports", () => {
    const hits = flight.events.filter((e) => e.type === "hit");
    const lunges = flight.events.filter((e) => e.type === "lunge");
    expect(of(rows, "hit")).toHaveLength(hits.length);
    expect(of(rows, "dash")).toHaveLength(lunges.length);
    const end = of(rows, "stageEnd")[0];
    expect(end?.hits).toBe(hits.length);
    expect(end?.dashes).toBe(lunges.length);
    const attacks = of(rows, "attack");
    for (const h of of(rows, "hit")) {
      expect(typeof h.src).toBe("string");
      if (h.atkId === null) {
        expect([null, "contact"]).toContain(h.atk);
        expect(h.tellS).toBeNull();
      } else {
        expect(attacks.find((a) => a.id === h.atkId)).toMatchObject({ kind: h.atk, out: "hit" });
      }
      if (h.src === "needle") {
        expect([null, "fan"]).toContain(h.atk);
      } else if (["pollen", "antibody"].includes(String(h.src))) {
        expect(h.atk).toBeNull();
      }
    }
  });

  it("samples every few seconds of active play", () => {
    const samples = of(rows, "sample");
    const end = of(rows, "stageEnd")[0];
    const active = Number(end?.feedS) + Number(end?.bossS);
    expect(samples.length).toBeGreaterThanOrEqual(Math.floor(active / SAMPLE_EVERY) - 1);
    for (const s of samples) {
      expect(Number(s.dc)).toBeGreaterThanOrEqual(0);
      expect(Number(s.dc)).toBeLessThanOrEqual(1);
    }
  });

  it("records each attack once with an outcome", () => {
    const attacks = of(rows, "attack");
    expect(attacks.length).toBeGreaterThan(0);
    const ids = attacks.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of attacks) {
      expect(["hit", "nohit", "cancel", "gone", "restart", "end"]).toContain(a.out);
    }
  });

  it("counts nothing under a thumb zone as readable", () => {
    const covered = fly(11, 40, { track: true, zones: [{ x: 0.5, y: 0.5, r: 3 }] });
    const exposure = of(covered.rows, "exposure");
    for (const e of exposure) {
      const species = Object.values(Object(e.species));
      expect(species.every((x) => Object(x).visMs === 0)).toBe(true);
    }
    for (const a of of(covered.rows, "attack")) {
      expect(a.readMs).toBe(0);
    }
  });
});

describe("telemetry dash source", () => {
  it("tags each dash with the input that fired it, and leaves it off when unknown", () => {
    const sim = new Sim({ seed: 3, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const lunge = (from?: string) => {
      sim.step(dt, { moveX: 1, moveY: 0, lunge: true });
      tracker.frame(sim, sim.drainEvents(), dt, "touch", [], from);
      for (let i = 0; i < 240; i++) {
        sim.step(dt, { moveX: 1, moveY: 0, lunge: false });
        tracker.frame(sim, sim.drainEvents(), dt, "touch", []);
      }
    };
    lunge("retap");
    lunge("pad");
    lunge();
    const dashes = of(rows, "dash");
    expect(dashes.map((d) => d.from)).toEqual(["retap", "pad", undefined]);
    for (const d of dashes) {
      expect(eventProblem(d)).toBeNull();
    }
  });
});

describe("telemetry boss fight", () => {
  it("records where the Colony plants, roots and loses a satellite, and how far the player was", () => {
    const sim = new Sim({ seed: 3, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const frame = (events: Array<SimEvent>) => tracker.frame(sim, events, dt, "touch");
    sim.phase = "boss";
    frame([{ type: "bossSpawn", id: 900, x: 0, y: 0 }]);
    const { x, y, r } = sim.player;
    frame([{ type: "colonyPlant", id: 900, x: x + 300, y: y + 400, r: 130 }]);
    frame([{ type: "colonyRoot", id: 901, x: x + 600, y, r: 130, dug: false }]);
    frame([
      {
        type: "eat",
        id: 901,
        species: "satellite",
        x: x + 50,
        y,
        r: 130,
        score: 1,
        gain: 1,
        pounce: false,
        frenzy: 0,
        byClone: false,
        boss: false,
      },
    ]);
    const got = of(rows, "bossSatellite");
    expect(got.map((s) => [s.what, Math.round(Number(s.dist)), s.r, s.pr])).toEqual([
      ["plant", 500, 130, r],
      ["root", 600, 130, r],
      ["eat", 50, 130, r],
    ]);
    for (const row of got) {
      expect(eventProblem(row)).toBeNull();
    }
  });

  it("tells apart a Colony bud eaten as it crawled, bitten after it stopped, and dug in", () => {
    const sim = new Sim({ seed: 3, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const frame = (events: Array<SimEvent>) => tracker.frame(sim, events, dt, "touch");
    sim.phase = "boss";
    frame([{ type: "bossSpawn", id: 900, x: 0, y: 0 }]);
    const { x, y } = sim.player;
    const at = { x: x + 100, y, r: 130 };
    const eat = (id: number): SimEvent => ({
      type: "eat",
      id,
      species: "satbud",
      ...at,
      score: 1,
      gain: 1,
      pounce: false,
      frenzy: 0,
      byClone: false,
      boss: false,
    });
    frame([eat(901)]);
    frame([{ type: "colonyDig", id: 902, ...at }]);
    frame([eat(902)]);
    frame([{ type: "colonyDig", id: 903, ...at }]);
    frame([{ type: "colonyRoot", id: 904, ...at, dug: true }]);
    const got = of(rows, "bossSatellite");
    expect(got.map((s) => s.what)).toEqual(["eatBud", "stop", "bite", "stop", "dug"]);
    for (const row of got) {
      expect(eventProblem(row)).toBeNull();
    }
  });

  it("follows a Colony fight through seeds, the flip and the devour", () => {
    const sim = new Sim({ seed: 3, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const frame = (events: Array<SimEvent>) => tracker.frame(sim, events, dt, "touch");
    sim.phase = "boss";
    frame([{ type: "bossSpawn", id: 900, x: 0, y: 0 }]);
    const seeds = [0, 1, 2].map((i) => {
      const n = sim.debugSpawn("nodule", 100 + i * 20, 0, 4);
      n.parentId = 900;
      return n;
    });
    frame([{ type: "bossSeeds", id: 900, count: 3, x: 0, y: 0 }]);
    const [a, b, c] = seeds;
    frame([
      {
        type: "eat",
        id: a.id,
        species: "nodule",
        x: a.x,
        y: 0,
        r: 4,
        score: 1,
        gain: 1,
        pounce: false,
        frenzy: 0,
        byClone: false,
        boss: false,
      },
      {
        type: "eat",
        id: b.id,
        species: "nodule",
        x: b.x,
        y: 0,
        r: 4,
        score: 1,
        gain: 1,
        pounce: false,
        frenzy: 0,
        byClone: false,
        boss: false,
      },
    ]);
    frame([{ type: "bossReabsorb", id: c.id, x: c.x, y: 0 }]);
    frame([{ type: "bossEdible", id: 900, edible: true }]);
    frame([{ type: "bossDevour", id: 900, x: 0, y: 0, r: 30 }]);
    expect(of(rows, "bossStart")[0]).toMatchObject({ boss: "colony", r: 10, mass: 100 });
    expect(of(rows, "bossSet")).toEqual([
      expect.objectContaining({ set: 1, size: 3, caught: 2, expired: 1, left: 0, phase: "fight" }),
    ]);
    expect(of(rows, "bossPhase").map((p) => p.name)).toEqual(["flip"]);
    expect(of(rows, "bossEnd")[0]).toMatchObject({
      boss: "colony",
      result: "devoured",
      offered: 3,
      caught: 2,
      missed: 1,
    });
    expect(of(rows, "stageEnd")[0]).toMatchObject({ result: "clear" });
  });

  it("records a Macrophage trail set: its cast, shoulder, proof, catch times, clearances and price", () => {
    const sim = new Sim({ seed: 5, stageId: "vein" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    sim.phase = "boss";
    const boss = sim.debugSpawn("macrophage", 0, 0, 200);
    const p = sim.player;
    p.x = 0;
    p.y = 600;
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "bossSpawn", id: boss.id, x: 0, y: 0 }]);
    const [a, b] = [0, 1].map((i) => {
      const n = sim.debugSpawn("lysosome", 400, i * 150, 14);
      n.parentId = boss.id;
      return n;
    });
    frame([{ type: "bossRush", id: boss.id, cast: 4, out: "whiff", bank: "full" }]);
    frame([
      {
        type: "bossOverextend",
        id: boss.id,
        x: 0,
        y: 0,
        exposed: 2,
        cast: 4,
        side: 1,
        proved: 2,
        ids: [a.id, b.id],
      },
    ]);
    for (let i = 0; i < 29; i++) {
      frame([]);
    }
    frame([
      {
        type: "eat",
        id: a.id,
        species: "lysosome",
        x: a.x,
        y: a.y,
        r: 14,
        score: 1,
        gain: 48,
        pounce: false,
        frenzy: 0,
        byClone: false,
        boss: false,
      },
      { type: "bossShrink", id: boss.id, r: 196.8, x: 0, y: 0, lost: 1280 },
    ]);
    frame([hitBy(sim, boss.id, "macrophage")]);
    frame([{ type: "bossRetract", id: boss.id, ids: [b.id] }]);
    tracker.end(sim, "quit");
    const set = of(rows, "bossSet")[0];
    expect(set).toMatchObject({
      size: 2,
      caught: 1,
      expired: 1,
      cast: 4,
      side: 1,
      proved: 2,
      hits: 1,
      bossLoss: 1280,
      gain: 48,
    });
    const catchT = Array.isArray(set?.catchT) ? set.catchT.map(Number) : [];
    expect(catchT).toHaveLength(1);
    expect(catchT[0]).toBeCloseTo(30 * dt, 5);
    expect(Number(set?.partGap)).toBeCloseTo(200 / p.r, 5);
    expect(Number(set?.swimGap)).toBeCloseTo((600 - 200 - p.r) / p.r, 5);
    expect(of(rows, "hit")[0]).toMatchObject({ atk: "body", by: boss.id, cast: 4 });
    expect(set).toMatchObject({ by: boss.id });
    expect(of(rows, "bossEnd")[0]).toMatchObject({ rushes: { whiff: 1 } });
  });

  it("credits a hit only to the released attack of the creature that touched the player", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const vibrio = sim.debugSpawn("vibrio", 60, 0, 20);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "dishTell", id: vibrio.id, kind: "curl", x: 60, y: 0, side: 1 }]);
    frame([hitBy(sim, vibrio.id, "vibrio")]);
    frame([{ type: "dishFire", id: vibrio.id, kind: "curl", x: 60, y: 0 }]);
    const tellRead = Number(of(rows, "attack").length);
    for (let i = 0; i < 10; i++) {
      frame([]);
    }
    frame([hitBy(sim, vibrio.id, "vibrio")]);
    tracker.end(sim, "quit");
    const hits = of(rows, "hit");
    expect(hits[0]).toMatchObject({ src: "vibrio", atk: "contact", atkId: null, tellS: null });
    expect(hits[1]).toMatchObject({ src: "vibrio", atk: "curl", atkId: 1 });
    expect(Number(hits[1]?.tellS)).toBeCloseTo(2 * dt, 2);
    const attack = of(rows, "attack")[0];
    expect(tellRead).toBe(0);
    expect(attack).toMatchObject({ id: 1, actor: "vibrio", kind: "curl", out: "hit" });
    expect(Number(attack?.readMs)).toBeLessThanOrEqual(Math.round(2 * dt * 1000 * 100) / 100);
  });

  it("links her engulf hit to the cast it released from, with the tell and its read", () => {
    const sim = new Sim({ seed: 5, stageId: "vein" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const boss = sim.debugSpawn("macrophage", 0, 0, 200);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "enemyWindup", id: boss.id, x: 0, y: 0, kind: "lunge", cast: 7 }]);
    for (let i = 0; i < 71; i++) {
      frame([]);
    }
    frame([{ type: "bossSurge", id: boss.id, kind: "engulf", cast: 7 }]);
    frame([hitBy(sim, boss.id, "macrophage")]);
    frame([{ type: "bossRush", id: boss.id, cast: 7, out: "hit", bank: "" }]);
    tracker.end(sim, "quit");
    const hit = of(rows, "hit")[0];
    expect(hit).toMatchObject({ atk: "engulf", atkId: 1, by: boss.id, cast: 7 });
    expect(Number(hit?.tellS)).toBeCloseTo(72 * dt, 2);
    expect(hit?.readMs).not.toBeNull();
    expect(of(rows, "attack")[0]).toMatchObject({ id: 1, kind: "engulf", out: "hit", cast: 7 });
  });

  it("logs her body contact after a clean miss as body, not as the engulf", () => {
    const sim = new Sim({ seed: 5, stageId: "vein" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const boss = sim.debugSpawn("macrophage", 0, 0, 200);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "enemyWindup", id: boss.id, x: 0, y: 0, kind: "lunge", cast: 3 }]);
    for (let i = 0; i < 71; i++) {
      frame([]);
    }
    frame([{ type: "bossSurge", id: boss.id, kind: "engulf", cast: 3 }]);
    for (let i = 0; i < 37; i++) {
      frame([]);
    }
    frame([{ type: "bossRush", id: boss.id, cast: 3, out: "whiff", bank: "full" }]);
    for (let i = 0; i < 40; i++) {
      frame([]);
    }
    frame([{ ...hitBy(sim, boss.id, "macrophage"), cue: "visible", creditMs: 9000, needMs: 1140 }]);
    tracker.end(sim, "quit");
    expect(of(rows, "hit")[0]).toMatchObject({
      atk: "body",
      atkId: null,
      tellS: null,
      by: boss.id,
      cast: 3,
      cue: "visible",
      creditMs: 9000,
      need: 1140,
    });
    expect(of(rows, "attack")[0]).toMatchObject({ id: 1, kind: "engulf", out: "nohit", cast: 3 });
  });

  it("leaves projectile hits unlinked and calls an expired window no hit, not a dodge", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const vibrio = sim.debugSpawn("vibrio", 60, 0, 20);
    const needle = sim.debugSpawn("needle", 20, 0, 3);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "dishTell", id: vibrio.id, kind: "fan", x: 60, y: 0, side: 1 }]);
    frame([{ type: "dishFire", id: vibrio.id, kind: "fan", x: 60, y: 0 }]);
    frame([hitBy(sim, needle.id, "needle")]);
    for (let i = 0; i < 3 * 60; i++) {
      frame([]);
    }
    tracker.end(sim, "quit");
    expect(of(rows, "hit")[0]).toMatchObject({ src: "needle", atk: null, atkId: null });
    expect(of(rows, "attack")[0]).toMatchObject({ kind: "fan", out: "nohit" });
  });

  it("credits a hunter's contact to its chase while it chases and for two seconds after", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const amoeba = sim.debugSpawn("amoeba", 60, 0, 40);
    sim.player.vx = 30;
    sim.player.vy = 0;
    amoeba.vx = -50;
    amoeba.vy = 0;
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "alert", id: amoeba.id, x: 60, y: 0 }]);
    frame([{ type: "huntChase", id: amoeba.id }]);
    amoeba.mode = HUNT_CHASE;
    for (let i = 0; i < 3 * 60; i++) {
      frame([]);
    }
    frame([hitBy(sim, amoeba.id, "amoeba")]);
    amoeba.mode = 0;
    for (let i = 0; i < 66; i++) {
      frame([]);
    }
    frame([hitBy(sim, amoeba.id, "amoeba")]);
    for (let i = 0; i < 2 * 60; i++) {
      frame([]);
    }
    frame([hitBy(sim, amoeba.id, "amoeba")]);
    tracker.end(sim, "quit");
    const [during, after, late] = of(rows, "hit");
    expect(during).toMatchObject({
      atk: "chase",
      atkId: 1,
      by: amoeba.id,
      spdBy: 50,
      closeIn: 30,
      closeBy: 50,
    });
    expect(Number(during?.seenMs)).toBeGreaterThan(3000);
    expect(after).toMatchObject({ atk: "chase", atkId: 1 });
    expect(late).toMatchObject({ atk: "contact", atkId: null });
    expect(of(rows, "attack")).toMatchObject([
      { id: 1, actorId: amoeba.id, kind: "chase", out: "hit" },
    ]);
    expect([during, after, late].map((r) => eventProblem(r))).toEqual([null, null, null]);
  });

  it("records when a hunter stopped chasing and whether it still chased as it touched her", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const amoeba = sim.debugSpawn("amoeba", 60, 0, 40);
    amoeba.vx = -50;
    amoeba.vy = 0;
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "alert", id: amoeba.id, x: 60, y: 0 }]);
    frame([{ type: "huntChase", id: amoeba.id }]);
    amoeba.mode = HUNT_CHASE;
    for (let i = 0; i < 60; i++) {
      frame([]);
    }
    frame([hitBy(sim, amoeba.id, "amoeba")]);
    amoeba.mode = 0;
    frame([]);
    const stoppedAt = sim.time;
    for (let i = 0; i < 30; i++) {
      frame([]);
    }
    frame([hitBy(sim, amoeba.id, "amoeba")]);
    const other = sim.debugSpawn("amoeba", -60, 0, 40);
    frame([{ type: "alert", id: other.id, x: -60, y: 0 }]);
    frame([{ type: "huntChase", id: other.id }]);
    other.mode = HUNT_CHASE;
    frame([]);
    tracker.end(sim, "quit");
    const [chasing, stopped] = of(rows, "hit");
    expect(chasing).toMatchObject({ atk: "chase", atkId: 1, chasing: true });
    expect(stopped).toMatchObject({ atk: "chase", atkId: 1, chasing: false });
    const [first, second] = of(rows, "attack");
    expect(Number(first?.stop)).toBeCloseTo(stoppedAt, 2);
    expect(second).toMatchObject({ actorId: other.id, kind: "chase", stop: null });
    expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
  });

  it("reads the striker as it touched her, before a fatal hit freezes it or a spent shot is gone", () => {
    const sim = new Sim({ seed: 5, stageId: "dish", view: { x: -150, y: -100, w: 300, h: 200 } });
    sim.clearCreatures();
    sim.drainEvents();
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const gate = sim.stageThreats!.gate;
    const warned = (c: Creature): Creature => {
      gate.cue.start(c.id, sim.time - gate.hidden);
      gate.seen.add(c.id);
      return c;
    };
    const raw: Array<SimEvent> = [];
    const stepUntilHit = () => {
      for (let i = 0; i < 120 && !raw.some((e) => e.type === "hit"); i++) {
        sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
        const events = sim.drainEvents();
        raw.push(...events);
        tracker.frame(sim, events, dt, "touch");
      }
    };
    const vibrio = sim.debugSpawn("vibrio", 120, 80, 20);
    vibrio.stun = 999;
    const needle = warned(sim.debugSpawn("needle", 60, 0, 3));
    needle.heading = Math.PI;
    needle.vx = -200;
    needle.vy = 0;
    needle.timer2 = 200;
    needle.turn = 0;
    needle.lifetime = 2.4;
    needle.parentId = vibrio.id;
    const needleId = needle.id;
    stepUntilHit();
    expect(sim.creatureById(needleId)?.alive ?? false).toBe(false);
    expect(raw.find((e) => e.type === "hit")).toMatchObject({
      byId: needleId,
      byParent: vibrio.id,
    });
    const p = sim.player;
    p.vx = 0;
    p.vy = 0;
    p.invuln = 0;
    p.capsid = 1;
    raw.length = 0;
    const amoeba = warned(sim.debugSpawn("amoeba", p.x + 45, p.y, 30));
    amoeba.vx = -136;
    amoeba.vy = 0;
    amoeba.stun = 1;
    stepUntilHit();
    expect(sim.phase).toBe("dead");
    expect([amoeba.vx, amoeba.vy]).toEqual([0, 0]);
    const [spent, fatal] = of(rows, "hit");
    expect(spent).toMatchObject({
      src: "needle",
      by: needleId,
      spdBy: 200,
      closeBy: 200,
      closeIn: 0,
    });
    expect(Number(spent?.seenMs)).toBeGreaterThan(10 * dt * 1000);
    expect(fatal).toMatchObject({ src: "amoeba", by: amoeba.id, fatal: true, chasing: false });
    expect(fatal).not.toHaveProperty("pull");
    expect(Number(fatal?.spdBy)).toBeGreaterThan(50);
    expect(fatal?.closeBy).toBe(fatal?.spdBy);
    expect(Number(fatal?.seenMs)).toBeGreaterThan(0);
    expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
  });

  it("names the inhale that pulled her into another body, apart from the body that struck", () => {
    const quietDirector = vi.spyOn(Director.prototype, "update").mockImplementation(() => {});
    try {
      const sim = new Sim({ seed: 7, stageId: "dish" });
      sim.clearCreatures();
      sim.graceEnabled = false;
      sim.time = 45;
      sim.setPlayerRadius(30);
      sim.setTouchInput(true);
      const p = sim.player;
      Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, invuln: 0 });
      const rot = sim.debugSpawn("rotifer", 0, -104, 55);
      Object.assign(rot, { age: 10, vx: 0, vy: 0, heading: Math.PI / 2 });
      const amoeba = sim.debugSpawn("amoeba", -62, -74, 43);
      Object.assign(amoeba, { age: 10, vx: 0, vy: 0, stun: 10 });
      const view = { x: -240, y: -520, w: 480, h: (480 * 844) / 390 };
      const zones: Array<ViewZone> = [
        { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
        { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
      ];
      const { rows, tracker } = tracked(sim);
      tracker.begin(sim);
      const raw: Array<SimEvent> = [];
      for (let i = 0; i < 160 && !raw.some((e) => e.type === "hit"); i++) {
        sim.setView(view);
        sim.setControlZones(zones);
        sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
        for (const c of sim.creatures) {
          if (c !== rot && c !== amoeba) {
            c.alive = false;
          }
        }
        const events = sim.drainEvents();
        raw.push(...events);
        tracker.frame(sim, events, dt, "touch", zones);
      }
      tracker.end(sim, "quit");
      const hit = of(rows, "hit")[0];
      expect(hit).toMatchObject({
        src: "amoeba",
        by: amoeba.id,
        atk: "contact",
        atkId: null,
        pull: "inhale",
        pullBy: rot.id,
        pullAtkId: 1,
      });
      expect(Math.abs(Number(hit?.closeIn))).toBe(0);
      expect(Number(hit?.pullSpd)).toBeGreaterThan(100);
      expect(Number(hit?.pullClose)).toBeGreaterThan(50);
      const inhale = of(rows, "attack")[0];
      expect(inhale).toMatchObject({ id: 1, actorId: rot.id, kind: "inhale" });
      expect(inhale?.out).not.toBe("hit");
      expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
    } finally {
      quietDirector.mockRestore();
    }
  });

  it("keeps every striker's sight streak after critical mass, and reports none it did not track", () => {
    const sim = new Sim({ seed: 3, stageId: "dish", view: { x: -150, y: -100, w: 300, h: 200 } });
    sim.clearCreatures();
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    sim.phase = "critical";
    frame([{ type: "criticalMass" }]);
    const pollen = sim.debugSpawn("pollen", 40, 0, 4);
    for (let i = 0; i < 30; i++) {
      frame([]);
    }
    sim.phase = "boss";
    for (let i = 0; i < 10; i++) {
      frame([]);
    }
    frame([hitBy(sim, pollen.id, "pollen")]);
    const spent = sim.debugSpawn("pollen", -40, 0, 4);
    for (let i = 0; i < 16; i++) {
      frame([]);
    }
    const struck = hitBy(sim, spent.id, "pollen");
    spent.alive = false;
    frame([struck]);
    sim.phase = "evolution";
    frame([]);
    frame([]);
    frame([hitBy(sim, pollen.id, "pollen")]);
    tracker.end(sim, "quit");
    const [live, gone, untracked] = of(rows, "hit");
    expect(Number(live?.seenMs)).toBeCloseTo(41 * dt * 1000, 0);
    expect(Number(gone?.seenMs)).toBeCloseTo(16 * dt * 1000, 0);
    expect(untracked).toMatchObject({ by: pollen.id, seenMs: null });
    expect(of(rows, "exposure").some((r) => "pollen" in Object(r.species))).toBe(false);
    expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
  });

  it("starts each stage's frame clock afresh", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    for (let i = 0; i < 60; i++) {
      sim.time += 2 * dt;
      tracker.frame(sim, [], 2 * dt, "touch", [], "", { rawMs: 40, workMs: 30 });
    }
    tracker.end(sim, "quit");
    tracker.begin(sim);
    const start = sim.time;
    while (sim.time < start + SAMPLE_EVERY + dt) {
      sim.time += dt;
      tracker.frame(sim, [], dt, "touch", [], "", { rawMs: 16.7, workMs: 5 });
    }
    const samples = of(rows, "sample");
    expect(samples).toHaveLength(1);
    expect(samples[0]).toMatchObject({ late: 0, work: 5, workHi: 5 });
    expect(Number(samples[0]?.fps)).toBeCloseTo(60, 0);
    tracker.end(sim, "quit");
  });

  it("samples how many frames missed a vsync and how long the game's own frame work took", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    for (let i = 0; sim.time < SAMPLE_EVERY + dt; i++) {
      const late = i % 4 === 3;
      sim.time += late ? 2 * dt : dt;
      tracker.frame(sim, [], late ? 2 * dt : dt, "touch", [], "", {
        rawMs: late ? 33.4 : 16.7,
        workMs: late ? 21 : 5,
      });
    }
    tracker.frame(sim, [], dt, "touch");
    const [clocked, plain] = of(rows, "sample");
    expect(Number(clocked?.late)).toBeCloseTo(0.25, 1);
    expect(Number(clocked?.work)).toBeCloseTo(9, 0);
    expect(clocked?.workHi).toBe(21);
    expect(eventProblem(clocked)).toBeNull();
    expect(plain).toBeUndefined();
    tracker.end(sim, "quit");
  });

  it("samples the frame rate from raw frame intervals and the share of unfocused frames", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    for (let i = 0; sim.time < SAMPLE_EVERY + dt; i++) {
      sim.time += dt;
      tracker.frame(sim, [], dt, "mouse", [], "", {
        rawMs: 100,
        workMs: 4,
        focused: i % 4 !== 0,
      });
    }
    const [sample] = of(rows, "sample");
    expect(Number(sample?.fps)).toBeCloseTo(60, 0);
    expect(sample?.rawFps).toBe(10);
    expect(Number(sample?.unfocused)).toBeCloseTo(0.25, 1);
    expect(eventProblem(sample)).toBeNull();
    tracker.end(sim, "quit");
  });

  it("samples the camera scale, the bodies in view and the draw calls per frame", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const screen = { w: 1179, h: 2043, dpr: 3, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
    sim.setView({ x: -200, y: -300, w: 393, h: 681, screen });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    for (let i = 0; sim.time < SAMPLE_EVERY + dt; i++) {
      sim.time += dt;
      tracker.frame(sim, [], dt, "touch", [], "", {
        rawMs: 16.7,
        workMs: 5,
        draws: i % 2 ? 30 : 20,
      });
    }
    const [sample] = of(rows, "sample");
    const inView = sim.creatures.filter(
      (c) => c.alive && c.x >= -200 && c.x <= 193 && c.y >= -300 && c.y <= 381,
    ).length;
    expect(sample).toMatchObject({ zoom: 3, on: inView });
    expect(Number(sample?.draws)).toBeCloseTo(25, 0);
    expect(eventProblem(sample)).toBeNull();
    tracker.end(sim, "quit");
  });

  it("credits a needle hit, and the death it causes, to the fan that fired it for the needles' whole flight", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const vibrio = sim.debugSpawn("vibrio", 60, 0, 20);
    const needle = sim.debugSpawn("needle", 20, 0, 3);
    needle.parentId = vibrio.id;
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "dishTell", id: vibrio.id, kind: "fan", x: 60, y: 0, side: 1 }]);
    for (let i = 0; i < 42; i++) {
      frame([]);
    }
    frame([{ type: "dishFire", id: vibrio.id, kind: "fan", x: 60, y: 0 }]);
    for (let i = 0; i < 132; i++) {
      frame([]);
    }
    frame([
      {
        ...hitBy(sim, needle.id, "needle"),
        fatal: true,
        attackId: vibrio.id,
        cue: "visible",
        creditMs: 2983,
        needMs: 1208,
        visibleMs: 2250,
        railMs: 0,
        inheritMs: 733,
        reversalS: 0.658,
      },
      {
        type: "death",
        x: 0,
        y: 0,
        killer: "needle",
        killerId: needle.id,
        killerX: 20,
        killerY: 0,
        killerR: 3,
      },
    ]);
    const hit = of(rows, "hit")[0];
    expect(hit).toMatchObject({
      src: "needle",
      atk: "fan",
      atkId: 1,
      cue: "visible",
      creditMs: 2983,
      need: 1208,
      visibleMs: 2250,
      inheritMs: 733,
    });
    expect(Number(hit?.tellS)).toBeCloseTo(43 * dt, 2);
    expect(Number(hit?.seenMs)).toBeGreaterThan(0);
    expect(Number(hit?.seenMs)).toBeLessThanOrEqual(177 * dt * 1000 + 0.01);
    expect(of(rows, "death")[0]).toMatchObject({
      cause: "needle",
      atk: "fan",
      atkId: 1,
      by: needle.id,
    });
    expect(of(rows, "attack")[0]).toMatchObject({ id: 1, kind: "fan", out: "hit" });
    expect([hit, of(rows, "death")[0]].map((r) => eventProblem(r))).toEqual([null, null]);
    tracker.end(sim, "quit");
    const seen = Object(of(rows, "exposure")[0]?.species);
    expect(Number(seen.needle?.visMs)).toBeGreaterThan(0);
  });

  it("credits a needle to the fan that fired it when one vibrio fires again before it lands", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const vibrio = sim.debugSpawn("vibrio", 60, 0, 20);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    const fire = (x: number): Creature => {
      frame([{ type: "dishTell", id: vibrio.id, kind: "fan", x: 60, y: 0, side: 1 }]);
      const n = sim.debugSpawn("needle", x, 0, 3);
      n.parentId = vibrio.id;
      frame([{ type: "dishFire", id: vibrio.id, kind: "fan", x: 60, y: 0 }]);
      return n;
    };
    const struck = (n: Creature): SimEvent => ({
      ...hitBy(sim, n.id, "needle"),
      byParent: vibrio.id,
      attackId: vibrio.id,
    });
    const early = fire(40);
    const firstAt = sim.time;
    while (sim.time < firstAt + 2.19 - 2 * dt) {
      frame([]);
    }
    const late = fire(30);
    expect(sim.time - firstAt).toBeCloseTo(2.19, 1);
    for (let i = 0; i < 6; i++) {
      frame([]);
    }
    frame([struck(early)]);
    frame([struck(late)]);
    tracker.end(sim, "quit");
    expect(of(rows, "hit")).toMatchObject([
      { src: "needle", by: early.id, atk: "fan", atkId: 1 },
      { src: "needle", by: late.id, atk: "fan", atkId: 2 },
    ]);
    expect(of(rows, "attack")).toMatchObject([
      { id: 1, kind: "fan", out: "hit" },
      { id: 2, kind: "fan", out: "hit" },
    ]);
  });

  it("carries the gate's credit on a gated body hit and passes the schema", () => {
    const sim = new Sim({ seed: 5, stageId: "vein" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const glia = sim.debugSpawn("monocyte", 60, 0, 40);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([
      {
        ...hitBy(sim, glia.id, "monocyte"),
        attackId: 0,
        cue: "visible",
        creditMs: 1300,
        needMs: 1140,
        visibleMs: 600,
        railMs: 700,
        inheritMs: 0,
        reversalS: 0.5625,
      },
    ]);
    frame([hitBy(sim, glia.id, "monocyte")]);
    tracker.end(sim, "quit");
    const [gated, plain] = of(rows, "hit");
    expect(gated).toMatchObject({
      cue: "visible",
      creditMs: 1300,
      need: 1140,
      visibleMs: 600,
      railMs: 700,
      inheritMs: 0,
      reversal: 0.56,
    });
    expect(plain).not.toHaveProperty("cue");
    expect(plain).not.toHaveProperty("visibleMs");
    expect([gated, plain].map((r) => eventProblem(r))).toEqual([null, null]);
  });

  it("gives no tell length or readable time to a tell that never released, or a release with no tell", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const rotifer = sim.debugSpawn("rotifer", 40, 0, 20);
    const vibrio = sim.debugSpawn("vibrio", 60, 0, 20);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "dishTell", id: rotifer.id, kind: "inhale", x: 40, y: 0, side: 1 }]);
    for (let i = 0; i < 30; i++) {
      frame([]);
    }
    frame([{ type: "dishFire", id: vibrio.id, kind: "curl", x: 60, y: 0 }]);
    frame([hitBy(sim, vibrio.id, "vibrio")]);
    tracker.end(sim, "quit");
    const attacks = of(rows, "attack");
    expect(attacks.find((a) => a.kind === "inhale")).toMatchObject({
      rel: null,
      readMs: null,
      covMs: null,
    });
    expect(attacks.find((a) => a.kind === "curl")).toMatchObject({ out: "hit", readMs: null });
    expect(of(rows, "hit")[0]).toMatchObject({ atk: "curl", tellS: null, readMs: null });
  });

  it("records a Dish tell's target, its lock time and why a tell was canceled", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const a = sim.debugSpawn("rotifer", 40, 0, 20);
    const b = sim.debugSpawn("rotifer", -40, 0, 20);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([tell(a.id), tell(b.id)]);
    frame([{ type: "attackLock", id: a.id }]);
    const lockedAt = sim.time;
    frame([{ type: "tellCancel", id: b.id, reason: "interrupted" }]);
    frame([{ type: "dishFire", id: a.id, kind: "inhale", x: 40, y: 0 }]);
    tracker.end(sim, "quit");
    const attacks = of(rows, "attack");
    expect(attacks.find((x) => x.out === "cancel")).toMatchObject({
      kind: "inhale",
      target: "lane",
      reason: "interrupted",
    });
    const fired = attacks.find((x) => x.out !== "cancel");
    expect(fired).toMatchObject({ kind: "inhale", target: "lane" });
    expect(Number(fired?.lock)).toBeCloseTo(lockedAt, 2);
    expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
  });
});

describe("Vein attack ledger", () => {
  it("records a lymphocyte's pursuit from its alert to its chase", () => {
    const sim = new Sim({ seed: 5, stageId: "vein" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const l = sim.debugSpawn("lymphocyte", 60, 0, 22);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "alert", id: l.id, x: 60, y: 0 }]);
    const alertAt = sim.time;
    for (let i = 0; i < 42; i++) {
      frame([]);
    }
    frame([{ type: "huntChase", id: l.id }]);
    const chaseAt = sim.time;
    tracker.end(sim, "quit");
    const chase = of(rows, "attack").find((a) => a.kind === "chase");
    expect(chase).toMatchObject({ actor: "lymphocyte", out: "end" });
    expect(Number(chase?.start)).toBeCloseTo(alertAt, 2);
    expect(Number(chase?.rel)).toBeCloseTo(chaseAt, 2);
    expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
  });
});

describe("Vein shots in the attack ledger", () => {
  it("credits an antibody hit, and the death it causes, to the B-cell volley that fired it", () => {
    const sim = new Sim({ seed: 5, stageId: "vein" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const bcell = sim.debugSpawn("bcell", 80, 0, 18);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    frame([{ type: "enemyWindup", id: bcell.id, x: 80, y: 0, kind: "charge" }]);
    for (let i = 0; i < 30; i++) {
      frame([]);
    }
    const shot = sim.debugSpawn("antibody", 60, 0, 4);
    shot.parentId = bcell.id;
    frame([{ type: "antibodyFire", id: bcell.id, x: 80, y: 0, count: 1, boss: false }]);
    for (let i = 0; i < 20; i++) {
      frame([]);
    }
    frame([
      { ...hitBy(sim, shot.id, "antibody"), fatal: true, byParent: bcell.id },
      {
        type: "death",
        x: 0,
        y: 0,
        killer: "antibody",
        killerId: shot.id,
        killerX: 10,
        killerY: 0,
        killerR: 4,
      },
    ]);
    tracker.end(sim, "quit");
    expect(of(rows, "hit")[0]).toMatchObject({
      src: "antibody",
      by: shot.id,
      atk: "volley",
      atkId: 1,
    });
    expect(Number(of(rows, "hit")[0]?.tellS)).toBeCloseTo(31 * dt, 2);
    expect(of(rows, "death")[0]).toMatchObject({ cause: "antibody", atk: "volley", atkId: 1 });
    expect(of(rows, "attack")[0]).toMatchObject({
      id: 1,
      actor: "bcell",
      actorId: bcell.id,
      kind: "volley",
      out: "hit",
    });
    expect(rows.map((r) => eventProblem(r)).filter((x) => x !== null)).toEqual([]);
  });
});

describe("Cortex links in the attack ledger", () => {
  it("records one link per bolt with its closest approach, its own hits and what it baited", () => {
    const sim = new Sim({ seed: 5, stageId: "cortex" });
    sim.clearCreatures();
    const { rows, tracker } = tracked(sim);
    const p = sim.player;
    p.x = 0;
    p.y = 0;
    sim.setView({ x: -500, y: -500, w: 1000, h: 1000 });
    tracker.begin(sim);
    const a = sim.debugSpawn("neuron", -200, 100, 60);
    const b = sim.debugSpawn("interneuron", 200, 100, 40);
    const far = sim.debugSpawn("neuron", -200, -400, 60);
    const prey = sim.debugSpawn("microglia", 0, 100, 30);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    const bolt = { type: "linkTell", actor: b.id, a: a.id, b: b.id, width: 6 } as const;
    frame([
      { ...bolt, arc: 7, harmless: false, target: "cross" },
      { ...bolt, arc: 8, actor: far.id, a: far.id, b: a.id, harmless: true },
    ]);
    p.y = 50;
    for (let i = 0; i < 10; i++) {
      frame([]);
    }
    p.y = 20;
    frame([
      { type: "linkFire", arc: 7 },
      { type: "linkBait", arc: 7, id: prey.id, lured: true, edible: true },
    ]);
    frame([{ ...hitBy(sim, 0, "arc"), arcId: 7 }]);
    frame([hitBy(sim, b.id, "interneuron")]);
    frame([
      { type: "linkEnd", arc: 7 },
      { type: "linkCancel", arc: 8 },
    ]);
    p.y = 100;
    frame([
      {
        type: "eat",
        id: prey.id,
        species: "microglia",
        x: 0,
        y: 100,
        r: 22,
        score: 1,
        gain: 1,
        pounce: false,
        frenzy: 0,
        byClone: false,
        boss: false,
      },
    ]);
    for (let i = 0; i < 3 * 60; i++) {
      frame([]);
    }
    tracker.end(sim, "quit");
    const attacks = of(rows, "attack");
    expect(attacks).toHaveLength(2);
    const link = attacks.find((x) => x.kind === "link");
    expect(link).toMatchObject({
      actor: "interneuron",
      out: "hit",
      bait: "eat",
      lured: true,
      target: "cross",
    });
    expect(Number(link?.gap)).toBeCloseTo(50 - 6 - p.r, 1);
    const inset = 0.62;
    const ax = -200 + 60 * inset;
    expect(Number(link?.seg)).toBeCloseTo(-ax / (200 - 40 * inset - ax), 2);
    expect(Number(link?.readMs)).toBeGreaterThan(0);
    expect(attacks.find((x) => x.kind === "preview")).toMatchObject({ out: "cancel", rel: null });
    const [zap, touch] = of(rows, "hit");
    expect(zap).toMatchObject({ src: "arc", atk: "link", atkId: link?.id });
    expect(touch).toMatchObject({ src: "interneuron", atk: "contact", atkId: null });
    expect(rows.map((x) => eventProblem(x)).filter((x) => x !== null)).toEqual([]);
  });
});

function tell(id: number): SimEvent {
  return { type: "dishTell", id, kind: "inhale", x: 0, y: 0, side: 1, target: "lane" };
}

/** A hit as Sim reports it, with the player and the striker as they touched (the striker at +x). */
function hitBy(sim: Sim, byId: number, bySpecies: string): Extract<SimEvent, { type: "hit" }> {
  const p = sim.player;
  const c = sim.creatureById(byId);
  return {
    type: "hit",
    x: p.x,
    y: p.y,
    fromX: p.x + 10,
    fromY: p.y,
    capsid: 2,
    spilled: 1,
    byId,
    bySpecies,
    fatal: false,
    nx: 1,
    ny: 0,
    inVx: p.vx,
    inVy: p.vy,
    ...(c ? { byVx: c.vx, byVy: c.vy, byMode: c.mode } : null),
  };
}

describe("Warden casts in the attack ledger", () => {
  it("ties each spoke or ring hit and each pounce to its own cast and attack", () => {
    const sim = new Sim({ seed: 5, stageId: "cortex" });
    sim.clearCreatures();
    const { rows, tracker } = tracked(sim);
    sim.setView({ x: -500, y: -500, w: 1000, h: 1000 });
    tracker.begin(sim);
    const boss = sim.debugSpawn("neuron", -300, 0, 120);
    const frame = (events: Array<SimEvent>) => {
      sim.time += dt;
      tracker.frame(sim, events, dt, "touch");
    };
    const cast = { type: "bossCast", id: boss.id } as const;
    frame([{ ...cast, kind: "spokes", phase: "tell", cast: 4 }]);
    frame([{ ...cast, kind: "spokes", phase: "fire", cast: 4, arcs: [11, 12] }]);
    for (let i = 0; i < 4 * 60; i++) {
      frame([]);
    }
    frame([{ ...hitBy(sim, 0, "arc"), arcId: 12 }]);
    frame([{ ...cast, kind: "spokes", phase: "end", cast: 4 }]);
    frame([{ ...cast, kind: "rings", phase: "tell", cast: 5 }]);
    frame([{ ...cast, kind: "rings", phase: "cancel", cast: 5, reason: "blocked" }]);
    frame([
      {
        type: "bossTelegraph",
        id: boss.id,
        kind: "surge",
        x: 0,
        y: 0,
        tx: 0,
        ty: 0,
        attack: "pounce",
        cast: 6,
      },
    ]);
    frame([{ type: "attackLock", id: boss.id }]);
    frame([{ type: "bossSurge", id: boss.id, kind: "pounce", cast: 6 }]);
    frame([hitBy(sim, boss.id, "neuron")]);
    for (let i = 0; i < 3 * 60; i++) {
      frame([]);
    }
    tracker.end(sim, "quit");
    const attacks = of(rows, "attack");
    const spokes = attacks.find((x) => x.kind === "spokes");
    const rings = attacks.find((x) => x.kind === "rings");
    const pounce = attacks.find((x) => x.kind === "pounce");
    expect(spokes).toMatchObject({ out: "hit", cast: 4 });
    expect(rings).toMatchObject({ out: "cancel", reason: "blocked", cast: 5 });
    expect(pounce).toMatchObject({ out: "hit", cast: 6 });
    expect(pounce?.lock).toBeDefined();
    const [zap, body] = of(rows, "hit");
    expect(zap).toMatchObject({ src: "arc", atk: "spokes", atkId: spokes?.id, cast: 4 });
    expect(body).toMatchObject({ atk: "pounce", atkId: pounce?.id, cast: 6 });
  });
});

describe("telemetry schema check", () => {
  const ok = buildEvent("dash", { phase: "feed", band: 1, r: 12, left: 0 }, ctx);

  it("accepts a well-formed event", () => {
    expect(eventProblem(ok)).toBeNull();
    for (const from of ["pad", "finger", "retap", "keys", "mouse", "bot"]) {
      const e = buildEvent("dash", { phase: "feed", band: 1, r: 12, left: 0, from }, ctx);
      expect(eventProblem(e)).toBeNull();
    }
    expect(eventProblem({ type: "session", at: 1, input: "touch:fixed" })).toBeNull();
    expect(eventProblem({ type: "page", at: 3, state: "hidden" })).toBeNull();
    expect(eventProblem({ type: "exposure", at: 1, run: "run000001", truncated: true })).toBeNull();
  });

  it("rejects unknown events and fields, wrong types and oversized values", () => {
    expect(eventProblem({ ...ok, type: "telemetryHack" })).toBe("unknown type");
    expect(eventProblem({ ...ok, type: "toString" })).toBe("unknown type");
    expect(eventProblem({ ...ok, extra: 1 })).toBe("unknown field extra");
    expect(eventProblem({ ...ok, r: "12" })).toBe("bad r");
    expect(eventProblem({ ...ok, r: 1e15 })).toBe("bad r");
    expect(eventProblem({ ...ok, phase: "=cmd()|x" })).toBe("bad phase");
    expect(eventProblem({ ...ok, run: "../x" })).toBe("bad run");
    expect(eventProblem({ ...ok, at: -1 })).toBe("bad at");
    expect(eventProblem({ type: "page", at: 1, state: "x", truncated: true })).toBe(
      "truncated event with fields",
    );
    const offered = Array.from({ length: LIMITS.arrayItems + 1 }, (_, i) => `m${i}`);
    expect(eventProblem({ type: "reroll", at: 1, offered })).toBe("bad offered");
    expect(eventProblem({ type: "session", at: 1, who: "<b>RJ</b>" })).toBe("bad who");
  });

  it("measures event size in UTF-8 bytes", () => {
    const keys = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, 1]));
    const nested = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`species-${"x".repeat(20)}-${i}`, keys]),
    );
    expect(eventProblem({ type: "exposure", at: 1, band: 0, species: nested })).not.toBeNull();
    const wide = { type: "session", at: 1, who: "é".repeat(24) };
    expect(eventProblem(wide)).toBe("bad who");
  });
});

function fakeGl(renderer: string | number, ext: boolean): RendererInfo {
  return {
    RENDERER: 0x1f_01,
    VENDOR: 0x1f_00,
    MAX_TEXTURE_SIZE: 0x0d_33,
    getExtension: () =>
      ext ? { UNMASKED_RENDERER_WEBGL: 0x92_46, UNMASKED_VENDOR_WEBGL: 0x92_45 } : null,
    getParameter: (p: number) => {
      switch (p) {
        case 0x92_46:
          return renderer;
        case 0x92_45:
          return "Google Inc. (NVIDIA)";
        case 0x0d_33:
          return 16_384;
        case 0x1f_00:
          return "WebKit";
        default:
          return "WebKit WebGL";
      }
    },
  };
}

const NO_GL = { gl: "", vendor: "", maxTex: 0 };

describe("telemetry display row", () => {
  it("names the unmasked renderer and vendor where the browser gives them, else the masked ones", () => {
    const name = "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)";
    expect(glInfo(fakeGl(name, true))).toEqual({
      gl: name,
      vendor: "Google Inc. (NVIDIA)",
      maxTex: 16_384,
    });
    expect(glInfo(fakeGl(name, false))).toEqual({
      gl: "WebKit WebGL",
      vendor: "WebKit",
      maxTex: 16_384,
    });
    expect(glInfo(fakeGl("GPU\u0000<b>é", true)).gl).toBe("GPU<b>");
    expect(glInfo(fakeGl(42, true)).gl).toBe("");
    expect(glInfo(undefined)).toEqual(NO_GL);
  });

  it("names the renderer in use, flags software renderers and estimates the frame rate", () => {
    const sw = "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)";
    const info = { gl: sw, vendor: "Google Inc. (Microsoft)", maxTex: 16_384 };
    const row = displayRow(info, 2, { width: 1920, height: 945 }, [16.7, 6.9, 7, 6.9, 200]);
    expect(row).toMatchObject({ renderer: "webgl", sw: true, cw: 1920, ch: 945, maxTex: 16_384 });
    expect(row.hz).toBeCloseTo(142.9, 0);
    expect(displayRow(NO_GL, 1, null, [])).toEqual({
      renderer: "canvas",
      ...NO_GL,
      sw: false,
      cw: 0,
      ch: 0,
      hz: 0,
    });
    for (const name of ["Google SwiftShader", "llvmpipe (LLVM 15.0.7, 256 bits)"]) {
      expect(displayRow({ ...NO_GL, gl: name }, 2, null, [16.7]).sw).toBe(true);
    }
    const gpu = "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)";
    expect(displayRow({ ...NO_GL, gl: gpu }, 2, null, [16.7]).sw).toBe(false);
    const event = buildEvent("display", row, { t: 0, at: 900, run: "", stage: "" });
    expect(event).not.toHaveProperty("run");
    expect(eventProblem(event)).toBeNull();
  });

  it("accepts printable text for the renderer and nothing else", () => {
    const ok = {
      type: "display",
      at: 1,
      gl: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)",
    };
    expect(eventProblem(ok)).toBeNull();
    expect(eventProblem({ ...ok, gl: "a\nb" })).toBe("bad gl");
    expect(eventProblem({ ...ok, gl: "x".repeat(129) })).toBe("bad gl");
    expect(eventProblem({ ...ok, gl: 3 })).toBe("bad gl");
    expect(
      eventProblem({ type: "glContext", at: 5, state: "lost", lost: 1, restored: 0 }),
    ).toBeNull();
  });

  it("reports a device once when its raw frame rate stays under 30 for five visible seconds", () => {
    const watch = new SlowWatch();
    const rows = [];
    for (let i = 0; i < 40; i++) {
      rows.push(watch.frame(70, 4.7, true, i % 2 === 0));
    }
    rows.push(watch.frame(10, 1, false, true));
    for (let i = 0; i < 80; i++) {
      rows.push(watch.frame(i === 0 ? 400 : 68, 4.7, true, true));
    }
    const sent = rows.filter((r) => r !== null);
    expect(sent).toHaveLength(1);
    expect(Number(sent[0]?.rawFps)).toBeLessThan(SLOW_FPS);
    expect(Number(sent[0]?.s) * 1000).toBeGreaterThanOrEqual(SLOW_WINDOW_MS);
    expect(sent[0]?.work).toBeCloseTo(4.7, 1);
    expect(sent[0]?.unfocused).toBe(0);
    expect(sent[0]?.hitch).toBe(400);
    for (let i = 0; i < 200; i++) {
      expect(watch.frame(100, 5, true, true)).toBeNull();
    }
    const ok = new SlowWatch();
    for (let i = 0; i < 600; i++) {
      expect(ok.frame(i % 10 === 0 ? 60 : 16.7, 2, true, true)).toBeNull();
    }
    const row = buildEvent(
      "slowDevice",
      sent[0] ?? { rawFps: 0, work: 0, unfocused: 0, s: 0, hitch: 0 },
      {
        t: 3,
        at: 9000,
        run: "run000001",
        stage: "dish",
      },
    );
    expect(eventProblem(row)).toBeNull();
  });
});

function frame(rawMs: number, focused: boolean, inGame: boolean): DiagnosticFrame {
  return { rawMs, workMs: 2, visible: true, focused, inGame };
}

describe("telemetry frame diagnostics", () => {
  it("times nothing before the first focused frame on the Title or in a run", () => {
    const diag = new FrameDiagnostics();
    const slow = [];
    let timedAt = -1;
    for (let i = 0; i < 300; i++) {
      const r = diag.frame(frame(i < 40 ? 120 : 33, false, i >= 40));
      expect(r.timed).toBe(false);
      slow.push(r.slow);
    }
    for (let i = 0; i < 30; i++) {
      slow.push(diag.frame(frame(400, true, false)).slow);
    }
    expect(diag.timedIntervals).toHaveLength(0);
    for (let i = 0; i < 600; i++) {
      const r = diag.frame(frame(16.7, true, true));
      if (r.timed) {
        timedAt = i;
      }
      slow.push(r.slow);
    }
    expect(slow.filter((r) => r !== null)).toHaveLength(0);
    expect(timedAt).toBe(DISPLAY_FRAMES - 1);
    const row = displayRow(NO_GL, 2, null, diag.timedIntervals);
    expect(row.hz).toBeCloseTo(59.9, 0);
  });

  it("still flags a device that is slow once the game has focus", () => {
    const diag = new FrameDiagnostics();
    for (let i = 0; i < 100; i++) {
      expect(diag.frame(frame(33, false, true)).slow).toBeNull();
    }
    const rows = [];
    for (let i = 0; i < 100; i++) {
      rows.push(diag.frame(frame(66, i < 1 || i % 3 !== 0, true)).slow);
    }
    const sent = rows.filter((r) => r !== null);
    expect(sent).toHaveLength(1);
    expect(Number(sent[0]?.rawFps)).toBeLessThan(SLOW_FPS);
    expect(displayRow(NO_GL, 2, null, diag.timedIntervals).hz).toBeCloseTo(15.2, 0);
  });

  it("reports single long frames from the Title or a run on, a few a session, never the first after a hidden one", () => {
    const diag = new FrameDiagnostics();
    expect(diag.frame(frame(HITCH_MS + 500, false, false)).hitch).toBeNull();
    expect(diag.frame(frame(HITCH_MS + 500, true, true)).hitch).toBeNull();
    expect(diag.frame(frame(HITCH_MS, true, true)).hitch).toBeNull();
    const first = diag.frame({ ...frame(1800, true, true), workMs: 3 }).hitch;
    expect(first).toEqual({ ms: 1800, work: 3, focused: true, n: 1 });
    diag.frame({ ...frame(16, true, true), visible: false });
    expect(diag.frame(frame(5000, true, true)).hitch).toBeNull();
    const rest = [];
    for (let i = 0; i < 20; i++) {
      rest.push(diag.frame(frame(400, i % 2 === 0, true)).hitch);
    }
    const sent = rest.filter((r) => r !== null);
    expect(sent).toHaveLength(HITCH_CAP - 1);
    expect(sent.at(-1)?.n).toBe(HITCH_CAP);
    expect(sent[1]?.focused).toBe(false);
    const row = buildEvent(
      "hitch",
      {
        ...(first ?? { ms: 0, work: 0, focused: true, n: 0 }),
        scenes: ["Play", "Hud", "Draft"],
        row: ["common", "rare", "legendary"],
      },
      { t: 29.2, at: 421_327, run: "run000001", stage: "vein" },
    );
    expect(eventProblem(row)).toBeNull();
  });
});
