import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Sim } from "./sim.ts";
import { BoardPilot } from "./boardPilot.ts";
import { ColonyBoss } from "./colony.ts";
import { WardenBoss } from "./cortex/warden.ts";
import { buildModifiers } from "./meta/modifiers.ts";
import { TUNING } from "./tuning.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

/**
 * Resistance 5 counts a hazard's lifetime down at 1 / hazardLifeMult, so the Colony's and the
 * Warden's escape proofs must read it in real seconds. Replays of the SLOP-32 A/B
 * (handoffs/SLOP-32/lifetime/ab.mjs): BoardPilot with aim, god mode, a camera that fits her.
 */
interface Fight {
  stage: "dish" | "cortex";
  seed: number;
  hz: number;
  res: number;
  /** Seconds to run; a boss fight counts from her spawn, a feed run from the start. */
  secs: number;
  feed?: boolean;
}

interface Run {
  sim: Sim;
  log: Array<string>;
}

function fight(f: Fight, onStart?: (sim: Sim) => void): Run {
  const sim = new Sim({
    seed: f.seed,
    stageId: f.stage,
    mods: buildModifiers({}, "classic", f.res),
    view: { x: -200, y: -340, w: 400, h: 680 },
  });
  sim.setTouchInput(true);
  if (!f.feed) {
    sim.clearCreatures();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  }
  sim.godMode = true;
  onStart?.(sim);
  const pilot = new BoardPilot(true, "return", false);
  const dt = 1 / f.hz;
  const log: Array<string> = [];
  const cam = { x: 0, y: 0, z: 0 };
  let start = f.feed ? 0 : -1;
  for (let i = 0; i < 260 * f.hz; i++) {
    if (start >= 0 && sim.time - start > f.secs) {
      break;
    }
    const p = sim.player;
    const c = sim.bossCreature();
    let tx = p.x + (p.vx + sim.drift.x) * 0.18;
    let ty = p.y + (p.vy + sim.drift.y) * 0.18;
    let zt = 393 / (p.r * 10);
    if (c) {
      const fit =
        Math.min(
          393 / (2 * (Math.abs(c.x - p.x) + c.r + 30)),
          681 / (2 * (Math.abs(c.y - p.y) + c.r + 30)),
        ) * 1.05;
      if (fit < zt) {
        zt = Math.max(zt * 0.62, fit);
        const k = 0.5 - Math.min(0.35, Math.max(0, (zt - fit) / zt));
        tx += ((p.x + c.x - 2 * tx) * k) / 2;
        ty += ((p.y + c.y - 2 * ty) * k) / 2;
      }
    }
    if (i === 0) {
      cam.x = tx;
      cam.y = ty;
      cam.z = zt;
    }
    cam.x += (tx - cam.x) * (1 - Math.exp(-7 * dt));
    cam.y += (ty - cam.y) * (1 - Math.exp(-7 * dt));
    cam.z *= Math.exp(Math.log(zt / cam.z) * (1 - Math.exp(-2.4 * dt)));
    const w = 393 / cam.z;
    const h = 681 / cam.z;
    sim.setView({
      x: cam.x - w / 2,
      y: cam.y - h / 2,
      w,
      h,
      screen: { w: 786, h: 1362, dpr: 2, safe: { top: 0, bottom: 0, left: 0, right: 0 } },
    });
    sim.setControlZones([
      { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
      { x: 92 / 393, y: 552 / 681, r: 68 / 393 },
    ]);
    const moving = f.feed === true || sim.phase === "boss";
    sim.step(dt, moving ? pilot.input(sim) : { moveX: 0, moveY: 0, lunge: false });
    for (const e of sim.drainEvents()) {
      if (e.type === "bossSpawn" && start < 0) {
        start = sim.time;
      }
      log.push(`${sim.time.toFixed(3)} ${e.type}`);
    }
    if (!f.feed && start >= 0 && sim.phase !== "boss") {
      break;
    }
  }
  return { sim, log };
}

/** FNV-1a over the whole event log, for a byte-for-byte comparison in one number. */
function digest(log: ReadonlyArray<string>): string {
  let h = 0x81_1c_9d_c5;
  for (const line of log) {
    for (let i = 0; i < line.length; i++) {
      h = Math.imul(h ^ line.charCodeAt(i), 0x01_00_01_93) >>> 0;
    }
    h = Math.imul(h ^ 10, 0x01_00_01_93) >>> 0;
  }
  return `${log.length}:${h.toString(16)}`;
}

/** A boss's escape proof, called on her with its own arguments. */
type Proof = (this: ProofOwner, ...args: Array<unknown>) => boolean;

/** The bosses whose proofs these replays watch. */
type ProofOwner = ColonyBoss | WardenBoss;

function isProof(f: unknown): f is Proof {
  return typeof f === "function";
}

interface Verdict {
  t: number;
  real: boolean;
  raw: boolean;
}

/**
 * Wraps one of a boss's escape proofs: each call also answers as if the lifetime were raw
 * (hazardLifeMult 1 for that call only) and records both answers. The proof is pure.
 */
function watchProof(
  proto: ProofOwner,
  name: string,
  simOf: () => Sim | null,
  out: Array<Verdict>,
): () => void {
  const orig: unknown = Object.getOwnPropertyDescriptor(proto, name)?.value;
  if (!isProof(orig)) {
    throw new Error(`no proof ${name}`);
  }
  Object.defineProperty(proto, name, {
    configurable: true,
    writable: true,
    value(this: ProofOwner, ...args: Array<unknown>): boolean {
      const real = orig.apply(this, args);
      const sim = simOf();
      if (sim) {
        const keep = sim.mods.hazardLifeMult;
        sim.mods.hazardLifeMult = 1;
        const raw = orig.apply(this, args);
        sim.mods.hazardLifeMult = keep;
        if (raw !== real) {
          out.push({ t: +sim.time.toFixed(3), real, raw });
        }
      }
      return real;
    },
  });
  return () => {
    Object.defineProperty(proto, name, { configurable: true, writable: true, value: orig });
  };
}

function firstChange(proto: ProofOwner, name: string, f: Fight): Verdict | undefined {
  let sim: Sim | null = null;
  const seen: Array<Verdict> = [];
  const undo = watchProof(proto, name, () => sim, seen);
  try {
    fight(f, (s) => {
      sim = s;
    });
  } finally {
    undo();
  }
  return seen[0];
}

describe("hazard lifetimes in real seconds at Resistance 5 (Colony and Warden)", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("refuses the Colony volley vetoOk admitted at 77.9 s on raw lifetimes (seed 1, 30 Hz)", () => {
    const v = firstChange(ColonyBoss.prototype, "vetoOk", {
      stage: "dish",
      seed: 1,
      hz: 30,
      res: 5,
      secs: 79,
    });
    expect(v).toEqual({ t: 77.9, real: false, raw: true });
  });

  it("refuses the Colony throwSet catchOk admitted at 54.983 s on raw lifetimes (seed 2, 60 Hz)", () => {
    const v = firstChange(ColonyBoss.prototype, "catchOk", {
      stage: "dish",
      seed: 2,
      hz: 60,
      res: 5,
      secs: 56,
    });
    expect(v).toEqual({ t: 54.983, real: false, raw: true });
  });

  it("refuses the Warden pounceExit admitted at 160.033 s on raw lifetimes (seed 5, 30 Hz)", () => {
    const v = firstChange(WardenBoss.prototype, "pounceExit", {
      stage: "cortex",
      seed: 5,
      hz: 30,
      res: 5,
      secs: 161,
    });
    expect(v).toEqual({ t: 160.033, real: false, raw: true });
  });

  it("refuses the Warden spokes pocketRide admitted at 188.633 s on raw lifetimes (seed 1, 30 Hz)", () => {
    const v = firstChange(WardenBoss.prototype, "pocketRide", {
      stage: "cortex",
      seed: 1,
      hz: 30,
      res: 5,
      secs: 189,
    });
    expect(v).toEqual({ t: 188.633, real: false, raw: true });
  });

  it("leaves Resistance 0-4 byte-identical: the same event log as before the fix", () => {
    const got: Record<string, string> = {};
    for (let res = 0; res <= 4; res++) {
      got[`dish ${res}`] = digest(fight({ stage: "dish", seed: 1, hz: 30, res, secs: 60 }).log);
      got[`cortex ${res}`] = digest(fight({ stage: "cortex", seed: 1, hz: 30, res, secs: 60 }).log);
      got[`cortex feed ${res}`] = digest(
        fight({ stage: "cortex", seed: 1, hz: 30, res, secs: 40, feed: true }).log,
      );
    }
    expect(got).toEqual(GOLDEN);
  });
});

/** Event-log digests from gigavirus 1befc21, before the fix. */
const GOLDEN = {
  "dish 0": "473:422f041d",
  "cortex 0": "114:114984b9",
  "cortex feed 0": "359:482d2d65",
  "dish 1": "564:4b8c906c",
  "cortex 1": "106:ed076850",
  "cortex feed 1": "349:eed1ab77",
  "dish 2": "564:4b8c906c",
  "cortex 2": "106:ed076850",
  "cortex feed 2": "362:1e0e274e",
  "dish 3": "564:4b8c906c",
  "cortex 3": "106:ed076850",
  "cortex feed 3": "362:1e0e274e",
  "dish 4": "535:89f134bc",
  "cortex 4": "119:9c4561a0",
  "cortex feed 4": "362:1e0e274e",
} satisfies Record<string, string>;
