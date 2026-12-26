import type { Rect } from "../../layout.ts";
import type { Trump } from "../../ui/trump.ts";

const MOST = { width: 46, height: 96 };
/** How much taller it is than wide. */
const SHAPE = 2.6;
/** Over his hair, where a tall screen has room for it. */
const ABOVE = { width: 54, height: 104, least: 84 };
/** How far its edge goes behind his hair. */
const TUCK = 6;
/** Clear of the counter over it, and of his hands under it. */
const AIR = { over: 5, under: 8, side: 2 };

/**
 * Where his phone is: beside his head on the left, and behind him, so it never covers him however he
 * moves. `within` is the part of the screen that is his.
 */
export function phoneSpot(within: Rect, { face, grasp }: Pick<Trump, "face" | "grasp">): Rect {
  const x = within.x + (within.x > 0 ? 0 : AIR.side);
  const y = within.y + AIR.over;
  const over = face.y - AIR.over - y;
  if (over >= ABOVE.least) {
    return { x, y, width: ABOVE.width, height: Math.min(ABOVE.height, over) };
  }
  const width = Math.min(MOST.width, face.x + TUCK - x);
  const height = Math.min(MOST.height, Math.round(width * SHAPE), grasp.y - AIR.under - y);
  return { x, y, width, height };
}
