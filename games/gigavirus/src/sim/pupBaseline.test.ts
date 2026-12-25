import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { botInput } from "./bot.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import type { Creature } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

const dt = 1 / 60;

/** A small running digest (two FNV-1a lanes) so the pins need no Node types. */
class Digest {
  private a = 0x81_1c_9d_c5;
  private b = 0x01_00_01_93;

  update(text: string): this {
    for (let i = 0; i < text.length; i++) {
      const k = text.charCodeAt(i);
      this.a = Math.imul(this.a ^ k, 0x01_00_01_93) >>> 0;
      this.b = Math.imul(this.b ^ k, 0x5b_d1_e9_95) >>> 0;
    }
    return this;
  }

  hex(): string {
    return this.a.toString(16).padStart(8, "0") + this.b.toString(16).padStart(8, "0");
  }
}

function held(c: Creature): Creature {
  c.age = 1;
  c.stun = 999;
  return c;
}

interface Replay {
  claim?: number;
  go?: [number, number, number];
  eat?: [number, boolean];
  lost?: [number, number, number];
}

/**
 * SLOP-19's #200 replay (handoffs/SLOP-19/pin200.mts): a DASH onto small prey beside a red cell the Tail flips,
 * then a turn after `delay` frames. Every timing must match gigavirus 67374bc, before the Pup was drawn springing.
 */
function replay(r: number, tx: number, ty: number, delay: number, ay: number): Replay {
  const s = new Sim({ seed: 1, view: { x: -600, y: -800, w: 1200, h: 1600 } });
  const p = s.player;
  s.graceEnabled = false;
  s.clearCreatures();
  s.drainEvents();
  s.applyMutation("tail");
  s.applyMutation("pup");
  s.setPlayerRadius(r);
  s.setTouchInput(true);
  p.x = p.y = 0;
  const w = s.cameraShort();
  const h = (w * 681) / 393;
  const c = held(s.debugSpawn("amoeba", tx * r, ty * r, 1.015 * r));
  for (let t = 0; t < 10; t++) {
    s.step(dt, { moveX: 0, moveY: 0, lunge: false });
  }
  s.drainEvents();
  held(s.debugSpawn("coccus", 1.4 * r, 0, 0.3 * r));
  const out: Replay = {};
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < 150; i++) {
    cx += (p.x + p.vx * 0.18 - cx) * (1 - Math.exp(-7 * dt));
    cy += (p.y + p.vy * 0.18 - cy) * (1 - Math.exp(-7 * dt));
    s.setView({ x: cx - w / 2, y: cy - h / 2, w, h });
    const angle = i < delay ? 0 : ay;
    s.step(dt, { moveX: Math.cos(angle), moveY: Math.sin(angle), lunge: !i });
    for (const e of s.drainEvents()) {
      if (!("id" in e) || e.id !== c.id) {
        continue;
      }
      if (e.type === "pupClaim") {
        out.claim = i;
      }
      if (e.type === "pupGo") {
        out.go = [i, Math.round(s.mut.pupX), Math.round(s.mut.pupY)];
      }
      if (e.type === "eat") {
        out.eat = [i, e.byClone];
        return out;
      }
    }
    if (out.claim !== undefined && s.mut.pupClaim === 0) {
      out.lost = [i, Math.round(cx - w / 2), Math.round(c.x + c.r)];
      return out;
    }
    if (i > 8 && out.claim === undefined) {
      return out;
    }
  }
  return out;
}

/** Events new since 67374bc, left out of the digests: they are drawn or logged, never simulated. */
const NEW_EVENTS: ReadonlySet<string> = new Set(["pupSpring", "pupScrap"]);

/** Every event and the pup's and your position each frame of a Tail + Pup bot feed, as gigavirus 67374bc ran it. */
function feedDigest(stageId: string, seed: number): string {
  const s = new Sim({ seed, stageId });
  const p = s.player;
  s.applyMutation("tail");
  s.applyMutation("pup");
  const h = new Digest();
  while (p.alive && s.phase === "feed" && s.time < 90) {
    const w = 400 + 7 * p.r;
    s.setView({ x: p.x - w / 2, y: p.y - (w * 681) / 393 / 2, w, h: (w * 681) / 393 });
    p.invuln = 1;
    s.step(dt, botInput(s, { skill: 1 }));
    for (const e of s.drainEvents()) {
      if (!NEW_EVENTS.has(e.type)) {
        h.update(JSON.stringify(e));
      }
    }
    h.update(`${s.mut.pupX.toFixed(6)},${s.mut.pupY.toFixed(6)},${p.x.toFixed(6)}`);
  }
  return h.hex();
}

/**
 * Digests taken on gigavirus 67374bc, except Vein 3: there 67374bc claimed a chasing Lymphocyte (frame 3430), which no
 * Pup claim may mark since #221.
 */
const BASE_DIGESTS = {
  "dish:1": "9daba80a97ce6ba0",
  "dish:2": "44d14654f3666a30",
  "dish:3": "c38168079907d9d9",
  "dish:4": "293d44fed63b24e6",
  "dish:5": "a33db73189407499",
  "dish:6": "094ff0990cf67f8b",
  "vein:1": "15ab013629ba53ec",
  "vein:2": "45e0b46cc703d50e",
  "vein:3": "6a16a1b51891c2d3",
  "vein:4": "3dedd909d114780d",
  "vein:5": "9a8d0ce133b68037",
  "vein:6": "82ea9af24fe5704a",
  "cortex:1": "6905645bc0ba20bb",
  "cortex:2": "412245f0cb1a64e8",
  "cortex:3": "a5576510eff44c9a",
  "cortex:4": "b4b58e24a832c9dc",
  "cortex:5": "e82319f502e34bef",
  "cortex:6": "7cf16d317967e4b9",
} as const;

/** SLOP-19's 900 replays on gigavirus 67374bc. */
const GRID_DIGEST = "2ac9b42b1471d6ed";

describe("the drawn Pup spring never moves the simulated Pup", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  const sight = MT.pup.sightTrial;
  const spotter = MT.pup.spotter;
  beforeAll(() => {
    (MT.pup as { sightTrial: boolean }).sightTrial = false;
    (MT.pup as { spotter: boolean }).spotter = false;
  });
  afterAll(() => {
    (MT.pup as { sightTrial: boolean }).sightTrial = sight;
    (MT.pup as { spotter: boolean }).spotter = spotter;
  });

  it("SLOP-19's #200 case: the pup still goes on frame 48 and catches on 68", () => {
    expect(replay(40, 4, 4, 25, 0.25)).toEqual({ claim: 0, go: [48, 267, 11], eat: [68, true] });
  });

  it("matches all 900 of SLOP-19's controlled replays as gigavirus 67374bc timed them", () => {
    const lines: Array<string> = [];
    for (const r of [40, 30, 50]) {
      for (const tx of [4.8, 5.5, 4, 3]) {
        for (const ty of [2.2, 3, 4]) {
          for (const delay of [60, 25, 16, 36, 45]) {
            for (const ay of [0, 0.25, -0.4, 0.85, 1.57]) {
              lines.push(
                JSON.stringify({ args: [r, tx, ty, delay, ay], ...replay(r, tx, ty, delay, ay) }),
              );
            }
          }
        }
      }
    }
    expect(lines).toHaveLength(900);
    expect(new Digest().update(lines.join("\n")).hex()).toBe(GRID_DIGEST);
  }, 60_000);

  it("runs Tail + Pup bot feeds event for event as gigavirus 67374bc did, trial off", () => {
    for (const [key, digest] of Object.entries(BASE_DIGESTS)) {
      const [stage, seed] = key.split(":");
      expect([key, feedDigest(stage ?? "", Number(seed))]).toEqual([key, digest]);
    }
  }, 120_000);
});
