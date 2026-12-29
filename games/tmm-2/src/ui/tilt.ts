import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

/**
 * The country lies on a table, seen from the front of it. Every table is painted so that the land
 * goes in the same place: this far down the picture, this tall, and this wide at the back and front.
 */
export const TABLE = { width: 384, land: { top: 44, tall: 124, back: 240, front: 280 } };

/** From the front of the land to the foot of its place on the screen, where his cronies' sign is. A short phone has no room for it. */
const FOOT = 13;

const { tall } = TABLE.land;

/** The middle of the land's far edge, on the screen. The table hangs from it, and so does whatever lies there. */
export const middleOf = ({ x, y, width, height }: Rect): Point => ({
  x: Math.round(x + width / 2),
  y: y + height - Math.min(FOOT, Math.max(0, height - tall)) - tall,
});
