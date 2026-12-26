/**
 * A note, the same wherever it is drawn: its shape and colour say which button, and the picture on it
 * says what that button does.
 */
import { INK, NIGHT } from "./brush.ts";
import type { Brush } from "./brush.ts";

export interface Look {
  colour: string;
  /** How far each row from the top and bottom is cut in. */
  cut: Array<number>;
  size: number;
  /** A second rim inside the first, for the heavy one. */
  rim?: string;
}
/** A button as a lane or a list shows it. */
export interface Sign {
  look: Look;
  icon: HTMLCanvasElement;
}

export const angular = (colour: string): Look => ({ colour, cut: [2, 1], size: 15 });
export const round = (colour: string): Look => ({ colour, cut: [5, 3, 2, 1, 1], size: 15 });
export const heavy = (colour: string, rim: string): Look => ({
  colour,
  cut: [6, 4, 3, 2, 1, 1],
  size: 17,
  rim,
});

export interface HeadStyle {
  alpha?: number;
  /** Only the outline, dashed: a press that would mean something. */
  ghost?: boolean;
  /** Draw only from this far left of the middle to this far right of it. */
  only?: [number, number];
}

/** Centred on x, y. */
export function head(
  brush: Brush,
  { colour, cut, size, rim }: Look,
  x: number,
  y: number,
  { alpha = 1, ghost = false, only }: HeadStyle = {},
) {
  const half = Math.floor(size / 2);
  const left = Math.round(x) - half;
  const top = Math.round(y) - half;
  const fill = (from: number, row: number, wide: number, paint: string, opacity = alpha) => {
    const start = only ? Math.max(from, half + only[0]) : from;
    const end = only ? Math.min(from + wide, half + only[1]) : from + wide;
    if (end > start) {
      brush.rect(left + start, top + row, end - start, 1, paint, opacity);
    }
  };
  for (let row = 0; row < size; row++) {
    const edge = cut[Math.min(row, size - 1 - row)] ?? 0;
    const w = size - edge * 2;
    const end = row === 0 || row === size - 1;
    if (ghost) {
      // Dark inside, so it reads on top of a hold's bar.
      if (!end) {
        fill(edge + 1, row, w - 2, INK, alpha && 0.75);
      }
      if (end) {
        fill(edge, row, w, colour);
      } else if (row % 3 !== 2) {
        fill(edge, row, 1, colour);
        fill(edge + w - 1, row, 1, colour);
      }
    } else {
      fill(edge, row, w, INK);
      if (!end) {
        fill(edge + 1, row, w - 2, colour);
      }
      if (rim && row > 1 && row < size - 2) {
        fill(edge + 2, row, w - 4, rim);
      }
      if (row > 2 && row < size - 3) {
        fill(3, row, size - 6, NIGHT);
      }
    }
  }
}
