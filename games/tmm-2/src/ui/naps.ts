import { NAPS } from "../art/art.ts";
import type { Nap } from "../art/art.ts";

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
