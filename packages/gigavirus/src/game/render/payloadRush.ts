import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { MUTATION_TUNING as MT } from "../../sim/mutationTuning.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";

/** Payload vacuoles and ripple: your own orange, never red (danger) or aqua (food). */
const VACUOLE = 0xf0_8a_2a;
const VACUOLE_CORE = 0xff_c2_7a;
/** Rush spikes rest in your magenta and flare white only toward the primed target. */
const SPIKE = 0xe8_5c_ff;
const FLARE = 0xff_ff_ff;
/** The ripple's one outward pass, matching `fx.payload.ripple` (8 frames at 20 fps). */
const RIPPLE_S = 0.4;
const SWELL_S = 0.12;
const EMPTY_S = 0.4;
const FLIP_S = 0.25;
const SPIKES = 10;
/** Half-width of the flared arc toward the primed target, in radians. */
const FLARE_ARC = 0.9;

const KEY = {
  body: "body.mut.payload",
  ripple: "fx.payload.ripple",
  flip: "fx.payload.flip",
  rush: "body.mut.rush",
} as const;

interface Ripple {
  x: number;
  y: number;
  reach: number;
  life: number;
  sprite: Phaser.GameObjects.Sprite | null;
}

interface Flip {
  x: number;
  y: number;
  delay: number;
  life: number;
  sprite: Phaser.GameObjects.Sprite | null;
}

/** The ripple and the Rush prime, on their own keys once delivered, else the stand-in sounds. */
export function payloadRushSound(e: SimEvent): void {
  const audio = services.audio;
  if (e.type === "payload") {
    if (audio.has("sfx.payload.ripple")) {
      audio.play("sfx.payload.ripple");
    } else {
      audio.play("sfx.mote", { rate: 0.6, volume: 0.9 });
    }
  } else if (e.type === "rushPrime") {
    audio.play(audio.has("sfx.rush.prime") ? "sfx.rush.prime" : "sfx.lunge.ready", { volume: 0.6 });
  }
}

/**
 * Lytic Payload and Outgrowth Rush on the field: the vacuoles inside your body (`body.mut.payload`),
 * the one outward ripple and a burst on each cell it flips (`fx.payload.ripple`, `fx.payload.flip`),
 * and the rim spike ring that flares toward a primed target (`body.mut.rush`). Each piece draws its
 * delivered art when its key is in the manifest, and a code-drawn STAND-IN until then.
 */
export class PayloadRushFx {
  private readonly back: Phaser.GameObjects.Graphics;
  private readonly front: Phaser.GameObjects.Graphics;
  private readonly ripples: Array<Ripple> = [];
  private readonly flips: Array<Flip> = [];
  private swell = 0;
  private empty = 0;
  private readonly body: Phaser.GameObjects.Sprite | null = null;
  private readonly rush: Phaser.GameObjects.Sprite | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    this.back = scene.add.graphics().setDepth(9996);
    this.front = scene.add.graphics().setDepth(10_001);
    layer.add(this.back);
    layer.add(this.front);
    const art = services.art;
    if (art.has(KEY.rush)) {
      this.rush = scene.add.sprite(0, 0, art.get(KEY.rush).tex, 0).setDepth(9996).setVisible(false);
      layer.add(this.rush);
    }
    if (art.has(KEY.body)) {
      this.body = scene.add
        .sprite(0, 0, art.get(KEY.body).tex, 0)
        .setDepth(10_001)
        .setVisible(false);
      layer.add(this.body);
    }
  }

  onEvent(e: SimEvent): void {
    if (e.type !== "payload") {
      return;
    }
    this.swell = SWELL_S;
    this.empty = SWELL_S + EMPTY_S;
    const art = services.art;
    let sprite: Phaser.GameObjects.Sprite | null = null;
    if (art.has(KEY.ripple)) {
      sprite = this.scene.add.sprite(e.x, e.y, art.get(KEY.ripple).tex, 0).setDepth(9995);
      this.layer.add(sprite);
    }
    this.ripples.push({ x: e.x, y: e.y, reach: e.reach, life: RIPPLE_S, sprite });
    for (const t of e.targets) {
      const d = Math.hypot(t.x - e.x, t.y - e.y);
      this.flips.push({
        x: t.x,
        y: t.y,
        delay: RIPPLE_S * Math.min(1, d / Math.max(e.reach, 1e-6)),
        life: FLIP_S,
        sprite: null,
      });
    }
  }

  update(sim: Sim, dt: number, facing: number, visible: boolean): void {
    this.back.clear();
    this.front.clear();
    this.swell = Math.max(0, this.swell - dt);
    this.empty = Math.max(0, this.empty - dt);
    this.body?.setVisible(false);
    this.rush?.setVisible(false);
    this.stepRipples(dt, visible);
    this.stepFlips(dt, visible);
    if (!visible) {
      return;
    }
    if (sim.stats.payloadRank > 0) {
      this.drawVacuoles(sim, facing);
    }
    if (sim.stats.rush) {
      this.drawSpikes(sim, facing);
    }
  }

  private stepRipples(dt: number, visible: boolean): void {
    const art = services.art;
    for (const r of this.ripples) {
      r.life -= dt;
    }
    while (this.ripples.length > 0 && this.ripples[0].life <= 0) {
      this.ripples.shift()?.sprite?.destroy();
    }
    for (const r of this.ripples) {
      const run = 1 - r.life / RIPPLE_S;
      if (r.sprite) {
        const info = art.get(KEY.ripple);
        r.sprite
          .setVisible(visible)
          .setFrame(Math.min(info.frames - 1, Math.floor(run * info.frames)))
          .setScale((2 * r.reach) / info.fw);
        continue;
      }
      if (!visible) {
        continue;
      }
      const rad = r.reach * (0.15 + 0.85 * run);
      this.back.lineStyle(Math.max(1, r.reach * 0.02), VACUOLE, 0.8 * (1 - run));
      for (let k = 0; k < 12; k++) {
        const a0 = (k / 12) * Math.PI * 2;
        this.back.beginPath();
        this.back.arc(r.x, r.y, rad, a0, a0 + (Math.PI * 2) / 12 - 0.18);
        this.back.strokePath();
      }
    }
  }

  private stepFlips(dt: number, visible: boolean): void {
    const art = services.art;
    for (const f of this.flips) {
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.life -= dt;
      if (!f.sprite && art.has(KEY.flip)) {
        f.sprite = this.scene.add.sprite(f.x, f.y, art.get(KEY.flip).tex, 0).setDepth(9997);
        this.layer.add(f.sprite);
      }
    }
    for (let i = this.flips.length - 1; i >= 0; i--) {
      if (this.flips[i].life <= 0) {
        this.flips[i].sprite?.destroy();
        this.flips.splice(i, 1);
      }
    }
    for (const f of this.flips) {
      if (f.delay > 0) {
        continue;
      }
      const run = 1 - f.life / FLIP_S;
      if (f.sprite) {
        const info = art.get(KEY.flip);
        f.sprite
          .setVisible(visible)
          .setFrame(Math.min(info.frames - 1, Math.floor(run * info.frames)));
        continue;
      }
      if (!visible) {
        continue;
      }
      this.back.lineStyle(2, VACUOLE_CORE, 1 - run);
      this.back.strokeCircle(f.x, f.y, 4 + 10 * run);
    }
  }

  private drawVacuoles(sim: Sim, facing: number): void {
    const p = sim.player;
    const rank = Math.min(sim.stats.payloadRank, MT.payload.flips.length);
    if (this.body) {
      const info = services.art.get(KEY.body);
      const frame = this.swell > 0 ? 2 : this.empty > 0 ? 3 : rank - 1;
      this.body
        .setVisible(true)
        .setPosition(p.x, p.y)
        .setRotation(facing)
        .setFrame(frame)
        .setScale(p.r / info.bodyRadius);
      return;
    }
    const n = rank + 1;
    const grow = this.swell > 0 ? 1.5 : 1;
    const alpha = this.swell <= 0 && this.empty > 0 ? 0.25 : 0.9;
    for (let i = 0; i < n; i++) {
      const a = facing + Math.PI * 0.75 + (i / n) * Math.PI * 2;
      const x = p.x + Math.cos(a) * p.r * 0.4;
      const y = p.y + Math.sin(a) * p.r * 0.4;
      this.front.fillStyle(VACUOLE, alpha);
      this.front.fillCircle(x, y, p.r * 0.13 * grow);
      this.front.fillStyle(VACUOLE_CORE, alpha);
      this.front.fillCircle(x, y, p.r * 0.06 * grow);
    }
  }

  private drawSpikes(sim: Sim, facing: number): void {
    const p = sim.player;
    const m = sim.mut;
    const target = m.rushId !== 0 ? sim.creatureById(m.rushId) : undefined;
    const toward = target ? Math.atan2(target.y - p.y, target.x - p.x) : null;
    if (this.rush) {
      const info = services.art.get(KEY.rush);
      this.rush
        .setVisible(true)
        .setPosition(p.x, p.y)
        .setRotation(toward ?? facing)
        .setFrame(toward === null ? 0 : 1)
        .setScale(p.r / info.bodyRadius);
      return;
    }
    for (let i = 0; i < SPIKES; i++) {
      const a = facing + (i / SPIKES) * Math.PI * 2;
      const off =
        toward === null
          ? Math.PI
          : Math.abs(Math.atan2(Math.sin(a - toward), Math.cos(a - toward)));
      const lit = off <= FLARE_ARC;
      const reach = p.r * (lit ? 1.28 : 1.16);
      this.back.lineStyle(Math.max(1, p.r * 0.07), lit ? FLARE : SPIKE, lit ? 1 : 0.85);
      this.back.lineBetween(
        p.x + Math.cos(a) * p.r * 0.95,
        p.y + Math.sin(a) * p.r * 0.95,
        p.x + Math.cos(a) * reach,
        p.y + Math.sin(a) * reach,
      );
    }
  }
}
