import type { Rect } from "../layout.ts";

export interface Flight {
  x: number;
  y: number;
  /** How far up it drifts. Negative is down. */
  rise: number;
}

interface Size {
  width: number;
  height: number;
}

const MARGIN = 2;

/**
 * Where words centered on a point may float without leaving the screen or crossing print that is read.
 * They go to the right of `beside`, as far past its edge as they would have been short of it.
 */
export function settle(
  { x, y, rise }: Flight,
  size: Size,
  screen: Size,
  print: ReadonlyArray<Rect>,
  beside: Rect | null = null,
): Flight {
  const [halfWide, halfTall] = [size.width / 2 + MARGIN, size.height / 2 + MARGIN];
  const level =
    beside !== null &&
    Math.min(y, y - rise) - halfTall < beside.y + beside.height &&
    Math.max(y, y - rise) + halfTall > beside.y;
  const least = level ? beside.x + beside.width + halfWide : -Infinity;
  const met = level && x < least && x + halfWide > beside.x;
  const across = Math.max(halfWide, Math.min(screen.width - halfWide, met ? least * 2 - x : x));
  let [from, to] = [y, y - rise];
  for (const { x: left, y: top, width, height } of print) {
    const passes = across + halfWide <= left || across - halfWide >= left + width;
    if (passes) {
      continue;
    }
    const upper = top + height / 2 < screen.height / 2;
    const edge = upper ? top + height + halfTall : top - halfTall;
    const clear = (at: number): number => (upper ? Math.max(at, edge) : Math.min(at, edge));
    [from, to] = [clear(from), clear(to)];
  }
  return { x: across, y: from, rise: from - to };
}
