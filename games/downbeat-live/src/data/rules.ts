import type { BossId, Form, HealerCombo } from "../contract.ts";

/** Every number the simulation uses that is not a chart. Times are in beats unless named ms. */
export interface Rules {
  windows: { early: number; late: number; perfect: number };
  /** An early press closer than this is held to sound on the beat. */
  snapMs: number;
  /** A press that matches no note closes its pad for this long. */
  closed: number;
  countIn: number;
  windup: number;
  hp: number;
  /** Party health lost for each pip of a crash that no stack stops. */
  pip: number;
  /** In the first minute a crash that lands only stings. */
  lessonCrash: number;
  mend: number;
  bossHp: Record<BossId, Record<Form, number>>;
  /** Damage a bar is worth at force 1. Split evenly over the bar's notes. */
  bar: { tank: number; partner: number };
  force: { offence: number; defence: number; solo: number };
  /** Extra damage for a bar with every note hit, as a share of the bar at its force. */
  clean: number;
  /** How much harder the tank hits in the archer's support bar. */
  support: number;
  /** Bangs a defence bar needs to earn its stack. */
  bangs: number;
  stacks: { max: number; bars: number };
  /** Clean combos that earn the solo. */
  soloNeed: number;
  /** A person's healer. */
  healer: {
    /** Damage a bar of each is worth, as a share of a partner's bar. */
    force: Record<HealerCombo, number>;
    /** Party health a whole Mend bar gives back, split over its bells. */
    mend: number;
    /** Ward bells that must ring to make a ward. */
    bells: number;
    /** The boss's health with her at the keys and the bot tank beside her, as a share of his own. */
    boss: number;
  };
  /** The tank nobody is playing. */
  bot: {
    accuracy: number;
    /** His damage, as a share of a person's. */
    force: number;
    /** How often he forgets to defend at all when pips are still needed. */
    forget: number;
    /** How often he takes every pip on himself. Otherwise he takes one. */
    all: number;
    /** How often he defends with nothing coming. */
    bank: number;
  };
  /** How often the bots hit. */
  partners: { archer: number; healer: number };
  /** Moves the music and the lights. */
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
  closed: 1,
  countIn: 4,
  windup: 4,
  hp: 100,
  pip: 27,
  lessonCrash: 27,
  mend: 6,
  bossHp: { gate: { 24: 1100, 12: 650 }, moth: { 24: 1100, 12: 650 } },
  bar: { tank: 24, partner: 12 },
  force: { offence: 2, defence: 0.5, solo: 2.5 },
  clean: 0.25,
  support: 1.5,
  bangs: 2,
  stacks: { max: 3, bars: 8 },
  soloNeed: 4,
  healer: {
    force: { mend: 2, ward: 0, dome: 1 },
    mend: 9,
    bells: 2,
    boss: 1.35,
  },
  bot: { accuracy: 0.85, force: 0.85, forget: 0.45, all: 0.25, bank: 0.1 },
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
