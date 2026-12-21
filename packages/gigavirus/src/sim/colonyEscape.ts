import { len } from "./math.ts";

/** A capsule from (x0, y0) to (x1, y1) of radius r; a disc when the two ends meet. */
export interface EscapeShape {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
}

/** A danger between `from` and `to` seconds from now, with the shapes it holds at time t. */
export interface EscapeDanger {
  from: number;
  to: number;
  at(t: number, out: Array<EscapeShape>): void;
}

export interface EscapeSwimmer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Hit radius (radius times the hitbox scale) and full radius, which keeps it inside the dish. */
  hit: number;
  r: number;
  top: number;
  arenaR: number;
}

export interface EscapeRules {
  /** Seconds before the swimmer starts to steer, and the speed-up after it, in seconds at top speed lost. */
  react: number;
  spinUp: number;
  /** Extra seconds per unit of speed (as a share of top speed) it must first cancel to head this way. */
  turn: number;
  margin: number;
  /** Seconds between checks along each route. */
  step: number;
  /** Letting go, the swimmer coasts on: at most \`coast\` seconds' worth of its speed, spent over \`coastT\` seconds. */
  coast: number;
  coastT: number;
}

const HEADINGS = 32;
const REACH = [40, 80, 130, 190, 260, 340, 430, 530, 650, 800] as const;

function shapeGap(px: number, py: number, s: EscapeShape): number {
  const vx = s.x1 - s.x0;
  const vy = s.y1 - s.y0;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - s.x0) * vx + (py - s.y0) * vy) / l2)) : 0;
  return len(px - s.x0 - vx * u, py - s.y0 - vy * u) - s.r;
}

/**
 * Whether a swimmer who keeps still for the reaction time, then steers straight to one spot and
 * waits there, can come through every danger without touching one, staying inside the dish and off
 * the bodies (`walls`, solid unless it already overlaps one). Tries a fan of spots plus any `hints` the caller knows of.
 */
export function canEscape(
  s: EscapeSwimmer,
  dangers: ReadonlyArray<EscapeDanger>,
  walls: ReadonlyArray<EscapeShape>,
  rules: EscapeRules,
  hints: ReadonlyArray<readonly [number, number]> = [],
): boolean {
  if (dangers.length === 0) {
    return true;
  }
  let end = 0;
  let start = Number.POSITIVE_INFINITY;
  for (const d of dangers) {
    end = Math.max(end, d.to);
    start = Math.min(start, d.from);
  }
  const times: Array<number> = [];
  for (let t = Math.max(0, start); t <= end + 1e-6; t += rules.step) {
    times.push(t);
  }
  times.push(end);
  const frames: Array<Array<EscapeShape>> = times.map((t) => {
    const out: Array<EscapeShape> = [];
    for (const d of dangers) {
      if (t >= d.from - 1e-6 && t <= d.to + 1e-6) {
        d.at(t, out);
      }
    }
    return out;
  });
  const room = s.arenaR - s.r;
  const solid = walls.filter((w) => len(s.x - w.x0, s.y - w.y0) - w.r - s.hit >= 0);
  const coastAt = (t: number): number => {
    const k = 1 - Math.min(t, rules.coastT) / rules.coastT;
    return rules.coast * (1 - k * k);
  };
  const clampIn = (x: number, y: number): [number, number] => {
    const l = len(x, y);
    return l > room ? [(x * room) / l, (y * room) / l] : [x, y];
  };
  const [sx, sy] = clampIn(s.x + s.vx * coastAt(rules.react), s.y + s.vy * coastAt(rules.react));
  const drift: EscapeShape = { x0: s.x, y0: s.y, x1: sx, y1: sy, r: 0 };
  for (const w of solid) {
    if (shapeGap(w.x0, w.y0, drift) - w.r - s.hit < 0) {
      return false;
    }
  }
  const tryRoute = (qx: number, qy: number): boolean => {
    const ql = len(qx, qy);
    if (ql > room) {
      qx *= room / ql;
      qy *= room / ql;
    }
    const dx = qx - sx;
    const dy = qy - sy;
    const dist = len(dx, dy);
    const ux = dist > 0 ? dx / dist : 0;
    const uy = dist > 0 ? dy / dist : 0;
    const route: EscapeShape = { x0: sx, y0: sy, x1: qx, y1: qy, r: 0 };
    for (const w of solid) {
      if (shapeGap(w.x0, w.y0, route) - w.r - s.hit < 0) {
        return false;
      }
    }
    const inward = Math.max(0, -(s.vx * ux + s.vy * uy)) / Math.max(1, s.top);
    const lag = rules.react + rules.spinUp + rules.turn * inward;
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      let px: number;
      let py: number;
      if (t < rules.react) {
        [px, py] = clampIn(s.x + s.vx * coastAt(t), s.y + s.vy * coastAt(t));
      } else {
        const go = Math.min(dist, s.top * Math.max(0, t - lag));
        px = sx + ux * go;
        py = sy + uy * go;
      }
      for (const sh of frames[i]) {
        if (shapeGap(px, py, sh) < s.hit + rules.margin) {
          return false;
        }
      }
    }
    return true;
  };
  if (tryRoute(sx, sy)) {
    return true;
  }
  for (const [hx, hy] of hints) {
    if (tryRoute(hx, hy)) {
      return true;
    }
  }
  for (let h = 0; h < HEADINGS; h++) {
    const a = (h / HEADINGS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (const d of REACH) {
      if (tryRoute(sx + ca * d, sy + sa * d)) {
        return true;
      }
    }
  }
  return false;
}
