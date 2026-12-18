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
  /** Where the card is now, when it has to move: the nearest clear spot wins over the usual order. */
  near?: { x: number; y: number };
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
  if (!i.near && fits(upper)) {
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
  if (!i.near && side) {
    return { band: "shifted", x: side.x, y: side.y };
  }

  let floor = view.y + view.h - gap;
  for (const c of i.controls) {
    if (c.w > 0) {
      floor = Math.min(floor, c.y - gap);
    }
  }
  const lower = at(cx, Math.max(top, floor - card.h));
  const from = i.near;
  if (from) {
    const lowSides = [left, right, ...sides.map((b) => b.x)].map((x) => at(x, lower.y));
    const spots: Array<[ThreatCardPlan["band"], Box]> = [
      ["upper", upper],
      ...sides.map((b): [ThreatCardPlan["band"], Box] => ["shifted", b]),
      ...[lower, ...lowSides].map((b): [ThreatCardPlan["band"], Box] => ["lower", b]),
    ];
    const free = spots.filter(([, b]) => fits(b));
    const d = (b: Box) => Math.hypot(b.x - from.x, b.y - from.y);
    free.sort(([, a], [, b]) => d(a) - d(b));
    const best = free[0];
    if (best) {
      return { band: best[0], x: best[1].x, y: best[1].y };
    }
    return { band: "forced", x: from.x, y: from.y };
  }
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

/**
 * Placement against the announced body's course while the card is up (`body`, sampled evenly) and its "!" while
 * that shows (`mark`), so that no sample of either meets the card: clear of other bodies too if it can (`others`),
 * then clear of the course alone. The planner's own order applies: centred, beside, then the low band. Forced when
 * nothing clears the course; the live guard then moves the card or lets the name go.
 */
export function planAgainstPath(
  i: Omit<ThreatCardInput, "keep">,
  keep: ReadonlyArray<Box>,
  path: BodyPath,
  others: ReadonlyArray<Box> = [],
): ThreatCardPlan {
  const course = [...keep, ...path.body, ...path.mark];
  const tidy = planThreatCard({ ...i, keep: [...course, ...others] });
  if (tidy.band !== "forced") {
    return tidy;
  }
  return planThreatCard({ ...i, keep: course });
}

/**
 * The live guard, run every frame the card is up: `at` is where the card is (or is sliding to), `live` the announced
 * body as drawn (with a short look ahead) and any hunter mid-tell. Stay while none meets the card; otherwise the
 * nearest clear spot to slide to, or yield when there is none.
 */
export function guardCard(
  i: ThreatCardInput,
  at: Box,
  live: ReadonlyArray<Box>,
): { move: false } | { move: true; x: number; y: number } | "yield" {
  if (!live.some((b) => hits(b, at))) {
    return { move: false };
  }
  const p = planThreatCard({ ...i, keep: [...i.keep, ...live], near: { x: at.x, y: at.y } });
  return p.band === "forced" ? "yield" : { move: true, x: p.x, y: p.y };
}
