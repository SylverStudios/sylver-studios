import { describe, expect, it } from "vite-plus/test";
import { MUTATIONS, rollDraft, rollEvolutions } from "./mutations.ts";
import { Rng } from "./rng.ts";
import { deriveStats } from "./stats.ts";

describe("mutation pool", () => {
  it("lists every mutation from the design with unique ids", () => {
    const ids = MUTATIONS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(30);
  });

  it("implements the slice set", () => {
    const required = [
      "flagella",
      "cilia",
      "enzymes",
      "capsid",
      "twitch",
      "chemotaxis",
      "metabolism",
      "receptor",
      "lysis",
      "aura",
      "spores",
      "regen",
      "molt",
      "second_wind",
      "mitosis",
      "gigantism",
      "dormant",
      "apex",
      "storm",
      "titan",
    ];
    for (const id of required) {
      expect(MUTATIONS.find((m) => m.id === id)?.implemented, id).toBe(true);
    }
  });

  it("offers distinct implemented non-maxed picks", () => {
    const rng = new Rng(7);
    const stacks = new Map([["flagella", 5]]);
    for (let i = 0; i < 200; i++) {
      const offer = rollDraft(rng, stacks, 1, 3);
      expect(offer).toHaveLength(3);
      expect(new Set(offer.map((m) => m.id)).size).toBe(3);
      for (const m of offer) {
        expect(m.implemented).toBe(true);
        expect(m.rarity).not.toBe("evolution");
        expect(m.id).not.toBe("flagella");
      }
    }
  });

  it("weights commons most often in stage 1", () => {
    const rng = new Rng(11);
    const counts = { common: 0, rare: 0, epic: 0, evolution: 0 };
    for (let i = 0; i < 3000; i++) {
      const [first] = rollDraft(rng, new Map(), 1, 1);
      counts[first.rarity]++;
    }
    expect(counts.common / 3000).toBeGreaterThan(0.58);
    expect(counts.common / 3000).toBeLessThan(0.72);
    expect(counts.epic / 3000).toBeGreaterThan(0.03);
    expect(counts.epic / 3000).toBeLessThan(0.11);
  });

  it("offers the three implemented evolutions once each", () => {
    const offer = rollEvolutions(new Rng(3), new Map(), 3);
    expect(offer.map((m) => m.id).sort()).toEqual(["apex", "storm", "titan"]);
  });

  it("derives stacked stats", () => {
    const s = deriveStats(
      new Map([
        ["receptor", 3],
        ["twitch", 2],
        ["second_wind", 1],
        ["regen", 2],
        ["capsid", 1],
        ["titan", 1],
        ["gigantism", 1],
      ]),
    );
    expect(s.edibleMult).toBeCloseTo(1.24);
    expect(s.lungeCooldown).toBeCloseTo(2.5 * 0.85 * 0.85);
    expect(s.lungeCharges).toBe(2);
    expect(s.regenEvery).toBe(32);
    expect(s.maxCapsidBonus).toBe(3);
    expect(s.biomassMult).toBeCloseTo(1.2);
    expect(s.topSpeedMult).toBeCloseTo(0.92);
  });
});
