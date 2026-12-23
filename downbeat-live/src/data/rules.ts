import type { Move } from "../contract.ts";

/** Every number the simulation uses that is not a chart or a boss. Times are in beats. */
export interface Rules {
  windows: { early: number; late: number; perfect: number };
  /** Late presses resolve on the first of these offsets at or after the press. */
  lateSnaps: Array<number>;
  /** Boss damage waits this long after its call so late presses still count. */
  impactDelay: number;
  countIn: number;
  strike: number;
  force: { attack: number; brace: number; fill: number; solo: number };
  /** Share of boss damage that gets through in each mode. */
  taken: { attack: number; brace: number; fill: number; solo: number };
  hp: number;
  setBars: number;
  /** Keys that may replace the written note on a step. */
  inserts: Array<{ key: "e" | "r"; step: number; move: Move; cooldown: number }>;
  /** Display only. Hits raise the level and misses drop it. */
  flow: { perfect: number; good: number; miss: number; tiers: Array<number>; slack: number };
}

/** Same fractions of a beat as the rolling Tank Study: 185, 180 and 70 ms at 116 BPM. */
const at116 = (ms: number) => (ms * 116) / 60_000;

export const RULES: Rules = {
  windows: { early: at116(185), late: at116(180), perfect: at116(70) },
  lateSnaps: [0.25, 0.375],
  impactDelay: 0.375,
  countIn: 4,
  strike: 6,
  force: { attack: 2, brace: 1, fill: 3, solo: 3 },
  taken: { attack: 1, brace: 0.25, fill: 1, solo: 1 },
  hp: 100,
  setBars: 16,
  inserts: [
    { key: "e", step: 0, move: "switch", cooldown: 0 },
    { key: "r", step: 0, move: "fill", cooldown: 3 },
  ],
  flow: { perfect: 0.05, good: 0.03, miss: 0.15, tiers: [0.2, 0.5, 0.85], slack: 0.06 },
};

export const TEMPOS = [80, 96, 116];
