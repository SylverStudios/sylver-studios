import Phaser from "phaser";
import type { Sim } from "../../sim/sim.ts";
import { strainById, strainTierKey } from "../../sim/meta/strains.ts";
import { flickerRate, services } from "../services.ts";
import { BodyParts } from "./bodyParts.ts";
import { MutationCosmetics } from "./mutationCosmetics.ts";
import { TurnLag } from "./turnLag.ts";

interface Chain {
  dots: Array<Phaser.GameObjects.Image>;
  offset: number;
}

interface Ghost {
  img: Phaser.GameObjects.Image;
  life: number;
  peak: number;
}

const FLAGELLA_SEGMENTS = 10;

/** An Evolution's mark on the body: its card id, art, quarter turn beside Fever, and when it was acquired (-1: not held). */
interface EvoMark {
  id: string;
  key: string;
  turn: number;
  sprite: Phaser.GameObjects.Sprite;
  since: number;
}

const EVO_MARKS = [
  { id: "swarm", key: "body.evo.hive", turn: Math.PI / 2 },
  { id: "lysogeny", key: "body.evo.lysogeny", turn: -Math.PI / 2 },
];
/** A mark's soft pulse after its first frame, and its rate. */
const MARK_PULSE = [1, 2, 3, 2];
const MARK_FPS = 4;
/** Under this many CSS px across, a mark holds its first frame. */
const MARK_STILL_CSS = 20;
/** A mark's local X beside Fever. */
const MARK_PRESS = 114 / 128;

export class PlayerRenderer {
  readonly root: Phaser.GameObjects.Container;
  readonly body: Phaser.GameObjects.Sprite;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private tier = 0;
  private spin = 0;
  private gulp = 0;
  private tierFlash = 0;
  private hurt = 0;
  private time = 0;
  private lean = 0;
  private readonly lag = new TurnLag();
  private stretch = 0;
  private readonly flagella: Array<Chain> = [];
  private readonly cilia: Array<Phaser.GameObjects.Image> = [];
  private readonly plates: Array<Phaser.GameObjects.Image> = [];
  private readonly auraDots: Array<Phaser.GameObjects.Image> = [];
  private readonly auraGlow: Phaser.GameObjects.Image;
  private readonly membrane: Array<Phaser.GameObjects.Image> = [];
  private readonly fangs: Array<Phaser.GameObjects.Image> = [];
  private readonly spores: Array<Phaser.GameObjects.Image> = [];
  private readonly clones: Array<Phaser.GameObjects.Sprite> = [];
  private readonly seed: Phaser.GameObjects.Image;
  /** Fever's silhouette and its heat pores, children of the rotating root above the strain body. */
  private readonly feverBody: Phaser.GameObjects.Sprite;
  private readonly feverHeat: Phaser.GameObjects.Sprite;
  private readonly marks: Array<EvoMark>;
  private readonly ghosts: Array<Ghost> = [];
  private ghostTimer = 0;
  readonly cosmetics: MutationCosmetics;
  readonly parts: BodyParts;
  visible = true;
  readonly strain: string;
  private readonly colors: ReadonlyArray<number>;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, strain = "classic") {
    this.scene = scene;
    this.layer = layer;
    this.strain = strain;
    this.colors = strainById(strain).colors;
    this.glow = scene.add
      .image(0, 0, "fx.glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(this.colors[0] ?? 0xe0_3c_ff);
    this.glow.setDepth(9990);
    this.auraGlow = scene.add
      .image(0, 0, "fx.glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x7d_ff_3a);
    this.auraGlow.setDepth(9989).setVisible(false);
    this.seed = scene.add.image(0, 0, "fx.seed").setDepth(10_003).setVisible(false);
    const art = services.art.get(strainTierKey(strain, 1));
    this.body = scene.add.sprite(0, 0, art.tex, 0);
    const fever = services.art.get("body.evo.fever");
    const heat = services.art.get("body.evo.fever.heat");
    this.feverBody = scene.add.sprite(0, 0, fever.tex, 0).setVisible(false);
    this.feverHeat = scene.add.sprite(0, 0, heat.tex, 0).setVisible(false);
    this.marks = EVO_MARKS.map(({ id, key, turn }) => ({
      id,
      turn,
      sprite: scene.add.sprite(0, 0, services.art.get(key).tex, 0).setVisible(false),
      key,
      since: -1,
    }));
    this.root = scene.add.container(0, 0, [
      this.body,
      ...this.marks.map((m) => m.sprite),
      this.feverBody,
      this.feverHeat,
    ]);
    this.root.setDepth(10_000);
    this.parts = new BodyParts(scene, this.root);
    layer.add([this.glow, this.auraGlow, this.root, this.seed]);
    this.setTier(1, false);
    this.cosmetics = new MutationCosmetics(scene, layer, this);
  }

  private img(tex: string, depth: number): Phaser.GameObjects.Image {
    const i = this.scene.add.image(0, 0, tex);
    i.setDepth(depth);
    this.layer.add(i);
    return i;
  }

  setTier(tier: number, flash: boolean): void {
    if (tier === this.tier) {
      return;
    }
    this.tier = tier;
    const key = strainTierKey(this.strain, tier);
    const art = services.art.get(key);
    this.body.stop();
    this.body.setTexture(art.tex, 0);
    this.body.setOrigin(art.originX, art.originY);
    if (art.anim) {
      this.body.play(art.anim);
    }
    if (flash) {
      this.tierFlash = 1;
    }
  }

  onEat(size: number): void {
    this.gulp = Math.min(1, this.gulp + 0.45 + size * 0.5);
  }

  onHit(): void {
    this.hurt = 1;
  }

  private updateFever(on: boolean, heat: number, t: number): void {
    this.feverBody.setVisible(on);
    this.feverHeat.setVisible(on);
    if (!on) {
      return;
    }
    const native = this.bodyRadiusNative();
    const fever = services.art.get("body.evo.fever");
    const pores = services.art.get("body.evo.fever.heat");
    this.feverBody.setFrame(Math.floor(t * fever.fps) % fever.frames);
    this.feverBody.setScale(native / fever.bodyRadius);
    this.feverHeat.setFrame(Math.min(heat, pores.frames - 1));
    this.feverHeat.setScale(native / pores.bodyRadius);
  }

  /**
   * The Hive and Lysogeny body marks, under Fever and every active part, at the body's native radius with heading +X.
   * Beside Fever each turns a quarter (Hive clockwise, Lysogeny counter-clockwise) with its local X pressed to
   * 114/128, so Fever's pores stay on top. Frame 0 when the body is under 20 CSS px across or under reduced
   * flashing; otherwise frame 0 on acquisition, then 1, 2, 3, 2 at 4 fps. Hidden during the hit fill and invulnerable
   * blink.
   */
  private updateMarks(sim: Sim, suppress: boolean, cssDiameter: number): void {
    const native = this.bodyRadiusNative();
    const fever = sim.stats.fever;
    const t = this.time;
    for (const m of this.marks) {
      const held = sim.stacks.has(m.id) && this.visible;
      if (!held) {
        m.since = -1;
      } else if (m.since < 0) {
        m.since = t;
      }
      m.sprite.setVisible(held && !suppress);
      if (!held) {
        continue;
      }
      const art = services.art.get(m.key);
      const s = native / art.bodyRadius;
      const age = t - m.since;
      const still =
        cssDiameter < MARK_STILL_CSS ||
        services.save.data.settings.reducedFlashing ||
        age < 1 / MARK_FPS;
      m.sprite.setFrame(
        still
          ? 0
          : (MARK_PULSE[Math.floor((age - 1 / MARK_FPS) * MARK_FPS) % MARK_PULSE.length] ?? 0),
      );
      m.sprite.setRotation(fever ? m.turn : 0);
      m.sprite.setScale(fever ? s * MARK_PRESS : s, s);
    }
  }

  bodyRadiusNative(): number {
    const key = strainTierKey(this.strain, this.tier);
    return services.art.get(key).bodyRadius;
  }

  update(sim: Sim, dt: number, zoom: number, x: number, y: number): void {
    this.time += dt;
    const p = sim.player;
    const t = this.time;
    const st = sim.stats;
    const speed = Math.hypot(p.vx, p.vy);
    const top = sim.topSpeed();
    const moveAngle = speed > 3 ? Math.atan2(p.vy, p.vx) : this.lean;
    this.lag.update(moveAngle - this.lean, dt);
    this.lean = moveAngle;
    const axis = moveAngle - this.lag.axisLag();
    const targetStretch = Math.min(
      0.22,
      (speed / Math.max(top, 1)) * 0.1 + (p.lungeActive > 0 ? 0.16 : 0),
    );
    this.stretch += (targetStretch - this.stretch) * Math.min(1, dt * 12);
    this.gulp = Math.max(0, this.gulp - dt * 3.2);
    this.tierFlash = Math.max(0, this.tierFlash - dt * 3);
    this.hurt = Math.max(0, this.hurt - dt * 4);
    this.spin += dt * (0.25 + (speed / Math.max(top, 1)) * 0.6);
    const breathe = 1 + Math.sin(t * 2.4) * 0.025;
    const g = this.gulp;
    const gulpWave = Math.sin(g * Math.PI * 2.5) * g * 0.16;
    const base = (p.r / this.bodyRadiusNative()) * breathe;
    this.root.setPosition(x, y);
    this.root.setRotation(axis);
    this.root.setScale(
      (1 + this.stretch + gulpWave) * base,
      (1 - this.stretch * 0.55 - gulpWave * 0.8) * base,
    );
    this.body.setRotation(this.spin - axis);
    const blink = p.invuln > 0 && p.invuln < 99 && Math.sin(t * flickerRate(38)) > 0.2;
    this.root.setAlpha(blink ? 0.35 : 1);
    if (this.tierFlash > 0 || this.hurt > 0) {
      this.body.setTintMode(Phaser.TintModes.FILL);
      this.body.setTint(this.hurt > 0 ? 0xff_ff_ff : 0xff_f0_ff);
      if (this.tierFlash < 0.55 && this.hurt < 0.5) {
        this.body.setTintMode(Phaser.TintModes.MULTIPLY);
        this.body.clearTint();
      }
    } else {
      this.body.setTintMode(Phaser.TintModes.MULTIPLY);
      if (st.titan) {
        this.body.setTint(0xff_f2_f8);
      } else {
        this.body.clearTint();
      }
    }
    this.root.setVisible(this.visible);
    this.glow.setPosition(x, y);
    this.glow.setScale((p.r * 4.2) / 64);
    this.glow.setAlpha(this.visible ? 0.22 + 0.06 * Math.sin(t * 2.4) + this.tierFlash * 0.5 : 0);

    this.updateFlagella(sim.stacks.get("flagella") ?? 0, x, y, p.r, moveAngle, speed, top, t);
    this.updateCilia(sim.stacks.get("cilia") ?? 0, x, y, p.r, t);
    this.updatePlates(sim.stacks.get("capsid") ?? 0, x, y, p.r, t);
    this.updateAura(st.auraRate > 0 ? (sim.stacks.get("aura") ?? 1) : 0, x, y, p.r, t);
    this.updateMembrane(st.titan, x, y, p.r, t);
    this.updateFangs(st.apex, x, y, p.r, moveAngle, p.lungeActive > 0, t);
    this.updateSpores(sim, zoom);
    this.updateClones(sim, t);
    const showSeed = st.dormant && !p.dormantUsed && this.visible;
    this.seed.setVisible(showSeed);
    if (showSeed) {
      const a = t * 0.8;
      this.seed.setPosition(x + Math.cos(a) * p.r * 1.45, y + Math.sin(a) * p.r * 1.45);
      this.seed.setScale(Math.max(0.6, p.r * 0.06));
      this.seed.setRotation(a * 2);
    }
    this.updateFever(st.fever && this.visible, sim.mut.feverHeat, t);
    this.updateMarks(
      sim,
      this.hurt > 0 || (p.invuln > 0 && p.invuln < 99),
      (2 * p.r * zoom) / services.layout.dpr,
    );
    this.updateGhosts(dt, p.lungeActive > 0, p.lungeInvuln > 0);
    this.cosmetics.update(sim, dt, x, y, moveAngle, t, services.layout.dpr / Math.max(zoom, 1e-6));
    this.parts.update(
      sim,
      dt,
      this.bodyRadiusNative(),
      (p.r * 2 * zoom) / services.layout.dpr,
      this.visible,
      t,
    );
  }

  private updateFlagella(
    n: number,
    x: number,
    y: number,
    r: number,
    angle: number,
    speed: number,
    top: number,
    t: number,
  ): void {
    while (this.flagella.length < n) {
      const dots: Array<Phaser.GameObjects.Image> = [];
      for (let i = 0; i < FLAGELLA_SEGMENTS; i++) {
        const d = this.img("fx.dot4", 9995);
        d.setTint(
          i < 3
            ? (this.colors[1] ?? 0xff_9e_f2)
            : i < 7
              ? (this.colors[0] ?? 0xe0_3c_ff)
              : (this.colors[3] ?? 0x8a_2a_a6),
        );
        dots.push(d);
      }
      this.flagella.push({ dots, offset: this.flagella.length });
    }
    const back = angle + Math.PI;
    const wave = 4 + (speed / Math.max(top, 1)) * 10;
    const lag = this.lag.tip;
    this.flagella.forEach((f, idx) => {
      const spread = n > 1 ? (idx / (n - 1) - 0.5) * 1.3 : 0;
      const a0 = back + spread;
      const visible = idx < n && this.visible;
      f.dots.forEach((d, i) => {
        d.setVisible(visible);
        if (!visible) {
          return;
        }
        const k = i / FLAGELLA_SEGMENTS;
        const a = a0 - lag * k;
        const len = r * (0.85 + k * 1.5);
        const sway = Math.sin(t * wave - i * 0.75 + idx * 1.3) * r * 0.22 * k;
        const px = x + Math.cos(a) * len + Math.cos(a + Math.PI / 2) * sway;
        const py = y + Math.sin(a) * len + Math.sin(a + Math.PI / 2) * sway;
        d.setPosition(px, py);
        d.setScale(Math.max(0.35, (r * 0.2 * (1 - k * 0.65)) / 4));
      });
    });
  }

  private updateCilia(n: number, x: number, y: number, r: number, t: number): void {
    const count = n > 0 ? 16 + n * 4 : 0;
    while (this.cilia.length < count) {
      this.cilia.push(this.img("fx.cilium", 9996));
    }
    this.cilia.forEach((c, i) => {
      const on = i < count && this.visible;
      c.setVisible(on);
      if (!on) {
        return;
      }
      const a = (i / count) * Math.PI * 2 + this.spin * 0.2;
      const beat = Math.sin(t * 14 + i * 0.9) * 0.35;
      c.setPosition(x + Math.cos(a) * r * 1.02, y + Math.sin(a) * r * 1.02);
      c.setRotation(a + Math.PI / 2 + beat);
      c.setScale(Math.max(0.4, r * 0.08), Math.max(0.5, r * 0.1));
    });
  }

  private updatePlates(n: number, x: number, y: number, r: number, t: number): void {
    const count = n > 0 ? 5 + n * 3 : 0;
    while (this.plates.length < count) {
      this.plates.push(this.img("fx.hex", 10_001));
    }
    this.plates.forEach((pl, i) => {
      const on = i < count && this.visible;
      pl.setVisible(on);
      if (!on) {
        return;
      }
      const a = (i / count) * Math.PI * 2 - t * 0.15;
      pl.setPosition(x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86);
      pl.setRotation(a);
      pl.setScale(Math.max(0.5, (r * 0.32) / 7));
      pl.setAlpha(0.92);
    });
  }

  private updateAura(n: number, x: number, y: number, r: number, t: number): void {
    const count = n > 0 ? 28 : 0;
    while (this.auraDots.length < count) {
      this.auraDots.push(this.img("fx.dot3", 9994).setTint(0x9d_ff_4a));
    }
    const radius = 2.2 * r;
    this.auraDots.forEach((d, i) => {
      const on = i < count && this.visible;
      d.setVisible(on);
      if (!on) {
        return;
      }
      const a = (i / count) * Math.PI * 2 + t * 0.6;
      const wob = 1 + Math.sin(t * 3 + i) * 0.03;
      d.setPosition(x + Math.cos(a) * radius * wob, y + Math.sin(a) * radius * wob);
      d.setScale(Math.max(0.5, (r * 0.09) / 3));
      d.setAlpha(0.45 + 0.35 * Math.sin(t * 4 + i * 0.7));
    });
    this.auraGlow.setVisible(n > 0 && this.visible);
    if (n > 0) {
      this.auraGlow.setPosition(x, y);
      this.auraGlow.setScale((radius * 2.3) / 64);
      this.auraGlow.setAlpha(0.1 + 0.04 * n + 0.03 * Math.sin(t * 3));
    }
  }

  private updateMembrane(on: boolean, x: number, y: number, r: number, t: number): void {
    const count = on ? 36 : 0;
    while (this.membrane.length < count) {
      this.membrane.push(this.img("fx.dot4", 10_002).setTint(0xff_e7_a8));
    }
    this.membrane.forEach((d, i) => {
      const vis = i < count && this.visible;
      d.setVisible(vis);
      if (!vis) {
        return;
      }
      const a = (i / count) * Math.PI * 2 - t * 0.3;
      const rr = r * (1.16 + 0.03 * Math.sin(t * 5 + i * 0.5));
      d.setPosition(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      d.setScale(Math.max(0.5, (r * 0.11) / 4));
      d.setAlpha(0.85);
    });
  }

  private updateFangs(
    on: boolean,
    x: number,
    y: number,
    r: number,
    angle: number,
    lunging: boolean,
    t: number,
  ): void {
    const count = on ? 5 : 0;
    while (this.fangs.length < count) {
      this.fangs.push(this.img("fx.fang", 10_003));
    }
    this.fangs.forEach((f, i) => {
      const vis = i < count && this.visible;
      f.setVisible(vis);
      if (!vis) {
        return;
      }
      const a = angle + ((i - 2) / 4) * 1.6;
      const rr = r * (lunging ? 1.18 : 1.05) + Math.sin(t * 6 + i) * r * 0.02;
      f.setPosition(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      f.setRotation(a);
      f.setScale(Math.max(0.6, (r * (lunging ? 0.42 : 0.3)) / 7));
    });
  }

  private updateSpores(sim: Sim, zoom: number): void {
    while (this.spores.length < sim.spores.length) {
      this.spores.push(this.img("fx.spore", 10_004));
    }
    this.spores.forEach((s, i) => {
      const sp = sim.spores[i];
      const vis = sp !== undefined && this.visible;
      s.setVisible(vis);
      if (!sp || !vis) {
        return;
      }
      s.setPosition(sp.x, sp.y);
      s.setScale(Math.max((sp.r * 2) / 5, 2 / zoom));
      s.setRotation(sp.angle * 2);
    });
  }

  private updateClones(sim: Sim, t: number): void {
    const key = strainTierKey(this.strain, Math.max(1, sim.player.tier - 1));
    const art = services.art.get(key);
    while (this.clones.length < sim.clones.length) {
      const c = this.scene.add.sprite(0, 0, art.tex, 0);
      c.setDepth(9998);
      this.layer.add(c);
      this.clones.push(c);
    }
    this.clones.forEach((c, i) => {
      const cl = sim.clones[i];
      const vis = cl !== undefined && this.visible;
      c.setVisible(vis);
      if (!cl || !vis) {
        return;
      }
      if (c.texture.key !== art.tex) {
        c.setTexture(art.tex, 0);
        if (art.anim) {
          c.play(art.anim);
        }
      }
      c.setPosition(cl.x, cl.y);
      const s = (cl.r / art.bodyRadius) * (1 + Math.sin(t * 3 + i) * 0.03);
      c.setScale(s);
      c.setRotation(t * 0.6 + i);
      c.setAlpha(0.82);
      c.setTint(this.strain === "classic" ? 0xf3_b8_ff : (this.colors[1] ?? 0xf3_b8_ff));
    });
  }

  private updateGhosts(dt: number, lunging: boolean, guarded: boolean): void {
    this.ghostTimer -= dt;
    if (lunging && this.ghostTimer <= 0 && this.visible) {
      this.ghostTimer = guarded ? 0.03 : 0.05;
      const free = this.ghosts.find((g) => g.life <= 0);
      const img = free?.img ?? this.img(this.body.texture.key, 9997);
      img.setTexture(this.body.texture.key, this.body.frame.name);
      img.setPosition(this.root.x, this.root.y);
      img.setScale(this.root.scaleX * 0.98, this.root.scaleY * 0.98);
      img.setRotation(this.root.rotation + this.body.rotation);
      img.setTintMode(Phaser.TintModes.FILL);
      img.setTint(guarded ? 0xff_f0_ff : 0x7a_3a_8c);
      img.setBlendMode(guarded ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      img.setVisible(true);
      const peak = guarded ? 0.75 : 0.32;
      if (free) {
        free.life = 0.22;
        free.peak = peak;
      } else {
        this.ghosts.push({ img, life: 0.22, peak });
      }
    }
    for (const g of this.ghosts) {
      if (g.life <= 0) {
        continue;
      }
      g.life -= dt;
      g.img.setAlpha(Math.max(0, g.life / 0.22) * g.peak);
      if (g.life <= 0) {
        g.img.setVisible(false);
      }
    }
  }
}
