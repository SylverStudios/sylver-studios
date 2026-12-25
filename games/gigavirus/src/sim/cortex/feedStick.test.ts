import { describe, expect, it, beforeEach, onTestFinished } from "vite-plus/test";
import { botInput, viewFor } from "../bot.ts";
import type { SimEvent } from "../events.ts";
import { pinPreLadder } from "./preLadder.ts";
import { Sim } from "../sim.ts";
import { CORTEX_STAGE } from "./stage.ts";

const dt = 1 / 60;
const PAD = { x: 315 / 393, y: 603 / 681, r: 80 / 393 };
const STICK = { x: 94 / 393, y: 520 / 681, r: 68 / 393 };

function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface FeedRun {
  seen: Array<Seen>;
  alive: boolean;
}

interface Seen {
  t: number;
  e: SimEvent;
}

/**
 * The Cortex feed on a phone, under the ordinary bot; a jinking swimmer also throws her stick
 * back against her drift for a beat every few seconds, so what she holds differs from where
 * she is going. Returns every event from `from` until `to`, and whether she lived.
 */
function feed(seed: number, jink: boolean, from: number, to: number): FeedRun {
  const scale = CORTEX_STAGE.feedGrowthScale;
  CORTEX_STAGE.feedGrowthScale = 0.44;
  try {
    return feedAt(seed, jink, from, to);
  } finally {
    CORTEX_STAGE.feedGrowthScale = scale;
  }
}

/** The replays were caught at the Cortex's .44 feed growth scale; they keep it so each lands on its moment. */
function feedAt(seed: number, jink: boolean, from: number, to: number): FeedRun {
  const sim = new Sim({ seed, stageId: "cortex" });
  sim.setControlZones([PAD, STICK]);
  sim.setTouchInput(true);
  sim.graceEnabled = false;
  const rng = mulberry(seed * 31);
  const p = sim.player;
  const seen: Array<Seen> = [];
  let flipUntil = 0;
  let nextFlip = 2;
  let t = 0;
  while (p.alive && sim.phase === "feed" && t < to) {
    sim.setView(viewFor(sim, 393 / 681));
    let input = botInput(sim, { skill: 1 });
    if (jink) {
      if (t > nextFlip) {
        flipUntil = t + 0.25 + rng() * 0.35;
        nextFlip = t + 1.5 + rng() * 2.5;
      }
      if (t < flipUntil) {
        const sp = Math.hypot(p.vx, p.vy) || 1;
        input = { ...input, moveX: -p.vx / sp, moveY: -p.vy / sp };
      }
    }
    sim.step(dt, input);
    for (const e of sim.drainEvents()) {
      if (sim.time >= from) {
        seen.push({ t: sim.time, e });
      }
    }
    t += dt;
  }
  return { seen, alive: p.alive };
}

const near = (s: Seen, at: number): boolean => Math.abs(s.t - at) < 0.03;

describe("cortex feed proofs hold the stick the swimmer holds", () => {
  beforeEach(() => {
    onTestFinished(pinPreLadder());
  });

  it("aims no link across a jinking swimmer whose reversed stick has no way out (seed 2, 48.77 s)", () => {
    const { seen } = feed(2, true, 48, 49);
    expect(seen.some((s) => s.e.type === "linkTell" && s.e.target && near(s, 48.77))).toBe(false);
  });

  it("holds an aimed link until her held stick has a way out (seed 6, 83.58 s)", () => {
    const { seen } = feed(6, true, 83, 84);
    expect(seen.some((s) => s.e.type === "linkTell" && s.e.target && near(s, 83.58))).toBe(false);
  });

  it("alerts no microglia on velocity alone (seed 8, 174.38 s)", () => {
    const { seen } = feed(8, false, 174, 174.5);
    expect(seen.some((s) => s.e.type === "alert" && near(s, 174.38))).toBe(false);
  });

  it("does not admit the microglia chase that caught a jinking swimmer (seed 3, 204.45 s)", () => {
    const { seen, alive } = feed(3, true, 204, 206.5);
    expect(seen.some((s) => s.e.type === "alert" && near(s, 204.45))).toBe(false);
    expect(seen.some((s) => s.e.type === "hit" && s.e.bySpecies === "microglia")).toBe(false);
    expect(alive).toBe(true);
  });
});
