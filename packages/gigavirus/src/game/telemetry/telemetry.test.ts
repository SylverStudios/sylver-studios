import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "../../sim/events.ts";
import { botInput, viewFor } from "../../sim/bot.ts";
import { Sim } from "../../sim/sim.ts";
import type { ViewZone } from "../../sim/types.ts";
import { FLUSH_AT, PlaytestClient } from "./client.ts";
import type { Reply, Transport } from "./client.ts";
import { LIMITS, SCHEMA_VERSION, buildEvent, clean } from "./schema.ts";
import type { Batch, EventFields, EventName, TelemetryEvent } from "./schema.ts";
import { PlaytestTracker, SAMPLE_EVERY } from "./tracker.ts";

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
function fly(seed: number, seconds: number, opts: { track: boolean; god?: boolean }): Flight {
  const sim = new Sim({ seed, stageId: "dish" });
  sim.godMode = opts.god ?? false;
  const { rows, tracker } = tracked(sim);
  if (opts.track) {
    tracker.begin(sim);
  }
  const zones: Array<ViewZone> = [{ x: 0.8, y: 0.85, r: 0.12 }];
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
        `species${i}`,
        {
          visMs: 123_456.78,
          redMs: 123_456.78,
          redBodyMs: 123_456.78,
          busyMs: 123_456.78,
          first: 99.99,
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

class FakeServer implements Transport {
  up = true;
  status = 200;
  clock = 0;
  readonly posts: Array<Batch> = [];
  readonly beacons: Array<Batch> = [];

  get(): Promise<Reply> {
    return this.up
      ? Promise.resolve({
          ok: true,
          status: 200,
          text: JSON.stringify({ ok: true, v: SCHEMA_VERSION }),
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

  now(): number {
    return this.clock;
  }
}

function ev(i: number): TelemetryEvent {
  return buildEvent("page", { state: `s${i}` }, { t: 0, at: i, run: "", stage: "" });
}

const id = { sid: "session01", iid: "install01", build: "abc1234", who: "RJ" };

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

describe("telemetry client", () => {
  it("turns itself off and drops everything when there is no playtest server", async () => {
    const io = new FakeServer();
    io.up = false;
    const c = new PlaytestClient("/api/playtest", id, io);
    c.record(ev(1));
    expect(await c.probe()).toBe(false);
    c.record(ev(2));
    await c.flush();
    c.beacon();
    expect(c.state).toBe("off");
    expect(c.pending).toBe(0);
    expect(io.posts).toHaveLength(0);
    expect(io.beacons).toHaveLength(0);
  });

  it("holds events until the probe answers, then sends them in sequenced batches", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", id, io);
    for (let i = 0; i < FLUSH_AT + 5; i++) {
      c.record(ev(i));
    }
    expect(io.posts).toHaveLength(0);
    await c.probe();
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
    await c.flush();
    const later = io.posts.slice(1);
    expect(later.map((x) => x.seq)).toEqual(later.map((_, i) => i + 1));
    expect(later.every((x) => x.events.length <= LIMITS.batchEvents)).toBe(true);
    expect(later.reduce((n, x) => n + x.events.length, 0)).toBe(LIMITS.batchEvents * 2);
    expect(c.pending).toBe(0);
  });

  it("retries a failed batch with the same sequence number after a backoff, and drops a rejected one", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", id, io);
    await c.probe();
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

  it("sends what is left with sendBeacon when the page goes away", async () => {
    const io = new FakeServer();
    const c = new PlaytestClient("/api/playtest", id, io);
    await c.probe();
    c.record(ev(1));
    c.record(ev(2));
    c.beacon();
    expect(io.beacons.map((b) => b.events.length)).toEqual([2]);
    expect(c.pending).toBe(0);
  });
});

describe("telemetry tracker", () => {
  const flight = fly(11, 150, { track: true });
  const rows = flight.rows;

  it("leaves the sim's event stream exactly as it was", () => {
    const plain = fly(11, 150, { track: false });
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
    expect(bands.length).toBeGreaterThanOrEqual(3);
    expect(bands.map((b) => b.band)).toEqual(bands.map((_, i) => i));
    for (const [i, b] of bands.entries()) {
      expect(Number(b.rOut)).toBeGreaterThanOrEqual(Number(b.rIn));
      if (i > 0) {
        expect(b.t0).toBeCloseTo(Number(bands[i - 1]?.t), 6);
      }
    }
    expect(of(rows, "exposure").length).toBeGreaterThan(0);
  });

  it("records every hit and DASH the sim reports", () => {
    const hits = flight.events.filter((e) => e.type === "hit");
    const lunges = flight.events.filter((e) => e.type === "lunge");
    expect(of(rows, "hit")).toHaveLength(hits.length);
    expect(of(rows, "dash")).toHaveLength(lunges.length);
    const end = of(rows, "stageEnd")[0];
    expect(end?.hits).toBe(hits.length);
    expect(end?.dashes).toBe(lunges.length);
    for (const h of of(rows, "hit")) {
      expect(typeof h.src).toBe("string");
      expect(["screen", "edge", "unknown"]).toContain(h.origin);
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
    const seqs = attacks.map((a) => a.seq);
    expect(new Set(seqs).size).toBe(seqs.length);
    for (const a of attacks) {
      expect(["hit", "dodged", "cancel", "gone", "restart", "end"]).toContain(a.out);
    }
  });
});

describe("telemetry boss fight", () => {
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

  it("credits a hit to the attack whose release came just before it", () => {
    const sim = new Sim({ seed: 5, stageId: "dish" });
    const { rows, tracker } = tracked(sim);
    tracker.begin(sim);
    const vibrio = sim.debugSpawn("vibrio", 60, 0, 20);
    const p = sim.player;
    const hit: SimEvent = {
      type: "hit",
      x: p.x,
      y: p.y,
      fromX: vibrio.x,
      fromY: 0,
      capsid: 2,
      spilled: 1,
      byId: vibrio.id,
      bySpecies: "vibrio",
      fatal: false,
    };
    tracker.frame(
      sim,
      [{ type: "dishTell", id: vibrio.id, kind: "curl", x: 60, y: 0, side: 1 }],
      dt,
      "touch",
    );
    tracker.frame(
      sim,
      [{ type: "dishFire", id: vibrio.id, kind: "curl", x: 60, y: 0 }],
      dt,
      "touch",
    );
    tracker.frame(sim, [hit], dt, "touch");
    tracker.end(sim, "quit");
    expect(of(rows, "hit")[0]).toMatchObject({ src: "vibrio", atk: "curl", seq: 1 });
    expect(of(rows, "attack")[0]).toMatchObject({
      seq: 1,
      actor: "vibrio",
      kind: "curl",
      out: "hit",
    });
  });
});
