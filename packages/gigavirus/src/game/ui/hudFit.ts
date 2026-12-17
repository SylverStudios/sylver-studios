import type { Box } from "./fitPlan.ts";

export interface HudFitInput {
  w: number;
  h: number;
  safe: { top: number; right: number; bottom: number; left: number };
  u: number;
  /** Width in UI units; below 300 the HUD stacks the growth bar under the top row. */
  uiW: number;
  /** The Capsid strip: how many pips, one pip's frame size in art px, and the scale it would like. */
  capsid: { count: number; fw: number; fh: number; scale: number };
  /** The `LV n` label at its current text. */
  label: { w: number; h: number };
  /** The score at its widest so far, right-aligned by the pause button. */
  score: { w: number; h: number };
}

export interface HudFit {
  /** The growth bar track; its height is fixed by the HUD. */
  x: number;
  y: number;
  w: number;
  compact: boolean;
  /** Capsid pips per row; the strip wraps only when one row would run into the score. */
  capsidPerRow: number;
  capsid: Box;
  label: Box;
  score: Box;
}

const LABEL_GAP = 4;
const LABEL_LIFT = 2;
const MIN_WIDE_BAR = 60;

function overlapX(a: Box, x0: number, x1: number): boolean {
  return a.w > 0 && a.x < x1 && x0 < a.x + a.w;
}

function strip(i: HudFitInput, perRow: number): Box {
  const { u, safe, capsid } = i;
  const pad = 6 * u;
  const n = capsid.count;
  if (n <= 0) {
    return { x: safe.left + pad, y: safe.top + pad, w: 0, h: 0 };
  }
  const cols = Math.min(n, perRow);
  const rows = Math.ceil(n / cols);
  const pw = capsid.fw * capsid.scale;
  const ph = capsid.fh * capsid.scale;
  return {
    x: safe.left + pad,
    y: safe.top + pad,
    w: cols * pw + (cols - 1) * 2 * u,
    h: rows * ph + (rows - 1) * 2 * u,
  };
}

export function scoreBox(i: HudFitInput): Box {
  const { u, safe } = i;
  const pad = 6 * u;
  const right = i.w - safe.right - pad - 22 * u;
  return { x: right - i.score.w, y: safe.top + pad, w: i.score.w, h: i.score.h };
}

/**
 * Lays the top HUD out so the Capsid strip, the level label, the growth bar and the score never overlap. The wide
 * row keeps its centred bar when it fits, narrows the bar between the two ends when it does not, and stacks the bar
 * under the top row (the phone layout) when even a narrow bar has no room. The stacked layout drops the bar below
 * anything over the label or bar and, if the top row itself is too full, wraps the Capsid strip onto more rows.
 */
export function fitHud(i: HudFitInput): HudFit {
  const { u, label } = i;
  const g = u;
  const score = scoreBox(i);
  if (i.uiW >= 300) {
    const cap = strip(i, i.capsid.count);
    const w0 = Math.min(110, Math.floor(i.uiW * 0.36)) * u;
    const x0 = Math.round(i.w / 2 - w0 / 2);
    const y = i.safe.top + 8 * u;
    const capEnd = cap.w > 0 ? cap.x + cap.w + g : 0;
    const x = Math.max(x0, capEnd + label.w + LABEL_GAP * u);
    const right = Math.min(x0 + w0, score.x - g);
    if (right - x >= MIN_WIDE_BAR * u) {
      return {
        x,
        y,
        w: right - x,
        compact: false,
        capsidPerRow: Math.max(1, i.capsid.count),
        capsid: cap,
        label: {
          x: x - LABEL_GAP * u - label.w,
          y: y + 2.5 * u - label.h / 2,
          w: label.w,
          h: label.h,
        },
        score,
      };
    }
  }
  const step = i.capsid.fw * i.capsid.scale + 2 * u;
  const room = score.x - g - (i.safe.left + 6 * u) + 2 * u;
  const perRow = Math.max(1, Math.min(i.capsid.count, Math.floor(room / step)));
  const cap = strip(i, perRow);
  const w = Math.min(160, i.uiW - 40) * u;
  const x = Math.round(i.w / 2 - w / 2);
  let y = i.safe.top + 34 * u;
  const lift = LABEL_LIFT * u;
  for (const b of [cap, score]) {
    if (overlapX(b, x - g, x + label.w + g)) {
      y = Math.max(y, b.y + b.h + g + label.h + lift);
    }
    if (overlapX(b, x, x + w)) {
      y = Math.max(y, b.y + b.h + g);
    }
  }
  return {
    x,
    y,
    w,
    compact: true,
    capsidPerRow: perRow,
    capsid: cap,
    label: { x, y: y - lift - label.h, w: label.w, h: label.h },
    score,
  };
}
