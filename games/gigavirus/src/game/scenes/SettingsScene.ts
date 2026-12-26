import Phaser from "phaser";
import { LUNGE_BUTTON_SIDES, TOUCH_STEERS } from "../../sim/save.ts";
import { applyAudioSettings, haptic, services } from "../services.ts";
import { MenuView } from "../ui/menuView.ts";
import { COLORS, MenuNav, PixelButton, nine, pixelText, touchUnits } from "../ui/widgets.ts";

interface Row {
  label: string;
  value: () => string;
  change: (dir: number) => void;
  disabled?: boolean;
}

const CREDITS = "Font: Jersey 20 (OFL)\nAudio: elevenlabs.io, Eleven Music";
/** The heading's distance below the panel's top edge, past its frame, in ui pixels. */
const HEAD_CLEAR = 8;
const SHAKE_STEPS = [0, 0.5, 1];

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function persist(): void {
  services.save.save();
  applyAudioSettings();
}

function step(v: number, dir: number): number {
  return Math.min(1, Math.max(0, Math.round((v + dir * 0.1) * 10) / 10));
}

export class SettingsScene extends Phaser.Scene {
  private from = "Title";
  private confirmReset = false;

  constructor() {
    super("Settings");
  }

  init(data: { from?: string }): void {
    this.from = data.from ?? "Title";
    this.confirmReset = false;
  }

  create(): void {
    const L = services.layout;
    const u = L.ui;
    const s = services.save.data.settings;
    const dim = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.72).setOrigin(0, 0);
    dim.setInteractive();
    const view = new MenuView(this);
    const rows: Array<Row> = [
      {
        label: "MUSIC",
        value: () => pct(s.musicVolume),
        change: (d) => {
          s.musicVolume = step(s.musicVolume, d);
          persist();
        },
      },
      {
        label: "SFX",
        value: () => pct(s.sfxVolume),
        change: (d) => {
          s.sfxVolume = step(s.sfxVolume, d);
          persist();
          services.audio.play("sfx.eat");
        },
      },
      {
        label: "SCREEN SHAKE",
        value: () => (s.shake <= 0 ? "OFF" : s.shake < 1 ? "LOW" : "FULL"),
        change: (d) => {
          const i = SHAKE_STEPS.findIndex((v) => Math.abs(v - s.shake) < 0.01);
          s.shake =
            SHAKE_STEPS[(Math.max(0, i) + d + SHAKE_STEPS.length) % SHAKE_STEPS.length] ?? 1;
          persist();
        },
      },
      {
        label: "HAPTICS",
        value: () => (services.hapticsSupported ? (s.haptics ? "ON" : "OFF") : "N/A"),
        change: () => {
          s.haptics = !s.haptics;
          persist();
        },
        disabled: !services.hapticsSupported,
      },
      {
        label: "REDUCED FLASHING",
        value: () => (s.reducedFlashing ? "ON" : "OFF"),
        change: () => {
          s.reducedFlashing = !s.reducedFlashing;
          persist();
        },
      },
      {
        label: "TOUCH STEER",
        value: () => s.touchSteer.toUpperCase(),
        change: (d) => {
          const i = TOUCH_STEERS.indexOf(s.touchSteer);
          const n = TOUCH_STEERS.length;
          s.touchSteer = TOUCH_STEERS[(i + d + n) % n] ?? "stick";
          persist();
        },
      },
      {
        label: "LIFT + TAP DASH",
        value: () => (s.liftTap ? "ON" : "OFF"),
        change: () => {
          s.liftTap = !s.liftTap;
          persist();
        },
      },
      {
        label: "DASH BUTTON",
        value: () => s.lungeButton.toUpperCase(),
        change: (d) => {
          const i = LUNGE_BUTTON_SIDES.indexOf(s.lungeButton);
          const n = LUNGE_BUTTON_SIDES.length;
          s.lungeButton = LUNGE_BUTTON_SIDES[(i + d + n) % n] ?? "auto";
          persist();
        },
      },
    ];
    const rowTouch = Math.max(15, touchUnits(44));
    const pitch = Math.max(19, rowTouch + 3);
    const vw = 58;
    const inRun = this.from !== "Title";
    const resetText = inRun ? "RESET SAVE (FROM TITLE)" : "RESET SAVE";
    const labels = rows.map((row) =>
      pixelText(this, 0, 0, row.label, {
        size: 1,
        bold: true,
        color: row.disabled ? 0x5b_6f_6c : COLORS.white,
        originX: 0,
      }),
    );
    const labelW = Math.max(...labels.map((t) => t.width)) / u;
    const footer = pixelText(this, L.w / 2, 0, CREDITS, { size: 1, color: 0x4f_7c_76, align: 1 });
    const creditsW = Math.ceil(footer.width / u);
    const probe = pixelText(this, 0, 0, inRun ? resetText : "ERASE EVERYTHING?", { bold: true });
    const resetW = probe.width / u + (inRun ? 13 : 0);
    probe.destroy();
    const room = L.uiH - 8;
    const wideCol = (Math.min(420, L.uiW - 10) - 24) / 2;
    const fitsWide = labelW + 4 + vw + 8 <= wideCol && resetW + 12 <= wideCol - 8;
    const tallH = 36 + (rows.length + 1.5) * pitch + 32;
    const cols = tallH > room && fitsWide ? 2 : 1;
    const perCol = Math.ceil(rows.length / cols);
    const pw =
      cols === 2 ? Math.min(420, L.uiW - 10) : Math.min(Math.max(224, creditsW + 20), L.uiW - 10);
    footer.setMaxWidth((pw - 14) * u);
    const noteH = Math.ceil(footer.height / u);
    const backH = Math.max(18, rowTouch);
    const heading = pixelText(this, L.w / 2, 0, "SETTINGS", {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.aqua,
      fit: (pw - 24) * u,
    });
    const headY = Math.max(14 * u, HEAD_CLEAR * u + heading.height / 2 - 2 * heading.scaleY);
    const inkBottom = headY + heading.height / 2 - 2 * heading.scaleY;
    const head = Math.max(36, Math.ceil(inkBottom / u + 1 + rowTouch / 2));
    const lines = cols === 2 ? perCol : rows.length + 1;
    const tail = Math.max(
      pitch / 2 + (cols === 2 ? 40 : 32),
      pitch / 2 + 4 + backH / 2 + 2 + noteH + 6,
    );
    const contentH = head + lines * pitch + tail;
    const ph = Math.min(cols === 2 ? contentH : Math.max(225, contentH), room);
    const shown = Math.max(1, Math.min(lines, Math.floor((ph - head - tail) / pitch)));
    const cy = L.h / 2;
    const panel = nine(this, "ui.panel", L.w / 2, cy, pw, ph);
    panel.setScale(u * 0.9);
    this.tweens.add({ targets: panel, scale: u, duration: 240, ease: "Back.Out" });
    for (const t of labels) {
      this.children.bringToTop(t);
    }
    const top = cy - (ph / 2) * u;
    heading.setY(top + headY);
    this.children.bringToTop(heading);
    const buttons: Array<PixelButton> = [];
    const rowH = pitch * u;
    const y0 = top + head * u;
    const colW = (pw - 24) / cols;
    const colLeft = (c: number): number => L.w / 2 - (pw / 2 - 12 - c * colW) * u;
    const listed: Array<Array<Phaser.GameObjects.Container | Phaser.GameObjects.BitmapText>> = [];
    for (const [i, row] of rows.entries()) {
      const c = Math.floor(i / perCol);
      const lx = colLeft(c);
      const vx = lx + (colW - (c < cols - 1 ? 8 : 0) - vw / 2) * u;
      const label = labels[i];
      label.x = Math.round(lx);
      const btn: PixelButton = new PixelButton(
        this,
        vx,
        y0,
        row.value(),
        () => {
          row.change(1);
          btn.label.setText(row.value());
        },
        { width: vw, height: rowTouch, locked: row.disabled },
      );
      buttons.push(btn);
      (listed[i % perCol] ??= []).push(label, btn);
    }
    const actW = cols === 2 ? colW - 8 : pw - 24;
    const resetX = cols === 2 ? colLeft(0) + (actW / 2) * u : L.w / 2;
    const backX = cols === 2 ? colLeft(1) + (actW / 2 + 8) * u : L.w / 2;
    const backY = y0 + shown * rowH + 4 * u;
    const backBottom = backY + (backH / 2 + 4) * u;
    const panelInner = cy + (ph / 2 - 6) * u;
    footer.setY(Math.round((backBottom + panelInner) / 2));
    this.children.bringToTop(footer);
    let timer: Phaser.Time.TimerEvent | null = null;
    const reset: PixelButton = new PixelButton(
      this,
      resetX,
      backY,
      resetText,
      () => {
        if (inRun) {
          return;
        }
        if (!this.confirmReset) {
          this.confirmReset = true;
          reset.label.setText("ERASE EVERYTHING?");
          reset.bg.setTint(0xff_50_40);
          footer.setText("Erases DNA, genes, strains, feats and records.\nPress again to confirm.");
          footer.setTint(0xff_8a_70);
          services.audio.play("sfx.enemy.alert", { volume: 0.5, rate: 0.7 });
          haptic([20, 40, 20]);
          timer = this.time.delayedCall(5000, () => {
            this.confirmReset = false;
            reset.label.setText("RESET SAVE");
            reset.label.setTint(COLORS.white);
            reset.bg.setTint(0xff_b0_a0);
            footer.setText(CREDITS);
            footer.setTint(0x4f_7c_76);
          });
          return;
        }
        timer?.remove();
        services.save.resetProgress();
        applyAudioSettings();
        services.audio.play("sfx.death", { volume: 0.6 });
        const flash = this.add.rectangle(0, 0, L.w, L.h, 0xff_ff_ff, 0.6).setOrigin(0, 0);
        this.tweens.add({ targets: flash, alpha: 0, duration: 400 });
        this.time.delayedCall(260, () => {
          this.scene.stop();
          this.scene.get(this.from).scene.restart();
        });
      },
      { width: actW, height: rowTouch, color: 0xff_b0_a0, locked: inRun },
    );
    const back = new PixelButton(this, backX, backY, "BACK", () => this.close(), {
      width: actW,
      height: backH,
      color: 0xb8_ff_f0,
    });
    buttons.push(reset, back);
    if (cols === 1) {
      listed.push([reset]);
    }
    const lineOf = (i: number): number => (i < rows.length ? i % perCol : lines - 1);
    const more = this.add.graphics();
    let first = 0;
    const place = (): void => {
      for (const [i, line] of listed.entries()) {
        const slot = i - first;
        const vis = slot >= 0 && slot < shown;
        const y = Math.round(y0 + slot * rowH + (i === rows.length ? 4 * u : 0));
        for (const o of line) {
          o.y = y;
          o.setVisible(vis);
          if (o.input) {
            o.input.enabled = vis;
          }
        }
      }
      more.clear();
      if (lines <= shown) {
        return;
      }
      const trackTop = y0 - (rowTouch / 2) * u;
      const trackH = (shown - 1) * rowH + rowTouch * u;
      const gx = L.w / 2 + (pw / 2 - 9) * u;
      more.fillStyle(0x1b_4a_46, 1);
      more.fillRect(gx, trackTop, 2 * u, trackH);
      more.fillStyle(COLORS.aqua, 1);
      more.fillRect(
        gx,
        trackTop + (trackH * first) / lines,
        2 * u,
        Math.max(4 * u, (trackH * shown) / lines),
      );
      if (first + shown < lines) {
        const ay = y0 + (shown - 0.5) * rowH + u;
        more.fillTriangle(L.w / 2 - 4 * u, ay, L.w / 2 + 4 * u, ay, L.w / 2, ay + 3 * u);
      }
    };
    const scrollTo = (n: number): void => {
      const next = Math.max(0, Math.min(lines - shown, n));
      if (next !== first) {
        first = next;
        place();
      }
    };
    place();
    if (lines > shown) {
      let dragY: number | null = null;
      this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
        dragY = p.y;
      });
      this.input.on("pointerup", () => {
        dragY = null;
      });
      this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
        if (dragY === null || !p.isDown || Math.abs(dragY - p.y) < rowH * 0.6) {
          return;
        }
        scrollTo(first + Math.sign(dragY - p.y));
        dragY = p.y;
      });
      this.input.on("wheel", (_p: unknown, _o: unknown, _dx: number, dy: number) => {
        scrollTo(first + Math.sign(dy));
      });
    }
    new MenuNav(
      this,
      buttons,
      () => this.close(),
      (i) => {
        const line = lineOf(i);
        if (i < rows.length || (cols === 1 && i === rows.length)) {
          scrollTo(line < first ? line : line >= first + shown ? line - shown + 1 : first);
        }
      },
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
    view.fit();
  }

  private close(): void {
    services.audio.play("sfx.ui.back");
    this.scene.stop();
    this.scene.resume(this.from);
  }
}
