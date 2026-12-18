import type { Rarity } from "../../sim/mutations.ts";

/** One tier's colour steps: `base` for frames, glows and fx; `light` for text on dark panels; `dark` for fills under text. */
export interface TierColor {
  base: number;
  light: number;
  dark: number;
}

/**
 * The one source of the tier colours (RJ, 2026-12-17): Common leaf green, Rare blue, Epic purple, Legendary orange.
 * Evolution keeps its amber so the boss reward never reads as a draft tier. These live on card frames, labels and UI
 * only: never a body tint, rim, mark, prey or pickup colour, and never in live play.
 */
export const TIER: Readonly<Record<Rarity, TierColor>> = {
  common: { base: 0x5f_c4_2a, light: 0xb6_ea_86, dark: 0x1d_48_0c },
  rare: { base: 0x3f_8e_ff, light: 0xa8_cc_ff, dark: 0x10_33_78 },
  epic: { base: 0xb2_5c_ff, light: 0xdd_be_ff, dark: 0x42_16_74 },
  legendary: { base: 0xff_8c_2a, light: 0xff_cc_92, dark: 0x6a_30_00 },
  evolution: { base: 0xff_c9_4d, light: 0xff_e6_aa, dark: 0x6b_46_10 },
};

/** The hot core inside a Legendary's shine: a gold-white that reads as heat on top of the orange. */
export const LEGENDARY_CORE = 0xff_e6_9a;

/**
 * What tells the tiers apart without colour: frame line weight in ui pixels, pip count on the bottom frame line,
 * and corner ornaments (0 none, 1 brackets, 2 studs).
 */
export interface TierMark {
  rank: number;
  weight: number;
  pips: number;
  corners: 0 | 1 | 2;
}

export const TIER_MARK: Readonly<Record<Rarity, TierMark>> = {
  common: { rank: 0, weight: 1, pips: 1, corners: 0 },
  rare: { rank: 1, weight: 2, pips: 2, corners: 0 },
  epic: { rank: 2, weight: 3, pips: 3, corners: 1 },
  legendary: { rank: 3, weight: 4, pips: 4, corners: 2 },
  evolution: { rank: 4, weight: 3, pips: 0, corners: 2 },
};

/** The tier label text, e.g. "RARE"; Evolution cards say so. */
export function tierLabel(r: Rarity): string {
  return r.toUpperCase();
}

/**
 * The reveal and pick fanfare for one tier. Times in ms, sizes in ui pixels, counts are hard caps.
 * Every tier climbs on several of these at once, so neighbours differ at a glance; Common stays quiet on purpose.
 */
export interface Fanfare {
  /** Slot glow before the card turns (Legendary's anticipation beat). */
  anticipationMs: number;
  /** The flip-in tween. */
  dealMs: number;
  /** Bubbles puffed off the frame as it lands. */
  puff: number;
  /** A ring of bubbles thrown outward from the frame. */
  ring: number;
  /** Additive burst particles from the frame. */
  burst: number;
  /** Bright core flash behind the card as it lands (peak alpha, 0 = none). */
  flash: number;
  /** Rays behind the card, their length as a share of the card's long side, and the alpha they keep while it is up. */
  rays: number;
  rayLen: number;
  rayRest: number;
  /** Sheen streaks running the frame band: a lap of \`sheenLapMs\`, then \`sheenGapMs\` dark, for as long as the card is up. */
  sheen: number;
  sheenLapMs: number;
  sheenGapMs: number;
  /** Motes circling in the frame band while the card is up. */
  motes: number;
  /** Live cap of falling sparkle while the card is up (half in the frame band, half beside and behind the card). */
  sparkle: number;
  /** Landing scale pop (1 = none) and how long it holds at the peak. */
  pop: number;
  popHoldMs: number;
  /** Extra backdrop alpha this card adds while on screen. */
  dim: number;
  /** The other cards flinch by this share as it lands (0 = none). */
  punch: number;
  /** Camera shake intensity before the player's shake setting (0 = none). */
  shake: number;
  /** Music dip depth under the fanfare (1 = none). */
  duck: number;
  /** Resting glow alpha behind the card, how much it breathes, and its size as a multiple of the card. */
  glow: number;
  breathe: number;
  halo: number;
}

const QUIET = {
  anticipationMs: 0,
  puff: 0,
  ring: 0,
  burst: 0,
  flash: 0,
  rays: 0,
  rayLen: 0,
  rayRest: 0,
  sheen: 0,
  sheenLapMs: 700,
  sheenGapMs: 0,
  motes: 0,
  sparkle: 0,
  pop: 1,
  popHoldMs: 0,
  dim: 0,
  punch: 0,
  shake: 0,
  duck: 1,
  breathe: 0,
  halo: 1.5,
} satisfies Omit<Fanfare, "dealMs" | "glow">;

const FANFARE: Readonly<Record<Rarity, Fanfare>> = {
  common: { ...QUIET, dealMs: 300, puff: 6, glow: 0.1 },
  rare: {
    ...QUIET,
    dealMs: 380,
    puff: 4,
    ring: 12,
    sheen: 1,
    sheenLapMs: 700,
    sheenGapMs: 1800,
    pop: 1.07,
    glow: 0.24,
    breathe: 0.04,
  },
  epic: {
    ...QUIET,
    dealMs: 440,
    ring: 16,
    burst: 28,
    flash: 0.45,
    rays: 6,
    rayLen: 1,
    sheen: 2,
    sheenLapMs: 900,
    sheenGapMs: 1500,
    motes: 8,
    pop: 1.16,
    popHoldMs: 60,
    dim: 0.14,
    punch: 0.04,
    glow: 0.34,
    breathe: 0.14,
    halo: 1.7,
  },
  legendary: {
    ...QUIET,
    anticipationMs: 380,
    dealMs: 480,
    ring: 24,
    burst: 56,
    flash: 1,
    rays: 14,
    rayLen: 1.6,
    rayRest: 0.32,
    sheen: 3,
    sheenLapMs: 2400,
    motes: 0,
    sparkle: 18,
    pop: 1.22,
    popHoldMs: 200,
    dim: 0.26,
    punch: 0.06,
    shake: 0.006,
    duck: 0.35,
    glow: 0.5,
    breathe: 0.22,
    halo: 2.1,
  },
  evolution: {
    ...QUIET,
    dealMs: 460,
    ring: 12,
    burst: 12,
    sheen: 1,
    sheenLapMs: 700,
    sheenGapMs: 2000,
    pop: 1.08,
    glow: 0.34,
  },
};

/** A sheen streak's lap is running at \`ms\` into its cycle (false while it rests between laps). */
export function sheenRunning(f: Fanfare, ms: number): boolean {
  return f.sheenGapMs <= 0 || ms % (f.sheenLapMs + f.sheenGapMs) < f.sheenLapMs;
}

/**
 * A tier's fanfare. \`calm\` (reduced flashing, or the OS asks for reduced motion) keeps the ranking in frame weight,
 * pips, glow, dim, deal order and a few soft particles, and drops rays, flashes, sheen runs, motes, sparkle,
 * breathing, punch and shake.
 */
export function fanfare(r: Rarity, calm: boolean): Fanfare {
  const f = FANFARE[r];
  if (!calm) {
    return f;
  }
  return {
    ...f,
    puff: Math.min(f.puff, 3),
    ring: Math.ceil(f.ring / 3),
    burst: Math.ceil(f.burst / 4),
    flash: 0,
    rays: 0,
    rayRest: 0,
    sheen: 0,
    motes: 0,
    sparkle: 0,
    pop: 1 + (f.pop - 1) / 3,
    popHoldMs: 0,
    punch: 0,
    shake: 0,
    breathe: 0,
  };
}

/** The order cards land in: lowest tier first, Epic and Legendary last; ties keep their slot order. */
export function dealOrder(rarities: ReadonlyArray<Rarity>): Array<number> {
  return rarities
    .map((r, i) => ({ i, rank: TIER_MARK[r].rank }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.i);
}

/** Gap between card deals, in ms. */
export const DEAL_STEP = 110;
/** Picks open once every card is readable, and never later than the draft's 3.0 s floor. */
export const ARM_MIN = 420;
export const ARM_CAP = 3000;

export interface RevealPlan {
  /** When each card's slot starts (its anticipation, then its flip), in ms. */
  start: Array<number>;
  /** When the last card has landed and every card reads. */
  readable: number;
  /** When picks open. */
  arm: number;
}

/** The reveal timeline for a row dealt from `delay` ms: tier order, Legendary's beat, and when picks open. */
export function revealPlan(
  rarities: ReadonlyArray<Rarity>,
  delay: number,
  calm: boolean,
): RevealPlan {
  const start = rarities.map(() => delay);
  let t = delay;
  for (const [k, i] of dealOrder(rarities).entries()) {
    start[i] = t + (k > 0 ? DEAL_STEP : 0);
    t = start[i] + fanfare(rarities[i], calm).anticipationMs;
  }
  let readable = 0;
  for (const [i, r] of rarities.entries()) {
    const f = fanfare(r, calm);
    readable = Math.max(readable, start[i] + f.anticipationMs + f.dealMs);
  }
  return { start, readable, arm: Math.min(ARM_CAP, Math.max(ARM_MIN, readable)) };
}

/** Total burst particles one pick can add, so the pooled emitter's cap is never the thing that trims a tier. */
export const DRAFT_PARTICLE_CAP = 260;
/** The pooled emitter behind the cards: bursts leaving a top or bottom edge, and sparkle beside a Legendary. */
export const DRAFT_UNDER_CAP = 200;

/**
 * A point on the frame line of a `w`×`h` card (centre origin) at progress `k` in 0..1, clockwise from the top-left
 * corner, `inset` in from the edge.
 */
export interface FramePoint {
  x: number;
  y: number;
}

export function framePoint(w: number, h: number, k: number, inset: number): FramePoint {
  const x0 = -w / 2 + inset;
  const y0 = -h / 2 + inset;
  const fw = w - 2 * inset;
  const fh = h - 2 * inset;
  const per = 2 * (fw + fh);
  let d = (((k % 1) + 1) % 1) * per;
  if (d <= fw) {
    return { x: x0 + d, y: y0 };
  }
  d -= fw;
  if (d <= fh) {
    return { x: x0 + fw, y: y0 + d };
  }
  d -= fh;
  if (d <= fw) {
    return { x: x0 + fw - d, y: y0 + fh };
  }
  d -= fw;
  return { x: x0, y: y0 + fh - d };
}

export interface FrameSpawn extends FramePoint {
  /** The outward normal of the edge the point is on. */
  nx: number;
  ny: number;
}

/** A point on a card's outer edge at progress \`k\` and the way out from it, so fx leave the card, never cross it. */
export function frameSpawn(w: number, h: number, k: number): FrameSpawn {
  const p = framePoint(w, h, k, 0);
  const eps = 1e-6;
  if (Math.abs(p.y + h / 2) < eps) {
    return { ...p, nx: 0, ny: -1 };
  }
  if (Math.abs(p.x - w / 2) < eps) {
    return { ...p, nx: 1, ny: 0 };
  }
  if (Math.abs(p.y - h / 2) < eps) {
    return { ...p, nx: 0, ny: 1 };
  }
  return { ...p, nx: -1, ny: 0 };
}

/** How far the card face is washed toward the tier's dark step. */
export const FACE_WASH = 0.32;

function mix(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/**
 * Recolours a card panel's RGBA pixels in place for a tier: the saturated bezel (the panel's magenta, or the
 * Legendary art's gold when \`keepBezel\` is off) takes the tier's ramp from dark to light by its brightness, and the face
 * is washed toward the tier's dark step. Near-black outline pixels stay as they are.
 */
export function recolorCard(px: Uint8ClampedArray, rarity: Rarity, keepBezel: boolean): void {
  const c = TIER[rarity];
  const [dr, dg, db] = [(c.dark >> 16) & 0xff, (c.dark >> 8) & 0xff, c.dark & 0xff];
  const [lr, lg, lb] = [(c.light >> 16) & 0xff, (c.light >> 8) & 0xff, c.light & 0xff];
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) {
      continue;
    }
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max < 16) {
      continue;
    }
    const sat = (max - min) / max;
    const teal = g >= r && b >= r;
    if (!keepBezel && sat > 0.45 && !teal) {
      const t = Math.min(1, max / 230);
      px[i] = mix(dr, lr, t);
      px[i + 1] = mix(dg, lg, t);
      px[i + 2] = mix(db, lb, t);
    } else if (teal || !keepBezel) {
      px[i] = mix(r, dr, FACE_WASH);
      px[i + 1] = mix(g, dg, FACE_WASH);
      px[i + 2] = mix(b, db, FACE_WASH);
    }
  }
}

/** A card's resting box, top-left origin, in screen pixels. */
export interface CardBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether a spark travelling from (x0, y0) to (x1, y1) passes over any of the cards' boxes. */
export function crossesCard(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  boxes: ReadonlyArray<CardBox>,
): boolean {
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    for (const b of boxes) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The most a card may pop when its nearest neighbour is \`gap\` away along an axis where it spans \`span\`: it may grow
 * into the gap up to \`share\` of it on each side, never over the neighbour.
 */
export function popLimit(pop: number, span: number, gap: number, share = 0.8): number {
  return Math.max(1, Math.min(pop, 1 + (gap * share) / Math.max(1, span)));
}

/** A focused draft card rises this far (ui px) and grows by up to FOCUS_GROW, its edge moving at most FOCUS_ROOM. */
export const FOCUS_LIFT = 4;
export const FOCUS_GROW = 0.06;
export const FOCUS_ROOM = 3;
/** The most a pop may move a card's edge, in ui px. */
export const POP_ROOM = 5;

/** A card's focus growth for a card `chUi` ui px tall: FOCUS_GROW, or less so its edge moves at most FOCUS_ROOM. */
export function focusGrow(chUi: number): number {
  return Math.min(FOCUS_GROW, (2 * FOCUS_ROOM) / Math.max(1, chUi));
}

/** The pop a card `chUi` tall may reach without its edge moving more than POP_ROOM. */
export function popClear(pop: number, chUi: number): number {
  return popLimit(pop, chUi, 2 * POP_ROOM, 1);
}

/**
 * Room kept clear between the draft subtitle and the top row of cards, in ui px: the tier chip's `rise` above the
 * card's edge, the focused card's lift and growth, and the pop (with room for their product).
 */
export function headroom(rise: number): number {
  return rise + FOCUS_LIFT + FOCUS_ROOM + POP_ROOM + 2;
}

/**
 * When picks open: once every dealt card has landed, but no sooner than ARM_MIN after the deal and no later than
 * ARM_CAP whatever happens.
 */
export class ArmGate {
  private left: number;

  constructor(
    count: number,
    private readonly start: number,
    private readonly min = ARM_MIN,
  ) {
    this.left = count;
  }

  /** A card has landed. */
  land(): void {
    this.left = Math.max(0, this.left - 1);
  }

  get allLanded(): boolean {
    return this.left === 0;
  }

  /** Ms from \`now\` until picks open, or null while a card is still in flight (the ARM_CAP fallback still holds). */
  wait(now: number): number | null {
    const elapsed = now - this.start;
    if (elapsed >= ARM_CAP) {
      return 0;
    }
    if (!this.allLanded) {
      return null;
    }
    return Math.max(0, this.min - elapsed);
  }
}
