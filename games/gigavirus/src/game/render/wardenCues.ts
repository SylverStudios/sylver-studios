import { clamp } from "../../sim/math.ts";
import type { Creature } from "../../sim/types.ts";

/**
 * Her eye on the boss.warden sheet: its centre ahead of her body's and its radius, as fractions
 * of her radius. The code-drawn slit sits here until the asset thread's slit overlay lands.
 */
export const WARDEN_EYE = { fwd: 0.683, r: 0.103 } as const;

/** How her crossing's lock shows: the pupil closing to a slit and the ripple along her line. */
export interface CrossCueLook {
  /** Seconds the round pupil takes to close to the slit. */
  close: number;
  /** The slit's half-width, as a fraction of the eye's radius. */
  slit: number;
  /** Alpha of the glow ringing her eye; 0 for none. */
  halo: number;
  /** Seconds the ripple takes from the line's centre to both its ends. */
  ripple: number;
  /** The ripple's width, as a multiple of the line's, and its alpha. */
  width: number;
  alpha: number;
}

const ORDINARY: CrossCueLook = {
  close: 0.08,
  slit: 0.2,
  halo: 0,
  ripple: 0.35,
  width: 2.2,
  alpha: 0.7,
};

const FIRST: CrossCueLook = { ...ORDINARY, slit: 0.13, halo: 0.6, width: 4, alpha: 1 };

/** The look of a crossing's lock: strongest on the fight's first crossing, ordinary after; never its timing. */
export function crossCueLook(first: boolean): CrossCueLook {
  return first ? FIRST : ORDINARY;
}

/** Her drawn eye: its centre, its radius, and the way she faces. */
export interface WardenEye {
  x: number;
  y: number;
  r: number;
  facing: number;
}

/** Where her eye is drawn, following the sprite's facing and its stretch with speed. */
export function wardenEye(c: Creature): WardenEye {
  const speed = Math.hypot(c.vx, c.vy);
  const stretch = Math.min(0.18, speed / Math.max(60, c.r * 18));
  const fwd = c.r * WARDEN_EYE.fwd * (1 + stretch);
  return {
    x: c.x + Math.cos(c.heading) * fwd,
    y: c.y + Math.sin(c.heading) * fwd,
    r: c.r * WARDEN_EYE.r,
    facing: c.heading,
  };
}

/** How far the ripple's heads have run from the line's centre (0) to its ends (1), `age` s after lock; null before and after. */
export function rippleAt(age: number, look: CrossCueLook): number | null {
  const u = age / look.ripple;
  if (u < 0 || u >= 1) {
    return null;
  }
  return 1 - (1 - u) * (1 - u);
}

/** The narrowest the slit is ever drawn, in CSS px across: at a 12 px eye it still reads as a dark bar. */
export const SLIT_MIN_CSS = 2.5;

/** The slit's half-width and half-length, in world units. */
export interface SlitSize {
  half: number;
  long: number;
}

/** The slit for an eye of radius `r`, `shut` closed, with `css` world units to one CSS px: never thinner than `SLIT_MIN_CSS`. */
export function slitSize(r: number, shut: number, look: CrossCueLook, css: number): SlitSize {
  const half = r * (0.42 + (look.slit - 0.42) * shut);
  return {
    half: Math.max(half, Math.min(r * 0.42, (SLIT_MIN_CSS / 2) * css)),
    long: r * (0.42 + 0.46 * shut),
  };
}

/** The payment flash at the crossing point: its core's color and alpha, and its glow's alpha. */
export interface PayFlashLook {
  core: number;
  coreAlpha: number;
  glow: number;
}

/** Reduced flashing keeps the payment flash but softens its white core. */
export function payFlashLook(reduced: boolean): PayFlashLook {
  return reduced
    ? { core: 0xc8_fa_ff, coreAlpha: 0.35, glow: 0.3 }
    : { core: 0xff_ff_ff, coreAlpha: 1, glow: 0.45 };
}

/** How shut her pupil is (0 round, 1 slit), `age` s after lock. */
export function slitAt(age: number, look: CrossCueLook): number {
  return clamp(age / look.close, 0, 1);
}
