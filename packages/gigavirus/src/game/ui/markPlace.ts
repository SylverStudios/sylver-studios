import type { Box } from "./fitPlan.ts";

/** Where a creature's "!" sits: over its head, or on a shoulder or under it when the class card is there. */
export type MarkSide = "top" | "right" | "left" | "below";

/** Where a mark is drawn: its centre and the side of the body it took. */
export interface MarkSpot {
  x: number;
  y: number;
  side: MarkSide;
}

export interface MarkInput {
  /** The body on screen: centre and radius. */
  body: { x: number; y: number; r: number };
  /** The mark's size. */
  mark: { w: number; h: number };
  /** The usual mark centre's height over the body's centre. */
  lift: number;
  gap: number;
  /** The class card, when one is up. */
  card: Box | null;
  /** The HUD rows a mark never sits on: the score row, the bars, CRITICAL MASS, the Frenzy line. */
  avoid?: ReadonlyArray<Box>;
  view: Box;
  /** The side the mark took last frame, tried first so it does not hop about. */
  last?: MarkSide;
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const ORDER: ReadonlyArray<MarkSide> = ["top", "right", "left", "below"];

/**
 * The mark's centre: over the body as always, unless that crosses the class card or a HUD row; then the first clear
 * shoulder (right, left) or under the body, all still touching the body so the warning stays its own. A mark keeps
 * the side it took while that stays clear, so it does not hop. Null when every side is blocked.
 */
export function placeMark(i: MarkInput): MarkSpot | null {
  const { body, mark, gap } = i;
  const at = (side: MarkSide) => {
    switch (side) {
      case "top": {
        return { x: body.x, y: body.y - i.lift };
      }
      case "right": {
        return { x: body.x + body.r + gap + mark.w / 2, y: body.y - body.r * 0.4 };
      }
      case "left": {
        return { x: body.x - body.r - gap - mark.w / 2, y: body.y - body.r * 0.4 };
      }
      default: {
        return { x: body.x, y: body.y + body.r + gap + mark.h / 2 };
      }
    }
  };
  const clear = (side: MarkSide) => {
    const p = at(side);
    const b = { x: p.x - mark.w / 2, y: p.y - mark.h / 2, w: mark.w, h: mark.h };
    const inView =
      side === "top" ||
      (b.x >= i.view.x && b.x + b.w <= i.view.x + i.view.w && b.y + b.h <= i.view.y + i.view.h);
    return inView && !(i.card && hits(b, i.card)) && !(i.avoid ?? []).some((a) => hits(b, a));
  };
  if (!i.card && !(i.avoid ?? []).some((a) => a.w > 0 && a.h > 0)) {
    return { ...at("top"), side: "top" };
  }
  const order = i.last ? [i.last, ...ORDER.filter((s) => s !== i.last)] : ORDER;
  const side = order.find(clear);
  return side ? { ...at(side), side } : null;
}

/** Whether a "!" shows this frame: it blinks, except over the body a class card is naming, where it holds steady through the read. */
export function markShown(age: number, naming: boolean): boolean {
  return naming || Math.sin(age * 30) > -0.3;
}
