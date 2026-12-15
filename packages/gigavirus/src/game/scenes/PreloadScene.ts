import Phaser from "phaser";
import { STAGES } from "../../sim/stages.ts";
import { services } from "../services.ts";
import { COLORS, pixelText } from "../ui/widgets.ts";
import { transitionTo } from "./TransitionScene.ts";

export const TAGLINE = "Hit things smaller than you and avoid things larger than you. Godspeed.";

export function logoScale(maxFrac = 0.82): number {
  const L = services.layout;
  const w = services.art.has("ui.logo") ? services.art.get("ui.logo").fw : 252;
  return Math.max(1, Math.floor((L.w * maxFrac) / w));
}

export class PreloadScene extends Phaser.Scene {
  private progress = 0;
  private shown = 0;
  private bar!: Phaser.GameObjects.Graphics;
  private barY = 0;
  private logo: Phaser.GameObjects.Image | Phaser.GameObjects.BitmapText | null = null;
  private logoBase = 1;
  private t = 0;
  private done = false;

  constructor() {
    super("Preload");
  }

  create(): void {
    const L = services.layout;
    const u = L.ui;
    this.cameras.main.setBackgroundColor(0x02_08_09);
    const glow = this.add.image(L.w / 2, L.h * 0.4, "fx.glow").setBlendMode(Phaser.BlendModes.ADD);
    glow
      .setTint(COLORS.magenta)
      .setAlpha(0.22)
      .setDisplaySize(L.w * 0.9, L.w * 0.5);
    if (this.textures.exists("ui.logo")) {
      const s = logoScale();
      this.logoBase = s;
      this.logo = this.add
        .image(L.w / 2, L.h * 0.4, "ui.logo")
        .setScale(s * 0.2, s * 2.2)
        .setAlpha(0);
    } else {
      this.logoBase = u * 4;
      this.logo = pixelText(this, L.w / 2, L.h * 0.4, "GIGAVIRUS", {
        size: 4,
        bold: true,
        outline: true,
        color: COLORS.magenta,
      });
      this.logo.setAlpha(0);
    }
    this.tweens.add({
      targets: this.logo,
      alpha: 1,
      scaleX: this.logoBase,
      scaleY: this.logoBase,
      duration: 650,
      ease: "Back.Out",
    });
    const logoH = this.textures.exists("ui.logo")
      ? this.textures.get("ui.logo").getSourceImage().height * this.logoBase
      : 32 * u;
    const tag = pixelText(this, L.w / 2, L.h * 0.4 + logoH / 2 + 6 * u, TAGLINE, {
      size: 1,
      outline: true,
      color: 0xbf_e9_e0,
      maxWidth: Math.min(L.w * 0.86, 240 * u),
      align: 1,
      originY: 0,
    });
    this.barY = Math.min(
      L.h - L.safe.bottom - 8 * u,
      Math.max(Math.round(L.h * 0.72), Math.round(tag.y + tag.height + 12 * u)),
    );
    tag.setAlpha(0);
    this.tweens.add({ targets: tag, alpha: 1, delay: 500, duration: 600 });
    this.bar = this.add.graphics();

    services.art.queue(this.load);
    this.load.on(Phaser.Loader.Events.PROGRESS, (v: number) => {
      this.progress = v;
    });
    const minTime = new Promise<void>((resolve) => {
      this.time.delayedCall(1500, () => resolve());
    });
    const assets = new Promise<void>((resolve) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
    const sfx = Promise.race([
      services.audio.preload(),
      new Promise<void>((r) => {
        window.setTimeout(r, 4000);
      }),
    ]);
    void Promise.all([assets, minTime, sfx]).then(() => {
      services.art.finalize(this);
      void services.audio.preload(["music.title", STAGES[0]?.music ?? "music.stage1"]);
      this.progress = 1;
      this.done = true;
      this.time.delayedCall(350, () => transitionTo(this, () => this.scene.start("Title")));
    });
  }

  update(_t: number, deltaMs: number): void {
    const dt = deltaMs / 1000;
    this.t += dt;
    this.shown += (this.progress - this.shown) * Math.min(1, dt * 8);
    const L = services.layout;
    const u = L.ui;
    if (this.logo && this.t > 0.7) {
      const k = Math.sin(this.t * 2.4) * 0.025;
      this.logo.setScale(this.logoBase * (1 + k), this.logoBase * (1 - k));
    }
    const g = this.bar;
    g.clear();
    const w = Math.min(L.w * 0.5, 120 * u);
    const h = 3 * u;
    const x = Math.round(L.w / 2 - w / 2);
    const y = this.barY;
    g.fillStyle(0x0c_2b_2a, 1);
    g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    g.fillStyle(this.done ? COLORS.aqua : COLORS.magenta, 1);
    g.fillRect(x, y, Math.round(w * this.shown), h);
  }
}
