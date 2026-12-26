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
 * A sound is the name of a voice from the main game's drum kit and "+" plays several together.
 * "@" tunes one: a MIDI note for pluck, chime, choir and bass, a playback speed for the rest.
 */

export type Hero = "tank" | "archer";
export type Button = "F" | "J";

export interface Combo {
  id: string;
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
    hero: "tank",
    F: "x==.",
    J: "..x.",
    damage: [0, 2],
    sound: ["guard", "shield+heavy"],
  },
  // Beat 3 stays silent, then "3 &" and 4. It follows a bang on 1 and 2.
  {
    id: "late",
    hero: "tank",
    after: "bang",
    half: 2,
    J: ".xx.",
    damage: [1.5, 2],
    sound: ["tomMid+sword", "heavy+tomFloor"],
  },
  { id: "block", hero: "tank", F: "x===", damage: [0], sound: ["guard"] },
  { id: "wall", hero: "tank", F: "x=== ====", damage: [0], sound: ["guard"] },

  {
    id: "rattle",
    hero: "tank",
    advanced: true,
    J: "xxx.",
    damage: [1, 0.5, 1.5],
    sound: ["sword", "tomHigh", "sword+tomFloor"],
  },
  {
    id: "double-bang",
    hero: "tank",
    advanced: true,
    F: "x==.",
    J: "..xx",
    damage: [0, 2, 1.5],
    sound: ["guard", "shield+heavy", "shield+tomFloor"],
  },
  {
    id: "march",
    hero: "tank",
    advanced: true,
    crash: true,
    J: "x.x. xxx.",
    damage: [1, 1, 1, 1, 3],
    sound: ["sword", "sword", "tomHigh", "tomMid", "heavy+tomFloor"],
  },
  {
    id: "anvil",
    hero: "tank",
    advanced: true,
    crash: true,
    F: ".... x==.",
    J: "x.x. ..x.",
    damage: [1, 1, 0, 4],
    sound: ["sword", "sword", "guard", "shield+heavy+odaiko"],
  },

  /* ---- archer ---- */
  {
    id: "shot",
    hero: "archer",
    F: "x...",
    J: "..x.",
    damage: [0, 1],
    sound: ["sticks@1.3", "arrow+pluck@64"],
  },
  {
    id: "twin",
    hero: "archer",
    F: "xx..",
    J: "..x.",
    damage: [0, 0, [0.75, 0.75]],
    sound: ["sticks@1.3", "sticks@1.7", "arrow+pluck@67+pluck@72"],
  },

  {
    id: "snap",
    hero: "archer",
    advanced: true,
    F: "x...",
    J: ".x..",
    damage: [0, 1],
    sound: ["sticks@1.3", "arrow+pluck@71"],
  },
  {
    id: "flurry",
    hero: "archer",
    advanced: true,
    F: "x.x.",
    J: ".x.x",
    damage: [0, 1, 0, 1.5],
    sound: ["sticks@1.3", "arrow+pluck@64", "sticks@1.7", "arrow+pluck@72+tomHigh"],
  },
  // Nock two on "1 &", wait, then loose one on 3 and one on 4.
  {
    id: "volley",
    hero: "archer",
    advanced: true,
    crash: true,
    F: "xx.. ....",
    J: ".... x.x.",
    damage: [0, 0, 1.5, 3],
    sound: ["sticks@1.3", "sticks@1.7", "arrow+pluck@67", "arrow+pluck@76+tomFloor"],
  },
  // Draw on 1, hold the string all the way, loose on 4.
  {
    id: "longbow",
    hero: "archer",
    advanced: true,
    crash: true,
    F: "x=== ===.",
    J: ".... ..x.",
    damage: [0, 4],
    sound: ["sticks@0.8+choir@76", "arrow@0.6+pluck@52+odaiko"],
  },
];

/** A press that is not part of a combo but still counts: the tank's plain attack on any beat. */
export const STRIKES: Partial<Record<Hero, { J: string; damage: number; sound: string }>> = {
  tank: { J: "x.x.", damage: 1, sound: "sword" },
};

/** The other noises. */
export const SOUNDS = {
  guard: "guard",
  nock: "sticks@1.3",
  /** A tank's attack off the beat. */
  whiff: "thud@1.5",
  /** A bow with no arrow on it. */
  dry: "sticks@0.7",
  /** An arrow loosed at the wrong time. */
  wobble: "arrow@0.7+thud",
  /** Arrows everywhere. */
  fumble: "tomHigh+sticks@1.6",
  /** Presses while she is picking them up. */
  scramble: "sticks@2",
  /** On top of the last press when a combo is finished. */
  small: "bell",
  big: "crash+tomFloor",
  crash: "crash+odaiko+impact",
};
