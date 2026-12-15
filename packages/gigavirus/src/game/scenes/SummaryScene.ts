import Phaser from "phaser";
import { formatSeed } from "../../sim/rng.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { COLORS, MenuNav, PixelButton, countUp, nine, pixelText } from "../ui/widgets.ts";
import { mutationRow } from "./PauseScene.ts";
import { activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export class SummaryScene extends Phaser.Scene {
  constructor() {
    super("Summary");
  }

  private get play(): PlayScene | null {
    return activePlay();
  }

  create(): void {
    const sim = run.sim;
    const L = services.layout;
    const u = L.ui;
    const win = run.outcome === "victory";
    const dim = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, win ? 0.5 : 0.7).setOrigin(0, 0);
    dim.setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 400 });
    const portrait = L.portrait;
    const pw = Math.min(portrait ? 190 : 230, L.uiW - 12);
    const ph = Math.min(portrait ? 250 : 180, L.uiH - 10);
    const cy = L.h / 2;
    const panel = nine(this, "ui.panel", L.w / 2, cy, pw, ph);
    panel.setScale(u * 0.85).setAlpha(0);
    this.tweens.add({ targets: panel, scale: u, alpha: 1, duration: 380, ease: "Back.Out" });
    const top = cy - (ph / 2) * u;
    const title = pixelText(this, L.w / 2, top + 16 * u, win ? "OUTBREAK!" : "ABSORBED", {
      size: 3,
      bold: true,
      outline: true,
      color: win ? COLORS.magenta : COLORS.danger,
    });
    const sub = pixelText(
      this,
      L.w / 2,
      top + 33 * u,
      win ? "the dish is yours. the next world awaits..." : "something bigger found you",
      {
        size: 1,
        outline: true,
        color: win ? COLORS.pink : 0xff_b8_a8,
        maxWidth: (pw - 16) * u,
        align: 1,
      },
    );
    const items: Array<Phaser.GameObjects.GameObject> = [title, sub];
    if (win) {
      const tbc = pixelText(this, L.w / 2, top + 45 * u, "TO BE CONTINUED", {
        size: 1,
        bold: true,
        outline: true,
        color: COLORS.gold,
      });
      items.push(tbc);
      this.tweens.add({ targets: tbc, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
    }
    if (!sim) {
      return;
    }
    const prevBest = run.prevBest;
    const score = Math.round(sim.score);
    const rowsTop = top + (win ? 62 : 52) * u;
    const scoreText = pixelText(this, L.w / 2, rowsTop + 4 * u, "0", {
      size: 3,
      bold: true,
      outline: true,
      color: COLORS.white,
    });
    pixelText(this, L.w / 2, rowsTop - 8 * u, "SCORE", { size: 1, color: COLORS.dim });
    let tick = 0;
    this.time.delayedCall(450, () =>
      countUp(this, scoreText, score, 1400, undefined, () => {
        tick++;
        if (tick % 2 === 0) {
          services.audio.play("sfx.mote", { volume: 0.35, rate: 1 + Math.min(1, tick / 20) });
        }
      }),
    );
    if (score > prevBest && score > 0) {
      const best = pixelText(this, L.w / 2, rowsTop + 20 * u, "NEW BEST!", {
        size: 1,
        bold: true,
        outline: true,
        color: COLORS.gold,
      });
      best.setAlpha(0);
      this.time.delayedCall(1900, () => {
        best.setAlpha(1).setScale(u * 2);
        this.tweens.add({ targets: best, scale: u, duration: 300, ease: "Back.Out" });
        services.audio.play("sfx.levelup", { volume: 0.6 });
      });
    }
    const r = sim.run;
    const stats: Array<[string, string]> = [
      ["EATEN", `${r.eaten}`],
      ["BEST FRENZY", `x${r.maxFrenzy}`],
      ["MAX SIZE", `${Math.round(r.maxRadius)}`],
      ["TIME", clock(r.timeAlive)],
      ["GRAZES", `${r.grazes}`],
      ["POUNCES", `${r.pounces}`],
    ];
    const colW = (pw / 2 - 12) * u;
    const statTop = rowsTop + 32 * u;
    for (const [i, [label, value]] of stats.entries()) {
      const col = portrait ? 0 : i % 2;
      const row = portrait ? i : Math.floor(i / 2);
      const x0 = portrait
        ? L.w / 2 - (pw / 2 - 14) * u
        : L.w / 2 - (pw / 2 - 10) * u + col * (pw / 2) * u;
      const x1 = portrait ? L.w / 2 + (pw / 2 - 14) * u : x0 + colW;
      const y = statTop + row * 11 * u;
      const a = pixelText(this, x0, y, label, { size: 1, color: COLORS.dim, originX: 0 });
      const b = pixelText(this, x1, y, value, {
        size: 1,
        bold: true,
        color: COLORS.white,
        originX: 1,
      });
      for (const t of [a, b]) {
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, delay: 700 + i * 90, duration: 250 });
      }
    }
    const statRows = portrait ? stats.length : Math.ceil(stats.length / 2);
    const mutY = statTop + statRows * 11 * u + 10 * u;
    const mutH = mutationRow(this, L.w / 2, mutY, (pw - 16) * u);
    const seedY = Math.min(mutY + mutH + 2 * u, cy + (ph / 2 - 40) * u);
    pixelText(this, L.w / 2, seedY, `SEED ${formatSeed(sim.seed)}`, { size: 1, color: COLORS.dim });
    const by = cy + (ph / 2 - 18) * u;
    const bw = Math.floor(pw / 2) - 12;
    const again = new PixelButton(
      this,
      L.w / 2 - (bw / 2 + 3) * u,
      by,
      "PLAY AGAIN",
      () => this.play?.restart(),
      { width: bw, color: 0xff_b8_f7 },
    );
    const title2 = new PixelButton(
      this,
      L.w / 2 + (bw / 2 + 3) * u,
      by,
      "TITLE",
      () => this.play?.quitToTitle(),
      { width: bw },
    );
    for (const b of [again, title2]) {
      b.setAlpha(0);
      this.tweens.add({ targets: b, alpha: 1, delay: 1200, duration: 300 });
    }
    new MenuNav(this, [again, title2]);
    void items;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
  }
}
