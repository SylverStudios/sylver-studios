import Phaser from "phaser";
import { DEPTH_LABEL, DNA, DNA_MAX_BEFORE_RESISTANCE } from "../../sim/meta/dna.ts";
import { affordableGenes } from "../../sim/meta/genes.ts";
import { causeOfDeath, nextGoal } from "../../sim/meta/goals.ts";
import type { RunResult, Unlock } from "../../sim/meta/run.ts";
import { strainById } from "../../sim/meta/strains.ts";
import { mutationById } from "../../sim/mutations.ts";
import { nextStage } from "../../sim/progression.ts";
import { formatSeed } from "../../sim/rng.ts";
import { describeUnlock } from "../meta.ts";
import { run } from "../run.ts";
import { haptic, services } from "../services.ts";
import { DnaCounter, burst, ensureMetaTextures, formatDna, sfx } from "../ui/metaUi.ts";
import { MenuView } from "../ui/menuView.ts";
import { iconTierFrame } from "../ui/tierFrame.ts";
import {
  COLORS,
  MenuNav,
  PixelButton,
  badgeRise,
  linePitch,
  countUp,
  nine,
  pixelText,
} from "../ui/widgets.ts";
import { activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type Placed = Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;

interface Column {
  x: number;
  w: number;
  y: number;
}

export class SummaryScene extends Phaser.Scene {
  private items: Array<Placed> = [];
  private buttons: Array<PixelButton> = [];
  private revealing = false;
  private revealQueue: Array<Unlock> = [];
  private advanceReveal: (() => void) | null = null;
  private fast = false;
  private view!: MenuView;

  constructor() {
    super("Summary");
  }

  private get play(): PlayScene | null {
    return activePlay();
  }

  private place<T extends Placed>(o: T): T {
    this.items.push(o);
    return o;
  }

  create(): void {
    this.items = [];
    this.buttons = [];
    this.revealing = false;
    this.advanceReveal = null;
    this.fast = false;
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    ensureMetaTextures(this);
    const sim = run.sim;
    const result = run.result;
    const L = services.layout;
    const u = L.ui;
    const win = run.outcome === "victory";
    const complete = result?.won ?? false;
    const dim = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, win ? 0.6 : 0.72).setOrigin(0, 0);
    dim.setAlpha(0);
    dim.setInteractive();
    dim.on("pointerdown", () => this.hurry());
    this.tweens.add({ targets: dim, alpha: 1, duration: 400 });
    this.view = new MenuView(this);
    if (!sim) {
      return;
    }
    const wide = L.w > L.h * 1.15;
    const pw = Math.min(wide ? 336 : 216, L.uiW - 8);
    const colGap = 12;
    const colW = wide ? (pw - 20 - colGap) / 2 : pw - 20;
    const left: Column = { x: L.w / 2 - ((pw - 20) * u) / 2, w: colW * u, y: 9 * u };
    const right: Column = wide ? { x: left.x + (colW + colGap) * u, w: colW * u, y: 9 * u } : left;
    const cxL = left.x + left.w / 2;
    const compact = L.uiH < 300;

    const titleText = complete ? "VICTORY!" : win ? "OUTBREAK!" : "ABSORBED";
    const title = this.place(
      pixelText(this, cxL, left.y, titleText, {
        size: compact ? 2 : 3,
        bold: true,
        outline: true,
        color: win ? (complete ? COLORS.gold : COLORS.magenta) : COLORS.danger,
        originY: 0,
        fit: left.w * 0.9,
      }),
    );
    left.y += title.height + 2 * u;
    const continued = win && !complete && !nextStage(sim.stage.id);
    const subText = complete
      ? "The host is yours. Total outbreak."
      : win
        ? `${sim.stage.name} is yours. ${continued ? "To be continued..." : "The next world awaits..."}`
        : causeOfDeath(result?.cause ?? "");
    const sub = this.place(
      pixelText(this, cxL, left.y, subText, {
        outline: true,
        color: win ? COLORS.pink : 0xff_b8_a8,
        maxWidth: left.w,
        align: 1,
        originY: 0,
      }),
    );
    left.y += sub.height + 2 * u;
    const strain = strainById(result?.strain ?? run.ctx?.config.strain ?? "classic");
    const res = result?.resistance ?? 0;
    const loadout = this.place(
      pixelText(
        this,
        cxL,
        left.y,
        `${strain.name.toUpperCase()}${res > 0 ? `  RESISTANCE ${res}` : ""}`,
        { color: strain.colors[1] ?? COLORS.dim, originY: 0 },
      ),
    );
    left.y += loadout.height + (compact ? 3 : 5) * u;

    const score = Math.round(sim.score);
    const scoreText = this.place(
      pixelText(this, cxL, left.y, score.toLocaleString("en-US"), {
        size: compact ? 2 : 3,
        bold: true,
        outline: true,
        originY: 0,
        fit: left.w * 0.9,
      }).setText("0"),
    );
    left.y += scoreText.height + 1 * u;
    let tick = 0;
    this.time.delayedCall(450, () =>
      countUp(this, scoreText, score, 1300, undefined, () => {
        tick++;
        if (tick % 2 === 0) {
          services.audio.play("sfx.mote", { volume: 0.35, rate: 1 + Math.min(1, tick / 20) });
        }
      }),
    );
    const best = this.place(
      pixelText(this, cxL, left.y, "", {
        bold: true,
        outline: true,
        color: COLORS.gold,
        originY: 0,
      }),
    );
    const prevBest = result?.prevBest ?? run.prevBest;
    if (result?.newBest) {
      best.setText("NEW BEST!");
    } else if (result && result.rank > 0) {
      best.setText(`#${result.rank} BEST RUN`).setTint(COLORS.aqua);
    } else {
      best.setText(`BEST ${Math.max(prevBest, score).toLocaleString("en-US")}`).setTint(COLORS.dim);
    }
    best.setAlpha(0);
    this.time.delayedCall(1850, () => {
      const s = best.scaleX;
      best.setAlpha(1).setScale(s * 2);
      this.tweens.add({ targets: best, scale: s, duration: 300, ease: "Back.Out" });
      if (result?.newBest || (result && result.rank > 0)) {
        services.audio.play("sfx.levelup", { volume: 0.6 });
        burst(this, best.x, best.y + best.height / 2, [COLORS.gold, 0xff_ff_ff], 16, 120);
      }
    });
    left.y += best.height + (compact ? 3 : 5) * u;

    const r = sim.run;
    const stats: Array<[string, string]> = [
      ["EATEN", `${r.eaten}`],
      ["FRENZY", `x${r.maxFrenzy}`],
      ["STAGES", `${result?.stagesCleared ?? r.stagesCleared}`],
      ["TIME", clock(r.timeAlive)],
      ["GRAZES", `${r.grazes}`],
      ["POUNCES", `${r.pounces}`],
    ];
    const rowH = linePitch(compact ? 11 : 12) * u;
    const half = left.w / 2 - 4 * u;
    for (const [i, [name, value]] of stats.entries()) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x0 = left.x + col * (half + 8 * u);
      const yy = left.y + row * rowH;
      const a = this.place(
        pixelText(this, x0, yy, name, { color: COLORS.dim, originX: 0, originY: 0 }),
      );
      const b = this.place(
        pixelText(this, x0 + half, yy, value, { bold: true, originX: 1, originY: 0 }),
      );
      for (const t of [a, b]) {
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, delay: 700 + i * 80, duration: 250 });
      }
    }
    left.y += Math.ceil(stats.length / 2) * rowH + 3 * u;

    const entries = [...sim.stacks.entries()];
    if (entries.length > 0) {
      const iconScale = Math.max(1, Math.round(u * (compact ? 0.4 : 0.5)));
      const cell = 32 * iconScale + 2 * u;
      const perRow = Math.max(1, Math.floor(left.w / cell));
      const rows = Math.min(2, Math.ceil(entries.length / perRow));
      for (const [i, [id, n]] of entries.slice(0, perRow * rows).entries()) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, entries.length - row * perRow);
        const x = cxL - ((inRow - 1) * cell) / 2 + (i % perRow) * cell;
        const yy = left.y + row * cell + 16 * iconScale;
        const frame = this.place(
          iconTierFrame(this, x, yy, 32 * iconScale, mutationById(id).rarity, u),
        );
        const icon = this.place(
          this.add.image(x, yy, services.art.get(`icon.mut.${id}`).tex).setScale(iconScale),
        );
        for (const o of [frame, icon]) {
          o.setAlpha(0);
          this.tweens.add({ targets: o, alpha: 1, delay: 1100 + i * 45, duration: 200 });
        }
        if (mutationById(id).maxStacks > 1 && n > 1) {
          const t = this.place(
            pixelText(this, x + 16 * iconScale, yy + 16 * iconScale, `${n}`, {
              bold: true,
              outline: true,
              originX: 1,
              originY: 1,
              color: COLORS.gold,
            }),
          );
          t.setAlpha(0);
          this.tweens.add({ targets: t, alpha: 1, delay: 1100 + i * 45, duration: 200 });
        }
      }
      left.y += rows * cell + 2 * u;
    }

    if (!wide) {
      right.y = left.y + 2 * u;
    }
    const dnaDone = result ? this.buildDna(result, right, compact) : 1900;
    const cxR = right.x + right.w / 2;
    const seed = this.place(
      pixelText(this, cxR, right.y, `SEED ${formatSeed(result?.seed ?? sim.seed)}`, {
        color: COLORS.dim,
        originY: 0,
      }),
    );
    right.y += seed.height + (compact ? 4 : 6) * u;
    const cleared = (result?.stagesCleared ?? 0) >= sim.stage.index;
    const goal = nextGoal(services.save.data, {
      stage: sim.stage.id,
      progress: cleared ? 1 : sim.progress(),
    });
    if (goal) {
      const head = this.place(
        pixelText(this, cxR, right.y, "NEXT GOAL", {
          bold: true,
          outline: true,
          color: COLORS.gold,
          originY: 0,
        }),
      );
      right.y += head.height + 2 * u;
      const line = this.place(
        pixelText(this, cxR, right.y, goal.text, {
          color: 0xd8_f3_ee,
          originY: 0,
          maxWidth: right.w,
          align: 1,
        }),
      );
      right.y += line.height + (compact ? 4 : 6) * u;
      for (const t of [head, line]) {
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, delay: Math.min(dnaDone, 2600), duration: 300 });
      }
    }

    const bottom = Math.max(left.y, right.y);
    const stacked = (pw - 20 - 8) / 3 < 76;
    const affordable = affordableGenes(services.save.data.meta);
    const by = bottom + (9 + (affordable > 0 && !stacked ? badgeRise() : 0)) * u;
    const bw = stacked ? Math.floor((pw - 20 - 4) / 2) : Math.floor((pw - 20 - 8) / 3);
    const defs: Array<[string, () => void, number | undefined, string | undefined]> = [
      ["PLAY AGAIN", () => this.play?.restart(), 0xff_b8_f7, undefined],
      [
        "GENE BANK",
        () => this.play?.quitTo("GeneBank"),
        0xff_e6_a8,
        affordable > 0 ? `${affordable} READY` : undefined,
      ],
      ["TITLE", () => this.play?.quitToTitle(), undefined, undefined],
    ];
    for (const [i, [label, fn, color, tag]] of defs.entries()) {
      const full = stacked && i === 0;
      const x = stacked
        ? full
          ? L.w / 2
          : L.w / 2 + (i === 1 ? -1 : 1) * ((bw + 4) / 2) * u
        : L.w / 2 + (i - 1) * (bw + 4) * u;
      const y = stacked && i > 0 ? by + 26 * u : by;
      const b = new PixelButton(
        this,
        x,
        y,
        label,
        () => {
          if (!this.revealing) {
            fn();
          }
        },
        { width: full ? bw * 2 + 4 : bw, color, badge: tag },
      );
      this.place(b);
      this.buttons.push(b);
    }
    const contentH = by + (stacked ? 35 : 9) * u + (compact ? 6 : 9) * u;
    const ph = Math.ceil(contentH / u);
    const top = Math.round(Math.max(L.safe.top + 3 * u, L.h / 2 - contentH / 2));
    const panel = nine(this, "ui.panel", L.w / 2, top + contentH / 2, pw, ph);
    panel.setDepth(-1);
    panel.setScale(u * 0.85).setAlpha(0);
    this.tweens.add({ targets: panel, scale: u, alpha: 1, duration: 380, ease: "Back.Out" });
    for (const o of this.items) {
      o.y += top;
    }
    for (const b of this.buttons) {
      b.setAlpha(0);
      this.tweens.add({ targets: b, alpha: 1, delay: Math.min(dnaDone, 2600), duration: 300 });
    }
    new MenuNav(this, this.buttons);
    this.revealQueue = [...(result?.unlocks ?? [])];
    if (this.revealQueue.length > 0) {
      this.time.delayedCall(dnaDone + 250, () => this.nextReveal());
    }
    const kb = this.input.keyboard;
    kb?.on("keydown", (ev: KeyboardEvent) => {
      if (this.revealing && (ev.code === "Enter" || ev.code === "Space" || ev.code === "Escape")) {
        this.advanceReveal?.();
      }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.removeAllListeners();
      this.time.timeScale = 1;
      this.tweens.timeScale = 1;
    });
    this.view.fit();
  }

  private hurry(): void {
    if (this.fast || this.revealing) {
      return;
    }
    this.fast = true;
    this.time.timeScale = 4;
    this.tweens.timeScale = 4;
  }

  private settleSpeed(): void {
    this.fast = false;
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
  }

  private buildDna(result: RunResult, col: Column, compact: boolean): number {
    const u = services.layout.ui;
    const d = result.dna;
    const cx = col.x + col.w / 2;
    const head = this.place(
      pixelText(this, cx, col.y, "DNA", {
        bold: true,
        outline: true,
        color: COLORS.gold,
        originY: 0,
      }),
    );
    col.y += head.height + 3 * u;
    const lines: Array<[string, string, number]> = [];
    if (d.fromBase > 0) {
      lines.push(
        ["SETTLED RUN", `+${d.fromBase}`, d.fromBase],
        [`MUTATIONS ${d.picks}/${DNA.maxPicks}`, `+${d.fromPicks}`, d.fromPicks],
      );
    }
    lines.push([DEPTH_LABEL[d.depth], `+${d.fromDepth}`, d.fromDepth]);
    if (d.resistanceMult > 1) {
      lines.push([`RESISTANCE ${result.resistance}`, `x${d.resistanceMult.toFixed(2)}`, 0]);
    }
    if (d.fromFloor > 0) {
      lines.push(["FIRST LOSS", `+${d.fromFloor}`, d.fromFloor]);
    }
    const lh = linePitch(compact ? 11 : 12) * u;
    const start = 2000;
    const step = 260;
    for (const [i, [label, value, amount]] of lines.entries()) {
      const yy = col.y + i * lh;
      const a = this.place(
        pixelText(this, col.x + 2 * u, yy, label, { color: COLORS.dim, originX: 0, originY: 0 }),
      );
      const b = this.place(
        pixelText(this, col.x + col.w - 2 * u, yy, value, {
          bold: true,
          originX: 1,
          originY: 0,
          color: amount > 0 ? COLORS.white : 0xff_a0_88,
        }),
      );
      a.setAlpha(0);
      b.setAlpha(0);
      this.time.delayedCall(start + i * step, () => {
        a.setAlpha(1);
        const s = b.scaleX;
        b.setAlpha(1).setScale(s * 1.6);
        this.tweens.add({ targets: b, scale: s, duration: 220, ease: "Back.Out" });
        sfx("sfx.dna.tick", "sfx.mote", { volume: 0.4, rate: 1.1 + i * 0.08 });
      });
    }
    col.y += lines.length * lh + 3 * u;
    const totalY = col.y + 7 * u;
    const counter = new DnaCounter(this, 0, totalY, 0, compact ? 1 : 2);
    counter.setLabel("+0");
    const placeCounter = () => {
      counter.root.x = Math.round(cx + counter.width / 2);
    };
    placeCounter();
    this.place(counter.root);
    counter.root.setAlpha(0);
    col.y += (compact ? 14 : 20) * u;
    const bank = this.place(
      pixelText(this, cx, col.y, `BANK ${formatDna(result.balance - d.total)}`, {
        color: COLORS.dim,
        originY: 0,
      }),
    );
    col.y += bank.height + 2 * u;
    const cap = this.place(
      pixelText(this, cx, col.y, `MAX ${DNA_MAX_BEFORE_RESISTANCE} BEFORE RESISTANCE`, {
        color: COLORS.dim,
        originY: 0,
        maxWidth: col.w,
        align: 1,
      }),
    );
    cap.setAlpha(0.7);
    col.y += cap.height + 4 * u;
    const totalAt = start + lines.length * step + 150;
    const countMs = Math.min(1400, 500 + d.total * 6);
    this.time.delayedCall(totalAt, () => {
      counter.root.setAlpha(1);
      const state = { v: 0 };
      let last = -1;
      this.tweens.add({
        targets: state,
        v: d.total,
        duration: countMs,
        ease: "Cubic.Out",
        onUpdate: () => {
          const n = Math.round(state.v);
          if (n !== last) {
            last = n;
            counter.setLabel(`+${formatDna(n)}`);
            placeCounter();
            counter.root.setScale(1.08);
            sfx("sfx.dna.tick", "sfx.mote", {
              volume: 0.22,
              rate: 1.2 + Math.min(1, n / Math.max(1, d.total)),
            });
            bank.setText(`BANK ${formatDna(result.balance - d.total + n)}`);
          }
        },
        onComplete: () => {
          counter.pulse(0xff_ff_ff);
          counter.root.setScale(1);
          services.audio.play("sfx.draft.pick.rare", { volume: 0.7 });
          haptic([10, 20, 10]);
          const m = counter.root.getWorldTransformMatrix();
          burst(
            this,
            m.tx - counter.width / 2,
            m.ty,
            [COLORS.gold, 0xff_9e_f2, 0xff_ff_ff],
            24,
            180,
          );
          if (this.revealQueue.length === 0) {
            this.settleSpeed();
          }
        },
      });
    });
    return totalAt + countMs;
  }

  private nextReveal(): void {
    this.settleSpeed();
    const unlock = this.revealQueue.shift();
    if (!unlock) {
      this.revealing = false;
      return;
    }
    this.revealing = true;
    const L = services.layout;
    const u = L.ui;
    const text = describeUnlock(unlock);
    const layer = this.view.pin(this.add.container(0, 0).setDepth(100));
    const shade = this.add.rectangle(0, 0, L.w, L.h, 0x02_05_06, 0.78).setOrigin(0, 0);
    shade.setInteractive();
    const cw = Math.min(180, L.uiW - 24);
    const cx = L.w / 2;
    const cy = L.h / 2;
    const card = this.add.container(cx, cy);
    let y = 8 * u;
    const kind = pixelText(this, 0, y, text.kind, {
      bold: true,
      outline: true,
      color: text.color,
      originY: 0,
    });
    y += kind.height + 5 * u;
    const parts: Array<Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject> = [
      kind,
    ];
    const iconKey = text.icon || "fx.skull";
    const art = text.icon ? services.art.get(text.icon) : null;
    const tex = art ? art.tex : iconKey;
    const fh = art ? art.fh : 8;
    const fw = art ? art.fw : 8;
    const s = Math.max(1, Math.floor((u * 30) / Math.max(fw, fh)));
    const icon = this.add.sprite(0, y + (fh * s) / 2, tex, 0).setScale(s);
    if (art?.anim) {
      icon.play(art.anim);
    }
    parts.push(icon);
    y += fh * s + 5 * u;
    const name = pixelText(this, 0, y, text.name.toUpperCase(), {
      size: 2,
      bold: true,
      outline: true,
      originY: 0,
      maxWidth: (cw - 12) * u,
      align: 1,
    });
    y += name.height + 3 * u;
    const detail = pixelText(this, 0, y, text.detail, {
      color: 0xd8_f3_ee,
      originY: 0,
      maxWidth: (cw - 14) * u,
      align: 1,
    });
    y += detail.height + 5 * u;
    const hint = pixelText(this, 0, y, L.touch ? "Tap" : "Press Enter", {
      color: COLORS.dim,
      originY: 0,
    });
    hint.setAlpha(0);
    y += hint.height + 6 * u;
    parts.push(name, detail, hint);
    const ch = Math.min(L.uiH - 12, Math.max(96, Math.ceil(y / u)));
    for (const o of parts) {
      o.y -= (ch / 2) * u;
    }
    this.tweens.add({
      targets: icon,
      y: icon.y - 2 * u,
      angle: 6,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.InOut",
    });
    const panel = nine(this, "ui.panel", 0, 0, cw, ch);
    panel.setTint(0xff_f0_d0);
    const rays = this.add
      .image(cx, cy, "fx.glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(text.color)
      .setDisplaySize(cw * u * 2.2, cw * u * 2.2)
      .setAlpha(0.45);
    card.add(panel);
    card.add(parts);
    layer.add([shade, rays, card]);
    card.setScale(0.2).setAngle(-12);
    shade.setAlpha(0);
    this.tweens.add({ targets: shade, alpha: 1, duration: 200 });
    this.tweens.add({ targets: card, scale: 1, angle: 0, duration: 520, ease: "Back.Out" });
    this.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
    this.tweens.add({ targets: hint, alpha: 0.9, delay: 700, duration: 300 });
    const flash = this.add
      .rectangle(0, 0, L.w, L.h, 0xff_ff_ff, 0.55)
      .setOrigin(0, 0)
      .setDepth(101);
    this.tweens.add({ targets: flash, alpha: 0, duration: 380, onComplete: () => flash.destroy() });
    sfx("sfx.unlock", "sfx.evolution.pick");
    haptic([20, 40, 60]);
    this.time.delayedCall(140, () =>
      burst(this, cx, cy, [text.color, 0xff_ff_ff, COLORS.gold], 34, 260),
    );
    let done = false;
    const advance = () => {
      if (done) {
        return;
      }
      done = true;
      this.advanceReveal = null;
      services.audio.play("sfx.ui.click", { volume: 0.6 });
      this.tweens.add({
        targets: card,
        scale: 0.1,
        alpha: 0,
        angle: 10,
        duration: 220,
        ease: "Quad.In",
      });
      this.tweens.add({
        targets: [shade, rays],
        alpha: 0,
        duration: 240,
        onComplete: () => {
          layer.destroy();
          if (this.revealQueue.length > 0) {
            this.time.delayedCall(120, () => this.nextReveal());
          } else {
            this.revealing = false;
          }
        },
      });
    };
    this.time.delayedCall(450, () => {
      shade.once("pointerdown", advance);
      this.advanceReveal = advance;
    });
    this.time.delayedCall(4200, advance);
  }
}
