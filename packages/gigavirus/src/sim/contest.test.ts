import { describe, expect, it } from "vite-plus/test";
import { COLONY } from "./colony.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";

const dt = 1 / 60;

function colonySim(): Sim {
  const sim = new Sim({ seed: 3, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  for (let i = 0; i < Math.ceil(TUNING.boss.warningTime / dt) + 4; i++) {
    sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
  }
  sim.drainEvents();
  return sim;
}

describe("the Colony's lead buds", () => {
  it("holds the first pair clear of the rim and the rest against it", () => {
    const sim = colonySim();
    const boss = sim.bossCreature()!;
    expect(boss.species.id).toBe("colony");
    for (let i = 0; i < 90; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      const nodules = sim.creatures.filter((c) => c.alive && c.parentId === boss.id);
      expect(nodules).toHaveLength(COLONY.noduleCount);
      for (const n of nodules) {
        const gap = len(n.x - boss.x, n.y - boss.y) - boss.r - n.r;
        if (n.slot < COLONY.leadPair) {
          expect(gap).toBeGreaterThan(n.r * 0.5);
        } else {
          expect(gap).toBeLessThan(0);
        }
      }
    }
  });
});
