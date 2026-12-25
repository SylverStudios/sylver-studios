import mapData from "../content/us-map.json";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

/**
 * The country lies on a table, seen from the front of it. Every table is painted so that the land
 * goes in the same place: this far down the picture, this tall, and this wide at the back and front.
 */
export const TABLE = { width: 384, land: { top: 44, tall: 124, back: 240, front: 280 } };

/** From the front of the land to the foot of its place on the screen, where the Cabinet's sign is. A short phone has no room for it. */
const FOOT = 13;

const { width: W, height: H } = mapData;
const { tall, back, front } = TABLE.land;

const widthAt = (down: number): number => back + (front - back) * down;

/** The middle of the land's far edge, on the screen. The table hangs from it, and so does whatever lies there. */
export const middleOf = ({ x, y, width, height }: Rect): Point => ({
  x: Math.round(x + width / 2),
  y: y + height - Math.min(FOOT, Math.max(0, height - tall)) - tall,
});

/** Where a point of the flat map lies on the table, from the middle of the land's far edge. */
export function lay({ x, y }: Point): Point {
  const down = y / H;
  return { x: Math.round((x / W - 0.5) * widthAt(down)), y: Math.round(down * tall) };
}

/** Which point of the flat map lies there. The other way round from `lay`. */
export function lift({ x, y }: Point): Point {
  const down = y / tall;
  return { x: (x / widthAt(down) + 0.5) * W, y: down * H };
}
