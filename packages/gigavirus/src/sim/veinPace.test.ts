import { describe, expect, it } from "vite-plus/test";
import { feedPaceGain } from "./feedPace.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";

describe("Vein feed pace", () => {
  it("scales Vein feed growth by size band, blending one radius each side of a handoff", () => {
    const pace = stageById("vein").feedPace;
    expect(pace?.edges).toEqual([15, 22.5, 32.5, 47.5]);
    expect(feedPaceGain(pace, 12)).toBeCloseTo(1.05);
    expect(feedPaceGain(pace, 18)).toBeCloseTo(0.72);
    expect(feedPaceGain(pace, 27)).toBeCloseTo(1.5);
    expect(feedPaceGain(pace, 40)).toBeCloseTo(1.9);
    expect(feedPaceGain(pace, 52)).toBeCloseTo(0.8);
    expect(feedPaceGain(pace, 32.5)).toBeCloseTo((1.5 + 1.9) / 2);
  });

  it("multiplies the Vein's .72 feed growth scale", () => {
    const vein = new Sim({ seed: 1, stageId: "vein" });
    const dish = new Sim({ seed: 1, stageId: "dish" });
    vein.setPlayerRadius(40);
    dish.setPlayerRadius(40);
    const unpaced =
      dish.efficiency() / feedPaceGain(dish.stage.feedPace, 40) / (dish.stage.feedGrowthScale ?? 1);
    expect(vein.efficiency()).toBeCloseTo(unpaced * 0.72 * 1.9, 9);
  });
});

describe("Vein banked grace", () => {
  const idle = { moveX: 0, moveY: 0, lunge: false };

  function graceAt(r: number, seconds: number) {
    const sim = new Sim({ seed: 1, stageId: "vein" });
    sim.godMode = true;
    sim.setPlayerRadius(r);
    for (let i = 0; i < seconds * 60; i++) {
      sim.step(1 / 60, idle);
    }
    return { window: sim.inGraceWindow(), radius: sim.graceRadius() };
  }

  it("keeps the whole opening grace while she is below the first wave edge", () => {
    expect(graceAt(12, 11).window).toBe(true);
    expect(graceAt(12, 13).radius).toBeGreaterThan(0);
  });

  it("ends the grace when she arrives banked at the first wave edge, not before 3 s, with a fade cut to scale", () => {
    expect(graceAt(16, 2.9).window).toBe(true);
    const after = graceAt(16, 3.1);
    expect(after.window).toBe(false);
    expect(after.radius).toBeGreaterThan(0);
    expect(graceAt(16, 3 + (7 * 3) / 12 + 0.1).radius).toBe(0);
  });
});
