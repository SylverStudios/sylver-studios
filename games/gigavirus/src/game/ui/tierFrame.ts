import Phaser from "phaser";
import type { Rarity } from "../../sim/mutations.ts";
import { TIER, TIER_MARK } from "./tiers.ts";

export interface TierFrameOptions {
  /** Ui scale. */
  u: number;
  /** Frame weight as a share of the tier's card weight (small icon frames use less). */
  weightScale?: number;
  /** Pip diamond size in ui pixels. */
  pip?: number;
  /** Corner ornament size in ui pixels. */
  corner?: number;
  alpha?: number;
  /** Draw the frame line (off where the caller has its own stroke). */
  line?: boolean;
  /** Draw the pips on the bottom line (off where the caller places them with \`tierPips\`). */
  pips?: boolean;
}

/**
 * A tier's frame, center origin, `w`×`h` screen pixels: the frame line at the tier's weight inside the edge, Epic's
 * corner brackets or Legendary's corner studs, and the tier's pips on the bottom line. It reads in grayscale.
 */
export function tierFrame(
  scene: Phaser.Scene,
  w: number,
  h: number,
  rarity: Rarity,
  options: TierFrameOptions,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  drawTierFrame(g, w, h, rarity, options);
  return g;
}

export function drawTierFrame(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  rarity: Rarity,
  options: TierFrameOptions,
): void {
  const { u } = options;
  const c = TIER[rarity];
  const mark = TIER_MARK[rarity];
  const a = options.alpha ?? 1;
  const lw = Math.max(1, Math.round(mark.weight * (options.weightScale ?? 1) * u));
  if (options.line ?? true) {
    g.lineStyle(lw, c.base, a);
    g.strokeRect(-w / 2 + lw / 2, -h / 2 + lw / 2, w - lw, h - lw);
  }
  const k = (options.corner ?? 7) * u;
  if (mark.corners === 1) {
    const t = Math.max(1, Math.round(u * 1.5));
    g.fillStyle(c.light, a);
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = sx < 0 ? -w / 2 : w / 2 - t;
      const y = sy < 0 ? -h / 2 : h / 2 - t;
      g.fillRect(sx < 0 ? x : w / 2 - k, y, k, t);
      g.fillRect(x, sy < 0 ? y : h / 2 - k, t, k);
    }
  } else if (mark.corners === 2) {
    const r = k * 0.55;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = (sx * w) / 2 - sx * lw * 0.5;
      const y = (sy * h) / 2 - sy * lw * 0.5;
      diamond(g, x, y, r + u, c.dark, a);
      diamond(g, x, y, r, c.light, a);
    }
  }
  const n = mark.pips;
  if (n > 0 && (options.pips ?? true)) {
    const s = (options.pip ?? 3) * u;
    drawPips(g, -((n - 1) * s * PIP_STEP) / 2, h / 2 - lw / 2, rarity, s, u, a);
  }
}

/** Pip spacing as a multiple of the pip's radius. */
const PIP_STEP = 2.2;

function drawPips(
  g: Phaser.GameObjects.Graphics,
  x0: number,
  y: number,
  rarity: Rarity,
  s: number,
  u: number,
  a: number,
): void {
  const c = TIER[rarity];
  for (let i = 0; i < TIER_MARK[rarity].pips; i++) {
    const x = x0 + i * s * PIP_STEP;
    diamond(g, x, y, s + u, c.dark, a);
    diamond(g, x, y, s, c.light, a);
  }
}

export interface PipRow {
  g: Phaser.GameObjects.Graphics;
  w: number;
}

/**
 * A tier's pips in a row from \`x\` (left edge of the first pip's outline) centered on \`y\`, radius \`pip\` ui px; for
 * the card's top frame line beside its tier chip and for text-only lists. Returns the graphic and its width.
 */
export function tierPips(
  scene: Phaser.Scene,
  x: number,
  y: number,
  rarity: Rarity,
  u: number,
  pip = 2.5,
): PipRow {
  const g = scene.add.graphics();
  const s = pip * u;
  const n = TIER_MARK[rarity].pips;
  drawPips(g, x + s + u, y, rarity, s, u, 1);
  return { g, w: n > 0 ? (n - 1) * s * PIP_STEP + 2 * (s + u) : 0 };
}

/** A small tier frame around a mutation icon of `size` screen pixels centered at (`x`, `y`): HUD, Build, Summary. */
export function iconTierFrame(
  scene: Phaser.Scene,
  x: number,
  y: number,
  size: number,
  rarity: Rarity,
  u: number,
): Phaser.GameObjects.Graphics {
  const pad = u;
  return tierFrame(scene, size + 2 * pad, size + 2 * pad, rarity, {
    u,
    weightScale: 0.5,
    pip: 1.5,
    corner: 4,
  }).setPosition(x, y);
}

function diamond(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  color: number,
  alpha: number,
): void {
  g.fillStyle(color, alpha);
  g.fillPoints(
    [
      new Phaser.Math.Vector2(x, y - r),
      new Phaser.Math.Vector2(x + r, y),
      new Phaser.Math.Vector2(x, y + r),
      new Phaser.Math.Vector2(x - r, y),
    ],
    true,
  );
}
