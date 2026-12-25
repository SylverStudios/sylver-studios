import { describe, expect, it } from "vite-plus/test";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import type { Creature, SimInput } from "./types.ts";
import { VEIN_AIM, VEIN_LOCK, veinPursuitPose } from "./veinBehaviors.ts";

const dt = 1 / 60;
const STILL: SimInput = { moveX: 0, moveY: 0, lunge: false };

function veinSim(): Sim {
  const sim = new Sim({ seed: 5, stageId: "vein", view: { x: -450, y: -300, w: 900, h: 600 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.godMode = true;
  return sim;
}

type Phase = NonNullable<ReturnType<typeof veinPursuitPose>>["phase"] | "none";

interface Sample {
  phase: Phase;
  k: number;
  heading: number;
}

function trace(
  sim: Sim,
  c: Creature,
  seconds: number,
  input: (t: number) => SimInput,
): Array<Sample> {
  const out: Array<Sample> = [];
  for (let i = 0; i < seconds / dt; i++) {
    sim.step(dt, input(i * dt));
    const pose = veinPursuitPose(c);
    out.push({ phase: pose?.phase ?? "none", k: pose?.k ?? -1, heading: c.heading });
  }
  return out;
}

function phases(samples: Array<Sample>): Array<Phase> {
  const out: Array<Phase> = [];
  let prev: Phase = "none";
  for (const s of samples) {
    if (s.phase !== "none" && s.phase !== prev) {
      out.push(s.phase);
    }
    prev = s.phase;
  }
  return out;
}

describe("Vein pursuit and cut-off poses (B1)", () => {
  it("gathers a lymphocyte's nucleus through its alert, holds its bearing for the last .30 s, then chases", () => {
    const sim = veinSim();
    sim.setPlayerRadius(16);
    sim.player.x = 0;
    sim.player.y = 0;
    const lymph = sim.debugSpawn("lymphocyte", 120, 0, 20);
    lymph.age = 10;
    const t = trace(sim, lymph, 8, (s) => ({
      moveX: Math.cos(s * 3),
      moveY: Math.sin(s * 3),
      lunge: false,
    }));
    const seq = phases(t);
    expect(seq).toContain("gather");
    expect(seq.indexOf("chase")).toBeGreaterThan(seq.indexOf("gather"));
    const settle = 1 - VEIN_AIM.alertSettle / (SPECIES.lymphocyte.params.alertTime ?? 0.7);
    const first = t.findIndex((s) => s.phase === "gather" && s.k > settle + 0.03);
    expect(first).toBeGreaterThan(0);
    let held = 0;
    for (const s of t.slice(first)) {
      if (s.phase !== "gather") {
        break;
      }
      expect(s.heading).toBe(t[first].heading);
      held++;
    }
    expect(held).toBeGreaterThan(5);
  });

  it("bunches a neutrophil's lobes through the wind-up, cuts, then recoils", () => {
    const sim = veinSim();
    sim.setPlayerRadius(22);
    sim.player.x = 0;
    sim.player.y = 0;
    const neut = sim.debugSpawn("neutrophil", 150, 0, 30);
    neut.age = 10;
    const t = trace(sim, neut, 8, () => STILL);
    const seq = phases(t);
    const from = seq.indexOf("bunch");
    expect(from).toBeGreaterThanOrEqual(0);
    expect(seq.slice(from, from + 3)).toEqual(["bunch", "cut", "recoil"]);
    const bunch = t.filter((s) => s.phase === "bunch").map((s) => s.k);
    expect(Math.min(...bunch)).toBeLessThan(0.1);
    expect(Math.max(...bunch)).toBeGreaterThan(0.9);
  });

  it("brings the cut-off's full pose in by its lock and holds it there to the cut", () => {
    const sim = veinSim();
    sim.setPlayerRadius(22);
    sim.player.x = 0;
    sim.player.y = 0;
    const neut = sim.debugSpawn("neutrophil", 150, 0, 30);
    neut.age = 10;
    let checked = 0;
    for (let i = 0; i < 8 / dt; i++) {
      sim.step(dt, STILL);
      const pose = veinPursuitPose(neut);
      if (pose?.phase === "bunch") {
        if (neut.timer <= VEIN_LOCK + 1e-6) {
          expect(pose.k).toBe(1);
        } else if (neut.timer > VEIN_LOCK + 1 / 30 + 1e-6) {
          expect(pose.k).toBeLessThan(1);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});
