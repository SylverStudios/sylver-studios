import type { ChartNote, Density, KitCharts, KitId, Phrase } from "../contract.ts";

/** Compact form: "0q 1w 1.5q" is Q on the 1, W on the 2, Q on the and of 2. */
function phrase(notes: string, bars = 1): Phrase {
  return {
    bars,
    notes: notes.split(" ").map((text): ChartNote => {
      const step = Number(text.slice(0, -1));
      return { step, key: text.endsWith("q") ? "q" : "w", accent: step === 0 ? 1 : 0.8 };
    }),
  };
}

/** Phase 1 has one density. The percussion charts will fill in 1 and 3. */
function every(notes: string): Record<Density, Phrase> {
  const only = phrase(notes);
  return { 1: only, 2: only, 3: only };
}

const shield = every("0q 1w 2q 3w");
const mace = every("0q 1w 1.5q 3q 3.5w");
const shieldFill = every("0q 1w 2.5q 3w");
const maceFill = every("0q 1w 1.5q 3w 3.5q");

export const CHARTS: Record<KitId, KitCharts> = {
  shield: { attack: shield, brace: shield, fill: shieldFill, solo: shieldFill },
  mace: { attack: mace, brace: mace, fill: maceFill, solo: maceFill },
};
