import { DISH_PRESSURE } from "./dishPressure.ts";
import { clamp, clamp01, len, lerp, wrapAngle } from "./math.ts";
import { TUNING } from "./tuning.ts";
import type { Creature } from "./types.ts";

export const PULSE_TELL = 34;

export const PULSE = {
  gape: 0.9,
  lock: 0.4,
  pull: 0.85,
  slack: 0.65,
  cool: 4,
  gap: 6.5,
  cone: (32 * Math.PI) / 180,
  edge: 0.35,
  reachFade: 0.2,
  rise: 0.12,
  fall: 0.1,
  mouth: 0.85,
  lip: 0.45,
  lipSpan: 0.55,
  playerMax: 420,
  playerFrac: 0.55,
  playerFracSmall: 0.3,
  smallR: 15,
  fullR: 22.5,
  prey: 1.6,
  preyGape: 0.55,
  preyRatio: 0.7,
  turn: 2.6,
  approach: 0.2,
  mealMin: 0.18,
  react: 0.23,
  headings: 16,
  proofStep: 1 / 30,
  proofMin: 1.5,
  clearance: 0.25,
  rimBand: 120,
  inward: 0.3,
  retry: 0.1,
} as const;

export interface PulseVec {
  x: number;
  y: number;
}

export function mouthOf(c: Creature, heading: number, out: PulseVec): PulseVec {
  out.x = c.x + Math.cos(heading) * c.r * PULSE.mouth;
  out.y = c.y + Math.sin(heading) * c.r * PULSE.mouth;
  return out;
}

export function pulseReach(c: Creature): number {
  return c.r * DISH_PRESSURE.pullRange;
}

export function plainAccel(r: number): number {
  const t = TUNING.player;
  const top = t.baseTopSpeed * Math.pow(Math.max(r, 1) / TUNING.startRadius, t.topSpeedSizeExp);
  return top / t.accelTime;
}

export function playerPulseCap(r: number): number {
  const u = clamp01((r - PULSE.smallR) / (PULSE.fullR - PULSE.smallR));
  const frac = lerp(PULSE.playerFracSmall, PULSE.playerFrac, u);
  return Math.min(PULSE.playerMax, frac * plainAccel(r));
}

export function coneWeight(
  mx: number,
  my: number,
  aim: number,
  reach: number,
  x: number,
  y: number,
): number {
  const dx = x - mx;
  const dy = y - my;
  const d = len(dx, dy);
  if (d > reach || d < 1e-6) {
    return 0;
  }
  const off = Math.abs(wrapAngle(Math.atan2(dy, dx) - aim));
  if (off >= PULSE.cone) {
    return 0;
  }
  const side = clamp01((PULSE.cone - off) / (PULSE.cone * PULSE.edge));
  const far = clamp01((reach - d) / (reach * PULSE.reachFade));
  return side * far;
}

export function coneAccel(
  mx: number,
  my: number,
  aim: number,
  reach: number,
  x: number,
  y: number,
  scale: number,
  out: PulseVec,
): PulseVec {
  const w = coneWeight(mx, my, aim, reach, x, y);
  if (w <= 0) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const dx = mx - x;
  const dy = my - y;
  const d = len(dx, dy) || 1;
  out.x = (dx / d) * scale * w;
  out.y = (dy / d) * scale * w;
  return out;
}

export function pullEnvelope(since: number, left: number): number {
  return clamp01(since / PULSE.rise) * clamp(left / PULSE.fall, 0, 1);
}
