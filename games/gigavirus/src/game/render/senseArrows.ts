import type Phaser from "phaser";
import { clamp, len } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { services } from "../services.ts";

const AQUA = 0x3d_f5_c8;
const INK = 0x02_0b_0c;
const MAX_ARROWS = 4;

export class SenseArrows {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly best: Array<Creature | undefined> = [];
  private readonly bestD: Array<number> = [];
  private time = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.g = scene.add.graphics().setDepth(60);
    layer.add(this.g);
  }

  update(sim: Sim, view: ViewRect, dt: number, visible: boolean): void {
    const g = this.g;
    g.clear();
    this.time += dt;
    const stacks = sim.stats.senseStacks;
    const p = sim.player;
    if (!visible || stacks <= 0 || !p.alive) {
      return;
    }
    const n = Math.min(MAX_ARROWS, stacks + 1);
    const maxD = Math.max(view.w, view.h) * 3;
    this.best.length = 0;
    this.bestD.length = 0;
    for (const c of sim.creatures) {
      if (!sim.isPrey(c) || sim.veiled(c)) {
        continue;
      }
      const onScreen =
        c.x + c.r > view.x &&
        c.x - c.r < view.x + view.w &&
        c.y + c.r > view.y &&
        c.y - c.r < view.y + view.h;
      if (onScreen) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (d > maxD) {
        continue;
      }
      let i = this.best.length;
      while (i > 0 && (this.bestD[i - 1] ?? 0) > d) {
        i--;
      }
      if (i >= n) {
        continue;
      }
      this.best.splice(i, 0, c);
      this.bestD.splice(i, 0, d);
      if (this.best.length > n) {
        this.best.length = n;
        this.bestD.length = n;
      }
    }
    const L = services.layout;
    const u = L.ui;
    const left = L.safe.left + 10 * u;
    const right = L.w - L.safe.right - 10 * u;
    const top = L.safe.top + (L.uiW < 300 ? 66 : 36) * u;
    const bottom = L.h - L.safe.bottom - (L.touch ? 22 : 12) * u;
    const zoom = L.w / view.w;
    const cx = clamp((p.x - view.x) * zoom, left, right);
    const cy = clamp((p.y - view.y) * zoom, top, bottom);
    const closing = sim.mut.senseClosing;
    this.best.forEach((c, i) => {
      if (!c) {
        return;
      }
      const d = this.bestD[i] ?? 1;
      const ux = (c.x - p.x) / (d || 1);
      const uy = (c.y - p.y) / (d || 1);
      let t = Infinity;
      if (ux > 1e-6) {
        t = Math.min(t, (right - cx) / ux);
      } else if (ux < -1e-6) {
        t = Math.min(t, (left - cx) / ux);
      }
      if (uy > 1e-6) {
        t = Math.min(t, (bottom - cy) / uy);
      } else if (uy < -1e-6) {
        t = Math.min(t, (top - cy) / uy);
      }
      if (!Number.isFinite(t)) {
        return;
      }
      const ax = Math.round(cx + ux * t);
      const ay = Math.round(cy + uy * t);
      const rel = clamp(c.r / Math.max(1, p.r), 0.2, 1);
      const pulse = 1 + 0.1 * Math.sin(this.time * (closing && i === 0 ? 12 : 5) + i * 1.7);
      const size = (4 + 4 * rel) * u * pulse;
      const alpha = clamp(1.15 - d / maxD, 0.6, 1) * (i === 0 ? 1 : 0.85);
      this.arrow(ax + ux * u, ay + uy * u, ux, uy, size + u * 1.5, INK, alpha * 0.8);
      this.arrow(ax, ay, ux, uy, size, AQUA, alpha);
      g.fillStyle(AQUA, alpha * 0.7);
      g.fillCircle(ax - ux * size * 2.1, ay - uy * size * 2.1, Math.max(u, size * 0.22));
    });
  }

  private arrow(
    ax: number,
    ay: number,
    ux: number,
    uy: number,
    size: number,
    color: number,
    alpha: number,
  ): void {
    const len = size * 1.7;
    const hw = size * 0.85;
    const px = -uy;
    const py = ux;
    const bx = ax - ux * len;
    const by = ay - uy * len;
    const nx = ax - ux * len * 0.55;
    const ny = ay - uy * len * 0.55;
    this.g.fillStyle(color, alpha);
    this.g.fillTriangle(ax, ay, bx + px * hw, by + py * hw, nx, ny);
    this.g.fillTriangle(ax, ay, nx, ny, bx - px * hw, by - py * hw);
  }

  destroy(): void {
    this.g.destroy();
  }
}
