import type Phaser from "phaser";

export type RailMarkKind = "mother" | "food" | "volley" | "sweep";

export interface RailMark {
  kind: RailMarkKind;
  sx: number;
  sy: number;
  edible: boolean;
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

const PRIORITY: Record<RailMarkKind, number> = { volley: 3, sweep: 3, mother: 2, food: 1 };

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
  const placed: Array<Placed> = [];
  const order = [...marks].sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind]);
  for (const mark of order) {
    const p = railPoint(rect, mark.sx, mark.sy);
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < MERGE_PX * dpr)) {
      continue;
    }
    placed.push({ ...p, mark });
  }
  const line = Math.max(1, 1.5 * dpr);
  const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 3);
  for (const q of placed) {
    const m = q.mark;
    const tx = -q.ny;
    const ty = q.nx;
    switch (m.kind) {
      case "mother":
        bulge(
          g,
          q,
          MEMBRANE_PX * dpr * (0.9 + 0.12 * pulse),
          m.edible ? colors.mint : colors.danger,
          0.85,
          colors.ink,
          line,
        );
        break;
      case "volley":
        bulge(g, q, (8 + 4 * pulse) * dpr, colors.volley, 0.9, colors.ink, line);
        break;
      case "food": {
        const ix = q.x + q.nx * 6 * dpr;
        const iy = q.y + q.ny * 6 * dpr;
        g.lineStyle(line, colors.ink, 0.9);
        g.fillStyle(colors.mint, 0.6 + 0.4 * pulse);
        for (const s of [-1, 1]) {
          g.fillCircle(ix + tx * s * 4.5 * dpr, iy + ty * s * 4.5 * dpr, 3.5 * dpr);
          g.strokeCircle(ix + tx * s * 4.5 * dpr, iy + ty * s * 4.5 * dpr, 3.5 * dpr);
        }
        break;
      }
      case "sweep": {
        const shift = ((t * 2) % 1) * 8 * dpr;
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

interface Placed extends RailPoint {
  mark: RailMark;
}
