import { len } from "./math.ts";
import type { PlayerStats } from "./stats.ts";
import { TUNING } from "./tuning.ts";

export interface PlayerBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export function topSpeed(r: number, stats: PlayerStats): number {
  const t = TUNING.player;
  return (
    t.baseTopSpeed *
    Math.pow(Math.max(r, 1) / TUNING.startRadius, t.topSpeedSizeExp) *
    stats.topSpeedMult
  );
}

export function baseAccel(r: number, stats: PlayerStats): number {
  return (topSpeed(r, stats) / TUNING.player.accelTime) * stats.accelMult;
}

/** How far a swimmer moving at `speed` coasts once the stick is let go. */
export function coastDistance(speed: number, r: number, stats: PlayerStats): number {
  return (speed * speed) / (2 * baseAccel(r, stats) * TUNING.player.releaseDragFactor);
}

export function stepPlayerVelocity(
  p: PlayerBody,
  moveX: number,
  moveY: number,
  stats: PlayerStats,
  dt: number,
  lunging: boolean,
): void {
  const t = TUNING.player;
  const vmax = topSpeed(p.r, stats);
  const accel = baseAccel(p.r, stats);
  let mag = len(moveX, moveY);
  if (mag > 1) {
    moveX /= mag;
    moveY /= mag;
    mag = 1;
  }
  const speed = len(p.vx, p.vy);
  if (lunging) {
    return;
  }
  if (mag < 0.01) {
    const drop = accel * t.releaseDragFactor * dt;
    const k = speed > drop ? (speed - drop) / speed : 0;
    p.vx *= k;
    p.vy *= k;
  } else {
    const dx = moveX / mag;
    const dy = moveY / mag;
    const target = vmax * mag;
    const along = p.vx * dx + p.vy * dy;
    const perpX = p.vx - along * dx;
    const perpY = p.vy - along * dy;
    let newAlong = along;
    if (along < target) {
      const rate = along < 0 ? accel * t.reverseAccelFactor : accel;
      newAlong = Math.min(target, along + rate * dt);
    } else if (along > target) {
      const decay =
        along > vmax ? t.overspeedDecay * (along - vmax) + accel : accel * t.releaseDragFactor;
      newAlong = Math.max(target, along - decay * dt);
    }
    const perpLen = len(perpX, perpY);
    const perpDrop = accel * t.gripFactor * stats.gripMult * dt;
    const pk = perpLen > perpDrop ? (perpLen - perpDrop) / perpLen : 0;
    p.vx = dx * newAlong + perpX * pk;
    p.vy = dy * newAlong + perpY * pk;
  }
  const after = len(p.vx, p.vy);
  if (after > vmax * 1.001 && mag < 0.01) {
    const k = Math.max(vmax / after, Math.exp(-t.overspeedDecay * dt));
    p.vx *= k;
    p.vy *= k;
  }
}

export function slideOnDish(
  p: PlayerBody,
  arenaR: number,
  frictionPerSecond: number,
  dt: number,
): boolean {
  const d = len(p.x, p.y);
  const limit = arenaR - p.r;
  if (d <= limit || d === 0) {
    return false;
  }
  const nx = p.x / d;
  const ny = p.y / d;
  p.x = nx * limit;
  p.y = ny * limit;
  const radial = p.vx * nx + p.vy * ny;
  if (radial > 0) {
    p.vx -= nx * radial;
    p.vy -= ny * radial;
    const k = Math.exp(-frictionPerSecond * dt);
    p.vx *= k;
    p.vy *= k;
  }
  return true;
}
