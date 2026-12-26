import Phaser from "phaser";

export interface ParticleSpec {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  endSize?: number;
  color: number;
  alpha?: number;
  drag?: number;
  tex?: string;
  additive?: boolean;
  rotation?: number;
  spin?: number;
  gravityX?: number;
  gravityY?: number;
  stretch?: number;
  fadeIn?: number;
  /** Sheet frames to loop through at \`fps\` (1 = a still image). */
  frames?: number;
  fps?: number;
}

interface Particle {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
  age: number;
  size: number;
  endSize: number;
  alpha: number;
  drag: number;
  spin: number;
  gx: number;
  gy: number;
  stretch: number;
  fadeIn: number;
  texW: number;
  frames: number;
  fps: number;
}

export class Particles {
  private readonly free: Array<Phaser.GameObjects.Image> = [];
  private readonly live: Array<Particle> = [];
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly scene: Phaser.Scene;
  private readonly max: number;
  depth = 5000;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, max = 900) {
    this.scene = scene;
    this.layer = layer;
    this.max = max;
  }

  get count(): number {
    return this.live.length;
  }

  spawn(spec: ParticleSpec): void {
    if (this.live.length >= this.max) {
      const oldest = this.live.shift();
      if (oldest) {
        this.release(oldest.img);
      }
    }
    const tex = spec.tex ?? "fx.dot4";
    const frame = (spec.frames ?? 1) > 1 ? 0 : undefined;
    let img = this.free.pop();
    if (!img) {
      img = this.scene.add.image(0, 0, tex, frame);
      this.layer.add(img);
    } else {
      img.setTexture(tex, frame);
      img.setVisible(true);
    }
    const texW = img.frame.width || 1;
    img.setPosition(spec.x, spec.y);
    img.setTint(spec.color);
    img.setAlpha(spec.fadeIn ? 0 : (spec.alpha ?? 1));
    img.setBlendMode(spec.additive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    img.setRotation(spec.rotation ?? 0);
    img.setDepth(this.depth);
    img.setScale(spec.size / texW);
    this.live.push({
      img,
      vx: spec.vx,
      vy: spec.vy,
      life: spec.life,
      age: 0,
      size: spec.size,
      endSize: spec.endSize ?? 0,
      alpha: spec.alpha ?? 1,
      drag: spec.drag ?? 2,
      spin: spec.spin ?? 0,
      gx: spec.gravityX ?? 0,
      gy: spec.gravityY ?? 0,
      stretch: spec.stretch ?? 0,
      fadeIn: spec.fadeIn ?? 0,
      texW,
      frames: spec.frames ?? 1,
      fps: spec.fps ?? 0,
    });
  }

  burst(
    x: number,
    y: number,
    count: number,
    colors: ReadonlyArray<number>,
    speed: number,
    size: number,
    life: number,
    options: Partial<ParticleSpec> = {},
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.75);
      this.spawn({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: life * (0.6 + Math.random() * 0.6),
        size: size * (0.6 + Math.random() * 0.7),
        color: colors[i % colors.length] ?? 0xff_ff_ff,
        ...options,
      });
    }
  }

  update(dt: number): void {
    let w = 0;
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.release(p.img);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx = p.vx * k + p.gx * dt;
      p.vy = p.vy * k + p.gy * dt;
      const img = p.img;
      img.x += p.vx * dt;
      img.y += p.vy * dt;
      const t = p.age / p.life;
      const size = p.size + (p.endSize - p.size) * t;
      const base = size / p.texW;
      if (p.stretch > 0) {
        const sp = Math.hypot(p.vx, p.vy);
        img.setRotation(Math.atan2(p.vy, p.vx));
        img.setScale(base * (1 + sp * p.stretch), base);
      } else {
        img.setScale(base);
        if (p.spin !== 0) {
          img.rotation += p.spin * dt;
        }
      }
      if (p.frames > 1 && p.fps > 0) {
        img.setFrame(Math.floor(p.age * p.fps) % p.frames);
      }
      const fade = p.fadeIn > 0 ? Math.min(1, p.age / p.fadeIn) : 1;
      img.setAlpha(p.alpha * fade * (t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4));
      this.live[w++] = p;
    }
    this.live.length = w;
  }

  private release(img: Phaser.GameObjects.Image): void {
    img.setVisible(false);
    this.free.push(img);
  }

  clear(): void {
    for (const p of this.live) {
      this.release(p.img);
    }
    this.live.length = 0;
  }
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  width: number;
  color: number;
  alpha: number;
  life: number;
  age: number;
  follow?: () => { x: number; y: number };
}

export class Rings {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly rings: Array<Ring> = [];

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, depth: number) {
    this.g = scene.add.graphics();
    this.g.setDepth(depth);
    layer.add(this.g);
  }

  add(ring: Omit<Ring, "age">): void {
    if (this.rings.length > 40) {
      this.rings.shift();
    }
    this.rings.push({ ...ring, age: 0 });
  }

  update(dt: number, pxPerUnit: number): void {
    const g = this.g;
    g.clear();
    let w = 0;
    for (const r of this.rings) {
      r.age += dt;
      if (r.age >= r.life) {
        continue;
      }
      const t = r.age / r.life;
      const e = 1 - Math.pow(1 - t, 3);
      const radius = r.r0 + (r.r1 - r.r0) * e;
      const pos = r.follow ? r.follow() : r;
      const width = Math.max(r.width * (1 - t * 0.6), 1.5 / pxPerUnit);
      g.lineStyle(width, r.color, r.alpha * (1 - t));
      g.strokeCircle(pos.x, pos.y, radius);
      this.rings[w++] = r;
    }
    this.rings.length = w;
  }
}
