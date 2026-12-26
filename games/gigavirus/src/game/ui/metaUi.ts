import Phaser from "phaser";
import { STAGES } from "../../sim/stages.ts";
import { DishBackground } from "../render/background.ts";
import { services } from "../services.ts";
import { transitionTo } from "../scenes/TransitionScene.ts";
import { COLORS, PixelButton, pixelText, titleRoom } from "./widgets.ts";

interface Glyph {
  rows: ReadonlyArray<string>;
  palette: Readonly<Record<string, string>>;
}

const GLYPHS = {
  "fx.dna": {
    rows: [
      "a.....b",
      "wa...bw",
      ".wa.bw.",
      "..wcw..",
      ".wb.aw.",
      "wb...aw",
      "b.....a",
      "wb...aw",
      ".wb.aw.",
      "..wcw..",
      ".wa.bw.",
      "wa...bw",
    ],
    palette: { a: "#ffd36b", b: "#ff9ef2", c: "#ffffff", w: "#7f5a3a" },
  },
  "fx.lock": {
    rows: [
      "..ooo..",
      ".o...o.",
      ".o...o.",
      "ooooooo",
      "oxxxxxo",
      "oxx.xxo",
      "oxx.xxo",
      "oxxxxxo",
      "ooooooo",
    ],
    palette: { o: "#20383a", x: "#9fb8b4" },
  },
  "fx.check": {
    rows: ["......oo", ".....oxo", "oo..oxo.", "oxooxo..", ".oxxo...", "..oo...."],
    palette: { o: "#06301f", x: "#3df5c8" },
  },
  "fx.skull": {
    rows: [".ooooo.", "oxxxxxo", "ox.x.xo", "oxxxxxo", ".oxoxo.", ".ooooo."],
    palette: { o: "#3a0b12", x: "#ff8a70" },
  },
} satisfies Record<string, Glyph>;

export function ensureMetaTextures(scene: Phaser.Scene): void {
  for (const [key, glyph] of Object.entries<Glyph>(GLYPHS)) {
    if (scene.textures.exists(key)) {
      continue;
    }
    const h = glyph.rows.length;
    const w = Math.max(...glyph.rows.map((r) => r.length));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      continue;
    }
    glyph.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = glyph.palette[row.charAt(x)];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    scene.textures.addCanvas(key, canvas);
  }
}

export function sfx(
  key: string,
  fallback: string,
  options: { volume?: number; rate?: number } = {},
): void {
  services.audio.play(services.audio.has(key) ? key : fallback, options);
}

export function pips(
  scene: Phaser.Scene,
  x: number,
  y: number,
  level: number,
  max: number,
  size = 4,
  color: number = COLORS.gold,
): Array<Phaser.GameObjects.Rectangle> {
  const u = services.layout.ui;
  const gap = 2;
  const total = max * size + (max - 1) * gap;
  const out: Array<Phaser.GameObjects.Rectangle> = [];
  for (let i = 0; i < max; i++) {
    const px = Math.round(x + (-total / 2 + i * (size + gap) + size / 2) * u);
    const on = i < level;
    const r = scene.add.rectangle(px, Math.round(y), size * u, size * u, on ? color : 0x16_3a_38);
    r.setStrokeStyle(Math.max(1, Math.round(u / 2)), on ? 0xff_ff_ff : 0x2c_5a_56, on ? 0.6 : 1);
    out.push(r);
  }
  return out;
}

export function formatDna(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export class DnaCounter {
  readonly root: Phaser.GameObjects.Container;
  readonly text: Phaser.GameObjects.BitmapText;
  readonly icon: Phaser.GameObjects.Image;
  private readonly scene: Phaser.Scene;
  private shown: number;
  private tween: Phaser.Tweens.Tween | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, value: number, size = 1) {
    this.scene = scene;
    const u = services.layout.ui;
    this.shown = value;
    this.icon = scene.add.image(0, 0, "fx.dna").setScale(u * size);
    this.text = pixelText(scene, 0, 0, formatDna(value), {
      size,
      bold: true,
      outline: true,
      color: COLORS.gold,
      originX: 1,
    });
    this.root = scene.add.container(Math.round(x), Math.round(y), [this.icon, this.text]);
    this.layout();
  }

  private layout(): void {
    const u = services.layout.ui;
    this.text.setPosition(0, 0);
    this.icon.setPosition(Math.round(-this.text.width - this.icon.displayWidth / 2 - 3 * u), 0);
  }

  get width(): number {
    return this.text.width + this.icon.displayWidth + 3 * services.layout.ui;
  }

  setLabel(label: string): void {
    this.text.setText(label);
    this.layout();
  }

  set(value: number, duration = 0, onTick?: () => void): void {
    this.tween?.stop();
    if (duration <= 0) {
      this.shown = value;
      this.text.setText(formatDna(value));
      this.layout();
      return;
    }
    const state = { v: this.shown };
    let last = Math.round(this.shown);
    this.tween = this.scene.tweens.add({
      targets: state,
      v: value,
      duration,
      ease: "Cubic.Out",
      onUpdate: () => {
        this.shown = state.v;
        const r = Math.round(state.v);
        if (r !== last) {
          last = r;
          this.text.setText(formatDna(r));
          this.layout();
          onTick?.();
        }
      },
    });
  }

  pulse(color: number = COLORS.gold): void {
    this.text.setTint(color);
    this.scene.tweens.add({
      targets: this.root,
      scale: { from: 1.25, to: 1 },
      duration: 260,
      ease: "Back.Out",
      onComplete: () => this.text.setTint(COLORS.gold),
    });
  }

  deny(): void {
    this.text.setTint(COLORS.danger);
    const x = this.root.x;
    this.scene.tweens.add({
      targets: this.root,
      x: x + 3 * services.layout.ui,
      duration: 45,
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        this.root.x = x;
        this.text.setTint(COLORS.gold);
      },
    });
  }
}

export class MenuBackdrop {
  private readonly bg: DishBackground;
  private t = Math.random() * 100;

  constructor(scene: Phaser.Scene, dim = 0.55, tint: number = 0x01_06_07) {
    const stage = STAGES[0];
    this.bg = new DishBackground(scene, stage);
    this.bg.state.zoom = 2.1;
    const L = services.layout;
    scene.add.image(0, 0, "fx.vignette").setOrigin(0, 0).setDisplaySize(L.w, L.h);
    scene.add.rectangle(0, 0, L.w, L.h, tint, dim).setOrigin(0, 0);
  }

  update(dt: number): void {
    this.t += dt;
    const s = this.bg.state;
    s.camX = Math.sin(this.t * 0.04) * 520 + 300;
    s.camY = Math.cos(this.t * 0.03) * 460;
  }
}

export interface Header {
  back: PixelButton;
  title: Phaser.GameObjects.BitmapText;
  dna: DnaCounter | null;
  bottom: number;
}

export function menuHeader(
  scene: Phaser.Scene,
  title: string,
  color: number,
  onBack: () => void,
  dna: number | null,
): Header {
  const L = services.layout;
  const u = L.ui;
  const top = L.safe.top + 6 * u;
  const rowY = top + 8 * u;
  const probe = pixelText(scene, 0, 0, "< BACK", { bold: true, outline: true });
  const backW = Math.max(40, Math.ceil(probe.width / u) + 8);
  probe.destroy();
  const backX = L.safe.left + (6 + backW / 2) * u;
  const back = new PixelButton(scene, backX, rowY, "< BACK", onBack, {
    width: backW,
    height: 16,
    color: 0xb8_ff_f0,
  });
  const t = pixelText(scene, L.w / 2, rowY, title, {
    size: 2,
    bold: true,
    outline: true,
    color,
    fit: titleRoom(),
  });
  const counter =
    dna === null ? null : new DnaCounter(scene, L.w - L.safe.right - 8 * u, rowY, dna, 1);
  const leftEdge = back.x + (backW / 2 + 8) * u;
  const rightEdge = counter ? counter.root.x - counter.width - 8 * u : L.w - L.safe.right - 8 * u;
  let bottom = rowY + 12 * u;
  if (t.width > rightEdge - leftEdge) {
    t.setY(rowY + 20 * u);
    bottom = rowY + 30 * u;
  } else if (t.x - t.width / 2 < leftEdge || t.x + t.width / 2 > rightEdge) {
    t.setX(Math.round((leftEdge + rightEdge) / 2));
  }
  for (const [i, o] of [back, t, counter?.root].entries()) {
    if (!o) {
      continue;
    }
    const y = o.y;
    o.setAlpha(0);
    o.y = y - 8 * u;
    scene.tweens.add({
      targets: o,
      alpha: 1,
      y,
      delay: 60 + i * 60,
      duration: 320,
      ease: "Back.Out",
    });
  }
  return { back, title: t, dna: counter, bottom };
}

export interface SceneData {
  from?: string;
}

export function goScene(from: Phaser.Scene, key: string, data?: SceneData): void {
  transitionTo(from, () => {
    from.scene.start(key, data);
  });
}

export function burst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  colors: ReadonlyArray<number>,
  count = 18,
  speed = 140,
): void {
  const u = services.layout.ui;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const s = (0.5 + Math.random() * 0.7) * speed * u * 0.25;
    const dot = scene.add
      .image(x, y, "fx.dot3")
      .setTint(colors[i % colors.length] ?? 0xff_ff_ff)
      .setScale(u * (0.5 + Math.random() * 0.6))
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
      targets: dot,
      x: x + Math.cos(a) * s,
      y: y + Math.sin(a) * s,
      alpha: 0,
      scale: 0,
      duration: 420 + Math.random() * 260,
      ease: "Cubic.Out",
      onComplete: () => dot.destroy(),
    });
  }
}
