import Phaser from "phaser";
import type { Rarity } from "../../sim/mutations.ts";
import { Particles } from "../fx/particles.ts";
import type { ParticleSpec } from "../fx/particles.ts";
import { services, shakeScale } from "../services.ts";
import {
  DRAFT_PARTICLE_CAP,
  DRAFT_UNDER_CAP,
  LEGENDARY_CORE,
  TIER,
  TIER_MARK,
  crossesCard,
  fanfare,
  framePoint,
  frameSpawn,
  sheenRunning,
} from "./tiers.ts";
import type { CardBox, Fanfare } from "./tiers.ts";
import { tierFrame } from "./tierFrame.ts";
import { COLORS } from "./widgets.ts";

type FxKey =
  | "fx.tier.sparkle"
  | "fx.tier.mote"
  | "fx.tier.bubble"
  | "fx.tier.ray"
  | "fx.tier.sheen";

function tex(key: FxKey): string {
  return services.art.get(key).tex;
}

/** The texture plus its loop for a pooled particle: the sparkle sheet twinkles at its own frame rate. */
function anim(key: FxKey): Pick<ParticleSpec, "tex" | "frames" | "fps"> {
  const info = services.art.get(key);
  return { tex: info.tex, frames: info.frames, fps: info.fps };
}

/** Each tier's reveal cue as its card lands; Common keeps the deal cue alone, Legendary its own stinger. */
const REVEAL_CUE: Partial<Record<Rarity, string>> = {
  rare: "sfx.draft.reveal.rare",
  epic: "sfx.draft.reveal.epic",
};

/** A glint's size against the tinted particle under it: the hot near-white core that makes it shine. */
const GLINT = 0.45;

/** The frame band the sheen and motes run in, in ui pixels: inside every content inset. */
const BAND = 4;
/** Sheen streak length in ui pixels: the foil runs longer. */
const STREAK = 20;
const FOIL_STREAK = 30;
/** Motes circle the card in its frame band, MOTE ui px across; one lap takes ORBIT_MS. */
const MOTE = 5;
const ORBIT_MS = 3200;
/** Falling sparkle life; with the tier's cap this sets the spawn rate. */
const SPARKLE_LIFE = 1.4;
/** A pick this soon after the card's own landing burst reuses that burst instead of spawning a second one. */
const BURST_REUSE_S = 1;
/** Rays turn this fast (rad/s) while the card is up. */
const RAY_SPIN = 0.3;

export function calmFanfare(): boolean {
  const reduce =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return services.save.data.settings.reducedFlashing || reduce;
}

export interface FanfareCard {
  root: Phaser.GameObjects.Container;
  /** Card size in screen pixels. */
  w: number;
  h: number;
  rarity: Rarity;
  /** Where the sheen and motes go in the root's list: just above the frame, under the chips. */
  sheenIndex: number;
  /** The scale pop the scene multiplies into the card's resting scale, and the most it may reach. */
  pop: { v: number };
  popCap: number;
}

interface Live {
  card: FanfareCard;
  f: Fanfare;
  motes: Array<Phaser.GameObjects.Image>;
  rays: Array<Phaser.GameObjects.Image>;
  sheens: Array<Phaser.GameObjects.Image>;
  cores: Array<Phaser.GameObjects.Image>;
  sparkleT: number;
  t: number;
}

/**
 * The tier fanfare for one draft: the Legendary slot's anticipation, each card's landing, the loops that run while
 * Rare, Epic and Legendary cards are up, and the burst a picked card repeats as it leaves. Particles come from two
 * pooled emitters: one over the cards, for bursts leaving a side edge and sparkle inside the frame band, and one under
 * them, for bursts leaving a top or bottom edge (so they never cross a neighbour's text) and sparkle beside the card.
 */
export class DraftFanfare {
  readonly calm: boolean;
  private readonly over: Particles;
  private readonly under: Particles;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly top: Phaser.GameObjects.Layer;
  private readonly live: Array<Live> = [];
  private readonly deep: Phaser.GameObjects.Rectangle;
  private deepTarget = 0;
  private roots: Array<Phaser.GameObjects.Container> = [];
  private boxes: Array<CardBox> = [];
  /** Most particles alive at once this draft, for the report. */
  peak = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.calm = calmFanfare();
    const L = services.layout;
    this.deep = scene.add.rectangle(0, 0, L.w, L.h, 0x00_00_00, 1).setOrigin(0, 0).setAlpha(0);
    this.layer = scene.add.layer();
    this.top = scene.add.layer().setDepth(10);
    this.under = new Particles(scene, this.layer, DRAFT_UNDER_CAP);
    this.over = new Particles(scene, this.top, DRAFT_PARTICLE_CAP);
  }

  get u(): number {
    return services.layout.ui;
  }

  /** The cards on the row and their resting boxes, so sparks headed over a face are drawn behind the cards. */
  setBoxes(
    roots: ReadonlyArray<Phaser.GameObjects.Container>,
    boxes: ReadonlyArray<CardBox>,
  ): void {
    this.roots = [...roots];
    this.boxes = [...boxes];
  }

  /** Legendary's beat before the card turns: the empty slot's frame and glow come up orange and pull sparks in. */
  anticipate(x: number, y: number, w: number, h: number, rarity: Rarity): void {
    const f = fanfare(rarity, this.calm);
    if (f.anticipationMs <= 0) {
      return;
    }
    const c = TIER[rarity];
    services.audio.play("sfx.draft.anticipate.legendary");
    const glow = this.scene.add.image(x, y, "fx.glow").setTint(c.base);
    glow.setBlendMode(this.calm ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
    this.layer.add(glow);
    glow.setDisplaySize(w * 0.5, h * 0.5).setAlpha(0);
    this.scene.tweens.add({
      targets: glow,
      alpha: this.calm ? 0.5 : 0.95,
      scaleX: (w * f.halo) / 64,
      scaleY: (h * f.halo) / 64,
      duration: f.anticipationMs,
      ease: "Quad.In",
      onComplete: () => {
        this.scene.tweens.add({
          targets: glow,
          alpha: 0,
          duration: 420,
          onComplete: () => glow.destroy(),
        });
      },
    });
    const ghost = tierFrame(this.scene, w, h, rarity, { u: this.u }).setPosition(x, y).setAlpha(0);
    this.layer.add(ghost);
    this.scene.tweens.chain({
      targets: ghost,
      tweens: [
        { alpha: this.calm ? 0.6 : 1, duration: f.anticipationMs * 0.5, ease: "Quad.Out" },
        { alpha: this.calm ? 0.6 : 0.35, duration: f.anticipationMs * 0.25, yoyo: !this.calm },
        { alpha: 0, duration: 200 },
      ],
      onComplete: () => ghost.destroy(),
    });
    if (this.calm) {
      return;
    }
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = Math.max(w, h) * 0.75;
      const life = f.anticipationMs / 1000;
      this.over.spawn({
        x: x + Math.cos(a) * r,
        y: y + Math.sin(a) * r,
        vx: (-Math.cos(a) * r * 0.9) / life,
        vy: (-Math.sin(a) * r * 0.9) / life,
        drag: 0,
        life,
        size: 7 * this.u,
        endSize: 2 * this.u,
        color: i % 2 ? LEGENDARY_CORE : c.base,
        ...anim("fx.tier.sparkle"),
        additive: true,
        fadeIn: 0.1,
      });
    }
  }

  /** The card has turned and landed: its tier's burst, flash, rays, pop and sound, and the loops that stay. */
  land(card: FanfareCard): void {
    const f = fanfare(card.rarity, this.calm);
    const cue = REVEAL_CUE[card.rarity];
    if (cue) {
      services.audio.play(cue);
    }
    this.burst(card, f, card.root.x, card.root.y);
    this.flash(card, f);
    this.pop(card, f);
    if (f.duck < 1) {
      services.audio.dipMusic(f.duck, 1.4, 0.6);
    }
    if (f.shake > 0 && shakeScale() > 0) {
      this.scene.cameras.main.shake(260, f.shake * shakeScale());
    }
    if (f.dim > this.deepTarget) {
      this.deepTarget = f.dim;
      this.scene.tweens.add({ targets: this.deep, alpha: f.dim, duration: 320, ease: "Quad.Out" });
    }
    const live: Live = { card, f, motes: [], rays: [], sheens: [], cores: [], sparkleT: 0, t: 0 };
    const u = this.u;
    const c = TIER[card.rarity];
    const legendary = card.rarity === "legendary";
    for (let i = 0; i < f.sheen; i++) {
      const img = this.scene.add.image(0, 0, tex("fx.tier.sheen"));
      img
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(legendary && i % 2 === 0 ? LEGENDARY_CORE : c.light);
      img.setDisplaySize((legendary ? FOIL_STREAK : STREAK) * u, BAND * u).setVisible(false);
      card.root.addAt(img, card.sheenIndex);
      live.sheens.push(img);
      const core = this.scene.add.image(0, 0, tex("fx.tier.sheen")).setOrigin(0.25, 0.5);
      core.setBlendMode(Phaser.BlendModes.ADD).setTint(COLORS.white);
      core
        .setDisplaySize((legendary ? FOIL_STREAK : STREAK) * u * 0.5, BAND * u * 0.5)
        .setVisible(false);
      card.root.addAt(core, card.sheenIndex + 1);
      live.cores.push(core);
    }
    for (let i = 0; i < f.motes; i++) {
      const img = this.scene.add.image(0, 0, tex("fx.tier.mote"));
      img.setBlendMode(Phaser.BlendModes.ADD).setTint(i % 2 ? COLORS.white : c.light);
      img.setDisplaySize(MOTE * u, MOTE * u);
      img.setAlpha(0);
      this.scene.tweens.add({ targets: img, alpha: 1, duration: 260 });
      card.root.addAt(img, card.sheenIndex);
      live.motes.push(img);
    }
    for (let i = 0; i < f.rays; i++) {
      const img = this.scene.add.image(card.root.x, card.root.y, tex("fx.tier.ray"));
      img.setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD);
      img.setTint(legendary && i % 2 ? LEGENDARY_CORE : c.base);
      const len = Math.max(card.w, card.h) * f.rayLen * (i % 2 ? 0.75 : 1);
      img.setDisplaySize((legendary ? 14 : 10) * u, len);
      img.setRotation((i / f.rays) * Math.PI * 2);
      img.setAlpha(0);
      this.layer.add(img);
      this.scene.tweens.chain({
        targets: img,
        tweens: [
          { alpha: 1, duration: 120, ease: "Quad.Out" },
          { alpha: f.rayRest, duration: 1100, ease: "Sine.Out" },
        ],
      });
      live.rays.push(img);
    }
    this.live.push(live);
  }

  /** The picked card repeats its tier's burst and flash where it is as it leaves; every loop stops. */
  pick(card: FanfareCard): void {
    const f = fanfare(card.rarity, this.calm);
    const live = this.live.find((l) => l.card.root === card.root);
    if (!live || live.t >= BURST_REUSE_S) {
      this.burst(card, f, card.root.x, card.root.y);
    }
    this.flash(card, f);
    if (f.shake > 0 && shakeScale() > 0) {
      this.scene.cameras.main.shake(180, f.shake * 0.7 * shakeScale());
    }
    for (const l of this.live.slice()) {
      this.end(l);
    }
    this.scene.tweens.add({ targets: this.deep, alpha: 0, duration: 300 });
    this.deepTarget = 0;
  }

  /**
   * The pick ring: rings in the tier colour close inward through the swimmer at (`x`, `y`) while the draft still
   * holds play, all done within `ms`, so none of it runs once input is back.
   */
  ringIn(x: number, y: number, rarity: Rarity, ms: number): void {
    const u = this.u;
    const c = TIER[rarity];
    const n = this.calm ? 1 : Math.min(3, 1 + Math.max(0, TIER_MARK[rarity].rank - 1));
    const stagger = 70;
    for (let i = 0; i < n; i++) {
      const g = this.scene.add.graphics();
      if (!this.calm) {
        g.setBlendMode(Phaser.BlendModes.ADD);
      }
      this.layer.add(g);
      const ring = { r: (70 + i * 16) * u, a: 0 };
      const width = Math.max(1, Math.round((this.calm ? 2 : 3 + TIER_MARK[rarity].rank) * u));
      const color = rarity === "legendary" && i === 1 ? LEGENDARY_CORE : c.base;
      const draw = (): void => {
        g.clear();
        g.lineStyle(width, color, ring.a);
        g.strokeCircle(x, y, Math.max(1, ring.r));
      };
      this.scene.tweens.add({
        targets: ring,
        r: 2 * u,
        a: { from: 0.95, to: 0.2 },
        delay: i * stagger,
        duration: Math.max(120, ms - (n - 1) * stagger),
        ease: "Quad.In",
        onUpdate: draw,
        onComplete: () => g.destroy(),
      });
    }
  }

  /** A card left without being picked (reroll, banish): its loops stop. */
  drop(root: Phaser.GameObjects.Container): void {
    for (const l of this.live.slice()) {
      if (l.card.root === root) {
        this.end(l);
      }
    }
    this.deepTarget = Math.max(0, ...this.live.map((l) => l.f.dim));
    this.scene.tweens.add({ targets: this.deep, alpha: this.deepTarget, duration: 300 });
  }

  private end(l: Live): void {
    this.live.splice(this.live.indexOf(l), 1);
    for (const img of [...l.motes, ...l.rays]) {
      this.scene.tweens.killTweensOf(img);
      this.scene.tweens.add({
        targets: img,
        alpha: 0,
        duration: 200,
        onComplete: () => img.destroy(),
      });
    }
    for (const s of [...l.sheens, ...l.cores]) {
      s.destroy();
    }
  }

  private pop(card: FanfareCard, f: Fanfare): void {
    if (Math.min(f.pop, card.popCap) > 1) {
      this.scene.tweens.chain({
        targets: card.pop,
        tweens: [
          { v: Math.min(f.pop, card.popCap), duration: 90, ease: "Quad.Out" },
          { v: Math.min(f.pop, card.popCap), duration: f.popHoldMs },
          { v: 1, duration: 300, ease: "Back.Out" },
        ],
      });
    }
  }

  /** The bright core flash behind a landing card: hot gold-white for Legendary, the tier's light step otherwise. */
  private flash(card: FanfareCard, f: Fanfare): void {
    if (f.flash <= 0) {
      return;
    }
    const core = card.rarity === "legendary" ? LEGENDARY_CORE : TIER[card.rarity].light;
    const img = this.scene.add.image(card.root.x, card.root.y, "fx.glow").setTint(core);
    img.setBlendMode(Phaser.BlendModes.ADD).setAlpha(f.flash);
    img.setDisplaySize(card.w * 1.1, card.h * 1.6);
    this.layer.add(img);
    this.scene.tweens.add({
      targets: img,
      alpha: 0,
      scaleX: (card.w * f.halo * 1.3) / 64,
      scaleY: (card.h * f.halo * 1.8) / 64,
      duration: 420,
      ease: "Quad.Out",
      onComplete: () => img.destroy(),
    });
  }

  /** Punch: every other card on the row flinches as an Epic or Legendary lands. */
  punch(card: FanfareCard, others: ReadonlyArray<{ v: number }>): void {
    const f = fanfare(card.rarity, this.calm);
    if (f.punch <= 0) {
      return;
    }
    for (const pop of others) {
      if (pop === card.pop) {
        continue;
      }
      this.scene.tweens.chain({
        targets: pop,
        tweens: [
          { v: 1 - f.punch, duration: 70, ease: "Quad.Out" },
          { v: 1, duration: 220, ease: "Sine.Out" },
        ],
      });
    }
  }

  private burst(card: FanfareCard, f: Fanfare, x: number, y: number): void {
    const u = this.u;
    const c = TIER[card.rarity];
    const additive = !this.calm;
    const grown = Math.max(card.root.scaleX, Math.min(f.pop, card.popCap));
    const others = this.boxes.filter((_, i) => this.roots[i] !== card.root);
    const out = (k: number, spread: number) => {
      const e = frameSpawn(card.w * grown, card.h * grown, k);
      const a = Math.atan2(e.ny, e.nx) + (Math.random() - 0.5) * 2 * spread;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const sx = x + e.x;
      const sy = y + e.y;
      const via = (sp: number, drag: number): Particles =>
        e.ny === 0 && !crossesCard(sx, sy, sx + (dx * sp) / drag, sy + (dy * sp) / drag, others)
          ? this.over
          : this.under;
      return { x: sx, y: sy, dx, dy, via };
    };
    for (let i = 0; i < f.puff; i++) {
      const e = out(Math.random(), 0.5);
      const sp = (10 + Math.random() * 14) * u;
      e.via(sp, 1.5).spawn({
        x: e.x,
        y: e.y,
        vx: e.dx * sp,
        vy: e.dy * sp - 8 * u,
        drag: 1.5,
        life: 0.7,
        size: (4 + Math.random() * 3) * u,
        endSize: 7 * u,
        color: c.light,
        alpha: 0.75,
        tex: tex("fx.tier.bubble"),
      });
    }
    for (let i = 0; i < f.ring; i++) {
      const e = out(i / f.ring, 0.15);
      const sp = (this.calm ? 24 : 60) * u;
      e.via(sp, 4).spawn({
        x: e.x,
        y: e.y,
        vx: e.dx * sp,
        vy: e.dy * sp,
        drag: 4,
        life: 0.6,
        size: 5 * u,
        endSize: 8 * u,
        color: c.light,
        alpha: 0.85,
        tex: tex("fx.tier.bubble"),
      });
    }
    const legendary = card.rarity === "legendary";
    for (let i = 0; i < f.burst; i++) {
      const e = out(Math.random(), 0.6);
      const sp = (50 + Math.random() * (legendary ? 170 : 110)) * u * (this.calm ? 0.4 : 1);
      this.glinted(
        {
          x: e.x,
          y: e.y,
          vx: e.dx * sp,
          vy: e.dy * sp,
          drag: 4,
          life: 0.45 + Math.random() * (legendary ? 0.55 : 0.35),
          size: (3 + Math.random() * (legendary ? 6 : 4)) * u,
          endSize: 0,
          color: legendary && i % 3 === 0 ? LEGENDARY_CORE : i % 4 === 1 ? c.light : c.base,
          ...(i % 2 ? anim("fx.tier.sparkle") : { tex: "fx.dot4" }),
          additive,
          stretch: this.calm ? 0 : 0.004,
          alpha: this.calm ? 0.6 : 1,
        },
        e.via(sp, 4),
      );
    }
    this.peak = Math.max(this.peak, this.over.count + this.under.count);
  }

  update(dt: number): void {
    this.over.update(dt);
    this.under.update(dt);
    const u = this.u;
    for (const l of this.live) {
      l.t += dt;
      const { root, w, h, rarity } = l.card;
      const s = root.scaleX;
      const inset = (BAND / 2) * u;
      for (const [i, m] of l.motes.entries()) {
        const p = framePoint(w, h, (l.t * 1000) / ORBIT_MS + i / l.motes.length, inset);
        m.setPosition(p.x, p.y);
      }
      for (const [i, r] of l.rays.entries()) {
        r.setPosition(root.x, root.y);
        r.setRotation((i / l.rays.length) * Math.PI * 2 + l.t * RAY_SPIN);
      }
      const ms = l.t * 1000;
      const running = sheenRunning(l.f, ms);
      const cycle = l.f.sheenLapMs + Math.max(0, l.f.sheenGapMs);
      const phase = l.f.sheenGapMs > 0 ? (ms % cycle) / l.f.sheenLapMs : ms / l.f.sheenLapMs;
      for (const [i, sh] of l.sheens.entries()) {
        sh.setVisible(running);
        l.cores[i]?.setVisible(running);
        if (!running) {
          continue;
        }
        const k = phase + i / l.sheens.length;
        const p = framePoint(w, h, k, inset);
        const q = framePoint(w, h, k + 0.002, inset);
        const rot = Math.atan2(q.y - p.y, q.x - p.x);
        const edge = Math.min(1, l.f.sheenGapMs > 0 ? Math.min(phase, 1 - phase) * 6 : 1);
        sh.setPosition(p.x, p.y).setRotation(rot).setAlpha(edge);
        l.cores[i]?.setVisible(true).setPosition(p.x, p.y).setRotation(rot).setAlpha(edge);
      }
      if (l.f.sparkle > 0) {
        l.sparkleT -= dt;
        while (l.sparkleT <= 0) {
          l.sparkleT += SPARKLE_LIFE / l.f.sparkle;
          this.sparkle(root.x, root.y, (w / 2) * s, (h / 2) * s, rarity, Math.random() < 0.5);
        }
      }
    }
    this.peak = Math.max(this.peak, this.over.count + this.under.count);
  }

  /** One falling sparkle: down a side of the frame band over the card, or beside and behind it. */
  private sparkle(
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    rarity: Rarity,
    band: boolean,
  ): void {
    const u = this.u;
    const side = Math.random() < 0.5 ? -1 : 1;
    const color = Math.random() < 0.5 ? LEGENDARY_CORE : TIER[rarity].base;
    const fall = {
      vx: (Math.random() - 0.5) * 6 * u,
      vy: (22 + Math.random() * 18) * u,
      drag: 0,
      life: SPARKLE_LIFE,
      endSize: 1.5 * u,
      color,
      ...anim("fx.tier.sparkle"),
      additive: true,
      spin: (Math.random() - 0.5) * 4,
      fadeIn: 0.15,
    };
    if (band) {
      this.glinted(
        {
          ...fall,
          x: cx + side * (hw - (Math.random() * (BAND - 1) + 0.5) * u),
          y: cy - hh + Math.random() * hh * 0.6,
          size: (6 + Math.random() * 3) * u,
        },
        this.over,
      );
      return;
    }
    this.glinted(
      {
        ...fall,
        x: cx + (Math.random() * 2 - 1) * (hw + 14 * u),
        y: cy - hh - (2 + Math.random() * 10) * u,
        size: (6 + Math.random() * 4) * u,
      },
      this.under,
    );
  }

  /** A tinted particle with a hot near-white core on top of it, so it glints instead of reading as flat colour. */
  private glinted(spec: ParticleSpec, to: Particles): void {
    to.spawn(spec);
    if (this.calm || !spec.additive) {
      return;
    }
    to.spawn({
      ...spec,
      size: spec.size * GLINT,
      endSize: (spec.endSize ?? 0) * GLINT,
      color: COLORS.white,
      alpha: 0.9,
    });
  }
}
