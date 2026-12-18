import Phaser from "phaser";
import { mutationById } from "../../sim/mutations.ts";
import { formatSeed } from "../../sim/rng.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { MenuView } from "../ui/menuView.ts";
import { iconTierFrame } from "../ui/tierFrame.ts";
import {
  COLORS,
  MenuNav,
  PixelButton,
  nine,
  pixelText,
  badgeRise,
  textScale,
  touchUnits,
} from "../ui/widgets.ts";
import { LINE_HEIGHT } from "../ui/font.ts";
import { activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

export function mutationRow(scene: Phaser.Scene, cx: number, y: number, maxW: number): number {
  const sim = run.sim;
  if (!sim || sim.stacks.size === 0) {
    return 0;
  }
  const u = services.layout.ui;
  const entries = [...sim.stacks.entries()];
  const iconScale = Math.max(1, Math.round(u * 0.35));
  const cell = 32 * iconScale + 3 * u;
  const perRow = Math.max(1, Math.floor(maxW / cell));
  const rows = Math.ceil(entries.length / perRow);
  for (const [i, [id, n]] of entries.entries()) {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, entries.length - row * perRow);
    const col = i % perRow;
    const x = cx - ((inRow - 1) * cell) / 2 + col * cell;
    const yy = y + row * (cell + 2 * u);
    const art = services.art.get(`icon.mut.${id}`);
    const def = mutationById(id);
    iconTierFrame(scene, x, yy, 32 * iconScale, def.rarity, u);
    scene.add.image(x, yy, art.tex).setScale(iconScale);
    if (def.maxStacks > 1 && n > 1) {
      const t = pixelText(scene, x + 16 * iconScale, yy + 16 * iconScale, `${n}`, {
        bold: true,
        outline: true,
        originX: 1,
        originY: 1,
        color: COLORS.gold,
      });
      t.setScale(textScale(0.5));
    }
  }
  return rows * (cell + 2 * u);
}

const HOLD_MS = 600;

export class PauseScene extends Phaser.Scene {
  private closing = false;

  constructor() {
    super("Pause");
  }

  private get play(): PlayScene | null {
    return activePlay();
  }

  create(): void {
    this.closing = false;
    const L = services.layout;
    const u = L.ui;
    const dim = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.62).setOrigin(0, 0);
    dim.setInteractive();
    dim.setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 200 });
    const view = new MenuView(this);
    const pw = Math.min(150, L.uiW - 16);
    const rowH = Math.max(18, touchUnits(44));
    const pitch = rowH + Math.max(3, badgeRise() + 1);
    const ph = 42 + 4 * pitch + rowH / 2 + 46;
    const panel = nine(this, "ui.panel", L.w / 2, L.h / 2, pw, ph);
    const title = pixelText(this, L.w / 2, L.h / 2 - (ph / 2 - 16) * u, "PAUSED", {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.aqua,
      fit: (pw - 24) * u,
    });
    const bw = pw - 30;
    const y0 = L.h / 2 - (ph / 2 - 42) * u;
    const gap = pitch * u;
    const items = [
      new PixelButton(this, L.w / 2, y0, "RESUME", () => this.resume(), {
        width: bw,
        height: rowH,
        color: 0xb8_ff_f0,
      }),
      new PixelButton(this, L.w / 2, y0 + gap, "YOUR BUILD", () => this.openBuild(), {
        width: bw,
        height: rowH,
        color: 0xa8_ff_e6,
      }),
      new PixelButton(this, L.w / 2, y0 + gap * 2, "SETTINGS", () => this.openSettings(), {
        width: bw,
        height: rowH,
      }),
      new PixelButton(this, L.w / 2, y0 + gap * 3, "RESTART", () => this.play?.restart(), {
        width: bw,
        height: rowH,
        hold: HOLD_MS,
        badge: "HOLD",
      }),
      new PixelButton(
        this,
        L.w / 2,
        y0 + gap * 4,
        "QUIT TO TITLE",
        () => this.play?.quitToTitle(),
        { width: bw, height: rowH, hold: HOLD_MS, badge: "HOLD" },
      ),
    ];
    new MenuNav(this, items, () => this.resume());
    this.input.keyboard?.on("keydown-P", () => this.resume());
    const seed = run.sim ? formatSeed(run.sim.seed) : "";
    const lineU = Math.max(10, Math.ceil((LINE_HEIGHT * textScale()) / u));
    const scheme = pixelText(this, L.w / 2, L.h / 2 + (ph / 2 - 12 - lineU) * u, "", {
      size: 1,
      color: COLORS.aqua,
    });
    const showScheme = (): void => {
      const s = textScale();
      scheme.setScale(s);
      scheme.setText(this.play?.playInput.schemeLabel() ?? "");
      const fit = (pw - 14) * u;
      if (scheme.width > fit) {
        scheme.setScale(Math.max(1, Math.floor((fit / scheme.width) * s)));
      }
    };
    showScheme();
    this.events.on(Phaser.Scenes.Events.RESUME, showScheme);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.events.off(Phaser.Scenes.Events.RESUME, showScheme),
    );
    pixelText(this, L.w / 2, L.h / 2 + (ph / 2 - 12) * u, `SEED ${seed}`, {
      size: 1,
      color: COLORS.dim,
    });
    const below = L.h / 2 + (ph / 2 + 14) * u;
    mutationRow(this, L.w / 2, below, Math.min(L.w - 20 * u, 200 * u));
    const group = [panel, title, ...items];
    for (const o of group) {
      if ("setAlpha" in o) {
        o.setAlpha(0);
      }
    }
    this.tweens.add({ targets: group, alpha: 1, duration: 220 });
    panel.setScale(u * 0.9);
    this.tweens.add({ targets: panel, scale: u, duration: 260, ease: "Back.Out" });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
    view.fit();
  }

  private resume(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    services.audio.play("sfx.ui.back");
    this.play?.resumeFromPause();
    this.scene.stop();
  }

  private openBuild(): void {
    this.scene.launch("Build", { from: "Pause" });
    this.scene.bringToTop("Build");
    this.scene.pause();
  }

  private openSettings(): void {
    this.scene.launch("Settings", { from: "Pause" });
    this.scene.bringToTop("Settings");
    this.scene.pause();
  }
}
