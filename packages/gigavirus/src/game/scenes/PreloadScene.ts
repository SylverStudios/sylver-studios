import Phaser from "phaser";
import { STAGES } from "../../sim/stages.ts";
import { warmBatchShaders } from "../render/shaderWarmup.ts";
import { services } from "../services.ts";
import { telemetry } from "../telemetry/index.ts";
import { COLORS, pixelText } from "../ui/widgets.ts";
import { transitionTo } from "./TransitionScene.ts";

export function logoScale(maxFrac = 0.82): number {
  const L = services.layout;
  const w = services.art.has("ui.logo") ? services.art.get("ui.logo").fw : 252;
  return Math.max(1, Math.floor((L.w * maxFrac) / w));
}

/** The start gate waits at most this long for the save to settle with the playtest server, then opens on the save it has. */
const SAVE_SETTLE_MS = 4000;

const NOT_ACTIVATION = new Set(["Escape", "Shift", "Control", "Alt", "Meta", "CapsLock", "Fn"]);

function wait(ms: number): Promise<void> {
  return new Promise((r) => {
    window.setTimeout(r, ms);
  });
}

export function startPrompt(): string {
  const fine = window.matchMedia?.("(any-pointer: fine)").matches ?? true;
  return services.layout.touch && !fine ? "TAP TO START" : "CLICK OR PRESS ANY KEY";
}

export class PreloadScene extends Phaser.Scene {
  private progress = 0;
  private shown = 0;
  private bar!: Phaser.GameObjects.Graphics;
  private barY = 0;
  private glow!: Phaser.GameObjects.Image;
  private logo: Phaser.GameObjects.Image | Phaser.GameObjects.BitmapText | null = null;
  private logoBase = 1;
  private logoH = 0;
  private prompt: Phaser.GameObjects.BitmapText | null = null;
  private t = 0;
  private done = false;
  private leaving = false;

  constructor() {
    super("Preload");
  }

  create(): void {
    this.progress = 0;
    this.shown = 0;
    this.t = 0;
    this.done = false;
    this.leaving = false;
    this.prompt = null;
    const L = services.layout;
    const u = L.ui;
    this.cameras.main.setBackgroundColor(0x02_08_09);
    this.glow = this.add.image(0, 0, "fx.glow").setBlendMode(Phaser.BlendModes.ADD);
    this.glow.setTint(COLORS.magenta).setAlpha(0.22);
    if (this.textures.exists("ui.logo")) {
      const s = logoScale();
      this.logoBase = s;
      this.logo = this.add
        .image(0, 0, "ui.logo")
        .setScale(s * 0.2, s * 2.2)
        .setAlpha(0);
    } else {
      this.logoBase = u * 4;
      this.logo = pixelText(this, 0, 0, "GIGAVIRUS", {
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
    this.bar = this.add.graphics();
    this.place();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.place, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.place, this);
      this.input.keyboard?.removeAllListeners();
    });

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
    const sounds = Promise.race([
      Promise.all([services.audio.preload(), services.audio.preload(["music.title"])]),
      wait(4000),
    ]);
    void Promise.all([assets, minTime, sounds, telemetry.savesSettled(SAVE_SETTLE_MS)])
      .then(() => services.audio.probeAutoplay())
      .then((allowed) => {
        services.art.finalize(this);
        void services.audio.preload([STAGES[0]?.music ?? "music.stage1"]);
        this.progress = 1;
        this.done = true;
        if (allowed || services.audio.isUnlocked || Number.isFinite(services.bot)) {
          this.enter(350);
        } else {
          this.showGate();
        }
      });
  }

  private readonly place = (): void => {
    const L = services.layout;
    const u = L.ui;
    const cy = Math.round(L.h * 0.4);
    this.glow.setPosition(L.w / 2, cy).setDisplaySize(L.w * 0.9, L.w * 0.5);
    this.logo?.setPosition(Math.round(L.w / 2), cy);
    this.logoH = this.textures.exists("ui.logo")
      ? this.textures.get("ui.logo").getSourceImage().height * this.logoBase
      : 32 * u;
    this.barY = Math.min(
      L.h - L.safe.bottom - 8 * u,
      Math.max(Math.round(L.h * 0.72), Math.round(cy + this.logoH / 2 + 18 * u)),
    );
    this.prompt?.setPosition(Math.round(L.w / 2), this.barY + Math.round(1.5 * u));
  };

  private showGate(): void {
    const L = services.layout;
    this.prompt = pixelText(this, L.w / 2, this.barY, startPrompt(), {
      bold: true,
      outline: true,
      color: COLORS.aqua,
      fit: L.w - L.safe.left - L.safe.right - 16 * L.ui,
    });
    this.place();
    this.prompt.setAlpha(0);
    this.tweens.add({
      targets: this.prompt,
      alpha: 1,
      duration: 300,
      onComplete: () =>
        this.tweens.add({
          targets: this.prompt,
          alpha: 0.65,
          duration: 700,
          ease: "Sine.InOut",
          yoyo: true,
          repeat: -1,
        }),
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, () => this.pass());
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (!NOT_ACTIVATION.has(e.key)) {
        this.pass();
      }
    });
  }

  private pass(): void {
    if (this.leaving) {
      return;
    }
    this.leaving = true;
    if (this.prompt) {
      this.tweens.killTweensOf(this.prompt);
      this.prompt.setAlpha(1);
    }
    void Promise.race([services.audio.unlock(), wait(800)]).then(() => this.toTitle(120));
  }

  private enter(delay: number): void {
    if (this.leaving) {
      return;
    }
    this.leaving = true;
    this.toTitle(delay);
  }

  private toTitle(delay: number): void {
    warmBatchShaders(this.game.renderer);
    services.audio.music("music.title", 1.6);
    this.time.delayedCall(delay, () => transitionTo(this, () => this.scene.start("Title")));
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
    if (this.prompt) {
      return;
    }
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
