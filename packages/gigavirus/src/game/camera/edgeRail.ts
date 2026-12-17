import type Phaser from "phaser";

export type RailMarkKind = "mother" | "food" | "volley" | "sweep";

export interface RailMark {
  kind: RailMarkKind;
  sx: number;
  sy: number;
  edible: boolean;
  key: number;
  sweep?: number;
  soon?: number;
}

export interface RailRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RailPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export interface RailColors {
  ink: number;
  danger: number;
  mint: number;
  volley: number;
  sweep: number;
}

export const RAIL_COLORS: RailColors = {
  ink: 0x05_0b_0d,
  danger: 0xff_4b_2b,
  mint: 0x7d_ff_c4,
  volley: 0xff_7a_52,
  sweep: 0xff_b5_3a,
};

export const RAIL_PX = 16;
const MEMBRANE_PX = 12;
const MERGE_PX = 24;

const SLIDE_STEPS = 8;

const PRIORITY: Record<RailMarkKind, number> = { sweep: 4, volley: 3, mother: 2, food: 1 };

export interface PlacedMark extends RailPoint {
  kind: RailMarkKind;
  edible: boolean;
  keys: Array<number>;
  sweep?: number;
  soon: number;
  shift: number;
}

export function railPoint(rect: RailRect, sx: number, sy: number): RailPoint {
  const cx = (rect.left + rect.right) / 2;
  const cy = (rect.top + rect.bottom) / 2;
  const hw = (rect.right - rect.left) / 2;
  const hh = (rect.bottom - rect.top) / 2;
  const dx = sx - cx;
  const dy = sy - cy;
  const kx = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ky = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const k = Math.min(kx, ky, 1);
  const x = cx + dx * k;
  const y = cy + dy * k;
  return kx < ky ? { x, y, nx: -Math.sign(dx), ny: 0 } : { x, y, nx: 0, ny: -Math.sign(dy) };
}

function nearest(placed: ReadonlyArray<PlacedMark>, x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const q of placed) {
    best = Math.min(best, Math.hypot(q.x - x, q.y - y));
  }
  return best;
}

function freeSpot(
  rect: RailRect,
  p: RailPoint,
  placed: ReadonlyArray<PlacedMark>,
  gap: number,
): RailPoint {
  if (nearest(placed, p.x, p.y) >= gap) {
    return p;
  }
  const tx = -p.ny;
  const ty = p.nx;
  let best = p;
  let bestD = nearest(placed, p.x, p.y);
  for (let k = 1; k <= SLIDE_STEPS; k++) {
    for (const s of [1, -1]) {
      const d = (s * k * gap) / 2;
      const q = railPoint(rect, p.x + tx * d, p.y + ty * d);
      const free = nearest(placed, q.x, q.y);
      if (free >= gap) {
        return q;
      }
      if (free > bestD) {
        best = q;
        bestD = free;
      }
    }
  }
  return best;
}

export function placeRail(
  rect: RailRect,
  marks: ReadonlyArray<RailMark>,
  dpr: number,
): Array<PlacedMark> {
  const gap = MERGE_PX * dpr;
  const placed: Array<PlacedMark> = [];
  const order = [...marks].sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind]);
  for (const mark of order) {
    const p = railPoint(rect, mark.sx, mark.sy);
    const same = placed.find(
      (q) =>
        q.kind === mark.kind && q.edible === mark.edible && Math.hypot(q.x - p.x, q.y - p.y) < gap,
    );
    if (same) {
      same.keys.push(mark.key);
      same.soon = Math.max(same.soon, mark.soon ?? 0);
      continue;
    }
    const at = freeSpot(rect, p, placed, gap);
    placed.push({
      ...at,
      kind: mark.kind,
      edible: mark.edible,
      keys: [mark.key],
      sweep: mark.sweep,
      soon: mark.soon ?? 0,
      shift: Math.hypot(at.x - p.x, at.y - p.y),
    });
  }
  return placed;
}

function bulge(
  g: Phaser.GameObjects.Graphics,
  p: RailPoint,
  r: number,
  color: number,
  alpha: number,
  ink: number,
  line: number,
): void {
  const a = Math.atan2(p.ny, p.nx);
  g.fillStyle(color, alpha);
  g.beginPath();
  g.arc(p.x, p.y, r, a - Math.PI / 2, a + Math.PI / 2, false);
  g.closePath();
  g.fillPath();
  g.lineStyle(line, ink, 0.9);
  g.beginPath();
  g.arc(p.x, p.y, r, a - Math.PI / 2, a + Math.PI / 2, false);
  g.strokePath();
}

export function drawRail(
  g: Phaser.GameObjects.Graphics,
  rect: RailRect,
  marks: ReadonlyArray<RailMark>,
  t: number,
  dpr: number,
  colors: RailColors = RAIL_COLORS,
): void {
  const placed = placeRail(rect, marks, dpr);
  const line = Math.max(1, 1.5 * dpr);
  const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 3);
  for (const q of placed) {
    const tx = -q.ny;
    const ty = q.nx;
    switch (q.kind) {
      case "mother": {
        const r = MEMBRANE_PX * dpr * (0.9 + 0.12 * pulse);
        bulge(g, q, r, q.edible ? colors.mint : colors.danger, 0.85, colors.ink, line);
        g.fillStyle(colors.ink, 0.85);
        g.fillCircle(q.x + q.nx * r * 0.4, q.y + q.ny * r * 0.4, r * 0.34);
        break;
      }
      case "volley": {
        const buds = Math.min(4, 2 + q.keys.length);
        for (let k = 0; k < buds; k++) {
          const u = buds === 1 ? 0 : k / (buds - 1) - 0.5;
          const lift = (k % 2 === 0 ? 4 : 9) * dpr;
          const bx = q.x + tx * u * 14 * dpr + q.nx * lift;
          const by = q.y + ty * u * 14 * dpr + q.ny * lift;
          const beat = 3 + 3 * q.soon;
          const r = (3.8 + 1.6 * q.soon + 0.6 * Math.sin(t * Math.PI * beat + k * 1.7)) * dpr;
          g.fillStyle(colors.volley, 0.95);
          g.fillCircle(bx, by, r);
          g.lineStyle(line, colors.ink, 0.9);
          g.strokeCircle(bx, by, r);
        }
        break;
      }
      case "food": {
        for (const [s, inset, r] of [
          [-1, 5, 4],
          [1, 9, 3.4],
        ]) {
          const fx = q.x + tx * s * 5 * dpr + q.nx * inset * dpr;
          const fy = q.y + ty * s * 5 * dpr + q.ny * inset * dpr;
          g.lineStyle(3 * dpr, colors.ink, 0.9);
          g.strokeCircle(fx, fy, r * dpr);
          g.lineStyle(1.5 * dpr, colors.mint, 0.65 + 0.35 * pulse);
          g.strokeCircle(fx, fy, r * dpr);
        }
        break;
      }
      case "sweep": {
        const way = q.sweep === undefined ? 0 : Math.cos(q.sweep) * tx + Math.sin(q.sweep) * ty;
        const dir = Math.abs(way) < 0.25 ? 0 : Math.sign(way);
        const shift = dir * ((t * 2) % 1) * 8 * dpr;
        for (let k = 0; k < 3; k++) {
          const d = (3 + k * 4) * dpr;
          const ox = q.x + q.nx * d;
          const oy = q.y + q.ny * d;
          const half = (14 - k * 3) * dpr;
          g.lineStyle(2 * dpr, colors.sweep, 0.9 - k * 0.25);
          g.lineBetween(
            ox - tx * (half - shift),
            oy - ty * (half - shift),
            ox + tx * (half + shift),
            oy + ty * (half + shift),
          );
        }
        break;
      }
    }
  }
}
