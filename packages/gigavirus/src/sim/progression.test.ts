import { describe, expect, it } from "vite-plus/test";
import { bossDef } from "./bosses.ts";
import { RUN_STAGES, isRunComplete, nextStage, syntheticCarry } from "./progression.ts";
import { Sim } from "./sim.ts";
import { STAGES } from "./stages.ts";
import { TUNING } from "./tuning.ts";

describe("stage registry", () => {
  it("lists stages in order with registered bosses", () => {
    STAGES.forEach((stage, i) => {
      expect(stage.index).toBe(i + 1);
      expect(bossDef(stage.bossSpecies).species).toBe(stage.bossSpecies);
      expect(nextStage(stage.id)).toBe(STAGES[i + 1]);
    });
    expect(nextStage(STAGES.at(-1)!.id)).toBeUndefined();
    expect(nextStage("nowhere")).toBeUndefined();
  });

  it("completes a run after three stages", () => {
    expect(RUN_STAGES).toBe(3);
    expect(isRunComplete(2)).toBe(false);
    expect(isRunComplete(3)).toBe(true);
  });
});

describe("run carry", () => {
  it("keeps mutations, Capsid, score, level and stats but resets size and XP", () => {
    const a = new Sim({ seed: 5 });
    a.applyMutation("flagella");
    a.applyMutation("flagella");
    a.applyMutation("capsid");
    a.applyMutation("dormant");
    a.player.capsid = 2;
    a.player.dormantUsed = true;
    a.player.level = 6;
    a.score = 1234;
    a.run.eaten = 77;
    a.setPlayerRadius(60);
    const carry = a.carryOut();
    const b = new Sim({ seed: carry.seed, carry });
    expect(b.stacks.get("flagella")).toBe(2);
    expect(b.picked).toEqual(["flagella", "flagella", "capsid", "dormant"]);
    expect(b.stats.topSpeedMult).toBeCloseTo(a.stats.topSpeedMult, 9);
    expect(b.player.maxCapsid).toBe(TUNING.capsid.start + 1);
    expect(b.player.capsid).toBe(2);
    expect(b.player.dormantUsed).toBe(true);
    expect(b.score).toBe(1234);
    expect(b.run.eaten).toBe(77);
    expect(b.player.r).toBe(TUNING.startRadius);
    expect(b.player.level).toBe(6);
    expect(b.player.xp).toBe(0);
    expect(b.xpForNextLevel()).toBeCloseTo(TUNING.growth.levelBase, 9);
    expect(b.levelProgress()).toBe(0);
    b.grantXp(TUNING.growth.levelBase + 1);
    expect(b.player.level).toBe(7);
    expect(b.pendingLevels).toBe(1);
  });

  it("builds deterministic synthetic arrivals for later stages", () => {
    expect(syntheticCarry(9, STAGES[0].id)).toBeUndefined();
    const later = STAGES[1];
    if (!later) {
      return;
    }
    const carry = syntheticCarry(9, later.id)!;
    expect(carry).toEqual(syntheticCarry(9, later.id));
    expect(carry.run.stagesCleared).toBe(1);
    expect(carry.picked.length).toBeGreaterThanOrEqual(5);
  });
});
