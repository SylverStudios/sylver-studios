import { describe, expect, it } from "vite-plus/test";
import { viewFor } from "./bot.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import { stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function holdAt(sim: Sim, progress: number, seconds: number, each: () => void = () => {}): void {
  const s = sim.stage;
  const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
  for (let t = 0; t < seconds; t += dt) {
    sim.setPlayerRadius(r);
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, idle);
    each();
  }
}

describe("Vein size windows", () => {
  it("bring neutrophils in at 17% and B-cells at 39%, ahead of the monocyte's 27%", () => {
    expect(SPECIES.lymphocyte.minProgress).toBe(0.08);
    expect(SPECIES.neutrophil.minProgress).toBe(0.17);
    expect(SPECIES.monocyte.minProgress).toBe(0.27);
    expect(SPECIES.bcell.minProgress).toBe(0.39);
  });

  it("allow 10 lymphocytes, 6 neutrophils, 5 monocytes and 4 B-cells, and never more", () => {
    expect(
      [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell].map(
        (d) => d.maxAlive,
      ),
    ).toEqual([10, 6, 5, 4]);
    const sim = new Sim({ seed: 8, stageId: "vein" });
    sim.godMode = true;
    const most: Record<string, number> = {};
    holdAt(sim, 0.6, 60, () => {
      const n: Record<string, number> = {};
      for (const c of sim.creatures) {
        if (c.alive) {
          n[c.species.id] = (n[c.species.id] ?? 0) + 1;
        }
      }
      for (const [id, k] of Object.entries(n)) {
        most[id] = Math.max(most[id] ?? 0, k);
      }
    });
    for (const d of [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell]) {
      expect(most[d.id] ?? 0).toBeLessThanOrEqual(d.maxAlive);
    }
    expect(most.neutrophil ?? 0).toBeGreaterThan(0);
    expect(most.bcell ?? 0).toBeGreaterThan(0);
  });

  it("ask for larger bodies at a .38 share by the end of the feed", () => {
    expect(stageById("vein").director?.largerShareStart).toBe(0.65);
    expect(stageById("vein").director?.largerShareEnd).toBe(0.38);
  });

  it("open the Vein with a 12 s grace and 7 s fade, leaving the Dish on the default", () => {
    const vein = new Sim({ seed: 2, stageId: "vein" });
    vein.godMode = true;
    holdAt(vein, 0, 11.9);
    expect(vein.inGraceWindow()).toBe(true);
    holdAt(vein, 0, 0.3);
    expect(vein.inGraceWindow()).toBe(false);
    expect(vein.graceRadius()).toBeGreaterThan(0);
    holdAt(vein, 0, 7);
    expect(vein.graceRadius()).toBe(0);
    expect(stageById("dish").director?.graceTime).toBeUndefined();
    expect(TUNING.director.graceTime).toBe(20);
    expect(TUNING.director.graceFadeTime).toBe(15);
  });

  it("space the Vein's first looks at least 3 s apart and keep the default 2.5 s elsewhere", () => {
    expect(TUNING.director.debutGap).toBe(2.5);
    expect(stageById("vein").director?.debutGap).toBe(3);
    const sim = new Sim({ seed: 2, stageId: "vein" });
    sim.godMode = true;
    const times: Array<number> = [];
    holdAt(sim, 0.5, 60, () => {
      for (const e of sim.drainEvents()) {
        if (e.type === "threatDebut") {
          times.push(sim.time);
        }
      }
    });
    expect(times.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < times.length; k++) {
      expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
    }
  });
});
