import { belowBand, keepInBox } from "./camera/frame.ts";
import { len } from "./math.ts";
import type { Sim } from "./sim.ts";
import type { SimInput, ViewRect } from "./types.ts";

export interface BotOptions {
  skill: number;
}

export function botInput(sim: Sim, options: BotOptions = { skill: 1 }): SimInput {
  const p = sim.player;
  let ax = 0;
  let ay = 0;
  let bestScore = 0;
  let target: { x: number; y: number; d: number } | undefined;
  const sense = Math.max(sim.view.w, sim.view.h) * 0.75;
  let dangerClose = false;
  const edibleR = sim.edibleRadius();
  for (const c of sim.creatures) {
    if (!c.alive) {
      continue;
    }
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy);
    if (d > sense) {
      continue;
    }
    if (c.r < (sim.fedBoss(c) ? p.r : edibleR) && !c.species.hazard) {
      const value = (c.r * c.r) / Math.pow(d + 20, 1.35);
      if (value > bestScore) {
        bestScore = value;
        target = { x: c.x, y: c.y, d };
      }
    } else {
      const gap = d - c.r - p.r;
      const alarm = c.telegraph > 0 || c.species.hazard ? 1.8 : 1;
      const avoid = (p.r * 2.2 + c.r * 0.6 + 30) * options.skill * alarm;
      if (gap < avoid) {
        const w = Math.pow(1 - Math.max(0, gap) / avoid, 2) * 2.5 * alarm;
        ax -= (dx / (d || 1)) * w;
        ay -= (dy / (d || 1)) * w;
        if (gap < p.r * 1.5) {
          dangerClose = true;
        }
      }
    }
  }
  if (target) {
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const d = len(dx, dy) || 1;
    ax += dx / d;
    ay += dy / d;
  } else {
    ax += (-p.x / (len(p.x, p.y) || 1)) * 0.6;
    ay += (-p.y / (len(p.x, p.y) || 1)) * 0.6;
  }
  if (sim.twist?.botSteer && options.skill > 0.5) {
    const steer = { x: 0, y: 0 };
    sim.twist.botSteer(p, steer);
    ax += steer.x;
    ay += steer.y;
  }
  const lunge =
    (target !== undefined && target.d < p.r * 4 && !dangerClose) ||
    (dangerClose && options.skill > 0.8);
  return { moveX: ax, moveY: ay, lunge: lunge && sim.time % 0.5 < 0.25 };
}

export function viewFor(sim: Sim, aspect = 16 / 10): ViewRect {
  const p = sim.player;
  const duel = sim.bossCreature()?.alive ? sim.boss?.duelFrame?.() : null;
  const short = duel ? sim.cameraShort() / duel.k : p.r * 2 * (12 - 7 * sim.progress());
  const w = short * Math.max(1, aspect);
  const h = short * Math.max(1, 1 / aspect);
  const cx = duel?.x ?? p.x + (duel?.ox ?? 0);
  const band = sim.bossCreature()?.alive && duel?.x === undefined ? sim.boss?.bandBias?.() : null;
  const cy0 = duel?.y ?? p.y + (duel?.oy ?? 0);
  const cy = band ? belowBand(cx, cy0, w, h, band, p.y, p.r).y : cy0;
  const keep = sim.bossCreature()?.alive ? (duel?.keep ?? sim.boss?.keepFrame?.()) : null;
  const at = keep
    ? keepInBox(cx, cy, w, h, keep.box, p.x, p.y, p.r + keep.pad * w)
    : { x: cx, y: cy };
  return { x: at.x - w / 2, y: at.y - h / 2, w, h };
}
