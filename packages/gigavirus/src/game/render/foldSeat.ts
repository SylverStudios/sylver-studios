import { clamp } from "../../sim/math.ts";

export interface AlphaMask {
  w: number;
  h: number;
  a: Uint8Array;
}

export interface BodyPose {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  originX: number;
  originY: number;
}

export interface FoldSeat {
  angle: number;
  dist: number;
}

export const FOLD = {
  near: 0.91,
  size: 0.82,
  min: 19,
  max: 44,
  perTexel: 48,
  inset: 3,
  insetTexels: 7,
  rim: 1.01,
  deepest: 0.4,
  depth: 42,
  half: 16,
  solid: 200,
  turn: Math.PI / 18,
  turns: 9,
  starts: [0, 0.055, 0.125, 0.235, 0.295],
  life: 0.35,
} as const;

const ALONG = [0, 0.33, 0.66, 1];
const ACROSS = [-1, -0.5, 0, 0.5, 1];
const RIM = [-0.5, 0, 0.5];

/** CSS px per fold texel for a boss of radius `rCss` on screen. */
export function foldTexelCss(rCss: number): number {
  return Math.min(FOLD.near * rCss, clamp(FOLD.size * rCss, FOLD.min, FOLD.max)) / FOLD.perTexel;
}

export function foldInsetCss(texelCss: number): number {
  return Math.max(FOLD.inset, FOLD.insetTexels * texelCss);
}

/** Frame index at `t` seconds into the beat, or -1 once it is over. */
export function foldFrame(t: number): number {
  if (t < 0 || t >= FOLD.life) {
    return -1;
  }
  let f = 0;
  for (let i = 0; i < FOLD.starts.length; i++) {
    if (t >= FOLD.starts[i]) {
      f = i;
    }
  }
  return f;
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function solidAt(mask: AlphaMask, pose: BodyPose, wx: number, wy: number): boolean {
  const dx = wx - pose.x;
  const dy = wy - pose.y;
  const c = Math.cos(-pose.rotation);
  const s = Math.sin(-pose.rotation);
  const ix = Math.floor((dx * c - dy * s) / pose.scaleX + pose.originX);
  const iy = Math.floor((dx * s + dy * c) / pose.scaleY + pose.originY);
  if (ix < 0 || iy < 0 || ix >= mask.w || iy >= mask.h) {
    return false;
  }
  return mask.a[iy * mask.w + ix] >= FOLD.solid;
}

function seatAlong(
  mask: AlphaMask,
  pose: BodyPose,
  r: number,
  angle: number,
  texel: number,
  inset: number,
): number | null {
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const step = Math.max(0.5, Math.abs(pose.scaleX));
  const solid = (along: number, side: number) =>
    solidAt(mask, pose, pose.x + ux * along - uy * side, pose.y + uy * along + ux * side);
  for (let d = r * FOLD.rim; d >= r * FOLD.deepest; d -= step) {
    if (!RIM.every((k) => solid(d, k * FOLD.half * texel))) {
      continue;
    }
    const pivot = d - inset;
    const covered = ALONG.every((f) =>
      ACROSS.every((k) => solid(pivot - f * FOLD.depth * texel, k * FOLD.half * texel)),
    );
    if (covered) {
      return pivot;
    }
  }
  return null;
}

/**
 * Where the fold sits for a meal arriving from world `bearing`: the outermost seat on solid skin
 * along that bearing (or the nearest bearing that has one), `inset` inside the skin, never within
 * `avoid` radians of the body's facing (the jaw, the eye).
 */
export function foldSeat(
  mask: AlphaMask,
  pose: BodyPose,
  r: number,
  bearing: number,
  avoid: number,
  texel: number,
  inset: number,
): FoldSeat | null {
  for (let k = 0; k <= FOLD.turns * 2; k++) {
    const angle = bearing + (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * FOLD.turn;
    if (Math.abs(wrap(angle - pose.rotation)) < avoid) {
      continue;
    }
    const dist = seatAlong(mask, pose, r, angle, texel, inset);
    if (dist !== null) {
      return { angle, dist };
    }
  }
  return null;
}
