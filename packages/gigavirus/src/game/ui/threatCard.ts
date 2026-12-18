import type { Box } from "./fitPlan.ts";

export interface ThreatCardInput {
  u: number;
  /** The safe-area rectangle of the screen. */
  view: Box;
  /** Bottom of everything the top HUD draws (Capsid, label, score, bar, objective label, frenzy line). */
  hudBottom: number;
  /** The card's size: NEW THREAT over the class name. */
  card: { w: number; h: number };
  /** What the card must never cover: the swimmer with her heading cue, the announced body with its "!", the pause button. */
  keep: ReadonlyArray<Box>;
  /** Touch controls the card must stay above: the DASH pad with its label and the stick. */
  controls: ReadonlyArray<Box>;
  /** The swimmer's centre and the distance no part of the card may come nearer than. */
  swimmer: { x: number; y: number; clear: number };
}

/** Where the announced body will be while the card is up, and its "!" while that shows, sampled evenly. */
export interface BodyPath {
  body: Array<Box>;
  mark: Array<Box>;
}

export interface ThreatCardPlan {
  /**
   * upper: centred under the HUD. shifted: same band, slid sideways off the announced body. lower: flush on top of
   * the controls. forced: nothing fitted every rule; the card keeps clear of what it must not cover but sits nearer
   * the swimmer than `clear`.
   */
  band: "upper" | "shifted" | "lower" | "forced";
  /** Top-left of the card box. */
  x: number;
  y: number;
}

function hits(a: Box, b: Box): boolean {
  return (
    a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/** Distance from a point to the nearest point of a box (0 inside). */
export function boxDistance(b: Box, x: number, y: number): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

/**
 * In order: centred in the free band under the top HUD; the same band slid sideways to the free side of whatever
 * is in it; flush on top of the touch controls. Every place must cover none of the keep boxes or controls and keep
 * the swimmer's clear radius; if none does, the free place between the HUD and the controls farthest from her.
 */
export function planThreatCard(i: ThreatCardInput): ThreatCardPlan {
  const { u, view, card, swimmer } = i;
  const gap = 4 * u;
  const at = (x: number, y: number): Box => ({
    x: Math.round(x),
    y: Math.round(y),
    w: card.w,
    h: card.h,
  });
  const covers = (b: Box) => i.keep.some((k) => hits(b, k)) || i.controls.some((c) => hits(b, c));
  const near = (b: Box) => boxDistance(b, swimmer.x, swimmer.y) < swimmer.clear;
  const fits = (b: Box) => !covers(b) && !near(b);

  const left = view.x + gap;
  const right = view.x + view.w - gap - card.w;
  const cx = view.x + view.w / 2 - card.w / 2;
  const top = i.hudBottom + gap;
  const upper = at(cx, top);
  if (fits(upper)) {
    return { band: "upper", x: upper.x, y: upper.y };
  }

  const sides: Array<Box> = [];
  if (right >= left) {
    for (const k of i.keep) {
      if (!hits(upper, { ...k, x: view.x, w: view.w })) {
        continue;
      }
      sides.push(
        at(Math.max(left, Math.min(right, k.x - gap - card.w)), top),
        at(Math.max(left, Math.min(right, k.x + k.w + gap)), top),
      );
    }
  }
  sides.sort((a, b) => Math.abs(a.x - upper.x) - Math.abs(b.x - upper.x));
  const side = sides.find(fits);
  if (side) {
    return { band: "shifted", x: side.x, y: side.y };
  }

  let floor = view.y + view.h - gap;
  for (const c of i.controls) {
    if (c.w > 0) {
      floor = Math.min(floor, c.y - gap);
    }
  }
  const lower = at(cx, Math.max(top, floor - card.h));
  if (fits(lower)) {
    return { band: "lower", x: lower.x, y: lower.y };
  }

  const far = (b: Box) => boxDistance(b, swimmer.x, swimmer.y);
  const spots = [upper, ...sides, lower];
  for (let y = top; y <= lower.y; y += u) {
    spots.push(at(cx, y), at(left, y), at(Math.max(left, right), y));
  }
  const best = spots.filter((b) => !covers(b)).sort((a, b) => far(b) - far(a))[0] ?? upper;
  return { band: "forced", x: best.x, y: best.y };
}

/** The share of the card's life the announced body must spend under the centred card before the card goes low. */
export const FILLS_TOP = 0.5;

/**
 * Placement against the announced body's course while the card is up (`body`, sampled evenly) and its "!" while
 * that shows (`mark`): beside both in the upper band if it can; else beside the body alone (the mark then takes a
 * shoulder); else centred in the upper band when the body only passes through it; low only when the body fills the
 * top for at least half the card's life.
 */
export function planAgainstPath(
  i: Omit<ThreatCardInput, "keep">,
  keep: ReadonlyArray<Box>,
  path: BodyPath,
): ThreatCardPlan {
  const high = (p: ThreatCardPlan) => p.band === "upper" || p.band === "shifted";
  const withMark = planThreatCard({ ...i, keep: [...keep, ...path.body, ...path.mark] });
  if (high(withMark)) {
    return withMark;
  }
  const bodyOnly = planThreatCard({ ...i, keep: [...keep, ...path.body] });
  if (high(bodyOnly)) {
    return bodyOnly;
  }
  const open = planThreatCard({ ...i, keep });
  const at = { x: open.x, y: open.y, w: i.card.w, h: i.card.h };
  const under = path.body.filter((b) => b.w > 0 && hits(b, at)).length;
  return open.band === "upper" && under < path.body.length * FILLS_TOP ? open : withMark;
}
