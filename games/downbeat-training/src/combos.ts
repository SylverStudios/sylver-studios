/**
 * Every combo, one entry each. To add or change one, edit this file and run the build.
 *
 * A pattern is one character per half beat, four for half a bar and eight for a whole one:
 *
 *     step    . . . .     that is    1 & 2 &    (or 3 & 4 &)
 *     "x"     press here
 *     "="     keep holding
 *     "."     nothing
 *
 * F is the left button (tank: shield, archer: nock). J is the right one (attack, shoot).
 * `damage` and `sound` have one entry per "x", in time order, F before J on the same step.
 * A list as a damage entry is several hits at once (two arrows: [0.75, 0.75]).
 * A sound is the name of a voice from `instruments.ts` and "+" plays several together; a voice named
 * twice is strummed. After "@", pluck, tink, bell and draw take steps up the bar's chord, which keeps
 * them in tune with the groove, and the rest take a playback speed.
 */

export type Hero = "tank" | "archer";
export type Button = "F" | "J";

export interface Combo {
  id: string;
  /** Shown in the list of combos. */
  name: string;
  hero: Hero;
  /** Only in Advanced free play. */
  advanced?: true;
  F?: string;
  J?: string;
  damage: Array<number | Array<number>>;
  sound: Array<string>;
  /** Only straight after this combo, in the half bar before. */
  after?: string;
  /** Only starting on beat 1 (first half) or beat 3 (second half). */
  half?: 1 | 2;
  /** Ends on a cymbal crash. */
  crash?: true;
}

export const COMBOS: Array<Combo> = [
  /* ---- tank ---- */
  {
    id: "bang",
    name: "Shield Bang",
    hero: "tank",
    F: "x==.",
    J: "..x.",
    damage: [0, 2],
    sound: ["plate", "knock+tink@2"],
  },
  // Beat 3 stays silent, then "3 &" and 4. It follows a bang on 1 and 2.
  {
    id: "late",
    name: "Late Finish",
    hero: "tank",
    after: "bang",
    half: 2,
    J: ".xx.",
    damage: [1.5, 2],
    sound: ["drum+tink@1", "knock+tink@3"],
  },
  { id: "block", name: "Block", hero: "tank", F: "x===", damage: [0], sound: ["plate"] },
  { id: "wall", name: "Wall", hero: "tank", F: "x=== ====", damage: [0], sound: ["plate"] },

  {
    id: "rattle",
    name: "Rattle",
    hero: "tank",
    advanced: true,
    J: "xxx.",
    damage: [1, 0.5, 1.5],
    sound: ["drum+tink", "drum@1.25", "knock+tink@2"],
  },
  {
    id: "double-bang",
    name: "Double Bang",
    hero: "tank",
    advanced: true,
    F: "x==.",
    J: "..xx",
    damage: [0, 2, 1.5],
    sound: ["plate", "knock+tink@2", "knock+tink@3"],
  },
  {
    id: "march",
    name: "March",
    hero: "tank",
    advanced: true,
    crash: true,
    J: "x.x. xxx.",
    damage: [1, 1, 1, 1, 3],
    sound: ["drum+tink", "drum+tink@1", "drum@1.25", "drum@1.4", "knock+tink@3"],
  },
  {
    id: "anvil",
    name: "Anvil",
    hero: "tank",
    advanced: true,
    crash: true,
    F: ".... x==.",
    J: "x.x. ..x.",
    damage: [1, 1, 0, 4],
    sound: ["drum+tink", "drum+tink@1", "plate", "knock+tink@3"],
  },

  /* ---- archer ---- */
  {
    id: "shot",
    name: "Shot",
    hero: "archer",
    F: "x...",
    J: "..x.",
    damage: [0, 1],
    sound: ["tap", "pluck+bow"],
  },
  {
    id: "twin",
    name: "Twin Shot",
    hero: "archer",
    F: "xx..",
    J: "..x.",
    damage: [0, 0, [0.75, 0.75]],
    sound: ["tap", "tap@1.2", "pluck+pluck@2+bow"],
  },

  {
    id: "snap",
    name: "Snap",
    hero: "archer",
    advanced: true,
    F: "x...",
    J: ".x..",
    damage: [0, 1],
    sound: ["tap", "pluck@1+bow"],
  },
  {
    id: "flurry",
    name: "Flurry",
    hero: "archer",
    advanced: true,
    F: "x.x.",
    J: ".x.x",
    damage: [0, 1, 0, 1.5],
    sound: ["tap", "pluck+bow", "tap@1.2", "pluck@2+bow"],
  },
  // Nock two on "1 &", wait, then loose one on 3 and one on 4.
  {
    id: "volley",
    name: "Volley",
    hero: "archer",
    advanced: true,
    crash: true,
    F: "xx.. ....",
    J: ".... x.x.",
    damage: [0, 0, 1.5, 3],
    sound: ["tap", "tap@1.2", "pluck+bow", "pluck@1+pluck@3+bow"],
  },
  // Draw on 1, hold the string all the way, loose on 4.
  {
    id: "longbow",
    name: "Longbow",
    hero: "archer",
    advanced: true,
    crash: true,
    F: "x=== ===.",
    J: ".... ..x.",
    damage: [0, 4],
    sound: ["tap+draw", "pluck@-3+pluck@1+bow"],
  },
];

/** A press that is not part of a combo but still counts: the tank's plain attack on any beat. */
export const STRIKES: Partial<
  Record<Hero, { name: string; J: string; damage: number; sound: string }>
> = {
  tank: { name: "Strike", J: "x.x.", damage: 1, sound: "drum+tink" },
};

/** The pattern shown and played before the count, one for each fighter. */
export const INTROS: Record<Hero, string> = { tank: "bang", archer: "shot" };

/** The other noises. */
export const SOUNDS = {
  /** The shield and the nock while the groove counts in. */
  guard: "plate",
  nock: "tap",
  /** A tank's attack off the beat. */
  whiff: "thud",
  /** A bow with no arrow on it. */
  dry: "tap@0.7",
  /** An arrow loosed at the wrong time. */
  wobble: "sag+bow",
  /** Arrows everywhere. */
  fumble: "tap@1.1+tap@0.9+tap@0.75+sag",
  /** Presses while she is picking them up. */
  scramble: "tap@1.4",
  /** A moment after the last press, when a combo is finished. */
  small: "",
  big: "bell@2",
  crash: "shimmer+bell@0+bell@2+bell@3",
};
