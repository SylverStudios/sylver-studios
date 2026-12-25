import { describe, expect, it } from "vite-plus/test";
import { CardBand } from "./cardBand.ts";
import type { Box } from "./fitPlan.ts";

/** 393x681 @3: the card under CRITICAL MASS and the Frenzy line, and in the lower fallback band over DASH. */
const UPPER: Box = { x: 282, y: 380, w: 616, h: 165 };
const LOWER: Box = { x: 350, y: 1330, w: 480, h: 165 };
const GAP = 20;
/** Where the growth banner draws: the band under the objective label, which the Frenzy tally shares. */
const GROWTH: Box = { x: 330, y: 360, w: 520, h: 120 };
/** The unlock / NEW MUTATION toast just over the controls. */
const TOAST: Box = { x: 0, y: 1400, w: 1179, h: 230 };

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const family = (t: string) => t.replaceAll(/\d+/g, "#");

function band(): CardBand<string, string, string> {
  return new CardBand<string, string, string>();
}

describe("the class card owns its band", () => {
  it("Dish: a TIER banner on screen when ROTIFER shows leaves at once and plays after the card", () => {
    const b = band();
    b.open(UPPER, GAP);
    b.yieldGrowth(family("TIER 2"), "TIER 2");
    expect(b.close().growth).toEqual(["TIER 2"]);
  });

  it("Vein: FRENZY celebrations and a TIER that fire during the card wait; the celebration plays once, latest", () => {
    const b = band();
    b.open(UPPER, GAP);
    expect(b.score("FRENZY x20!")).toBe(false);
    expect(b.growth(family("TIER 3"), "TIER 3")).toBe(false);
    expect(b.score("FRENZY x30!")).toBe(false);
    const out = b.close();
    expect(out.growth).toEqual(["TIER 3"]);
    expect(out.score).toBe("FRENZY x30!");
  });

  it("Cortex: CYTOKINE STORM during MICROGLIA is queued, never dropped", () => {
    const b = band();
    b.open(UPPER, GAP);
    expect(b.growth(family("CYTOKINE STORM"), "CYTOKINE STORM")).toBe(false);
    expect(b.close().growth).toEqual(["CYTOKINE STORM"]);
  });

  it("lower band: a NEW MUTATION toast that would sit on the card waits; one clear of the upper card shows", () => {
    const low = band();
    low.open(LOWER, GAP);
    expect(low.toast(TOAST, "FEEDING OVERDRIVE")).toBe(false);
    expect(low.close().toasts).toEqual(["FEEDING OVERDRIVE"]);
    const up = band();
    up.open(UPPER, GAP);
    expect(up.toast(TOAST, "FEEDING OVERDRIVE")).toBe(true);
    expect(up.close().toasts).toEqual([]);
  });

  it("queues growth banners in the order they came, one per family at its latest value, the yielded one first", () => {
    const b = band();
    b.open(UPPER, GAP);
    b.yieldGrowth(family("OVERDRIVE"), "OVERDRIVE");
    b.growth(family("TIER 2"), "TIER 2");
    b.growth(family("CYTOKINE STORM"), "CYTOKINE STORM");
    b.growth(family("SINGULARITY"), "SINGULARITY");
    b.growth(family("TIER 3"), "TIER 3");
    expect(b.close().growth).toEqual(["OVERDRIVE", "CYTOKINE STORM", "SINGULARITY", "TIER 3"]);
  });

  it("coalesces every score celebration during the card into the latest, and a shown one yields to a newer", () => {
    const b = band();
    b.open(UPPER, GAP);
    b.yieldScore("FRENZY x10!");
    expect(b.close().score).toBe("FRENZY x10!");
    b.open(UPPER, GAP);
    b.yieldScore("FRENZY x10!");
    for (const n of [20, 25, 30]) {
      b.score(`FRENZY x${n}!`);
    }
    expect(b.close().score).toBe("FRENZY x30!");
    expect(b.close()).toEqual({ growth: [], score: null, toasts: [] });
  });

  it("shows everything at once when no card is up", () => {
    const b = band();
    expect(b.growth("TIER #", "TIER 2")).toBe(true);
    expect(b.score("FRENZY x30!")).toBe(true);
    expect(b.toast(TOAST, "X")).toBe(true);
    expect(b.centre(GROWTH)).toBe(0);
  });

  it("no HUD text's rectangle meets the card's while it is up, wherever card and texts land", () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const kinds = ["growth", "score", "toast", "centre"] as const;
    for (let n = 0; n < 4000; n++) {
      const card = { x: rnd() * 600, y: 300 + rnd() * 1300, w: 200 + rnd() * 560, h: 165 };
      const b = band();
      b.open(card, GAP);
      const text = {
        x: rnd() * 900,
        y: 250 + rnd() * 1600,
        w: 100 + rnd() * 700,
        h: 60 + rnd() * 180,
      };
      const kind = kinds[Math.floor(rnd() * kinds.length)] ?? "centre";
      if (kind === "centre") {
        expect(hits({ ...text, y: text.y + b.centre(text) }, card)).toBe(false);
      } else if (kind === "toast") {
        expect(b.toast(text, String(n)) && hits(text, card)).toBe(false);
      } else if (kind === "score") {
        expect(b.score(String(n))).toBe(false);
      } else {
        expect(b.growth(String(n), String(n))).toBe(false);
      }
    }
  });
});
