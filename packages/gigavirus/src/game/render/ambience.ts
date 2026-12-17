import Phaser from "phaser";
import { len } from "../../sim/math.ts";
import { services } from "../services.ts";
import type { SpeckPool } from "./reachSpecks.ts";

const STREAK = { time: 0.05, max: 3 } as const;

interface Speck {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  alpha: number;
  held: boolean;
}

export class ParallaxSpecks implements SpeckPool {
  private readonly specks: Array<Speck> = [];
  private lastCamX = 0;
  private lastCamY = 0;
  private lastZoom = 0;
  private readonly factor: number;
  private readonly sizeRange: [number, number];
  private time = 0;
  driftX = 0;
  driftY = 0;

  constructor(
    scene: Phaser.Scene,
    layer: Phaser.GameObjects.Layer,
    texture: string,
    count: number,
    factor: number,
    sizeRange: [number, number],
    tint: number,
    alpha: [number, number],
    additive: boolean,
  ) {
    this.factor = factor;
    this.sizeRange = sizeRange;
    const { w, h } = services.layout;
    for (let i = 0; i < count; i++) {
      const img = scene.add.image(0, 0, texture);
      img.setTint(tint);
      const a = alpha[0] + Math.random() * (alpha[1] - alpha[0]);
      img.setAlpha(a);
      if (additive) {
        img.setBlendMode(Phaser.BlendModes.ADD);
      }
      layer.add(img);
      this.specks.push({
        img,
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8,
        size: sizeRange[0] + Math.random() * (sizeRange[1] - sizeRange[0]),
        phase: Math.random() * Math.PI * 2,
        alpha: a,
        held: false,
      });
    }
  }

  update(dt: number, camX: number, camY: number, zoom: number): void {
    this.time += dt;
    const { w, h } = services.layout;
    if (this.lastZoom === 0) {
      this.lastCamX = camX;
      this.lastCamY = camY;
      this.lastZoom = zoom;
    }
    const f = this.factor;
    const dx = (camX - this.lastCamX) * zoom * f;
    const dy = (camY - this.lastCamY) * zoom * f;
    const zr = Math.pow(zoom / this.lastZoom, f);
    this.lastCamX = camX;
    this.lastCamY = camY;
    this.lastZoom = zoom;
    const dpr = services.layout.dpr;
    const margin = this.sizeRange[1] * dpr;
    for (const s of this.specks) {
      if (s.held) {
        continue;
      }
      s.x = w / 2 + (s.x - w / 2) * zr - dx + s.vx * dt * dpr + this.driftX * f * dt;
      s.y = h / 2 + (s.y - h / 2) * zr - dy + s.vy * dt * dpr + this.driftY * f * dt;
      const W = w + margin * 2;
      const H = h + margin * 2;
      s.x = ((((s.x + margin) % W) + W) % W) - margin;
      s.y = ((((s.y + margin) % H) + H) % H) - margin;
      s.img.setPosition(s.x, s.y);
      s.img.setScale(this.pixels(s, zoom) / s.img.width);
      s.img.setRotation(s.phase + this.time * 0.1);
    }
  }

  private pixels(s: Speck, zoom: number): number {
    return s.size * services.layout.dpr * Math.pow(zoom / 3, 0.35);
  }

  get length(): number {
    return this.specks.length;
  }

  at(i: number): Readonly<{ x: number; y: number; alpha: number }> {
    return this.specks[i];
  }

  hold(i: number, x: number, y: number, alpha: number, vx: number, vy: number): void {
    const s = this.specks[i];
    s.held = true;
    s.x = x;
    s.y = y;
    s.img.setPosition(x, y);
    s.img.setAlpha(alpha);
    const px = this.pixels(s, this.lastZoom || 3);
    const blur = Math.min(STREAK.max, (len(vx, vy) * STREAK.time) / px);
    s.img.setScale(((1 + blur) * px) / s.img.width, px / s.img.width);
    s.img.setRotation(blur > 0 ? Math.atan2(vy, vx) : s.phase);
  }

  free(i: number, scatter: boolean): void {
    const s = this.specks[i];
    s.held = false;
    if (scatter) {
      const { w, h } = services.layout;
      s.x = Math.random() * w;
      s.y = Math.random() * h;
      s.img.setPosition(s.x, s.y);
    }
    s.img.setAlpha(s.alpha);
  }
}
