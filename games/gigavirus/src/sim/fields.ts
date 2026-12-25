import { len } from "./math.ts";
import type { Creature } from "./types.ts";

export interface FieldBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export const ANCHOR_FIELD = {
  defaultRange: 2.8,
  defaultSlow: 0.5,
  creatureDrag: 3.2,
  playerRate: 9,
  edge: 0.35,
} as const;

export function anchorFieldRadius(c: Creature): number {
  return c.r * (c.species.params.fieldRange ?? ANCHOR_FIELD.defaultRange);
}

export function anchorFieldDepth(c: Creature, x: number, y: number, r: number): number {
  const range = anchorFieldRadius(c);
  const d = len(x - c.x, y - c.y) - r * 0.5;
  if (d >= range) {
    return 0;
  }
  const edge = range * ANCHOR_FIELD.edge;
  return d <= range - edge ? 1 : (range - d) / edge;
}

function isAnchor(c: Creature): boolean {
  return c.alive && c.species.behavior === "anchor";
}

function immune(c: Creature): boolean {
  const b = c.species.behavior;
  return b === "anchor" || b === "arclink" || b === "nodule" || b === "spill";
}

export function applyAnchorFields(
  creatures: ReadonlyArray<Creature>,
  player: FieldBody | null,
  playerTopSpeed: number,
  dt: number,
): number {
  let anchors = 0;
  for (const c of creatures) {
    if (isAnchor(c)) {
      anchors++;
    }
  }
  if (anchors === 0) {
    return 0;
  }
  let playerSlow = 0;
  for (const a of creatures) {
    if (!isAnchor(a)) {
      continue;
    }
    const slow = a.species.params.fieldSlow ?? ANCHOR_FIELD.defaultSlow;
    if (player) {
      const depth = anchorFieldDepth(a, player.x, player.y, player.r);
      playerSlow = Math.max(playerSlow, depth * slow);
    }
    const range = anchorFieldRadius(a);
    for (const c of creatures) {
      if (!c.alive || c === a || immune(c)) {
        continue;
      }
      if (Math.abs(c.x - a.x) > range + c.r || Math.abs(c.y - a.y) > range + c.r) {
        continue;
      }
      const depth = anchorFieldDepth(a, c.x, c.y, c.r);
      if (depth > 0) {
        const k = Math.exp(-ANCHOR_FIELD.creatureDrag * slow * 2 * depth * dt);
        c.vx *= k;
        c.vy *= k;
      }
    }
  }
  if (player && playerSlow > 0) {
    const cap = playerTopSpeed * (1 - playerSlow);
    const sp = len(player.vx, player.vy);
    if (sp > cap && sp > 0) {
      const k = Math.max(cap / sp, Math.exp(-ANCHOR_FIELD.playerRate * dt));
      player.vx *= k;
      player.vy *= k;
    }
  }
  return playerSlow;
}
