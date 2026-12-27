import { NAPS } from "../art/art.ts";
import type { DOZE_FRAMES, Nap } from "../art/art.ts";

export type Doze = (typeof DOZE_FRAMES)[number];

/** How he nods off: what he looks like with so many seconds left before he is asleep. */
const NODS: ReadonlyArray<readonly [seconds: number, frame: Doze]> = [
  [1.9, "dip"],
  [4.2, "nod"],
  [6.2, "yawn"],
  [8.2, "low"],
  [10, "droop"],
];

/** Null while he is wide awake. */
export const noddingAt = (left: number): Doze | null =>
  NODS.find(([seconds]) => left <= seconds)?.[1] ?? null;

/** Picks how he sleeps next: every way once, in any order, before one comes back, and never the same twice running. */
export class Naps {
  private readonly random: () => number;
  private left: ReadonlyArray<Nap> = NAPS;
  private last: Nap | null = null;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  next(): Nap {
    const choices = this.left.filter((nap) => nap !== this.last);
    const nap = choices[Math.floor(this.random() * choices.length)]!;
    const others = this.left.filter((each) => each !== nap);
    this.left = others.length > 0 ? others : NAPS;
    this.last = nap;
    return nap;
  }
}
