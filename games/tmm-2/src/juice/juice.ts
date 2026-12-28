import type Phaser from "phaser";
import { FONT_SIZE } from "../art/art.ts";
import type { FontKey } from "../art/art.ts";
import type { Rect } from "../layout.ts";
import type { Settings } from "../settings.ts";
import { settle } from "./settle.ts";

export const DEPTH = {
  backdrop: 0,
  rays: 5,
  trump: 10,
  rain: 8,
  panel: 20,
  map: 22,
  frame: 23,
  pins: 24,
  trumpInFront: 26,
  cronies: 27,
  /** Under everything that is printed, so a burst never hides his cash, a price or the news. */
  money: 27.5,
  counter: 28,
  hud: 30,
  shop: 42,
  words: 45,
  /** A few words across the screen, behind whatever there is to read. */
  shout: 49,
  /** Whatever has the floor. Only what has to be caught crosses in front of something to read. */
  card: 50,
  crossing: 51,
  /** The dark while he is asleep. Whatever is under it is asleep too, without a line of its own. */
  night: 55,
  /** What wakes him, over the dark. */
  sleep: 56,
  flash: 60,
  banner: 70,
  ejected: 75,
  tip: 78,
  overlay: 80,
};

const MAX_MONEY = 260;
const GRAVITY = 520;

interface Chip {
  image: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  spin: number;
  phase: number;
  age: number;
  homeAt: number;
  target: Point | null;
}

export interface Point {
  x: number;
  y: number;
}

export interface BurstOptions {
  frame: number;
  count: number;
  power?: number;
  target?: Point | null;
  spread?: number;
  /** How many fly in front of Trump. The rest go behind him all the way to the till. All of them, unless given. */
  inFront?: number;
  /** Over the room and the table, and never over his face or hands. */
  behindHim?: boolean;
}

/** Everything that makes a hit feel like a hit: money physics, words, shake, flash and hit-pause. */
export class Juice {
  onLand: (() => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly chips: Array<Chip> = [];
  private readonly spare: Array<Phaser.GameObjects.Image> = [];
  private readonly spareWords: Array<Phaser.GameObjects.BitmapText> = [];
  private readonly named = new Map<string, Phaser.GameObjects.BitmapText>();
  /** Print that floating words must not cross. */
  keepClear: () => ReadonlyArray<Rect> = () => [];
  /** Words go to the right of this one. */
  keepRightOf: () => Rect | null = () => null;
  private readonly flashRect: Phaser.GameObjects.Rectangle;
  private readonly settings: Readonly<Settings>;
  private trauma = 0;
  private frozenMs = 0;
  private time = 0;

  constructor(scene: Phaser.Scene, settings: Readonly<Settings>) {
    this.scene = scene;
    this.settings = settings;
    this.flashRect = scene.add
      .rectangle(0, 0, 10, 10, 0xff_ff_ff)
      .setOrigin(0)
      .setDepth(DEPTH.flash)
      .setAlpha(0);
  }

  get frozen(): boolean {
    return this.frozenMs > 0;
  }

  shake(amount: number): void {
    if (this.settings.shake) {
      this.trauma = Math.min(1, Math.max(this.trauma, amount));
    }
  }

  /** Stops the picture dead for a beat so the hit lands. The economy keeps running. */
  hitPause(ms: number): void {
    if (this.settings.reducedMotion) {
      return;
    }
    this.frozenMs = Math.max(this.frozenMs, ms);
    this.scene.tweens.timeScale = 0;
    this.scene.anims.globalTimeScale = 0;
  }

  flash(color = 0xff_ff_ff, alpha = 0.7, ms = 220): void {
    this.scene.tweens.killTweensOf(this.flashRect);
    this.flashRect
      .setPosition(-40, -40)
      .setSize(this.scene.scale.width + 80, this.scene.scale.height + 80)
      .setFillStyle(color)
      .setAlpha(this.settings.reducedMotion ? alpha * 0.3 : alpha);
    this.scene.tweens.add({
      targets: this.flashRect,
      alpha: 0,
      duration: ms,
      ease: "Quad.easeOut",
    });
  }

  burst(x: number, y: number, options: BurstOptions): void {
    const {
      frame,
      count,
      power = 1,
      target = null,
      spread = 1,
      inFront = count,
      behindHim,
    } = options;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9 * spread;
      const speed = (130 + Math.random() * 190) * power;
      this.addChip(x, y, frame, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        homeAt: target ? 0.35 + Math.random() * 0.3 : Infinity,
        target,
        behind: i >= inFront,
        ...(behindHim && { depth: DEPTH.trumpInFront - 0.7 }),
      });
    }
  }

  /** Takes away all the money in the air. None of it lands. */
  clear(): void {
    for (const { image } of this.chips) {
      image.setVisible(false);
      this.spare.push(image);
    }
    this.chips.length = 0;
  }

  /** Sends one coin straight to where the cash is counted. */
  deliver(from: Point, target: Point, frame: number): void {
    this.addChip(from.x, from.y, frame, {
      vx: (Math.random() - 0.5) * 60,
      vy: -90 - Math.random() * 50,
      homeAt: 0.2,
      target,
    });
  }

  /** Money falling behind the panels, so it never hides a price. */
  rain(frames: Array<number>, count: number): void {
    const { width } = this.scene.scale;
    const drops = this.settings.reducedMotion ? count / 5 : count;
    for (let i = 0; i < drops; i++) {
      this.addChip(Math.random() * width, -10 - Math.random() * 160, frames[i % frames.length]!, {
        vx: (Math.random() - 0.5) * 40,
        vy: 20 + Math.random() * 80,
        homeAt: Infinity,
        target: null,
        behind: true,
      });
    }
  }

  words(
    x: number,
    y: number,
    text: string,
    options: {
      font?: FontKey;
      tint?: number;
      rise?: number;
      ms?: number;
      scale?: number;
      /** Takes the place of the last one with the same name, so that a run of them can be read. */
      as?: string;
    } = {},
  ): void {
    const { font = "title", tint = 0xff_ff_ff, rise = 46, ms = 850, scale = 1, as } = options;
    const last = as === undefined ? undefined : this.named.get(as);
    if (last) {
      this.scene.tweens.killTweensOf(last);
      this.retire(last);
    }
    const label = this.spareWords.pop() ?? this.scene.add.bitmapText(0, 0, font, "");
    this.scene.tweens.killTweensOf(label);
    label
      .setFont(font, FONT_SIZE[font])
      .setText(text)
      .setOrigin(0.5)
      .setTint(tint)
      .setDepth(DEPTH.words)
      .setAlpha(1)
      .setAngle((Math.random() - 0.5) * 14)
      .setVisible(true);
    const { width, height } = this.scene.scale;
    const size = { width: (label.width / label.scaleX) * scale, height: FONT_SIZE[font] * scale };
    const path = settle(
      { x, y, rise },
      size,
      { width, height },
      this.keepClear(),
      this.keepRightOf(),
    );
    label.setScale(0.3).setPosition(Math.round(path.x), path.y);
    if (as !== undefined) {
      this.named.set(as, label);
    }
    this.scene.tweens.add({ targets: label, scale, angle: 0, duration: 260, ease: "Back.easeOut" });
    this.scene.tweens.add({
      targets: label,
      y: path.y - path.rise,
      duration: ms,
      ease: "Cubic.easeOut",
    });
    this.scene.tweens.add({
      targets: label,
      alpha: 0,
      delay: ms * 0.6,
      duration: ms * 0.4,
      onComplete: () => this.retire(label),
    });
  }

  private retire(label: Phaser.GameObjects.BitmapText): void {
    for (const [name, each] of this.named) {
      if (each === label) {
        this.named.delete(name);
      }
    }
    label.setVisible(false);
    this.spareWords.push(label);
  }

  ring(x: number, y: number, radius: number, color = 0xff_e2_7a): void {
    const ring = this.scene.add
      .circle(x, y, radius)
      .setStrokeStyle(3, color)
      .setDepth(DEPTH.money)
      .setScale(0.15);
    this.scene.tweens.add({
      targets: ring,
      scale: 1,
      alpha: 0,
      duration: 380,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  update(deltaMs: number): void {
    if (this.frozenMs > 0) {
      this.frozenMs -= deltaMs;
      if (this.frozenMs <= 0) {
        this.scene.tweens.timeScale = 1;
        this.scene.anims.globalTimeScale = 1;
      }
    } else {
      this.moveChips(Math.min(deltaMs, 50) / 1000);
    }
    this.time += deltaMs;
    this.trauma = Math.max(0, this.trauma - deltaMs / 550);
    const kick = this.trauma ** 2;
    const camera = this.scene.cameras.main;
    camera.setScroll(
      Math.sin(this.time * 0.061) * 12 * kick,
      Math.sin(this.time * 0.083 + 2) * 12 * kick,
    );
    camera.setRotation(Math.sin(this.time * 0.047 + 1) * 0.018 * kick);
  }

  private addChip(
    x: number,
    y: number,
    frame: number,
    motion: Pick<Chip, "vx" | "vy" | "homeAt" | "target"> & { behind?: boolean; depth?: number },
  ): void {
    if (this.chips.length >= MAX_MONEY) {
      return;
    }
    const image = this.spare.pop() ?? this.scene.add.image(0, 0, "money");
    image
      .setDepth(motion.depth ?? (motion.behind ? DEPTH.rain : DEPTH.money))
      .setFrame(frame)
      .setPosition(x, y)
      .setScale(1)
      .setRotation(0)
      .setVisible(true);
    this.chips.push({
      image,
      vx: motion.vx,
      vy: motion.vy,
      homeAt: motion.homeAt,
      target: motion.target,
      spin: 7 + Math.random() * 11,
      phase: Math.random() * 6,
      age: 0,
    });
  }

  private moveChips(dt: number): void {
    const floor = this.scene.scale.height + 30;
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const chip = this.chips[i]!;
      const { image, target } = chip;
      chip.age += dt;
      let done = image.y > floor;
      if (target && chip.age > chip.homeAt) {
        const dx = target.x - image.x;
        const dy = target.y - image.y;
        const far = Math.hypot(dx, dy) || 1;
        const speed = 260 + (chip.age - chip.homeAt) * 1500;
        const steer = 1 - Math.exp(-14 * dt);
        chip.vx += ((dx / far) * speed - chip.vx) * steer;
        chip.vy += ((dy / far) * speed - chip.vy) * steer;
        if (far < Math.max(12, speed * dt)) {
          done = true;
          this.onLand?.();
        }
      } else {
        chip.vy += GRAVITY * dt;
      }
      image.x += chip.vx * dt;
      image.y += chip.vy * dt;
      image.scaleX = Math.abs(Math.cos(chip.phase + chip.age * chip.spin));
      image.rotation = chip.vx * 0.0015;
      if (done) {
        image.setVisible(false);
        this.spare.push(image);
        this.chips[i] = this.chips.at(-1)!;
        this.chips.pop();
      }
    }
  }
}
