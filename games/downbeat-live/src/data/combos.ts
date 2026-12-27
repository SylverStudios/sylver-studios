import type { ChartNote, ComboId, HealerCombo, Key, KitId, Seat, TankCombo } from "../contract.ts";

/**
 * A combo is a tree: each note names what may follow it. Today every path is a single line; a later
 * weapon set can give a note two followers and let the press choose between them.
 */
export interface Node extends ChartNote {
  next: Array<Node>;
}
export interface Combo {
  id: ComboId;
  /** The input on a 1 that opens it. */
  key: Key;
  bars: number;
  /** The first note, on the 1. */
  open: Node;
}
export type WeaponSet = Record<TankCombo, Combo>;
export type HealerSet = Record<HealerCombo, Combo>;

type Step = [step: number, key: Key, voice: string, accent: number, extra?: Partial<ChartNote>];

function line(steps: Array<Step>): Node {
  const nodes: Array<Node> = steps.map(([step, key, voice, accent, extra]) => ({
    step,
    key,
    voice,
    accent,
    ...extra,
    next: [],
  }));
  for (let i = 1; i < nodes.length; i++) {
    nodes[i - 1].next.push(nodes[i]);
  }
  return nodes[0];
}

const combo = (id: ComboId, key: Key, bars: number, steps: Array<Step>): Combo => ({
  id,
  key,
  bars,
  open: line(steps),
});

const hold = (beats: number) => ({ hold: beats });
const bang = { guarded: true };

/** Steps run through both bars of a solo: 4 is the second bar's 1. */
export const WEAPON_SETS: Record<KitId, WeaponSet> = {
  // Sword and shield: three even cuts and a heavy one; bang on 2, bang-bang on 4.
  shield: {
    offence: combo("offence", "light", 1, [
      [0, "light", "sword", 0.85],
      [1, "light", "sword", 0.75],
      [2, "light", "sword", 0.85],
      [3, "heavy", "heavy", 1],
    ]),
    defence: combo("defence", "guard", 1, [
      [0, "guard", "guard", 0.8, hold(1.5)],
      [1, "light", "shield", 1, bang],
      [2, "guard", "guard", 0.8, hold(1.75)],
      [3, "light", "shield", 0.85, bang],
      [3.5, "light", "shield", 1, bang],
    ]),
    solo: combo("solo", "heavy", 2, [
      [0, "heavy", "heavy", 1],
      [1, "light", "tomHigh", 0.85],
      [2, "light", "tomMid", 0.9],
      [3, "heavy", "heavy", 1],
      [4, "light", "sword", 0.85],
      [5, "light", "sword", 0.75],
      [6, "light", "sword", 0.85],
      [7, "heavy", "tomFloor", 1],
    ]),
  },
  // Twin maces: the same three openings and jobs, swung like a taiko: the middle comes on the off-beat.
  mace: {
    offence: combo("offence", "light", 1, [
      [0, "light", "don", 0.95],
      [1.5, "light", "don", 0.75],
      [2, "light", "don", 0.95],
      [3, "heavy", "ko", 1],
    ]),
    defence: combo("defence", "guard", 1, [
      [0, "guard", "block", 0.85, hold(1.75)],
      [1, "light", "ka", 0.9, bang],
      [1.5, "light", "ka", 1, bang],
      [2, "guard", "block", 0.8, hold(1.5)],
      [3, "light", "ko", 1, bang],
    ]),
    solo: combo("solo", "heavy", 2, [
      [0, "heavy", "ko", 1],
      [1.5, "light", "don", 0.75],
      [2, "light", "don", 0.95],
      [3, "heavy", "ko", 1],
      [4, "light", "don", 0.95],
      [5.5, "light", "don", 0.75],
      [6, "light", "don", 0.95],
      [7, "heavy", "ko", 1],
    ]),
  },
};

const bell = (step: number, key: Key, tone: number, extra?: Partial<ChartNote>): Step => [
  step,
  key,
  "chime",
  0.9,
  { tone, ...extra },
];

/**
 * The healer's bells, whatever the tank swings. One rhythm to remember: 1, then the two "ands" after
 * 2 and 3, mostly between the tank's own strokes. Light rings it as Mend; a hold rings it as Ward.
 */
export const HEALER: HealerSet = {
  mend: combo("mend", "light", 1, [
    bell(0, "light", 0),
    bell(1.5, "light", 1),
    bell(2.5, "light", 2),
  ]),
  ward: combo("ward", "guard", 1, [
    bell(0, "guard", 0, hold(3)),
    bell(1.5, "light", 2, bang),
    bell(2.5, "light", 3, bang),
  ]),
  dome: combo("dome", "heavy", 2, [
    bell(0, "heavy", 0),
    bell(1.5, "light", 1),
    bell(2.5, "light", 2),
    bell(4, "light", 1),
    bell(5.5, "light", 2),
    bell(6.5, "heavy", 3),
  ]),
};

/** The notes along a combo's line, without the tree. */
export function notesOf({ open }: Combo): Array<ChartNote> {
  const notes: Array<ChartNote> = [];
  for (let node: Node | undefined = open; node; node = node.next[0]) {
    const { next: _, ...note } = node;
    notes.push(note);
  }
  return notes;
}

/** The notes of one bar of a combo, steps 0..4. */
export const barOf = (set: Combo, bar: number) =>
  notesOf(set).flatMap((note) =>
    note.step >= bar * 4 && note.step < bar * 4 + 4 ? [{ ...note, step: note.step - bar * 4 }] : [],
  );

export const MODE_OF = {
  offence: "attack",
  defence: "guard",
  solo: "solo",
  mend: "attack",
  ward: "guard",
  dome: "solo",
} as const;

/** Each character's openings: the usual one first, then the shield, then the one that is earned. */
export const OPENINGS: Record<Seat, Array<ComboId>> = {
  tank: ["offence", "defence", "solo"],
  healer: ["mend", "ward", "dome"],
};

export const isHealerCombo = (id: ComboId): id is HealerCombo => Object.hasOwn(HEALER, id);

export const comboOf = (kit: KitId, id: ComboId) =>
  isHealerCombo(id) ? HEALER[id] : WEAPON_SETS[kit][id];
