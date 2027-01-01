import type { Rect } from "../../layout.ts";
import type { Trump } from "../../ui/trump.ts";

const MOST = { width: 46, height: 108 };
/** How much taller it is than wide. */
const SHAPE = 2.6;
/** Over his hair, where a tall screen has room for it. */
const ABOVE = { width: 54, height: 116, least: 84 };
/** How far its edge goes behind his hair. */
const TUCK = 6;
/** Where that leaves less than `under`, it goes in front of his hair instead, this far, which is still clear of his eye. */
const CLOSE = { under: 40, over: 17, height: 100 };
/** Clear of the counter over it, and of his hands under it. */
const AIR = { over: 5, under: 8, side: 2 };

export interface Spot extends Rect {
  /** There is hardly any room for it. */
  narrow: boolean;
}

/**
 * Where his phone is: beside his head on the left. It is behind him, so that it never covers him however
 * he moves, except on a phone, where it covers the edge of his hair. `within` is the part of the screen
 * that is his.
 */
export function phoneSpot(within: Rect, { face, grasp }: Pick<Trump, "face" | "grasp">): Spot {
  const x = within.x + (within.x > 0 ? 0 : AIR.side);
  const y = within.y + AIR.over;
  const over = face.y - AIR.over - y;
  if (over >= ABOVE.least) {
    return { x, y, width: ABOVE.width, height: Math.min(ABOVE.height, over), narrow: false };
  }
  const beside = face.x + TUCK - x;
  const narrow = beside < CLOSE.under;
  const width = narrow ? face.x + CLOSE.over - x : Math.min(MOST.width, beside);
  const most = narrow ? CLOSE.height : Math.min(MOST.height, Math.round(width * SHAPE));
  return { x, y, width, height: Math.min(most, grasp.y - AIR.under - y), narrow };
}
