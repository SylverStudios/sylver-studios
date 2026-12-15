import Phaser from "phaser";
import { len } from "../../sim/math.ts";
import { MUTATION_TUNING } from "../../sim/mutationTuning.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Particles } from "../fx/particles.ts";

const VIRION = 0xff_9e_f2;
const VIRION_GLOW = 0xe0_3c_ff;
const TENDRIL_DARK = 0x2a_08_30;
const TENDRIL = 0xc8_3c_ff;
const TENDRIL_LIGHT = 0xff_9e_f2;
const VORTEX = 0x8a_5c_ff;

export class MutationFx {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly particles: Particles;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly heads: Array<Phaser.GameObjects.Image> = [];
  private readonly glows: Array<Phaser.GameObjects.Image> = [];
  private readonly core: Phaser.GameObjects.Image;
  private readonly hole: Phaser.GameObjects.Image;
  private time = 0;
  private trailAcc = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, particles: Particles) {
    this.scene = scene;
    this.layer = layer;
    this.particles = particles;
    this.g = scene.add.graphics().setDepth(9993);
    this.hole = scene.add.image(0, 0, "fx.dot12").setDepth(9984).setTint(0x07_02_12);
    this.core = scene.add
      .image(0, 0, "fx.glow")
      .setDepth(9985)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(VORTEX);
    this.hole.setVisible(false);
    this.core.setVisible(false);
    layer.add([this.hole, this.core, this.g]);
  }

  update(sim: Sim, dt: number, zoom: number, visible: boolean): void {
    this.time += dt;
    this.g.clear();
    this.drawVirions(sim, dt, zoom);
    this.drawTendril(sim, zoom, visible);
    this.drawSingularity(sim, zoom, visible);
  }

  private drawVirions(sim: Sim, dt: number, zoom: number): void {
    while (this.heads.length < sim.virions.length) {
      const glow = this.scene.add
        .image(0, 0, "fx.glow")
        .setDepth(9991)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(VIRION_GLOW);
      const head = this.scene.add.image(0, 0, "fx.dot4").setDepth(9992).setTint(0xff_f0_fc);
      this.layer.add([glow, head]);
      this.glows.push(glow);
      this.heads.push(head);
    }
    this.trailAcc += dt * 60;
    const spawnTrail = this.trailAcc >= 1;
    if (spawnTrail) {
      this.trailAcc = Math.min(this.trailAcc - 1, 1);
    }
    this.heads.forEach((head, i) => {
      const v = sim.virions[i];
      const glow = this.glows[i];
      const on = v !== undefined;
      head.setVisible(on);
      glow?.setVisible(on);
      if (!v || !glow) {
        return;
      }
      const r = Math.max(v.r * 1.3, 2 / zoom);
      const sp = len(v.vx, v.vy);
      head.setPosition(v.x, v.y);
      head.setRotation(Math.atan2(v.vy, v.vx));
      head.setScale((r * 2 * (1 + Math.min(0.8, sp * 0.0012))) / 8, (r * 2) / 8);
      glow.setPosition(v.x, v.y);
      glow.setScale((r * 9) / 64);
      glow.setAlpha(0.7 + 0.2 * Math.sin(this.time * 24 + i));
      if (spawnTrail && dt > 0) {
        this.particles.spawn({
          x: v.x,
          y: v.y,
          vx: -v.vx * 0.05,
          vy: -v.vy * 0.05,
          life: 0.2,
          size: r * 1.7,
          endSize: 0,
          color: i % 2 === 0 ? VIRION : VIRION_GLOW,
          alpha: 0.75,
          drag: 4,
          tex: "fx.dot4",
          additive: true,
        });
      }
    });
  }

  private drawTendril(sim: Sim, zoom: number, visible: boolean): void {
    const m = sim.mut;
    if (m.latchId === 0 || !visible) {
      return;
    }
    const host = sim.creatureById(m.latchId);
    if (!host || !host.alive) {
      return;
    }
    const p = sim.player;
    const dx = host.x - p.x;
    const dy = host.y - p.y;
    const d = len(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const sx = p.x + ux * p.r * 0.7;
    const sy = p.y + uy * p.r * 0.7;
    const ex = host.x - ux * host.r * 0.45;
    const ey = host.y - uy * host.r * 0.45;
    const segs = 12;
    const amp = p.r * 0.22;
    const pts: Array<Phaser.Math.Vector2> = [];
    for (let i = 0; i <= segs; i++) {
      const k = i / segs;
      const wave = Math.sin(k * Math.PI) * Math.sin(this.time * 16 - k * 7) * amp;
      pts.push(
        new Phaser.Math.Vector2(sx + (ex - sx) * k - uy * wave, sy + (ey - sy) * k + ux * wave),
      );
    }
    const g = this.g;
    const minW = 1.5 / zoom;
    g.lineStyle(Math.max(minW * 2, p.r * 0.44), TENDRIL_DARK, 0.85);
    g.strokePoints(pts);
    g.lineStyle(Math.max(minW * 1.4, p.r * 0.28), TENDRIL, 1);
    g.strokePoints(pts);
    g.lineStyle(Math.max(minW, p.r * 0.07), TENDRIL_LIGHT, 0.9);
    g.strokePoints(pts);
    const drain = 1 - Math.max(0, m.latchT) / MUTATION_TUNING.parasite.latchTime;
    for (let b = 0; b < 4; b++) {
      const s = (this.time * 2.4 + b / 4) % 1;
      const idx = Math.min(segs, Math.floor((1 - s) * segs));
      const pt = pts[idx];
      if (!pt) {
        continue;
      }
      g.fillStyle(0xff_f0_fc, 0.95);
      g.fillCircle(pt.x, pt.y, Math.max(minW, p.r * (0.1 + 0.08 * Math.sin(s * Math.PI))));
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 20);
    g.lineStyle(Math.max(minW, p.r * 0.08), TENDRIL_LIGHT, 0.5 + 0.4 * pulse);
    g.strokeCircle(ex, ey, p.r * (0.28 + 0.12 * pulse + 0.2 * drain));
  }

  private drawSingularity(sim: Sim, zoom: number, visible: boolean): void {
    const m = sim.mut;
    const T = MUTATION_TUNING.singularity.pullTime;
    const on = m.singularityT > 0 && visible;
    this.core.setVisible(on);
    this.hole.setVisible(on);
    if (!on) {
      return;
    }
    const p = sim.player;
    const k = 1 - m.singularityT / T;
    const fade = Math.min(1, m.singularityT / 0.2);
    const g = this.g;
    const minW = 1.5 / zoom;
    for (const id of sim.pullIds) {
      const c = sim.creatureById(id);
      if (!c || !c.alive) {
        continue;
      }
      g.lineStyle(Math.max(minW, c.r * 0.7), 0xb0_7c_ff, 0.28 * fade);
      g.lineBetween(c.x, c.y, p.x, p.y);
      g.lineStyle(Math.max(minW, c.r * 0.22), 0xff_ff_ff, 0.45 * fade);
      g.lineBetween(c.x, c.y, c.x + (p.x - c.x) * 0.25, c.y + (p.y - c.y) * 0.25);
    }
    const outer = p.r * (6.5 - 4 * k);
    for (let arm = 0; arm < 4; arm++) {
      const base = (arm / 4) * Math.PI * 2 - this.time * 7;
      g.lineStyle(Math.max(minW, p.r * 0.14), arm % 2 === 0 ? VORTEX : 0xd8_c0_ff, 0.55 * fade);
      g.beginPath();
      for (let i = 0; i <= 16; i++) {
        const s = i / 16;
        const rr = p.r * 1.1 + (outer - p.r * 1.1) * s;
        const a = base + s * 2.6;
        const x = p.x + Math.cos(a) * rr;
        const y = p.y + Math.sin(a) * rr;
        if (i === 0) {
          g.moveTo(x, y);
        } else {
          g.lineTo(x, y);
        }
      }
      g.strokePath();
    }
    this.hole.setPosition(p.x, p.y);
    this.hole.setScale((p.r * (1.9 + 0.5 * Math.sin(k * Math.PI))) / 12);
    this.hole.setAlpha(0.7 * fade);
    this.core.setPosition(p.x, p.y);
    this.core.setScale((p.r * (7 - 4.5 * k)) / 64);
    this.core.setAlpha(0.55 * fade);
  }
}
