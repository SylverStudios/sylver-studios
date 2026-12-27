/** The pieces that can be put one after another. */
import type { Song } from "../../src/groove/band.ts";
import { BARS, NIGHT, YARD } from "./facts.ts";
import { sticks } from "./songs.ts";
import type { Mask } from "./songs.ts";

export type Kind = "count" | "yard" | "night" | "mine" | "intro" | "warning" | "break" | "finale";

export interface Block {
  kind: Kind;
  layers: Mask;
}

export interface Piece {
  name: string;
  bars: number;
  song: Song;
  /** Which of the three labels on the page it carries. */
  status: "now" | "planned" | "idea";
  /** Its layers can be switched. */
  layered: boolean;
}

const HOLD = sticks("3.......3.......", 0.4);
const slot = (name: string): Piece => ({
  name,
  bars: BARS,
  song: HOLD,
  status: "planned",
  layered: false,
});

export const PIECES: Record<Kind, Piece> = {
  count: {
    name: "Count-in",
    bars: 1,
    song: sticks("5...6...7...8...", 0.7),
    status: "now",
    layered: false,
  },
  yard: { name: "Training yard", bars: BARS, song: YARD, status: "now", layered: true },
  night: { name: "Night yard", bars: BARS, song: NIGHT, status: "now", layered: true },
  mine: { name: "Your files", bars: BARS, song: YARD, status: "idea", layered: true },
  intro: slot("Intro"),
  warning: slot("Boss warning"),
  break: slot("Break"),
  finale: slot("Finale"),
};

/** The block a bar lies in, and the bar that block starts on. */
export function blockAt(blocks: Array<Block>, bar: number) {
  let start = 0;
  for (const [index, block] of blocks.entries()) {
    const end = start + PIECES[block.kind].bars;
    if (bar < end) {
      return { index, block, start };
    }
    start = end;
  }
  return null;
}
