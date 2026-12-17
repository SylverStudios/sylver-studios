import { VEIN_BRACKET } from "./veinBracket.ts";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import type { SimInput } from "./types.ts";
import { VEIN_LOCK } from "./veinBehaviors.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function forkScene() {
  const sim = new Sim({ seed: 5, stageId: "vein", view: { x: -450, y: -300, w: 900, h: 600 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.godMode = true;
  sim.setPlayerRadius(36);
  const b = sim.debugSpawn("bcell", 260, -60, 46);
  b.age = 10;
  return { sim, id: b.id };
}

describe("B-cell fork", () => {
  it("bristles for .90 s, freezes its aim for the last .40 s, then forks two antibodies about that aim", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    const { sim, id } = forkScene();
    const b = sim.creatureById(id)!;
    const p = SPECIES.bcell.params;
    let tell = -1;
    let lock = -1;
    let aim = 0;
    let fired: SimEvent | undefined;
    for (let i = 0; i < 240 && !fired; i++) {
      sim.step(dt, idle);
      for (const e of sim.drainEvents()) {
        if (e.type === "enemyWindup" && e.id === id) {
          expect(e.kind).toBe("charge");
          tell = i;
        }
        if (e.type === "attackLock" && e.id === id) {
          lock = i;
          aim = b.heading;
        }
        if (e.type === "antibodyFire" && e.id === id) {
          fired = e;
          expect(b.heading).toBeCloseTo(aim, 9);
        }
      }
      if (lock >= 0 && !fired) {
        expect(b.heading).toBeCloseTo(aim, 9);
      }
    }
    expect(p.windup).toBe(0.9);
    expect(fired).toMatchObject({ count: 2, boss: false });
    expect(tell).toBeGreaterThanOrEqual(0);
    const fire = sim.time;
    expect(Math.abs(fire - (tell + 1) * dt - 0.9)).toBeLessThanOrEqual(dt + 1e-9);
    expect(Math.abs(fire - (lock + 1) * dt - VEIN_LOCK)).toBeLessThanOrEqual(dt + 1e-9);
    const shots = sim.creatures.filter(
      (c) => c.alive && c.species.id === "antibody" && c.parentId === id,
    );
    expect(shots).toHaveLength(2);
    const offsets = shots
      .map((s) => Math.atan2(Math.sin(s.heading - aim), Math.cos(s.heading - aim)))
      .sort((x, y) => x - y);
    const half = (p.spread ?? 0) / 2;
    expect(offsets[0]).toBeCloseTo(-half, 6);
    expect(offsets[1]).toBeCloseTo(half, 6);
  });
});
