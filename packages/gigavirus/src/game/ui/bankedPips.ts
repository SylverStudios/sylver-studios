import type { Box } from "./fitPlan.ts";

export const BANKED_PIPS_MAX = 5;

export interface BankedInput {
  /** Owed picks; at most BANKED_PIPS_MAX are drawn. */
  n: number;
  u: number;
  compact: boolean;
  /** The growth bar track. */
  bar: Box;
  /** The `LV n` label. */
  label: Box;
  /** Both HUD ends and anything else the row must stay off: the Capsid strip, score, frenzy line, pause button. */
  avoid: ReadonlyArray<Box>;
  /** The safe-area rectangle of the screen. */
  view: Box;
}

export interface BankedPlan {
  spot: "label" | "barEnd" | "bar";
  /** Top-left of the first pip square. */
  x: number;
  y: number;
  s: number;
  gap: number;
  count: number;
}

export function pipSize(u: number) {
  return { s: 6 * u, gap: 3 * u };
}

/** The row's drawn bounds: every pip square plus its one-unit dark backing. */
export function bankedRow(p: BankedPlan, u: number): Box {
  const w = p.count * p.s + (p.count - 1) * p.gap;
  return { x: p.x - u, y: p.y - u, w: w + 2 * u, h: p.s + 2 * u };
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function within(a: Box, b: Box): boolean {
  return a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
}

/**
 * Beside the level number when that is clear of both HUD ends, else just past the bar's end, else on the bar's
 * own right end, which sits between the two ends on every layout.
 */
export function planBankedPips(i: BankedInput): BankedPlan {
  const { u, bar, label } = i;
  const count = Math.max(0, Math.min(i.n, BANKED_PIPS_MAX));
  const { s, gap } = pipSize(u);
  const rowW = count * s + (count - 1) * gap;
  const barMid = bar.y + bar.h / 2;
  const at = (spot: BankedPlan["spot"], x: number, cy: number): BankedPlan => ({
    spot,
    x: Math.round(x),
    y: Math.round(cy - s / 2),
    s,
    gap,
    count,
  });
  const candidates = [
    i.compact
      ? at("label", label.x + label.w + 3 * u, label.y + label.h / 2)
      : at("label", label.x - 4 * u - rowW, label.y + label.h / 2),
    at("barEnd", bar.x + bar.w + 4 * u, barMid),
  ];
  const clear = 2 * u;
  for (const c of candidates) {
    const r = bankedRow(c, u);
    const padded = { x: r.x - clear, y: r.y - clear, w: r.w + 2 * clear, h: r.h + 2 * clear };
    if (within(r, i.view) && !i.avoid.some((b) => hits(padded, b)) && !hits(r, label)) {
      return c;
    }
  }
  return at("bar", bar.x + bar.w - u - rowW, barMid);
}
