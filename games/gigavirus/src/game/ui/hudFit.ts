import type { Box } from "./fitPlan.ts";

export interface HudFitInput {
  w: number;
  h: number;
  safe: { top: number; right: number; bottom: number; left: number };
  u: number;
  /** Width in UI units; below 300 the HUD always stacks the growth bar under the top row. */
  uiW: number;
  /** The Capsid strip: how many pips, one pip's frame size in art px, and the scale it would like. */
  capsid: { count: number; fw: number; fh: number; scale: number };
  /** The boss fight is on: the contest row replaces the growth bar and the `LV n` label is hidden. */
  boss: boolean;
  /** The `LV n` label at its current text. */
  label: { w: number; h: number };
  /** The score at the text shown this frame (or wider). */
  score: { w: number; h: number };
  /** One line of size-1 HUD text: the meter label, YOU, the frenzy line and the compact Capsid count. */
  line: number;
  /** The frenzy line at its widest so far. */
  multW: number;
  /** The compact Capsid count's text width (one icon plus this text replaces the strip). */
  countW: number;
  /** The label under the bar (CRITICAL MASS, or the boss cue) at its current text, and the YOU marker. */
  meterW: number;
  meterH: number;
  youW: number;
}

export type CapsidMode = "strip" | "small" | "count";

export interface HudFit {
  /** The growth bar track; its height is fixed by the HUD. */
  x: number;
  y: number;
  w: number;
  compact: boolean;
  capsidMode: CapsidMode;
  capsidScale: number;
  /** Capsid pips per row; the strip wraps only when one row would run into the score. */
  capsidPerRow: number;
  capsid: Box;
  label: Box;
  score: Box;
  /** Everything drawn under the top row in feed and in the boss fight, for the playfield check. */
  feed: Array<Box>;
  boss: Array<Box>;
  /** The frenzy line in each phase; on the wide row it hangs under the score by design. */
  mult: { feed: Box | null; boss: Box | null };
  /** The frenzy line has no room anywhere that keeps off the player; the ring around the player still shows it. */
  multHidden?: boolean;
  /** Center of the label under the bar: the bar's middle, slid along it to keep off the score and Capsid strip. */
  meterX: { feed: number; boss: number };
}

const LABEL_GAP = 4;
const LABEL_LIFT = 2;
const MIN_WIDE_BAR = 60;
const MAX_CAPSID_ROWS = 2;
/** Every boss meter spans at least 2.2 of the player's size, so YOU sits in the bar's first 1/2.2. */
const MIN_METER_SPAN = 2.2;

function overlapX(a: Box, x0: number, x1: number): boolean {
  return a.w > 0 && a.x < x1 && x0 < a.x + a.w;
}

function hits(a: Box, b: Box): boolean {
  return (
    a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

export function scoreBox(i: HudFitInput): Box {
  const { u, safe } = i;
  const right = i.w - safe.right - 6 * u - 22 * u;
  return { x: right - i.score.w, y: safe.top + 6 * u, w: i.score.w, h: i.score.h };
}

/** Where the player's body and heading cue can reach at rest zoom: centered, radius a tenth of the short side. */
export function playerReach(i: HudFitInput): Box {
  const r = Math.min(i.w, i.h) / 10 + 9 * i.u;
  return { x: i.w / 2 - r, y: i.h / 2 - r, w: 2 * r, h: 2 * r };
}

function capsidScale(i: HudFitInput, mode: CapsidMode): number {
  return mode === "strip" ? i.capsid.scale : Math.max(1, i.capsid.scale - 1);
}

function strip(i: HudFitInput, mode: CapsidMode, perRow: number): Box {
  const { u, safe, capsid } = i;
  const x = safe.left + 6 * u;
  const y = safe.top + 6 * u;
  const n = capsid.count;
  if (n <= 0) {
    return { x, y, w: 0, h: 0 };
  }
  const scale = capsidScale(i, mode);
  const pw = capsid.fw * scale;
  const ph = capsid.fh * scale;
  if (mode === "count") {
    return { x, y, w: pw + 2 * u + i.countW, h: Math.max(ph, i.line) };
  }
  const cols = Math.min(n, perRow);
  const rows = Math.ceil(n / cols);
  return { x, y, w: cols * pw + (cols - 1) * 2 * u, h: rows * ph + (rows - 1) * 2 * u };
}

function under(
  i: HudFitInput,
  x: number,
  y: number,
  w: number,
  compact: boolean,
  tops: ReadonlyArray<Box>,
): Pick<HudFit, "feed" | "boss" | "mult" | "meterX"> {
  const { u, line } = i;
  const mid = compact ? i.w / 2 : x + w / 2;
  const span = (cy: number, h: number): Box => ({ x: x - u, y: cy, w: w + 2 * u, h });
  const centered = (cy: number, tw: number, cx = mid, th = line): Box => ({
    x: cx - tw / 2,
    y: cy,
    w: tw,
    h: th,
  });
  const slide = (cy: number): number => {
    const half = i.meterW / 2;
    let lo = i.safe.left + half;
    let hi = i.w - i.safe.right - half;
    for (const t of tops) {
      if (t.w <= 0 || t.y >= cy + i.meterH || t.y + t.h <= cy) {
        continue;
      }
      if (t.x + t.w / 2 < mid) {
        lo = Math.max(lo, t.x + t.w + u + half);
      } else {
        hi = Math.min(hi, t.x - u - half);
      }
    }
    return lo <= hi ? Math.min(Math.max(mid, lo), hi) : mid;
  };
  const right = i.w - i.safe.right - 28 * u;
  const multWide = (cy: number): Box => ({ x: right - i.multW, y: cy, w: i.multW, h: line });
  const meterY = y + 14 * u;
  const feedX = slide(meterY);
  const feed = [
    span(y - u, 7 * u),
    span(y + 8 * u, 5 * u),
    centered(meterY, i.meterW, feedX, i.meterH),
  ];
  const cy = Math.max(y, i.safe.top + 4 * u + line);
  const labelY = cy + 9 * u;
  const timerY = labelY + i.meterH + 2 * u;
  const you = { x: x - i.youW / 2, y: cy - 3 * u - line, w: w / MIN_METER_SPAN + i.youW, h: line };
  const bossX = slide(labelY);
  const boss = [you, span(cy - u, 8 * u), centered(labelY, i.meterW, bossX, i.meterH)];
  const mult = { feed: null as Box | null, boss: null as Box | null };
  if (i.multW > 0) {
    if (compact) {
      mult.feed = centered(Math.max(y + 26 * u, meterY + i.meterH), i.multW);
      mult.boss = centered(timerY + 11 * u, i.multW);
    } else {
      const m = multWide(Math.max(i.safe.top + 28 * u, Math.ceil(i.safe.top + 6 * u + i.score.h)));
      mult.feed = hits(m, feed[2]) ? multWide(meterY + i.meterH + 3 * u) : m;
      mult.boss = hits(m, boss[2]) ? multWide(labelY + i.meterH + 3 * u) : m;
    }
  }
  return { feed, boss, mult, meterX: { feed: feedX, boss: bossX } };
}

function shownLabel(i: HudFitInput): { w: number; h: number } {
  return i.boss ? { w: 0, h: 0 } : i.label;
}

function wide(i: HudFitInput, mode: CapsidMode): HudFit | null {
  const { u } = i;
  const label = shownLabel(i);
  const score = scoreBox(i);
  const cap = strip(i, mode, i.capsid.count);
  const w0 = Math.min(110, Math.floor(i.uiW * 0.36)) * u;
  const x0 = Math.round(i.w / 2 - w0 / 2);
  const y = i.safe.top + 8 * u;
  const capEnd = cap.w > 0 ? cap.x + cap.w + u : 0;
  const lead = i.boss ? i.youW / 2 : label.w > 0 ? label.w + LABEL_GAP * u : 0;
  const x = Math.max(x0, capEnd + lead);
  const right = Math.min(x0 + w0, score.x - u);
  if (right - x < MIN_WIDE_BAR * u) {
    return null;
  }
  return {
    x,
    y,
    w: right - x,
    compact: false,
    capsidMode: mode,
    capsidScale: capsidScale(i, mode),
    capsidPerRow: Math.max(1, i.capsid.count),
    capsid: cap,
    label: { x: x - LABEL_GAP * u - label.w, y: y + 2.5 * u - label.h / 2, w: label.w, h: label.h },
    score,
    ...under(i, x, y, right - x, false, [cap, score]),
  };
}

function stacked(i: HudFitInput, mode: CapsidMode): HudFit | null {
  const { u } = i;
  const label = shownLabel(i);
  const g = u;
  const score = scoreBox(i);
  const step = i.capsid.fw * capsidScale(i, mode) + 2 * u;
  const room = score.x - g - (i.safe.left + 6 * u) + 2 * u;
  const perRow = Math.max(1, Math.min(i.capsid.count, Math.floor(room / step)));
  if (mode !== "count" && Math.ceil(i.capsid.count / perRow) > MAX_CAPSID_ROWS) {
    return null;
  }
  const cap = strip(i, mode, perRow);
  if (mode !== "count" && cap.w > 0 && cap.x + cap.w + g > score.x) {
    return null;
  }
  const w = Math.min(160, i.uiW - 40) * u;
  const x = Math.round(i.w / 2 - w / 2);
  let y = i.safe.top + 34 * u;
  const lift = LABEL_LIFT * u;
  for (const b of [cap, score]) {
    if (label.w > 0 && overlapX(b, x - g, x + label.w + g)) {
      y = Math.max(y, b.y + b.h + g + label.h + lift);
    }
    if (overlapX(b, x, x + w)) {
      y = Math.max(y, b.y + b.h + g);
    }
    if (i.boss && overlapX(b, x - i.youW / 2, x + w / MIN_METER_SPAN + i.youW / 2)) {
      y = Math.max(y, b.y + b.h + 3 * u + i.line);
    }
  }
  return {
    x,
    y,
    w,
    compact: true,
    capsidMode: mode,
    capsidScale: capsidScale(i, mode),
    capsidPerRow: perRow,
    capsid: cap,
    label: { x, y: y - lift - label.h, w: label.w, h: label.h },
    score,
    ...under(i, x, y, w, true, [cap, score]),
  };
}

/** True when the rows under the bar keep off the Capsid strip, the score and the level label. */
export function rowsClear(f: HudFit, input: HudFitInput): boolean {
  const rows = input.boss ? f.boss : f.feed;
  const m = input.boss ? f.mult.boss : f.mult.feed;
  const tops = [f.capsid, f.score, ...(input.boss ? [] : [f.label])];
  return (
    rows.every((r) => tops.every((t) => !hits(r, t))) &&
    (!m || [...rows, f.capsid, ...(input.boss ? [] : [f.label])].every((r) => !hits(m, r)))
  );
}

/** True when nothing the HUD draws reaches the player's body or heading cue at rest zoom. */
export function clearOfPlayer(i: HudFit, input: HudFitInput): boolean {
  const reach = playerReach(input);
  const limit = reach.y - input.u;
  const m = input.boss ? i.mult.boss : i.mult.feed;
  return [i.capsid, i.label, i.score, ...(input.boss ? i.boss : i.feed), ...(m ? [m] : [])].every(
    (b) => !overlapX(b, reach.x, reach.x + reach.w) || b.y + b.h <= limit,
  );
}

/**
 * Lays the top HUD out so the Capsid strip, level label, growth bar and score never overlap and nothing under them
 * reaches the player. Tries, in order: the wide row (bar centered, else narrowed between the two ends), the stacked
 * phone layout; each first with the full Capsid strip, then the same art one scale smaller, then one icon and a count.
 * Phones (uiW < 300) only stack. Only when none of those keeps off the player does the frenzy line give way.
 */
export function fitHud(i: HudFitInput): HudFit {
  const modes: Array<CapsidMode> = ["strip", "small", "count"];
  let last: HudFit | null = null;
  for (const input of [i, { ...i, multW: 0 }]) {
    const tries: Array<() => HudFit | null> = [];
    if (input.uiW >= 300) {
      for (const m of modes) {
        tries.push(() => wide(input, m));
      }
    }
    for (const m of modes) {
      tries.push(() => stacked(input, m));
    }
    for (const t of tries) {
      const f = t();
      if (f && clearOfPlayer(f, input) && rowsClear(f, input)) {
        return { ...f, multHidden: input.multW === 0 && i.multW > 0 };
      }
      last ??= f;
    }
  }
  return last ?? stacked(i, "count")!;
}
