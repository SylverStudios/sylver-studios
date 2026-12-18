import type { Box } from "./fitPlan.ts";

/** A body's physical shape on screen: its collision disk. */
export interface Disk {
  x: number;
  y: number;
  r: number;
}

export interface ThreatCardInput {
  u: number;
  /** The safe-area rectangle of the screen. */
  view: Box;
  /** Bottom of everything the top HUD draws (Capsid, label, score, bar, objective label, frenzy line). */
  hudBottom: number;
  /** The card's size: NEW THREAT over the class name. */
  card: { w: number; h: number };
  /** What the card must never cover: the swimmer with her heading cue, "!" marks, the pause button, toasts. */
  keep: ReadonlyArray<Box>;
  /** Bodies the card must not cover, by their collision disks. */
  disks?: ReadonlyArray<Disk>;
  /** Touch controls the card must stay above: the DASH pad with its label and the stick. */
  controls: ReadonlyArray<Box>;
  /** The swimmer's centre and the distance no part of the card may come nearer than. */
  swimmer: { x: number; y: number; clear: number };
  /** The margin the card keeps from the sides of the safe area (defaults to 4u). */
  edge?: number;
  /** Where the card is now, when it has to move: the nearest clear spot wins over the usual order. */
  near?: { x: number; y: number };
}

/** Where the announced body will be (its collision disk) and its "!" while that shows, sampled evenly. */
export interface BodyPath {
  body: Array<Disk>;
  mark: Array<Box>;
}

export interface ThreatCardPlan {
  /**
   * upper: centred under the HUD. shifted: same band, slid sideways off the announced body. lower: flush on top of
   * the controls. forced: nothing fitted every rule; the card sits where it meets the announced body least, or
   * nearer the swimmer than `clear`.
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

/** Whether a box and a disk overlap. */
export function hitsDisk(b: Box, d: Disk): boolean {
  return d.r > 0 && boxDistance(b, d.x, d.y) < d.r;
}

function diskBox(d: Disk): Box {
  return { x: d.x - d.r, y: d.y - d.r, w: 2 * d.r, h: 2 * d.r };
}

/** Distance from a point to the nearest point of a box (0 inside). */
export function boxDistance(b: Box, x: number, y: number): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

interface Bands {
  left: number;
  right: number;
  cx: number;
  top: number;
  low: number;
}

function bands(i: ThreatCardInput): Bands {
  const { u, view, card } = i;
  const gap = 4 * u;
  const edge = i.edge ?? gap;
  let floor = view.y + view.h - gap;
  for (const c of i.controls) {
    if (c.w > 0) {
      floor = Math.min(floor, c.y - gap);
    }
  }
  const top = i.hudBottom + gap;
  return {
    left: view.x + edge,
    right: view.x + view.w - edge - card.w,
    cx: view.x + view.w / 2 - card.w / 2,
    top,
    low: Math.max(top, floor - card.h),
  };
}

/**
 * In order: centred in the free band under the top HUD; the same band slid sideways to the free side of whatever
 * is in it; flush on top of the touch controls. Every place must cover none of the keep boxes, disks or controls
 * and keep the swimmer's clear radius; if none does, the free place between the HUD and the controls farthest from
 * her.
 */
export function planThreatCard(i: ThreatCardInput): ThreatCardPlan {
  const { u, card, swimmer } = i;
  const gap = 4 * u;
  const at = (x: number, y: number): Box => ({
    x: Math.round(x),
    y: Math.round(y),
    w: card.w,
    h: card.h,
  });
  const disks = i.disks ?? [];
  const covers = (b: Box) =>
    i.keep.some((k) => hits(b, k)) ||
    disks.some((d) => hitsDisk(b, d)) ||
    i.controls.some((c) => hits(b, c));
  const near = (b: Box) => boxDistance(b, swimmer.x, swimmer.y) < swimmer.clear;
  const fits = (b: Box) => !covers(b) && !near(b);

  const { left, right, cx, top, low } = bands(i);
  const upper = at(cx, top);
  if (!i.near && fits(upper)) {
    return { band: "upper", x: upper.x, y: upper.y };
  }

  const sides: Array<Box> = [];
  if (right >= left) {
    for (const k of [...i.keep, ...disks.map(diskBox)]) {
      if (!hits(upper, { ...k, x: i.view.x, w: i.view.w })) {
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

  const lower = at(cx, low);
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
 * Placement against the announced body's course (`body`, its collision disk sampled evenly over the card's minimum
 * read) and its "!" (`mark`): the planner's order (centred, beside, low), first clear of other bodies too
 * (`others`), then of the course alone, then of the course with the swimmer's clear radius let go (her own box
 * still kept). When no spot stays clear of the course that long, the spot in the two bands that meets it least
 * (upper band first on a tie), so the card can still be read; the live guard then slides it.
 */
export function planAgainstPath(
  i: Omit<ThreatCardInput, "keep" | "disks">,
  keep: ReadonlyArray<Box>,
  path: BodyPath,
  others: ReadonlyArray<Disk> = [],
): ThreatCardPlan {
  const boxes = [...keep, ...path.mark];
  const tidy = planThreatCard({ ...i, keep: boxes, disks: [...path.body, ...others] });
  if (tidy.band !== "forced") {
    return tidy;
  }
  const clean = planThreatCard({ ...i, keep: boxes, disks: path.body });
  if (clean.band !== "forced") {
    return clean;
  }
  const close = planThreatCard({
    ...i,
    keep: boxes,
    disks: path.body,
    swimmer: { ...i.swimmer, clear: 0 },
  });
  if (close.band !== "forced") {
    return { ...close, band: "forced" };
  }
  return leastOverlap({ ...i, keep }, path) ?? planThreatCard({ ...i, keep });
}

/**
 * `planAgainstPath`, with every other threat on screen (`threats`: red bodies and calm giants) kept out from under
 * the card in all its fallbacks too, so the name never reads as another creature's. The card keeps off the
 * announced body and its "!" as drawn now. Null when no such place exists: the announcement waits.
 */
export function planClearOf(
  i: Omit<ThreatCardInput, "keep" | "disks">,
  keep: ReadonlyArray<Box>,
  path: BodyPath,
  others: ReadonlyArray<Disk>,
  threats: ReadonlyArray<Disk>,
): ThreatCardPlan | null {
  const now = [...path.body.slice(0, 1), ...threats];
  const marks = path.mark.slice(0, 1);
  const clear = (p: ThreatCardPlan) => {
    const b = { x: p.x, y: p.y, w: i.card.w, h: i.card.h };
    return !now.some((d) => hitsDisk(b, d)) && !marks.some((m) => hits(b, m));
  };
  const first = planAgainstPath(i, keep, path, [...others, ...threats]);
  if (clear(first)) {
    return first;
  }
  for (const swimmer of [i.swimmer, { ...i.swimmer, clear: 0 }]) {
    const p = planThreatCard({
      ...i,
      swimmer,
      keep: [...keep, ...path.mark],
      disks: [...path.body, ...threats],
    });
    if (clear(p)) {
      return p;
    }
    const q = planThreatCard({ ...i, swimmer, keep: [...keep, ...marks], disks: now });
    if (clear(q)) {
      return q;
    }
  }
  return null;
}

/** The spot along both bands that meets the fewest samples of the course, upper band first, nearest the middle. */
function leastOverlap(i: ThreatCardInput, path: BodyPath): ThreatCardPlan | null {
  const { left, right, cx, top, low } = bands(i);
  const { swimmer } = i;
  const step = 4 * i.u;
  let best: { plan: ThreatCardPlan; score: number; off: number } | null = null;
  for (const [band, y] of [
    ["upper", top],
    ["lower", low],
  ] as const) {
    for (let x = left; x <= right + 1e-6; x += step) {
      const b = { x: Math.round(x), y: Math.round(y), w: i.card.w, h: i.card.h };
      if (
        i.keep.some((k) => hits(b, k)) ||
        i.controls.some((c) => hits(b, c)) ||
        boxDistance(b, swimmer.x, swimmer.y) < swimmer.clear
      ) {
        continue;
      }
      const score =
        path.body.filter((d) => hitsDisk(b, d)).length + path.mark.filter((m) => hits(b, m)).length;
      const off = Math.abs(b.x - cx);
      if (
        !best ||
        score < best.score ||
        (score === best.score && off < best.off && band === "upper")
      ) {
        best = { plan: { band: "forced", x: b.x, y: b.y }, score, off };
      }
    }
  }
  return best?.plan ?? null;
}

/**
 * The live guard, run every frame the card is up: `at` is where the card is (or is sliding to), `body` the
 * announced body's collision disk now and a moment ahead, `hunters` the disks of hunters mid-tell. A telling hunter
 * reaching the card moves it to the nearest clear spot or makes the name give way: a live warning always wins. The
 * announced body reaching it moves it to the nearest clear spot (nearer the swimmer than her clear radius if it must),
 * and otherwise it stays, still readable.
 */
export function guardCard(
  i: ThreatCardInput,
  at: Box,
  body: ReadonlyArray<Disk>,
  hunters: ReadonlyArray<Disk>,
): { move: false } | { move: true; x: number; y: number } | "yield" {
  const hunted = hunters.some((d) => hitsDisk(at, d));
  if (!hunted && !body.some((d) => hitsDisk(at, d))) {
    return { move: false };
  }
  const disks = [...(i.disks ?? []), ...body, ...hunters];
  const near = { x: at.x, y: at.y };
  for (const clear of [i.swimmer.clear, 0]) {
    const p = planThreatCard({ ...i, disks, near, swimmer: { ...i.swimmer, clear } });
    if (p.band !== "forced") {
      return { move: true, x: p.x, y: p.y };
    }
  }
  return hunted ? "yield" : { move: false };
}

/**
 * How big the card may start its pop-in (up to 1.6x) and still sit wholly inside the safe width with its margin
 * and off every disk: scaled about its own centre.
 */
export function popScale(i: ThreatCardInput, at: Box, disks: ReadonlyArray<Disk>): number {
  const edge = i.edge ?? 4 * i.u;
  const lo = i.view.x + edge;
  const hi = i.view.x + i.view.w - edge;
  for (let s = 1.6; s > 1; s -= 0.05) {
    const w = at.w * s;
    const h = at.h * s;
    const b = { x: at.x + at.w / 2 - w / 2, y: at.y + at.h / 2 - h / 2, w, h };
    if (b.x >= lo && b.x + b.w <= hi && !disks.some((d) => hitsDisk(b, d))) {
      return s;
    }
  }
  return 1;
}
