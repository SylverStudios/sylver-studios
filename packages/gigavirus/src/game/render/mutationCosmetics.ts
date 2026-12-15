import Phaser from "phaser";
import { MUTATION_TUNING } from "../../sim/mutationTuning.ts";
import type { Sim } from "../../sim/sim.ts";
import { PLAYER_TIERS } from "../assets/keys.ts";
import { services } from "../services.ts";

const PROBOSCIS = 7;
const SINGULARITY_DOTS = MUTATION_TUNING.singularity.every;
const LICKS = 18;

export interface CosmeticHost {
  readonly body: Phaser.GameObjects.Sprite;
  readonly root: Phaser.GameObjects.Container;
  visible: boolean;
}

export class MutationCosmetics {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly host: CosmeticHost;
  private readonly proboscis: Array<Phaser.GameObjects.Image> = [];
  private readonly ringDots: Array<Phaser.GameObjects.Image> = [];
  private readonly swarm: Array<Phaser.GameObjects.Sprite> = [];
  private readonly swarmGlow: Array<Phaser.GameObjects.Image> = [];
  private readonly glitch: Array<Phaser.GameObjects.Image> = [];
  private readonly licks: Array<Phaser.GameObjects.Image> = [];
  private readonly overGlow: Phaser.GameObjects.Image;
  private readonly symbiont: Phaser.GameObjects.Image;
  private readonly symbiontCore: Phaser.GameObjects.Image;
  private over = 0;
  private symPulse = 0;
  private ringPulse = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, host: CosmeticHost) {
    this.scene = scene;
    this.layer = layer;
    this.host = host;
    this.overGlow = this.img("fx.glow", 9988)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff_6a_1a)
      .setVisible(false);
    this.symbiont = this.img("fx.dot6", 10_005).setTint(0x7d_ff_b0).setVisible(false);
    this.symbiontCore = this.img("fx.dot2", 10_006).setTint(0xf0_ff_e8).setVisible(false);
  }

  private img(tex: string, depth: number): Phaser.GameObjects.Image {
    const i = this.scene.add.image(0, 0, tex);
    i.setDepth(depth);
    this.layer.add(i);
    return i;
  }

  onSymbiosis(): void {
    this.symPulse = 1;
  }

  onSingularity(): void {
    this.ringPulse = 1;
  }

  update(sim: Sim, dt: number, x: number, y: number, angle: number, t: number): void {
    const p = sim.player;
    const st = sim.stats;
    const vis = this.host.visible;
    this.symPulse = Math.max(0, this.symPulse - dt * 2.5);
    this.ringPulse = Math.max(0, this.ringPulse - dt * 1.5);
    this.updateProboscis(st.parasite && vis && sim.mut.latchId === 0, sim, x, y, p.r, angle, t);
    this.updateRing(st.singularity && vis, sim, x, y, p.r, t);
    this.updateOverdrive(st.overdrive && vis, sim.mut.overdrive, dt, x, y, p.r, t);
    this.updateSwarm(sim, vis, t);
    this.updateSymbiont(st.symbiosis && vis, x, y, p.r, t);
    this.updateGlitch(st.draftBonus > 0 && vis, x, y, p.r, angle, t);
  }

  private updateProboscis(
    on: boolean,
    sim: Sim,
    x: number,
    y: number,
    r: number,
    angle: number,
    t: number,
  ): void {
    while (this.proboscis.length < PROBOSCIS) {
      const i = this.proboscis.length;
      const tint = i === PROBOSCIS - 1 ? 0xff_c8_f4 : i < 3 ? 0x8a_1a_a8 : 0xc8_3c_ff;
      this.proboscis.push(
        this.img(i === PROBOSCIS - 1 ? "fx.fang" : "fx.dot4", 9996).setTint(tint),
      );
    }
    const ready = sim.mut.parasiteCd <= 0;
    const shown = ready ? PROBOSCIS : 3;
    const side = angle + Math.PI * 0.62;
    let px = x + Math.cos(side) * r * 0.9;
    let py = y + Math.sin(side) * r * 0.9;
    let a = side;
    this.proboscis.forEach((d, i) => {
      const vis = on && i < shown;
      d.setVisible(vis);
      if (!vis) {
        return;
      }
      const k = i / (PROBOSCIS - 1);
      a += 0.28 + Math.sin(t * 3.2 + i * 0.7) * 0.12;
      const step = r * (0.2 - k * 0.05);
      px += Math.cos(a) * step;
      py += Math.sin(a) * step;
      d.setPosition(px, py);
      d.setRotation(a);
      const s =
        i === PROBOSCIS - 1
          ? Math.max(0.4, (r * 0.22) / 7)
          : Math.max(0.35, (r * 0.2 * (1 - k * 0.5)) / 4);
      d.setScale(s);
      d.setAlpha(ready ? 1 : 0.45);
    });
  }

  private updateRing(on: boolean, sim: Sim, x: number, y: number, r: number, t: number): void {
    while (this.ringDots.length < SINGULARITY_DOTS) {
      this.ringDots.push(this.img("fx.dot3", 10_004));
    }
    const pull = sim.mut.singularityT > 0;
    const lit = pull ? SINGULARITY_DOTS : sim.mut.singularityCount;
    const primed = lit >= SINGULARITY_DOTS - 1;
    const radius = r * (pull ? 1.08 : 1.42 + this.ringPulse * 0.4);
    this.ringDots.forEach((d, i) => {
      d.setVisible(on);
      if (!on) {
        return;
      }
      const a = (i / SINGULARITY_DOTS) * Math.PI * 2 - Math.PI / 2 + t * (pull ? 6 : 0.35);
      d.setPosition(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
      const isLit = i < lit;
      const blink = primed && !pull ? 0.65 + 0.35 * Math.sin(t * 14) : 1;
      d.setTint(isLit ? 0xe2_cc_ff : 0x3a_1a_5e);
      d.setAlpha(isLit ? blink : 0.75);
      d.setScale(Math.max(0.6, (r * (isLit ? 0.2 : 0.14)) / 3));
    });
  }

  private updateOverdrive(
    owned: boolean,
    active: boolean,
    dt: number,
    x: number,
    y: number,
    r: number,
    t: number,
  ): void {
    const target = owned && active ? 1 : 0;
    this.over += (target - this.over) * Math.min(1, dt * 8);
    const on = this.over > 0.02;
    this.overGlow.setVisible(on);
    const body = this.host.body;
    while (on && this.licks.length < LICKS) {
      const i = this.licks.length;
      this.licks.push(
        this.img("fx.dot4", 9995).setTint(
          i % 3 === 0 ? 0xff_e6_b0 : i % 3 === 1 ? 0xff_b3_47 : 0xff_6a_1a,
        ),
      );
    }
    this.licks.forEach((l, i) => {
      l.setVisible(on);
      if (!on) {
        return;
      }
      const a = (i / LICKS) * Math.PI * 2 + t * 1.5;
      const flick = 0.5 + 0.5 * Math.sin(t * 19 + i * 2.7);
      const rr = r * (1.02 + 0.22 * flick);
      l.setPosition(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      l.setScale(Math.max(0.4, (r * (0.13 + 0.1 * (1 - flick))) / 4));
      l.setAlpha(this.over * (0.55 + 0.45 * (1 - flick)));
    });
    if (on) {
      this.overGlow.setPosition(x, y);
      this.overGlow.setScale((r * (5 + 0.6 * Math.sin(t * 17))) / 64);
      this.overGlow.setAlpha(this.over * (0.6 + 0.15 * Math.sin(t * 23)));
      if (body.tintMode === Phaser.TintModes.MULTIPLY && this.over > 0.5) {
        body.setTint(0xff_d2_b8);
      }
    }
  }

  private updateSwarm(sim: Sim, vis: boolean, t: number): void {
    const art = services.art.get(PLAYER_TIERS[0] ?? "player.classic.t1");
    while (this.swarm.length < sim.swarm.length) {
      const glow = this.img("fx.glow", 9997)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff_6a_e8);
      const s = this.scene.add.sprite(0, 0, art.tex, 0);
      s.setDepth(9998);
      if (art.anim) {
        s.play(art.anim);
      }
      this.layer.add(s);
      this.swarm.push(s);
      this.swarmGlow.push(glow);
    }
    this.swarm.forEach((s, i) => {
      const sw = sim.swarm[i];
      const glow = this.swarmGlow[i];
      const on = sw !== undefined && vis;
      s.setVisible(on);
      glow?.setVisible(on);
      if (!sw || !on || !glow) {
        return;
      }
      s.setPosition(sw.x, sw.y);
      s.setScale((sw.r / art.bodyRadius) * (1 + Math.sin(t * 5 + i * 2) * 0.05));
      s.setRotation(t * 2.2 + i);
      s.setTint(0xff_c8_f6);
      glow.setPosition(sw.x, sw.y);
      glow.setScale((sw.r * 4.5) / 64);
      glow.setAlpha(0.32 + 0.1 * Math.sin(t * 6 + i));
    });
  }

  private updateSymbiont(on: boolean, x: number, y: number, r: number, t: number): void {
    this.symbiont.setVisible(on);
    this.symbiontCore.setVisible(on);
    if (!on) {
      return;
    }
    const a = t * 0.55 + Math.PI * 0.25;
    const rr = r * (1.3 + 0.04 * Math.sin(t * 2.1));
    const sx = x + Math.cos(a) * rr;
    const sy = y + Math.sin(a) * rr;
    const size = r * (0.36 + 0.22 * this.symPulse) * (1 + 0.05 * Math.sin(t * 4));
    this.symbiont.setPosition(sx, sy);
    this.symbiont.setScale(Math.max(0.35, size / 6), Math.max(0.3, (size * 0.86) / 6));
    this.symbiont.setRotation(a * 2);
    this.symbiontCore.setPosition(sx + Math.cos(a) * size * 0.2, sy + Math.sin(a) * size * 0.2);
    this.symbiontCore.setScale(Math.max(0.3, (size * 0.42) / 2));
  }

  private updateGlitch(
    on: boolean,
    x: number,
    y: number,
    r: number,
    angle: number,
    t: number,
  ): void {
    while (this.glitch.length < 2) {
      const g = this.img(this.host.body.texture.key, 9999);
      g.setBlendMode(Phaser.BlendModes.ADD);
      g.setTintMode(Phaser.TintModes.FILL);
      g.setTint(this.glitch.length === 0 ? 0x3d_f5_ff : 0xff_3d_8a);
      this.glitch.push(g);
    }
    const phase = t % 2.6;
    const blip = phase < 0.1 || (phase > 0.24 && phase < 0.3) || (phase > 1.4 && phase < 1.45);
    const root = this.host.root;
    const body = this.host.body;
    this.glitch.forEach((g, i) => {
      const vis = on && blip;
      g.setVisible(vis);
      if (!vis) {
        return;
      }
      const dir = i === 0 ? 1 : -1;
      const off = r * (0.2 + 0.08 * Math.sin(t * 90));
      g.setTexture(body.texture.key, body.frame.name);
      g.setOrigin(body.originX, body.originY);
      g.setPosition(
        x + Math.cos(angle + Math.PI / 2) * off * dir,
        y + Math.sin(angle + Math.PI / 2) * off * dir,
      );
      g.setScale(root.scaleX, root.scaleY);
      g.setRotation(root.rotation + body.rotation);
      g.setAlpha(0.7);
    });
  }
}
