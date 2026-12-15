import Phaser from "phaser";
import { mutationById } from "../../sim/mutations.ts";
import { isRunComplete, nextStage } from "../../sim/progression.ts";
import { formatSeed } from "../../sim/rng.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { COLORS, MenuNav, PixelButton, countUp, nine, pixelText } from "../ui/widgets.ts";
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
    const complete =
      win &&
      sim !== null &&
      (isRunComplete(sim.run.stagesCleared) || nextStage(sim.stage.id) === undefined);
    const dim = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, win ? 0.55 : 0.7).setOrigin(0, 0);
    dim.setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 400 });
    if (!sim) {
      return;
    }
    const pw = Math.min(L.portrait ? 200 : 236, L.uiW - 12);
    const inner = (pw - 20) * u;
    const items: Array<Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject> =
      [];
    const place = <
      T extends Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject,
    >(
      o: T,
    ): T => {
      items.push(o);
      return o;
    };
    const cx = L.w / 2;
    const compact = L.uiH < 300;
    let y = (compact ? 9 : 12) * u;
    const title = place(
      pixelText(this, cx, y, complete ? "VICTORY!" : win ? "OUTBREAK!" : "ABSORBED", {
        size: compact ? 2 : 3,
        bold: true,
        outline: true,
        color: win ? COLORS.magenta : COLORS.danger,
        originY: 0,
        fit: inner * 0.9,
      }),
    );
    y += title.height + (compact ? 3 : 4) * u;
    const sub = place(
      pixelText(
        this,
        cx,
        y,
        complete
          ? "The host is yours. Total outbreak."
          : win
            ? `${sim.stage.name} is yours. The next world awaits...`
            : "Something bigger found you.",
        {
          outline: true,
          color: win ? COLORS.pink : 0xff_b8_a8,
          maxWidth: inner,
          align: 1,
          originY: 0,
        },
      ),
    );
    y += sub.height + (compact ? 2 : 4) * u;
    if (win && !complete) {
      const tbc = place(
        pixelText(this, cx, y, "TO BE CONTINUED", {
          bold: true,
          outline: true,
          color: COLORS.gold,
          originY: 0,
        }),
      );
      this.tweens.add({ targets: tbc, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
      y += tbc.height + (compact ? 4 : 6) * u;
    } else {
      y += (compact ? 2 : 4) * u;
    }
    const prevBest = run.prevBest;
    const score = Math.round(sim.score);
    if (!compact) {
      const label = place(pixelText(this, cx, y, "SCORE", { color: COLORS.dim, originY: 0 }));
      y += label.height + 2 * u;
    }
    const scoreText = place(
      pixelText(this, cx, y, Math.round(score).toLocaleString("en-US"), {
        size: compact ? 2 : 3,
        bold: true,
        outline: true,
        originY: 0,
        fit: inner * 0.9,
      }).setText("0"),
    );
    y += scoreText.height + 2 * u;
    let tick = 0;
    this.time.delayedCall(450, () =>
      countUp(this, scoreText, score, 1400, undefined, () => {
        tick++;
        if (tick % 2 === 0) {
          services.audio.play("sfx.mote", { volume: 0.35, rate: 1 + Math.min(1, tick / 20) });
        }
      }),
    );
    const best = place(
      pixelText(this, cx, y, "NEW BEST!", {
        bold: true,
        outline: true,
        color: COLORS.gold,
        originY: 0,
      }),
    );
    best.setAlpha(0);
    if (score > prevBest && score > 0) {
      this.time.delayedCall(1900, () => {
        best.setAlpha(1).setScale(u * 2);
        this.tweens.add({ targets: best, scale: u, duration: 300, ease: "Back.Out" });
        services.audio.play("sfx.levelup", { volume: 0.6 });
      });
    }
    y += best.height + (compact ? 3 : 6) * u;
    const r = sim.run;
    const stats: Array<[string, string]> = [
      ["EATEN", `${r.eaten}`],
      ["BEST FRENZY", `x${r.maxFrenzy}`],
      ["MAX SIZE", `${Math.round(r.maxRadius)}`],
      ["TIME", clock(r.timeAlive)],
      ["GRAZES", `${r.grazes}`],
      ["POUNCES", `${r.pounces}`],
    ];
    const twoCols = !L.portrait;
    const colW = twoCols ? inner / 2 - 6 * u : inner;
    const rowH = (compact ? 10 : 11) * u;
    for (const [i, [name, value]] of stats.entries()) {
      const col = twoCols ? i % 2 : 0;
      const row = twoCols ? Math.floor(i / 2) : i;
      const x0 = cx - inner / 2 + col * (inner / 2 + 6 * u);
      const yy = y + row * rowH;
      const a = place(pixelText(this, x0, yy, name, { color: COLORS.dim, originX: 0, originY: 0 }));
      const b = place(
        pixelText(this, x0 + colW, yy, value, { bold: true, originX: 1, originY: 0 }),
      );
      for (const t of [a, b]) {
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, delay: 700 + i * 90, duration: 250 });
      }
    }
    y += Math.ceil(stats.length / (twoCols ? 2 : 1)) * rowH + 4 * u;
    const entries = [...sim.stacks.entries()];
    if (entries.length > 0) {
      const iconScale = Math.max(1, Math.round(u * 0.35));
      const cell = 32 * iconScale + 3 * u;
      const perRow = Math.max(1, Math.floor(inner / cell));
      for (const [i, [id, n]] of entries.entries()) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, entries.length - row * perRow);
        const x = cx - ((inRow - 1) * cell) / 2 + (i % perRow) * cell;
        const yy = y + row * cell + 16 * iconScale;
        const icon = place(
          this.add.image(x, yy, services.art.get(`icon.mut.${id}`).tex).setScale(iconScale),
        );
        icon.setAlpha(0);
        this.tweens.add({ targets: icon, alpha: 1, delay: 1100 + i * 50, duration: 200 });
        if (mutationById(id).maxStacks > 1 && n > 1) {
          const t = place(
            pixelText(this, x + 16 * iconScale, yy + 16 * iconScale, `${n}`, {
              bold: true,
              outline: true,
              originX: 1,
              originY: 1,
              color: COLORS.gold,
            }),
          );
          t.setScale(Math.max(1, Math.round(u * 0.5)));
        }
      }
      y += Math.ceil(entries.length / perRow) * cell + 2 * u;
    }
    const seed = place(
      pixelText(this, cx, y, `SEED ${formatSeed(sim.seed)}`, { color: COLORS.dim, originY: 0 }),
    );
    y += seed.height + (compact ? 5 : 8) * u;
    const bw = Math.floor((pw - 26) / 2);
    const by = y + 9 * u;
    const again = new PixelButton(
      this,
      cx - (bw / 2 + 3) * u,
      by,
      "PLAY AGAIN",
      () => this.play?.restart(),
      {
        width: bw,
        color: 0xff_b8_f7,
      },
    );
    const toTitle = new PixelButton(
      this,
      cx + (bw / 2 + 3) * u,
      by,
      "TITLE",
      () => this.play?.quitToTitle(),
      {
        width: bw,
      },
    );
    place(again);
    place(toTitle);
    y = by + 9 * u + (compact ? 7 : 10) * u;
    const ph = Math.ceil(y / u);
    const top = Math.round(Math.max(L.safe.top + 4 * u, L.h / 2 - y / 2));
    const panel = nine(this, "ui.panel", cx, top + y / 2, pw, ph);
    panel.setDepth(-1);
    panel.setScale(u * 0.85).setAlpha(0);
    this.tweens.add({ targets: panel, scale: u, alpha: 1, duration: 380, ease: "Back.Out" });
    for (const o of items) {
      o.y += top;
    }
    for (const b of [again, toTitle]) {
      b.setAlpha(0);
      this.tweens.add({ targets: b, alpha: 1, delay: 1200, duration: 300 });
    }
    new MenuNav(this, [again, toTitle]);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
  }
}
