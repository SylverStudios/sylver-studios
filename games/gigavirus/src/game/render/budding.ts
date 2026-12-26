import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { strainTierKey } from "../../sim/meta/strains.ts";
import { MUTATION_TUNING as MT } from "../../sim/mutationTuning.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";

const KEY = { pinch: "fx.bud.pinch" } as const;
/** The pinch sits above the parent's body (10_000) and behind the daughter. */
const PINCH_DEPTH = 10_000.4;
const BUD_DEPTH = 10_000.5;
/** The pinch snaps at 125 ms and is gone at 250 ms. */
const PINCH_S = 0.25;
/** The daughter swells a little with each catch, so what she carries reads without sound. */
const CARGO_SWELL = 0.14;
const BUD = 0xff_4f_d8;
const BUD_CORE = 0xff_c2_f0;

/** Budding's release and paid-return cues on the reward bus; a catch makes no sound of its own. */
export function buddingSound(e: SimEvent): void {
  const audio = services.audio;
  if (e.type === "budSpawn") {
    if (audio.has("sfx.bud.release")) {
      audio.play("sfx.bud.release");
    } else {
      audio.play("sfx.mote", { rate: 1.3, volume: 0.6 });
    }
  } else if (e.type === "budReturn" && e.catches > 0) {
    if (audio.has("sfx.bud.return")) {
      audio.play("sfx.bud.return");
    } else {
      audio.play("sfx.pup.eat", { volume: 0.8 });
    }
  }
}

interface Pinch {
  sprite: Phaser.GameObjects.Sprite | null;
  x: number;
  y: number;
  angle: number;
  span: number;
  life: number;
}

/**
 * Budding on the field: the daughter is your own strain's tier-1 body at 0.4 of your radius, swelling with each
 * catch, and the delivered magenta pinch (`fx.bud.pinch`) where the DASH took off. Each catch is the cell's own
 * sprite drawn into her (PlayScene hands it to the creature renderer).
 */
export class BuddingFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly bud: Phaser.GameObjects.Sprite;
  private readonly key: string;
  private pinch: Pinch | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
    strain: string,
  ) {
    this.key = strainTierKey(strain, 1);
    this.g = scene.add.graphics().setDepth(PINCH_DEPTH);
    layer.add(this.g);
    this.bud = scene.add
      .sprite(0, 0, services.art.get(this.key).tex, 0)
      .setDepth(BUD_DEPTH)
      .setVisible(false);
    layer.add(this.bud);
  }

  onEvent(e: SimEvent, sim: Sim): void {
    if (e.type !== "budSpawn") {
      return;
    }
    this.pinch?.sprite?.destroy();
    const p = sim.player;
    const away = Math.atan2(e.y - p.y, e.x - p.x);
    const r = p.r * MT.budding.size;
    const span = r * 2.4;
    const x = e.x - Math.cos(away) * r;
    const y = e.y - Math.sin(away) * r;
    let sprite: Phaser.GameObjects.Sprite | null = null;
    const art = services.art;
    if (art.has(KEY.pinch)) {
      const info = art.get(KEY.pinch);
      sprite = this.scene.add
        .sprite(x, y, info.tex, 0)
        .setDepth(PINCH_DEPTH)
        .setRotation(away)
        .setScale(span / info.fw);
      this.layer.add(sprite);
    }
    this.pinch = { sprite, x, y, angle: away, span, life: PINCH_S };
  }

  update(sim: Sim, dt: number, visible: boolean): void {
    this.g.clear();
    this.stepPinch(dt, visible);
    const m = sim.mut;
    const p = sim.player;
    if (!visible || !sim.budOut()) {
      this.bud.setVisible(false);
      return;
    }
    const r = p.r * MT.budding.size * (1 + CARGO_SWELL * m.budCatches);
    const info = services.art.get(this.key);
    const heading = m.budHome
      ? Math.atan2(p.y - m.budY, p.x - m.budX)
      : this.bud.rotation + dt * 1.5;
    this.bud
      .setVisible(true)
      .setPosition(m.budX, m.budY)
      .setRotation(heading)
      .setFrame(Math.floor(sim.time * (info.fps || 1)) % Math.max(1, info.frames))
      .setScale(r / info.bodyRadius);
  }

  private stepPinch(dt: number, visible: boolean): void {
    const k = this.pinch;
    if (!k) {
      return;
    }
    k.life -= dt;
    if (k.life <= 0) {
      k.sprite?.destroy();
      this.pinch = null;
      return;
    }
    const run = 1 - k.life / PINCH_S;
    if (k.sprite) {
      const info = services.art.get(KEY.pinch);
      k.sprite
        .setVisible(visible)
        .setFrame(Math.min(info.frames - 1, Math.floor(run * info.frames)));
      return;
    }
    if (!visible) {
      return;
    }
    const half = (k.span / 2) * (run < 0.5 ? 1 : 1 - (run - 0.5) * 2);
    const cx = Math.cos(k.angle);
    const cy = Math.sin(k.angle);
    this.g.lineStyle(Math.max(1, k.span * 0.12), BUD, 1 - run);
    this.g.lineBetween(k.x - cx * half, k.y - cy * half, k.x + cx * half, k.y + cy * half);
    this.g.fillStyle(BUD_CORE, 1 - run);
    this.g.fillCircle(k.x, k.y, k.span * 0.08);
  }
}
