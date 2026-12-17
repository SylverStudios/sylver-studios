import { describe, expect, it } from "vite-plus/test";
import { feedPaceGain } from "./feedPace.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";

describe("Vein feed pace", () => {
  it("scales Vein feed growth by size band, blending one radius each side of a handoff", () => {
    const pace = stageById("vein").feedPace;
    expect(pace?.edges).toEqual([15, 22.5, 32.5, 47.5]);
    expect(feedPaceGain(pace, 12)).toBeCloseTo(0.95);
    expect(feedPaceGain(pace, 18)).toBeCloseTo(0.82);
    expect(feedPaceGain(pace, 27)).toBeCloseTo(1.25);
    expect(feedPaceGain(pace, 40)).toBeCloseTo(2.25);
    expect(feedPaceGain(pace, 52)).toBeCloseTo(0.68);
    expect(feedPaceGain(pace, 32.5)).toBeCloseTo((1.25 + 2.25) / 2);
  });

  it("multiplies the Vein's .765 feed growth scale", () => {
    const vein = new Sim({ seed: 1, stageId: "vein" });
    const dish = new Sim({ seed: 1, stageId: "dish" });
    vein.setPlayerRadius(40);
    dish.setPlayerRadius(40);
    const unpaced =
      dish.efficiency() / feedPaceGain(dish.stage.feedPace, 40) / (dish.stage.feedGrowthScale ?? 1);
    expect(vein.efficiency()).toBeCloseTo(unpaced * 0.765 * 2.25, 9);
  });
});
