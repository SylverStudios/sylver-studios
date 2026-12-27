/** Each environment's music. Plain data, so it can be composed and tested without a browser. */
import type { Song } from "../groove/band.ts";

const Am = { root: 45, pad: [57, 60, 64], tune: [69, 72, 76, 81] };
const F = { root: 41, pad: [57, 60, 65], tune: [69, 72, 77, 81] };
const C = { root: 48, pad: [55, 60, 64], tune: [72, 76, 79, 84] };
const G = { root: 43, pad: [55, 59, 62], tune: [71, 74, 79, 83] };

/** The training yard: a steady kit and a bright tune. */
export const YARD: Song = {
  chords: [Am, F, C, G],
  drums: [
    { voice: "sword", grid: "8.......7.....4.", level: 0.22, soft: true },
    { voice: "shield", grid: "....6.......6...", level: 0.34, soft: true },
    { voice: "hat", grid: "8.4.7.4.8.4.7.4.", level: 0.48 },
  ],
  bass: { voice: "bass", grid: "9.....5.8...6...", level: 0.098 },
  harmony: {
    pad: { voice: "choir", level: 0.087 },
    stabs: { voice: "pluck", grid: "....7.......7.6.", level: 0.189 },
  },
  melody: {
    voice: "chime",
    level: 0.385,
    bars: ["2.....1.2...3...", "2.....1.0.......", "0...1...2.....1.", "2...1...0...1..."],
  },
};

const Dm = { root: 38, pad: [57, 62, 65], tune: [69, 74, 77, 81] };
const Bb = { root: 46, pad: [58, 62, 65], tune: [70, 74, 77, 82] };
const Cn = { root: 48, pad: [55, 60, 64], tune: [72, 76, 79, 84] };

/** The night yard: low drums and a slower, rounder tune. */
export const NIGHT_YARD: Song = {
  chords: [Dm, Bb, Cn, Dm],
  drums: [
    { voice: "don", grid: "7.......5..4....", level: 0.3, soft: true },
    { voice: "ka", grid: "....5.......5...", level: 0.45, soft: true },
    { voice: "shime", grid: "..3...3...3...3.", level: 0.65, soft: true },
  ],
  bass: { voice: "bass", grid: "9.......6.....5.", level: 0.108 },
  harmony: {
    pad: { voice: "choir", level: 0.09 },
    stabs: { voice: "chime", grid: "......6.......6.", level: 0.119 },
  },
  melody: {
    voice: "pluck",
    level: 0.75,
    bars: ["0...2...3.2.1...", "1.......2...3...", "3...2...1...2...", "0...........1..."],
  },
};
