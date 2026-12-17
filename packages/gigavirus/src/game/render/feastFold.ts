import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import type { ViewRect } from "../../sim/types.ts";
import { services } from "../services.ts";
import type { PlayHandle } from "../audio/audio.ts";
import type { CreatureRenderer } from "./creatures.ts";
import { FOLD, foldFrame, foldInsetCss, foldSeat, foldTexelCss } from "./foldSeat.ts";
import type { AlphaMask, BodyPose } from "./foldSeat.ts";

type Meal = Extract<SimEvent, { type: "bossEat" }>;

const ART = "fx.apex.feed";
const SOUND = "sfx.apex.feed";
const TINT: ReadonlyMap<string, number> = new Map([
  ["colony", 0xf6_ff_b0],
  ["macrophage", 0xff_d0_a4],
  ["warden", 0xe2_de_ff],
]);
const AVOID: ReadonlyMap<string, number> = new Map([
  ["macrophage", 1],
  ["warden", 1],
]);

interface Active {
  eaterId: number;
  sprite: Phaser.GameObjects.Sprite;
  age: number;
  local: number;
  dist: number;
}

export function readMask(f: Phaser.Textures.Frame): AlphaMask | null {
  const w = f.cutWidth;
  const h = f.cutHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const img = f.source.image;
  if (!ctx || !img || w <= 0 || h <= 0) {
    return null;
  }
  ctx.drawImage(img, f.cutX, f.cutY, w, h, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) {
    a[i] = rgba[i * 4 + 3];
  }
  return { w, h, a };
}

/** The boss's meal beat: one fold on her skin toward the meal and one intake voice. */
export class FeastFold {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly creatures: CreatureRenderer;
  private readonly masks = new Map<string, AlphaMask | null>();
  private readonly lastBeat = new Map<number, number>();
  private readonly pending: Array<Meal> = [];
  private readonly active: Array<Active> = [];
  private voice: PlayHandle | null = null;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, creatures: CreatureRenderer) {
    this.scene = scene;
    this.layer = layer;
    this.creatures = creatures;
  }

  meal(e: Meal): void {
    this.pending.push(e);
  }

  /** Turn this step's meals into at most one beat per boss: the largest visible meal sets where. */
  beat(sim: Sim, view: ViewRect, zoom: number): void {
    if (this.pending.length === 0) {
      return;
    }
    const byEater = new Map<number, Meal>();
    const seen = (m: Meal) =>
      m.x >= view.x && m.x <= view.x + view.w && m.y >= view.y && m.y <= view.y + view.h;
    for (const m of this.pending) {
      const best = byEater.get(m.eaterId);
      const better =
        !best || (seen(m) && !seen(best)) || (seen(m) === seen(best) && m.preyMass > best.preyMass);
      if (better) {
        byEater.set(m.eaterId, m);
      }
    }
    this.pending.length = 0;
    for (const m of byEater.values()) {
      const last = this.lastBeat.get(m.eaterId);
      if (last !== undefined && sim.time - last < FOLD.life) {
        continue;
      }
      this.lastBeat.set(m.eaterId, sim.time);
      this.voice = services.audio.play(SOUND, { jitter: 0 });
      this.place(sim, m, zoom);
    }
  }

  private place(sim: Sim, m: Meal, zoom: number): void {
    const c = sim.creatureById(m.eaterId);
    const v = this.creatures.get(m.eaterId);
    if (!c || !c.alive || !v || !v.body.visible || c.telegraph > 0 || !services.art.has(ART)) {
      return;
    }
    const mask = this.maskOf(v.body.frame);
    if (!mask) {
      return;
    }
    const dpr = services.layout.dpr;
    const toWorld = dpr / Math.max(zoom, 1e-6);
    const texelCss = foldTexelCss(c.r / toWorld);
    const texel = texelCss * toWorld;
    const inset = foldInsetCss(texelCss) * toWorld;
    const pose: BodyPose = {
      x: v.body.x,
      y: v.body.y,
      rotation: v.body.rotation,
      scaleX: v.body.scaleX,
      scaleY: v.body.scaleY,
      originX: v.body.displayOriginX,
      originY: v.body.displayOriginY,
    };
    const bearing = Math.atan2(m.y - c.y, m.x - c.x);
    const seat = foldSeat(mask, pose, c.r, bearing, AVOID.get(c.species.id) ?? 0, texel, inset);
    if (!seat) {
      return;
    }
    const art = services.art.get(ART);
    const sprite = this.scene.add
      .sprite(0, 0, art.tex, 0)
      .setOrigin(art.originX, art.originY)
      .setScale(texel)
      .setTint(TINT.get(c.species.id) ?? 0xff_ff_ff)
      .setDepth(v.body.depth + 0.5);
    this.layer.add(sprite);
    const fold: Active = {
      eaterId: m.eaterId,
      sprite,
      age: 0,
      local: seat.angle - pose.rotation,
      dist: seat.dist / c.r,
    };
    this.active.push(fold);
    this.follow(sim, fold);
  }

  private maskOf(f: Phaser.Textures.Frame): AlphaMask | null {
    const key = `${f.texture.key}#${f.name}`;
    let m = this.masks.get(key);
    if (m === undefined) {
      m = readMask(f);
      this.masks.set(key, m);
    }
    return m;
  }

  private follow(sim: Sim, f: Active): boolean {
    const c = sim.creatureById(f.eaterId);
    const v = this.creatures.get(f.eaterId);
    const frame = foldFrame(f.age);
    if (!c || !c.alive || !v || frame < 0) {
      return false;
    }
    const a = v.body.rotation + f.local;
    const d = f.dist * c.r;
    f.sprite
      .setFrame(frame)
      .setRotation(a)
      .setPosition(v.body.x + Math.cos(a) * d, v.body.y + Math.sin(a) * d)
      .setDepth(v.body.depth + 0.5);
    return true;
  }

  update(sim: Sim, dt: number): void {
    let w = 0;
    for (const f of this.active) {
      f.age += dt;
      if (this.follow(sim, f)) {
        this.active[w++] = f;
      } else {
        f.sprite.destroy();
      }
    }
    this.active.length = w;
  }

  /** Pause, flip, teardown or restart: drop the marks and the voice now, never replay them. */
  clear(): void {
    for (const f of this.active) {
      f.sprite.destroy();
    }
    this.active.length = 0;
    this.pending.length = 0;
    this.voice?.stop();
    this.voice = null;
  }
}
