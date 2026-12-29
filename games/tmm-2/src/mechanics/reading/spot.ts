import type { Rect } from "../../layout.ts";

interface Size {
  width: number;
  height: number;
}

/** Somewhere to stay out of, and how much each pixel of it matters. */
export interface Shy {
  rect: Rect;
  matters: number;
}

/** How far it stays from what it points at. */
const GAP = 7;
const STEP = 4;

const shared = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Where to try along one side, the best first. */
const places = (from: number, to: number, wish: number): ReadonlyArray<number> => {
  const steps = Array.from(
    { length: Math.floor((to - from) / STEP) + 1 },
    (_, i) => from + i * STEP,
  );
  return [Math.min(to, Math.max(from, wish)), ...steps, to];
};

/** Finds room inside an area, over what it points at or else as near to that as it can. */
export function spotFor(
  area: Rect,
  { width, height }: Size,
  target: Rect,
  shy: ReadonlyArray<Shy>,
): Rect {
  const across = target.x + target.width / 2 - width / 2;
  const over = target.y - height - GAP;
  const avoid = [{ rect: target, matters: 1 }, ...shy];
  let best = { x: area.x, y: area.y, width, height };
  let least = Infinity;
  const right = Math.max(area.x, area.x + area.width - width);
  const foot = Math.max(area.y, area.y + area.height - height);
  for (const y of places(area.y, foot, over)) {
    for (const x of places(area.x, right, across)) {
      const spot = { x: Math.round(x), y: Math.round(y), width, height };
      const cost =
        Math.hypot(x - across, y - over) +
        avoid.reduce((sum, { rect, matters }) => sum + shared(spot, rect) * matters, 0);
      if (cost < least) {
        least = cost;
        best = spot;
      }
    }
  }
  return best;
}
