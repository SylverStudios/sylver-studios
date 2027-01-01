/** A turn that begins with at least this much, in the browser's own pixels, is a notch of a mouse wheel. A trackpad begins with a few. */
export const NOTCH = 40;
/** The wheel has to be still for so many milliseconds before it is asked again which of the two it is. */
export const STILL = 150;
/** How many pixels a browser means by a line or a page, if it counts in those. */
const COUNTED = [1, 20, 400];

export type Turn = Pick<WheelEvent, "deltaY" | "deltaMode">;

/** How far the browser says that the wheel has turned, in its own pixels. */
export function pixelsOf({ deltaY, deltaMode }: Turn): number {
  return deltaY * (COUNTED[deltaMode] ?? 1);
}

/** The wheel over a list that moves by whole rows. */
export class Ratchet {
  /** How far it has turned toward the next row, in pixels of the game. */
  private sum = 0;
  private turned = -Infinity;
  /** How big the notches of this turn are. Zero for a trackpad. */
  private notch = 0;

  /**
   * How many rows the list goes, down or up. A notch is one row. Whatever a trackpad sends adds up, and the list
   * goes a row each time that makes one. Notches are all the same size, so a hard push that begins like one is
   * found out by what follows it. `size` is how many pixels of the game one of the browser's is, and `row` how
   * many of the game a row takes.
   */
  rows(turn: Turn, size: number, row: number, ms: number): number {
    const pixels = pixelsOf(turn);
    const far = Math.abs(pixels);
    if (pixels === 0) {
      return 0;
    }
    if (ms - this.turned > STILL) {
      this.notch = far >= NOTCH ? far : 0;
    }
    this.turned = ms;
    if (this.notch > 0 && Math.abs(far - this.notch) < 0.5) {
      this.sum = 0;
      return Math.sign(pixels);
    }
    this.notch = 0;
    this.sum = (this.sum * pixels < 0 ? 0 : this.sum) + pixels * size;
    const rows = Math.trunc(this.sum / row);
    this.sum -= rows * row;
    return rows;
  }
}
