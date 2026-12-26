import Phaser from "phaser";
import { CORTEX_AIM, INTERCEPT_TELL } from "../../sim/cortex/aim.ts";
import type { Creature } from "../../sim/types.ts";
import type { ArtInfo } from "../assets/art.ts";
import { flickerRate, services } from "../services.ts";
import { COLORS } from "../ui/widgets.ts";
import { drawsBody } from "./drawn.ts";

export interface CreatureBend {
  coil: number;
  bow: number;
  k: number;
}

export interface CreatureArm {
  build: number;
  live: boolean;
}

export interface CreaturePose {
  aim: number;
  offset: number;
  axial: number;
  transverse: number;
}

export interface CreatureSkin {
  key: string;
  frame: number;
  /** Mirror the pose across its local X axis, about its pivot. */
  mirror?: boolean;
}

interface BendRopes {
  outline: Phaser.GameObjects.Rope;
  sep: Phaser.GameObjects.Rope;
  body: Phaser.GameObjects.Rope;
}

/** An outline another renderer draws: its colour, and its separator's and ring's widths in world units. */
export interface CreatureRim {
  color: number;
  sep: number;
  ring: number;
}

export interface CreatureVisual {
  id: number;
  body: Phaser.GameObjects.Sprite;
  outline: Phaser.GameObjects.Image;
  sep: Phaser.GameObjects.Image;
  art: ArtInfo;
  edible: boolean;
  calm: boolean;
  pop: number;
  flash: number;
  squash: number;
  phase: number;
  seen: boolean;
  dying: number;
  dieFromX: number;
  dieFromY: number;
  dieR: number;
  dieTo: (() => { x: number; y: number }) | null;
  dissolve: boolean;
  /** Drawn back into a boss: rimless, its own colour, then her tint as it shrinks into the shoulder it left. */
  drawnBack: boolean;
  /** Seconds left of the one-off swell a part shows the frame it separates. */
  swell: number;
  shrinkPulse: number;
  hold: number;
  lit: number;
  ropes: BendRopes | null;
  skin: string;
  skinFrame: number;
  tucked: boolean;
  rim: CreatureRim | null;
}

export const TELL_CSS = 4.6;
export const BEND = { start: -0.25, coil: 0.5, bow: 0.16 } as const;
/** The dim, neutral rim of a body that cannot hurt in this fight. */
const INERT_RIM = 0x8c_90_b4;
const ROPE_POINTS = 9;

function ropePoints(): Array<{ x: number; y: number }> {
  return Array.from({ length: ROPE_POINTS }, (_, i) => ({ x: i, y: 0 }));
}

const MIN_OUTLINE_CSS = 2.5;
const SEPARATOR_CSS = 1.25;
const MIN_HAZARD_CSS = 5;
export const SEPARATOR_COLOR = 0x08_05_0b;
const HAZARD_DIM = 0xa8_7a_12;
const ARM_RIM = 0x24_10_08;
/** A part she takes back ends as her own crimson tissue, not food. */
const DRAWN_BACK = 0xb8_4a_52;
const DRAW_BACK_TIME = 0.3;
/** Visible body diameter, in CSS px, a Macrophage droplet is never drawn below. */
const PART_CSS = 13;
/** The swell a droplet shows the moment it separates: length (s) and peak extra scale. */
export const SEPARATE = { time: 0.18, gain: 0.3 } as const;
const TUCK = { scale: 0.8, tint: 0x5a_66_60 } as const;
const CALM_RIM = 0x5a_66_60;
const ARM_SWELL = 0.4;
const ARM_FLARE = 0.22;
const ARM_FRAMES = 4;
const ARM_LIVE_FRAME = 5;

function armKey(c: Creature): string {
  return `${c.species.artKey}.arm`;
}

function armSkin(c: Creature, arm: CreatureArm, lit: number): CreatureSkin | undefined {
  if (!arm.live) {
    const frame = Math.round(ARM_FRAMES * arm.build);
    return { key: armKey(c), frame: Math.min(ARM_FRAMES, Math.max(0, frame)) };
  }
  return lit < 1 ? { key: armKey(c), frame: ARM_LIVE_FRAME } : undefined;
}

function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export class CreatureRenderer {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly views = new Map<number, CreatureVisual>();
  private readonly dying: Array<CreatureVisual> = [];
  private readonly freeBodies: Array<Phaser.GameObjects.Sprite> = [];
  private readonly freeOutlines: Array<Phaser.GameObjects.Image> = [];
  private readonly freeSeps: Array<Phaser.GameObjects.Image> = [];
  private readonly freeRopes: Array<BendRopes> = [];
  private readonly swellNext = new Set<number>();
  private time = 0;
  bendOf: ((c: Creature) => CreatureBend | undefined) | null = null;
  poseOf: ((c: Creature) => CreaturePose | undefined) | null = null;
  tuckOf: ((c: Creature) => boolean) | null = null;
  calmOf: ((c: Creature) => boolean) | null = null;
  /** A body that cannot hurt in this fight: drawn behind the boss with a dim neutral rim, not the danger rim. */
  inertOf: ((c: Creature) => number | null) | null = null;
  armingOf: ((c: Creature) => boolean) | null = null;
  armOf: ((c: Creature) => CreatureArm | undefined) | null = null;
  skinOf: ((c: Creature) => CreatureSkin | undefined) | null = null;
  veiled: ((c: Creature) => boolean) | null = null;
  /** A body another renderer draws, with the outline from `rimOf`: its sprite, rim and separator stay hidden. */
  coveredOf: ((c: Creature) => boolean) | null = null;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.scene = scene;
    this.layer = layer;
  }

  get(id: number): CreatureVisual | undefined {
    return this.views.get(id);
  }

  private acquire(c: Creature): CreatureVisual {
    const art = services.art.get(c.species.artKey);
    let body = this.freeBodies.pop();
    if (!body) {
      body = this.scene.add.sprite(0, 0, art.tex, 0);
      this.layer.add(body);
    } else {
      body.setTexture(art.tex, 0);
      body.setVisible(true);
    }
    body.stop();
    body.setOrigin(art.originX, art.originY);
    if (art.anim) {
      body.play({ key: art.anim, startFrame: Math.floor(Math.random() * art.frames) });
    }
    body.setAlpha(1);
    body.setTintMode(Phaser.TintModes.MULTIPLY);
    body.clearTint();
    if (c.species.id === "spill") {
      body.setTint(0xff_7a_f5);
    }
    let outline = this.freeOutlines.pop();
    const olTex = art.outline || art.tex;
    if (!outline) {
      outline = this.scene.add.image(0, 0, olTex);
      this.layer.add(outline);
    } else {
      outline.setTexture(olTex);
      outline.setVisible(true);
    }
    outline.setAlpha(1);
    const ox = (art.originX * art.fw + art.outlinePad) / (art.fw + art.outlinePad * 2);
    const oy = (art.originY * art.fh + art.outlinePad) / (art.fh + art.outlinePad * 2);
    outline.setOrigin(ox, oy);
    let sep = this.freeSeps.pop();
    if (!sep) {
      sep = this.scene.add.image(0, 0, olTex);
      this.layer.add(sep);
    } else {
      sep.setTexture(olTex);
    }
    sep.setVisible(false);
    sep.setOrigin(ox, oy);
    sep.setTint(SEPARATOR_COLOR);
    const v: CreatureVisual = {
      id: c.id,
      body,
      outline,
      sep,
      art,
      edible: c.edible,
      calm: false,
      pop: 0,
      flash: 0,
      squash: 0,
      phase: Math.random() * Math.PI * 2,
      seen: true,
      dying: 0,
      dieFromX: 0,
      dieFromY: 0,
      dieR: 0,
      dieTo: null,
      dissolve: false,
      drawnBack: false,
      swell: this.swellNext.delete(c.id) ? SEPARATE.time : 0,
      shrinkPulse: 0,
      hold: 0,
      lit: 1,
      ropes: null,
      skin: "",
      skinFrame: 0,
      tucked: false,
      rim: null,
    };
    this.views.set(c.id, v);
    return v;
  }

  private release(v: CreatureVisual): void {
    this.dropRopes(v);
    v.body.stop();
    v.body.setVisible(false);
    v.outline.setVisible(false);
    v.sep.setVisible(false);
    this.freeBodies.push(v.body);
    this.freeOutlines.push(v.outline);
    this.freeSeps.push(v.sep);
  }

  flip(id: number): void {
    const v = this.views.get(id);
    if (v) {
      v.pop = 1;
      v.flash = 1;
    }
  }

  highlight(id: number, seconds: number): void {
    const v = this.views.get(id);
    if (v) {
      v.hold = seconds;
      v.pop = 1;
    }
  }

  gulp(id: number): void {
    const v = this.views.get(id);
    if (v) {
      v.pop = Math.max(v.pop, 0.3);
    }
  }

  /** The part swells once, briefly, on the first frame it is drawn. */
  swellOnSight(id: number): void {
    this.swellNext.add(id);
  }

  shrinkPulse(id: number): void {
    const v = this.views.get(id);
    if (v) {
      v.shrinkPulse = 1;
    }
  }

  eaten(id: number, to: () => { x: number; y: number }): CreatureVisual | undefined {
    const v = this.views.get(id);
    if (!v) {
      return undefined;
    }
    this.views.delete(id);
    v.dying = 0.0001;
    v.dieFromX = v.body.x;
    v.dieFromY = v.body.y;
    v.dieR = v.body.scaleX;
    v.dieTo = to;
    v.dissolve = false;
    this.dropRopes(v);
    v.body.setVisible(true);
    v.outline.setVisible(false);
    v.sep.setVisible(false);
    this.dying.push(v);
    return v;
  }

  /**
   * A detached part she takes back: it loses its edible rim at once and travels to the
   * shoulder it was shed from, keeping its own colour and size until the last third, then
   * shrinks into her taking her tint. `to` follows the shoulder as she moves.
   */
  drawBack(id: number, to: () => { x: number; y: number } | null): void {
    const v = this.views.get(id);
    if (!v) {
      return;
    }
    this.views.delete(id);
    v.dying = 0.0001;
    v.dieFromX = v.body.x;
    v.dieFromY = v.body.y;
    v.dieR = v.body.scaleX;
    v.dieTo = () => to() ?? { x: v.dieFromX, y: v.dieFromY };
    v.dissolve = false;
    v.drawnBack = true;
    this.dropRopes(v);
    v.body.setVisible(true);
    v.body.setAlpha(1);
    v.body.setTintMode(Phaser.TintModes.MULTIPLY);
    v.body.clearTint();
    v.outline.setVisible(false);
    v.sep.setVisible(false);
    this.dying.push(v);
  }

  dissolve(id: number): void {
    const v = this.views.get(id);
    if (!v) {
      return;
    }
    this.views.delete(id);
    v.dying = 0.0001;
    v.dieFromX = v.body.x;
    v.dieFromY = v.body.y;
    v.dieR = v.body.scaleX;
    v.dieTo = null;
    v.dissolve = true;
    this.dropRopes(v);
    v.body.setVisible(true);
    v.outline.setVisible(false);
    v.sep.setVisible(false);
    this.dying.push(v);
  }

  rimOf(id: number): CreatureRim | null {
    return this.views.get(id)?.rim ?? null;
  }

  update(
    creatures: ReadonlyArray<Creature>,
    dt: number,
    zoom: number,
    view: { x: number; y: number; w: number; h: number },
    pounceWindow: boolean,
  ): void {
    this.time += dt;
    const dpr = services.layout.dpr;
    const t = this.time;
    for (const v of this.views.values()) {
      v.seen = false;
    }
    for (const c of creatures) {
      if (!c.alive) {
        continue;
      }
      let v = this.views.get(c.id);
      if (!drawsBody(c, view, this.veiled)) {
        if (v) {
          this.views.delete(c.id);
          this.release(v);
        }
        continue;
      }
      if (!v) {
        v = this.acquire(c);
      }
      v.seen = true;
      this.updateOne(c, v, dt, zoom, dpr, t, pounceWindow);
      if (this.coveredOf?.(c) === true) {
        v.body.setVisible(false);
        v.outline.setVisible(false);
        v.sep.setVisible(false);
      }
    }
    for (const [id, v] of this.views) {
      if (!v.seen) {
        this.views.delete(id);
        this.release(v);
      }
    }
    let w = 0;
    for (const v of this.dying) {
      v.dying += dt;
      const dur = v.drawnBack ? DRAW_BACK_TIME : v.dissolve ? 0.28 : 0.16;
      const k = v.dying / dur;
      if (k >= 1) {
        v.drawnBack = false;
        this.release(v);
        continue;
      }
      if (v.drawnBack) {
        const to = v.dieTo?.() ?? { x: v.dieFromX, y: v.dieFromY };
        const e = k * k * (3 - 2 * k);
        v.body.setPosition(
          v.dieFromX + (to.x - v.dieFromX) * e,
          v.dieFromY + (to.y - v.dieFromY) * e,
        );
        const late = Math.max(0, (k - 2 / 3) * 3);
        const s = v.dieR * (1 - late);
        v.body.setScale(s, s);
        v.body.setTint(lerpColor(0xff_ff_ff, DRAWN_BACK, late));
        this.dying[w++] = v;
        continue;
      }
      const e = k * k;
      if (v.dieTo) {
        const to = v.dieTo();
        v.body.setPosition(
          v.dieFromX + (to.x - v.dieFromX) * e,
          v.dieFromY + (to.y - v.dieFromY) * e,
        );
      }
      const s = v.dieR * (1 - e) * (v.dissolve ? 1 + k * 0.4 : 1);
      v.body.setScale(s, s * (1 - k * 0.3));
      v.body.setAlpha(v.dissolve ? 1 - k : 1);
      if (k > 0.45) {
        v.body.setTintMode(Phaser.TintModes.FILL);
        v.body.setTint(v.dissolve ? 0xc8_ff_f0 : 0xff_ff_ff);
      }
      this.dying[w++] = v;
    }
    this.dying.length = w;
  }

  private updateOne(
    c: Creature,
    v: CreatureVisual,
    dt: number,
    zoom: number,
    dpr: number,
    t: number,
    pounceWindow: boolean,
  ): void {
    const arm = c.species.hazard ? this.armOf?.(c) : undefined;
    let skin: CreatureSkin | undefined;
    if (arm) {
      v.lit = arm.live ? Math.min(1, v.lit + dt / ARM_FLARE) : 0;
      this.applySkin(c, v, armSkin(c, arm, v.lit));
    } else {
      skin = this.skinOf?.(c);
      this.applySkin(c, v, skin);
    }
    const art = v.art;
    const skinned = v.skin !== "";
    const baseScale = c.r / art.bodyRadius;
    const speed = Math.hypot(c.vx, c.vy);
    const wob = c.species.wobble;
    const ph = v.phase + t * (2.2 + wob * 10);
    let sx = 1 + Math.sin(ph) * wob;
    let sy = 1 - Math.sin(ph) * wob;
    v.squash = Math.max(0, v.squash - dt * 4);
    v.shrinkPulse = Math.max(0, v.shrinkPulse - dt * 3);
    const shrinkK = 1 - v.shrinkPulse * 0.12;
    if (c.species.faces) {
      const stretch = Math.min(0.18, speed / Math.max(60, c.r * 18));
      sx *= 1 + stretch;
      sy *= 1 - stretch * 0.6;
      v.body.setRotation(c.heading);
    } else {
      v.body.setRotation(Math.sin(t * 0.7 + v.phase) * 0.08);
    }
    if (c.edible && c.species.id === "colony") {
      const k = Math.min(1, speed / 120);
      const flutter = Math.sin(t * 38 + v.phase) * 0.035;
      sx = (1 + 0.16 * k) * (1 + flutter);
      sy = (1 - 0.18 * k) * (1 - flutter * 1.5);
      if (speed > 6) {
        v.body.setRotation(Math.atan2(c.vy, c.vx));
      }
    }
    if (c.telegraph > 0) {
      const q = Math.sin(t * 40) * 0.04 * Math.min(1, c.telegraph * 3);
      sx *= 1 + q;
      sy *= 1 - q;
    }
    if (c.telegraphKind === INTERCEPT_TELL && c.telegraph > 0) {
      const k = Math.min(1, Math.max(0, 1 - c.telegraph / CORTEX_AIM.bunch));
      sx *= 1 - 0.2 * k;
      sy *= 1 + 0.12 * k;
    }
    if (skinned) {
      sx = 1;
      sy = skin?.mirror ? -1 : 1;
    }
    if (c.stun > 0) {
      v.body.setRotation(v.body.rotation + Math.sin(t * 25) * 0.15);
    }
    let armK = 1;
    if (arm) {
      const build = arm.live ? 1 : arm.build * arm.build * (3 - 2 * arm.build);
      armK = arm.live ? 1 + 0.3 * Math.sin(Math.PI * v.lit) : 0.78 + 0.22 * build;
    }
    const screenR = (c.r * zoom * armK) / dpr;
    const floor = c.species.hazard && screenR > 0 ? Math.max(1, MIN_HAZARD_CSS / screenR) : 1;
    const tucked = this.tuckOf?.(c) === true;
    if (v.tucked !== tucked) {
      v.tucked = tucked;
      if (tucked) {
        v.body.setTint(TUCK.tint);
      } else {
        v.body.clearTint();
      }
    }
    const part =
      c.species.id === "lysosome" && screenR > 0 ? Math.max(1, PART_CSS / 2 / screenR) : 1;
    v.swell = Math.max(0, v.swell - dt);
    const swellK = 1 + SEPARATE.gain * Math.sin((Math.PI * v.swell) / SEPARATE.time);
    const scale = baseScale * shrinkK * floor * part * swellK * armK * (tucked ? TUCK.scale : 1);
    v.body.setPosition(c.x, c.y);
    v.body.setScale(scale * sx, scale * sy);
    const under = this.inertOf?.(c) ?? null;
    const depthR = under === null ? c.r : Math.max(c.r, under + 1);
    v.body.setDepth(1000 - depthR);
    if (v.edible !== c.edible) {
      v.edible = c.edible;
    }
    const calm = this.calmOf?.(c) === true;
    if (v.calm !== calm) {
      v.calm = calm;
      if (!calm) {
        v.pop = 1;
      }
    }
    if (this.armingOf?.(c) === true) {
      v.pop = Math.max(v.pop, ARM_SWELL);
    }
    v.pop = Math.max(0, v.pop - dt * 4.5);
    v.flash = Math.max(0, v.flash - dt * 6);
    let color: number;
    let alpha = 1;
    let pulse = 0;
    if (v.hold > 0) {
      v.hold -= dt;
      pulse = 1;
      color = lerpColor(COLORS.danger, 0xff_ff_ff, 0.5 + 0.5 * Math.sin(t * 16));
    } else if (c.species.id === "burstDrop" || c.species.id === "callNet") {
      pulse = 0.5 + 0.5 * Math.sin(t * flickerRate(22) + v.phase);
      color = lerpColor(0xd6_3a_1f, COLORS.danger, pulse);
    } else if (c.species.hazard) {
      const flick = Math.sin(t * flickerRate(22) + v.phase) > 0.2;
      color = flick ? COLORS.hazard : HAZARD_DIM;
      if (arm && !arm.live) {
        color = ARM_RIM;
        alpha = 0.9;
      } else if (arm && v.lit < 1) {
        color = COLORS.hazard;
      }
    } else if (c.species.behavior === "spill") {
      color = 0xff_9e_f2;
      alpha = 0.45 + 0.2 * Math.sin(t * 5 + v.phase);
    } else if (c.edible) {
      color = COLORS.aqua;
      alpha = 0.95;
    } else if (c.pounceable && (pounceWindow || Math.sin(t * 6 + v.phase) > 0.6)) {
      color = pounceWindow ? COLORS.aqua : lerpColor(COLORS.danger, COLORS.aqua, 0.65);
    } else if (under !== null) {
      color = INERT_RIM;
      alpha = 0.4;
    } else if (calm) {
      color = lerpColor(0xd6_3a_1f, CALM_RIM, 0.6);
      alpha = 0.5;
    } else {
      pulse = 0.5 + 0.5 * Math.sin(t * 7 + v.phase);
      color = lerpColor(0xd6_3a_1f, COLORS.danger, pulse);
      alpha = 0.78 + 0.22 * pulse;
      if (c.telegraph > 0 && !skinned) {
        color = lerpColor(color, 0xff_ff_ff, 0.5 + 0.5 * Math.sin(t * flickerRate(30)));
        pulse = 1;
      }
    }
    if (v.flash > 0) {
      color = lerpColor(color, 0xff_ff_ff, v.flash);
    }
    const texelCss = Math.max((scale * zoom) / dpr, 0.001);
    const separated = !c.edible && c.species.behavior !== "spill";
    const sepTexels = separated ? Math.max(1, SEPARATOR_CSS / texelCss) : 0;
    const ringTexels = Math.max(1, MIN_OUTLINE_CSS / texelCss);
    const R = Math.max(1, art.outlineRadii[v.skinFrame] ?? art.outlineRadius);
    const grow = 1 + v.pop * 0.35 + pulse * 0.03;
    const k = ((R - 1 + sepTexels + ringTexels) / R) * grow;
    v.rim = {
      color: lerpColor(SEPARATOR_COLOR, color, alpha),
      sep: sepTexels * scale,
      ring: ringTexels * scale + (0.03 + v.pop * 0.35) * c.r,
    };
    const o = v.outline;
    o.setVisible(!tucked);
    o.setPosition(c.x, c.y);
    o.setRotation(v.body.rotation);
    o.setScale(scale * sx * k, scale * sy * k);
    o.setTint(color);
    o.setAlpha(alpha);
    o.setDepth(1000 - depthR - 0.01);
    const sep = v.sep;
    sep.setVisible(separated && !tucked);
    const ks = ((R - 1 + sepTexels) / R) * grow;
    if (separated) {
      sep.setPosition(c.x, c.y);
      sep.setRotation(v.body.rotation);
      sep.setScale(scale * sx * ks, scale * sy * ks);
      sep.setAlpha(0.9);
      sep.setDepth(1000 - depthR - 0.005);
    }
    const pose = this.poseOf?.(c);
    if (pose) {
      this.placePose(c, v, pose, scale, sx, sy, k, ks, false, separated, color, alpha);
      return;
    }
    const bend = this.bendOf?.(c);
    if (!bend || (bend.coil === 0 && bend.bow === 0 && bend.k === 0)) {
      if (v.ropes) {
        this.dropRopes(v);
        v.body.setVisible(true);
        o.setVisible(!tucked);
      }
      return;
    }
    const ropes = v.ropes ?? this.takeRopes(v);
    const tellTex = TELL_CSS / texelCss;
    const half = art.fw / 2;
    const coil = bend.coil * Math.max(half * BEND.coil, tellTex);
    const bow = bend.bow * Math.max(art.fh * BEND.bow, tellTex);
    const kTex = bend.k * scale;
    const spine = (lx: number, out: { x: number; y: number }): void => {
      const s0 = half * BEND.start;
      const f = lx > s0 ? Math.min(1.2, (lx - s0) / (half - s0)) : 0;
      const q = 1 - Math.min(1, (lx / half) ** 2);
      out.x = lx - Math.abs(coil) * 0.35 * f * f;
      out.y = coil * f * f + bow * q + (kTex * lx * lx) / 2;
    };
    const place = (
      rope: Phaser.GameObjects.Rope,
      width: number,
      rx: number,
      ry: number,
      depth: number,
    ): void => {
      const pts = rope.points;
      for (let i = 0; i < pts.length; i++) {
        spine(-width / 2 + (width * i) / (pts.length - 1), pts[i]);
      }
      rope.setDirty();
      rope.setPosition(c.x, c.y);
      rope.setRotation(v.body.rotation);
      rope.setScale(rx, ry);
      rope.setDepth(depth);
      rope.setVisible(true);
    };
    v.body.setVisible(false);
    o.setVisible(false);
    sep.setVisible(false);
    const olW = art.fw + art.outlinePad * 2;
    place(ropes.outline, olW, scale * sx * k, scale * sy * k, 1000 - c.r - 0.01);
    ropes.outline.setColors(color);
    ropes.outline.setAlpha(alpha);
    ropes.sep.setVisible(separated);
    if (separated) {
      place(ropes.sep, olW, scale * sx * ks, scale * sy * ks, 1000 - c.r - 0.005);
      ropes.sep.setColors(SEPARATOR_COLOR);
      ropes.sep.setAlpha(0.9);
    }
    place(ropes.body, art.fw, scale * sx, scale * sy, 1000 - c.r);
    ropes.body.setAlpha(v.body.alpha);
  }

  private placePose(
    c: Creature,
    v: CreatureVisual,
    pose: CreaturePose,
    scale: number,
    sx: number,
    sy: number,
    k: number,
    ks: number,
    bare: boolean,
    separated: boolean,
    color: number,
    alpha: number,
  ): void {
    const art = v.art;
    const ropes = v.ropes ?? this.takeRopes(v);
    if (ropes.body.frame.name !== v.body.frame.name) {
      ropes.body.setFrame(v.body.frame.name);
      ropes.body.updateUVs();
    }
    const rot = v.body.rotation;
    const phi = rot - pose.aim;
    const x = c.x + Math.cos(pose.aim) * pose.offset;
    const y = c.y + Math.sin(pose.aim) * pose.offset;
    const stretch = sx / Math.max(1e-3, sy);
    const place = (
      rope: Phaser.GameObjects.Rope,
      width: number,
      s: number,
      depth: number,
    ): void => {
      const pts = rope.points;
      const w = width * stretch;
      const cx = Math.cos(phi);
      const cy = Math.sin(phi);
      for (let i = 0; i < pts.length; i++) {
        const d = -w / 2 + (w * i) / (pts.length - 1);
        pts[i].x = cx * d;
        pts[i].y = cy * d;
      }
      rope.setDirty();
      rope.setPosition(x, y);
      rope.setRotation(pose.aim);
      rope.setScale(s * sy * pose.axial, s * sy * pose.transverse);
      rope.setDepth(depth);
      rope.setVisible(true);
    };
    v.body.setVisible(false);
    v.outline.setVisible(false);
    v.sep.setVisible(false);
    const olW = art.fw + art.outlinePad * 2;
    place(ropes.outline, olW, scale * k, 1000 - c.r - 0.01);
    ropes.outline.setVisible(!bare);
    ropes.outline.setColors(color);
    ropes.outline.setAlpha(alpha);
    ropes.sep.setVisible(separated && !bare);
    if (separated && !bare) {
      place(ropes.sep, olW, scale * ks, 1000 - c.r - 0.005);
      ropes.sep.setColors(SEPARATOR_COLOR);
      ropes.sep.setAlpha(0.9);
    }
    place(ropes.body, art.fw, scale, 1000 - c.r);
    ropes.body.setAlpha(v.body.alpha);
  }

  private applySkin(c: Creature, v: CreatureVisual, skin: CreatureSkin | undefined): void {
    const key = skin && services.art.has(skin.key) ? skin.key : "";
    const frame = key ? (skin?.frame ?? 0) : 0;
    if (key === v.skin && frame === v.skinFrame) {
      return;
    }
    const art = services.art.get(key || c.species.artKey);
    const framed = art.outlineRadii.length > 0;
    if (key !== v.skin) {
      const handoff = v.skin === armKey(c);
      v.art = art;
      v.body.stop();
      v.body.setTexture(art.tex, frame);
      v.body.setOrigin(art.originX, art.originY);
      if (!key && art.anim) {
        v.body.play({
          key: art.anim,
          startFrame: handoff ? 0 : Math.floor(Math.random() * art.frames),
        });
      }
      const olTex = art.outline || art.tex;
      const ox = (art.originX * art.fw + art.outlinePad) / (art.fw + art.outlinePad * 2);
      const oy = (art.originY * art.fh + art.outlinePad) / (art.fh + art.outlinePad * 2);
      for (const o of [v.outline, v.sep]) {
        o.setTexture(olTex, framed ? frame : undefined);
        o.setOrigin(ox, oy);
      }
    } else {
      v.body.setFrame(frame);
      if (framed) {
        v.outline.setFrame(frame);
        v.sep.setFrame(frame);
      }
    }
    v.skin = key;
    v.skinFrame = frame;
  }

  private takeRopes(v: CreatureVisual): BendRopes {
    const art = v.art;
    const olTex = art.outline || art.tex;
    let r = this.freeRopes.pop();
    if (!r) {
      const mk = (): Phaser.GameObjects.Rope => {
        const rope = this.scene.add.rope(0, 0, art.tex, 0, ropePoints(), true);
        this.layer.add(rope);
        return rope;
      };
      r = { outline: mk(), sep: mk(), body: mk() };
    }
    r.outline.setTexture(olTex);
    r.outline.setPoints(ropePoints());
    r.sep.setTexture(olTex);
    r.sep.setPoints(ropePoints());
    r.body.setTexture(art.tex, v.body.frame.name);
    r.body.setPoints(ropePoints());
    r.body.setColors(0xff_ff_ff);
    v.ropes = r;
    return r;
  }

  private dropRopes(v: CreatureVisual): void {
    const r = v.ropes;
    if (!r) {
      return;
    }
    r.outline.setVisible(false);
    r.sep.setVisible(false);
    r.body.setVisible(false);
    this.freeRopes.push(r);
    v.ropes = null;
  }

  clear(): void {
    for (const v of this.views.values()) {
      this.release(v);
    }
    this.views.clear();
    for (const v of this.dying) {
      this.release(v);
    }
    this.dying.length = 0;
  }
}
