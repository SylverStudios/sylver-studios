import type { Actor, Answer, BossId, CallId, Target } from "../contract.ts";

export interface Call {
  id: CallId;
  actor: Actor;
  target: Target;
  answer: Answer | null;
  /** Step of its bar the call lands on. */
  step: number;
  /** Beats of windup before it lands. */
  lead: number;
  /** Strike multiplier for the rest of the bar. */
  bonus?: number;
  heal?: number;
  damage?: number;
  /** Playing this key on this step instead of the written note cancels the damage. */
  interrupt?: { step: number; key: "q" | "w"; bonus: number; cooldown: number };
}

export const CALLS = {
  rally: {
    id: "rally",
    actor: "healer",
    target: "tank",
    answer: "attack",
    step: 1,
    lead: 1,
    bonus: 1.5,
    heal: 6,
  },
  opening: {
    id: "opening",
    actor: "archer",
    target: "boss",
    answer: "attack",
    step: 3,
    lead: 1,
    bonus: 1.75,
  },
  slam: {
    id: "slam",
    actor: "boss",
    target: "party",
    answer: "brace",
    step: 2,
    lead: 3,
    damage: 32,
  },
  charge: {
    id: "charge",
    actor: "boss",
    target: "party",
    answer: "interrupt",
    step: 1,
    lead: 2,
    damage: 25,
    interrupt: { step: 1, key: "q", bonus: 1.75, cooldown: 2 },
  },
} satisfies Record<string, Call>;

export interface Boss {
  hp: number;
  /** Fixed first bars, then the verse shuffled again and again. One call per bar. */
  opener: Array<CallId>;
  verse: Array<CallId>;
}

export const BOSSES: Record<BossId, Boss> = {
  gate: {
    hp: 480,
    opener: ["rally", "opening"],
    verse: ["slam", "charge", "rally", "opening", "slam"],
  },
  moth: {
    hp: 460,
    opener: ["rally", "opening"],
    verse: ["charge", "opening", "slam", "charge", "rally"],
  },
};
