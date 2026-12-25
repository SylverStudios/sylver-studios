import type { BossId, Form } from "../contract.ts";

/** Every number the simulation uses that is not a chart. Times are in beats unless named ms. */
export interface Rules {
  windows: { early: number; late: number; perfect: number };
  /** An early press closer than this is held to sound on the beat. */
  snapMs: number;
  /** Two pads this close together, either order, count as both at once. */
  flamMs: number;
  /** A press that matches no note closes its pad for this long. */
  closed: number;
  countIn: number;
  windup: number;
  hp: number;
  crash: Record<Form, number>;
  /** In the first minute a crash that lands only stings. */
  lessonCrash: number;
  mend: number;
  bossHp: Record<BossId, Record<Form, number>>;
  /** Damage a perfect bar is worth at force 1. Split evenly over the bar's notes. */
  bar: { tank: number; partner: number };
  force: { attack: number; guard: number; fill: number; solo: number };
  /** A fill lands again on the next 1: its own worth times this, per player who held. */
  payoff: { fill: number; solo: number };
  hold: number;
  /** How often the bots hit. */
  partners: { archer: number; healer: number };
  /** Moves the music and the lights. Fire at the end of the thin phrase earns the solo. */
  flow: {
    perfect: number;
    good: number;
    miss: number;
    stray: number;
    partner: number;
    hole: number;
    /** A short song has to warm up faster. */
    pace: Record<Form, number>;
    tiers: Array<number>;
    slack: number;
  };
}

export const RULES: Rules = {
  windows: { early: 0.25, late: 0.25, perfect: 0.1 },
  snapMs: 35,
  flamMs: 80,
  closed: 1,
  countIn: 4,
  windup: 4,
  hp: 100,
  crash: { 24: 50, 12: 55 },
  lessonCrash: 25,
  mend: 6,
  bossHp: { gate: { 24: 1330, 12: 640 }, moth: { 24: 1330, 12: 640 } },
  bar: { tank: 24, partner: 12 },
  force: { attack: 2, guard: 1, fill: 2, solo: 2 },
  payoff: { fill: 2, solo: 2 },
  hold: 0.75,
  partners: { archer: 0.9, healer: 0.9 },
  flow: {
    perfect: 0.022,
    good: 0.014,
    miss: 0.075,
    stray: 0.05,
    partner: 0.004,
    hole: 0.02,
    pace: { 24: 1, 12: 1.8 },
    tiers: [0.2, 0.5, 0.85],
    slack: 0.1,
  },
};

export const TEMPOS = [80, 96, 116];
