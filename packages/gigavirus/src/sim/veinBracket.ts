import { ANTIBODY, antibodyRadius } from "./antibody.ts";
import { len } from "./math.ts";
import { inView, underControl } from "./threatGate.ts";
import type { ThreatHost } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { BracketAim, Creature } from "./types.ts";

/**
 * The Vein feed's B-cell attack: two antibodies laid either side of a food lane ahead of her,
 * `gap` of her radii apart edge to edge, at the farthest point `lead` seconds of her travel
 * ahead where both show whole (`inset` inside the view, below the `hud` band, off the
 * controls). The lane runs from her through the gap at one of `turns` (radians off her travel)
 * and carries at least one edible meal; the richest lane wins. The shots fly straight to their
 * spots without homing, rest there drifting with the current for `linger` seconds and then fade
 * harmlessly over ANTIBODY.fade. Off, the B-cell looses its aimed volley.
 */
export const VEIN_BRACKET = {
  on: true,
  gap: 4,
  lead: [0.5, 1.2],
  step: 0.05,
  turns: [0, 0.3, -0.3, 0.6, -0.6],
  inset: 8,
  hud: 0.2,
  linger: 1.6,
  /** The seam proof: a lane point counts as taken within this many of her radii of it. */
  take: 1,
  tail: 0.4,
};

/** A shot's mode while it flies to, or rests on, its bracket spot. */
export const AB_BRACKET = 7;

const AT: Vec2 = { x: 0, y: 0 };

/** Her direction of travel over the ground, or toward the middle while she idles; returns her ground speed. */
function travel(host: ThreatHost, out: Vec2): number {
  const p = host.player;
  host.flowAt(p.x, p.y, AT);
  const vx = p.vx + AT.x;
  const vy = p.vy + AT.y;
  const s = len(vx, vy);
  if (s > 1e-3) {
    out.x = vx / s;
    out.y = vy / s;
  } else {
    const d = len(p.x, p.y) || 1;
    out.x = -p.x / d;
    out.y = -p.y / d;
  }
  return s;
}

/** Each shot's centre offset from the lane line, and its radius, for a shooter of radius `r`. */
export function bracketSize(r: number, host: ThreatHost) {
  const p = host.player;
  const shot = antibodyRadius(r, p.r);
  return { half: (VEIN_BRACKET.gap * p.r) / 2 + shot, shot };
}

/** Whether a shot of radius `r` at (x, y) shows whole for her: in view, below the HUD band, off the controls. */
function shows(host: ThreatHost, x: number, y: number, r: number): boolean {
  const v = host.view;
  if (!inView(v, x, y, r, VEIN_BRACKET.inset)) {
    return false;
  }
  if (y - r < v.y + v.h * VEIN_BRACKET.hud + VEIN_BRACKET.inset) {
    return false;
  }
  return !underControl(v, host.zones, x, y, r);
}

/**
 * The bracket for a B-cell of radius `r` now: the richest lane with an edible meal on its line
 * through the gap, at its farthest readable point. Undefined when no lane has one.
 */
export function bracketLane(host: ThreatHost, r: number): BracketAim | undefined {
  const p = host.player;
  const u: Vec2 = { x: 0, y: 0 };
  const s = travel(host, u);
  const pace = Math.max(s, host.topSpeed * 0.5);
  const { half, shot } = bracketSize(r, host);
  const gapHalf = (VEIN_BRACKET.gap * p.r) / 2;
  let best: BracketAim | undefined;
  let bestValue = 0;
  for (const turn of VEIN_BRACKET.turns) {
    const dx = u.x * Math.cos(turn) - u.y * Math.sin(turn);
    const dy = u.x * Math.sin(turn) + u.y * Math.cos(turn);
    const nx = -dy;
    const ny = dx;
    let reach = -1;
    for (let T = VEIN_BRACKET.lead[1]; T >= VEIN_BRACKET.lead[0] - 1e-9; T -= VEIN_BRACKET.step) {
      const lx = p.x + dx * pace * T;
      const ly = p.y + dy * pace * T;
      if (
        shows(host, lx + nx * half, ly + ny * half, shot) &&
        shows(host, lx - nx * half, ly - ny * half, shot)
      ) {
        reach = pace * T;
        break;
      }
    }
    if (reach < 0) {
      continue;
    }
    let value = 0;
    for (const o of host.creatures) {
      if (!o.alive || o.species.hazard || o.r >= host.edibleR) {
        continue;
      }
      const along = (o.x - p.x) * dx + (o.y - p.y) * dy;
      const aside = Math.abs((o.x - p.x) * nx + (o.y - p.y) * ny);
      if (along > p.r && along < reach + gapHalf && aside < gapHalf) {
        value += o.r * o.r;
      }
    }
    if (value > bestValue) {
      bestValue = value;
      const lx = p.x + dx * reach;
      const ly = p.y + dy * reach;
      best = {
        ax: lx + nx * half,
        ay: ly + ny * half,
        bx: lx - nx * half,
        by: ly - ny * half,
        r: shot,
        frozen: false,
      };
    }
  }
  return best;
}

/** The midpoint of a bracket's gap and the lane's direction through it, away from `from`. */
export function bracketSeam(
  aim: BracketAim,
  from: Vec2,
  out: { mx: number; my: number; dx: number; dy: number },
): void {
  out.mx = (aim.ax + aim.bx) / 2;
  out.my = (aim.ay + aim.by) / 2;
  const gx = aim.bx - aim.ax;
  const gy = aim.by - aim.ay;
  const g = len(gx, gy) || 1;
  let dx = -gy / g;
  let dy = gx / g;
  if ((out.mx - from.x) * dx + (out.my - from.y) * dy < 0) {
    dx = -dx;
    dy = -dy;
  }
  out.dx = dx;
  out.dy = dy;
}

/** A bracket shot's whole life: its flight to its spot at `speed`, its rest and its harmless fade. */
export function bracketLife(x: number, y: number, tx: number, ty: number, speed: number): number {
  return len(tx - x, ty - y) / Math.max(1, speed) + VEIN_BRACKET.linger + ANTIBODY.fade;
}

/** Whether a shot is a bracket shot that has begun to fade, and so can no longer hurt. */
export function bracketSpent(c: Creature): boolean {
  return c.mode === AB_BRACKET && c.lifetime <= ANTIBODY.fade;
}

/**
 * One step of a bracket shot's own motion, shared by the sim and the exit test: straight at its
 * spot at `speed` until it gets there, then at rest. Returns the speed it moves at this step.
 */
export function bracketMove(
  s: { x: number; y: number; vx: number; vy: number },
  tx: number,
  ty: number,
  speed: number,
  dt: number,
): void {
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = len(dx, dy);
  if (d <= speed * dt || speed <= 0) {
    s.vx = 0;
    s.vy = 0;
    if (speed > 0) {
      s.x = tx;
      s.y = ty;
    }
    return;
  }
  s.vx = (dx / d) * speed;
  s.vy = (dy / d) * speed;
}
