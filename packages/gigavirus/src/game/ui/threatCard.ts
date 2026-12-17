import type { Box } from "./fitPlan.ts";

export interface ThreatCardInput {
  u: number;
  /** The safe-area rectangle of the screen. */
  view: Box;
  /** Bottom of everything the top HUD draws (Capsid, label, score, bar, objective label, frenzy line). */
  hudBottom: number;
  /** The card's size: NEW THREAT over the class name. */
  card: { w: number; h: number };
  /** What the card must never cover: the swimmer with her heading cue, the announced body with its "!". */
  keep: ReadonlyArray<Box>;
  /** Touch controls the card must stay above: the DASH pad and the stick zone. */
  controls: ReadonlyArray<Box>;
}

export interface ThreatCardPlan {
  band: "upper" | "lower";
  /** Top-left of the card box. */
  x: number;
  y: number;
}

function hits(a: Box, b: Box): boolean {
  return (
    a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/**
 * The free band under the top HUD, or, when the swimmer or the announced body is in it, the opposite free band
 * just above the touch controls. Both are centred; neither may cover the HUD rows or the controls.
 */
export function planThreatCard(i: ThreatCardInput): ThreatCardPlan {
  const { u, view, card } = i;
  const x = Math.round(view.x + view.w / 2 - card.w / 2);
  const gap = 4 * u;
  const upper = { x, y: Math.round(i.hudBottom + gap), w: card.w, h: card.h };
  let floor = view.y + view.h - gap;
  for (const c of i.controls) {
    if (c.w > 0 && c.x < x + card.w && x < c.x + c.w) {
      floor = Math.min(floor, c.y - gap);
    }
  }
  const lower = { x, y: Math.round(Math.max(upper.y, floor - card.h)), w: card.w, h: card.h };
  const clear = (b: Box) => !i.keep.some((k) => hits(b, k)) && !i.controls.some((c) => hits(b, c));
  if (clear(upper) || !clear(lower)) {
    return { band: "upper", x: upper.x, y: upper.y };
  }
  return { band: "lower", x: lower.x, y: lower.y };
}
