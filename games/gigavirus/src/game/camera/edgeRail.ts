import type Phaser from "phaser";
import { placeRail } from "../../sim/camera/rail.ts";
import type { PlacedMark, RailMark, RailPoint, RailRect } from "../../sim/camera/rail.ts";

export { placeRail, railPoint, railRect, railScreen } from "../../sim/camera/rail.ts";
export type {
  PlacedMark,
  RailMark,
  RailMarkKind,
  RailPoint,
  RailRect,
} from "../../sim/camera/rail.ts";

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
  own?: (q: PlacedMark) => boolean,
): void {
  const placed = placeRail(rect, marks, dpr);
  const line = Math.max(1, 1.5 * dpr);
  const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 3);
  for (const q of placed) {
    if (own?.(q)) {
      continue;
    }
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
