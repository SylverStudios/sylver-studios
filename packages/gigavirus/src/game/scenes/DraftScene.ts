import Phaser from "phaser";
import { stackOf } from "../../sim/mutations.ts";
import type { MutationDef, Rarity } from "../../sim/mutations.ts";
import { run } from "../run.ts";
import { haptic, services } from "../services.ts";
import { COLORS, nine, pixelText, titleRoom } from "../ui/widgets.ts";
import { activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

export type DraftKind = "draft" | "evolution";

const RARITY_COLOR: Record<Rarity, number> = {
  common: COLORS.common,
  rare: COLORS.rare,
  epic: COLORS.epic,
  evolution: COLORS.evolution,
};

interface Card {
  def: MutationDef;
  root: Phaser.GameObjects.Container;
  panel: Phaser.GameObjects.NineSlice;
  glow: Phaser.GameObjects.Image;
  homeX: number;
  homeY: number;
  focus: number;
}

export class DraftScene extends Phaser.Scene {
  private kind: DraftKind = "draft";
  private cards: Array<Card> = [];
  private index = -1;
  private armed = false;
  private picked = false;
  private t = 0;
  private chrome: Array<Phaser.GameObjects.BitmapText> = [];
  private dim: Phaser.GameObjects.Rectangle | null = null;

  constructor() {
    super("Draft");
  }

  private get play(): PlayScene | null {
    return activePlay();
  }

  init(data: { kind?: DraftKind }): void {
    this.kind = data.kind ?? "draft";
  }

  create(): void {
    this.cards = [];
    this.index = -1;
    this.armed = false;
    this.picked = false;
    this.t = 0;
    this.chrome = [];
    this.dim = null;
    const sim = run.sim;
    const play = this.play;
    if (!sim || !play) {
      this.scene.stop();
      return;
    }
    const offers = this.kind === "evolution" ? sim.beginEvolution() : sim.rollDraft();
    if (offers.length === 0) {
      if (this.kind === "evolution") {
        play.evolutionPicked("");
      } else {
        play.onDraftPicked("", false);
      }
      this.scene.stop();
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const evo = this.kind === "evolution";
    const dim = this.add
      .rectangle(0, 0, L.w, L.h, evo ? 0x0b_04_10 : 0x01_07_08, evo ? 0.74 : 0.55)
      .setOrigin(0, 0);
    dim.setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 260 });
    const top = L.safe.top + (L.portrait ? 40 : 22) * u;
    const title = pixelText(this, L.w / 2, top, evo ? "EVOLVE" : "MUTATE", {
      size: 3,
      bold: true,
      outline: true,
      color: evo ? COLORS.evolution : COLORS.pink,
      fit: titleRoom(),
    });
    const sub = pixelText(
      this,
      L.w / 2,
      top + 20 * u,
      evo
        ? `Pick 1 of ${offers.length} and heal 1 Capsid`
        : `Growth level ${sim.player.level - sim.pendingLevels + 1}: pick 1 of ${offers.length}`,
      {
        size: 1,
        outline: true,
        color: COLORS.dim,
      },
    );
    for (const [i, o] of [title, sub].entries()) {
      const y = o.y;
      o.setAlpha(0);
      o.y = y - 10 * u;
      this.tweens.add({ targets: o, alpha: 1, y, delay: i * 80, duration: 300, ease: "Back.Out" });
    }

    const horizontal = L.w / L.h > 1.05;
    const n = offers.length;
    const hintY = L.h - L.safe.bottom - 12 * u;
    const regionTop = sub.y + sub.height / 2 + 10 * u;
    const regionBottom = hintY - 16 * u;
    const regionH = Math.max(40 * u, regionBottom - regionTop) / u;
    const gap = 8;
    let cw: number;
    let ch: number;
    if (horizontal) {
      cw = Math.min(108, Math.floor((L.uiW - 24 - (n - 1) * gap) / n));
      ch = Math.min(150, Math.floor(regionH));
    } else {
      cw = Math.min(210, L.uiW - 16);
      ch = Math.min(96, Math.floor((regionH - (n - 1) * gap) / n));
    }
    const midY = Math.round((regionTop + regionBottom) / 2);
    for (const [i, def] of offers.entries()) {
      const hx = horizontal ? L.w / 2 + (i - (n - 1) / 2) * (cw + gap) * u : L.w / 2;
      const hy = horizontal ? midY : midY + (i - (n - 1) / 2) * (ch + gap) * u;
      this.cards.push(this.makeCard(def, i, hx, hy, cw, ch, horizontal));
    }
    const hint = pixelText(
      this,
      L.w / 2,
      hintY,
      L.touch ? "Tap a card" : `Click, or press 1-${n}`,
      {
        size: 1,
        outline: true,
        color: COLORS.dim,
      },
    );
    this.chrome = [title, sub, hint];
    this.dim = dim;
    hint.setAlpha(0);
    this.tweens.add({ targets: hint, alpha: 0.9, delay: 600, duration: 400 });
    this.time.delayedCall(420, () => {
      this.armed = true;
    });
    if (Number.isFinite(services.autoDraft)) {
      const choice = ((run.sim?.seed ?? 0) + (run.sim?.player.level ?? 0)) % this.cards.length;
      this.time.delayedCall(services.autoDraft, () => this.setFocus(choice));
      this.time.delayedCall(services.autoDraft + 450, () => this.pick(choice));
    }
    const kb = this.input.keyboard;
    if (kb) {
      kb.on("keydown", (ev: KeyboardEvent) => {
        const num = Number.parseInt(ev.key, 10);
        if (num >= 1 && num <= this.cards.length) {
          this.pick(num - 1);
        } else if (
          ev.code === "ArrowLeft" ||
          ev.code === "ArrowUp" ||
          ev.code === "KeyA" ||
          ev.code === "KeyW"
        ) {
          this.moveFocus(-1);
        } else if (
          ev.code === "ArrowRight" ||
          ev.code === "ArrowDown" ||
          ev.code === "KeyD" ||
          ev.code === "KeyS"
        ) {
          this.moveFocus(1);
        } else if ((ev.code === "Enter" || ev.code === "Space") && this.index >= 0) {
          this.pick(this.index);
        }
      });
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
  }

  private makeCard(
    def: MutationDef,
    i: number,
    hx: number,
    hy: number,
    cw: number,
    ch: number,
    horizontal: boolean,
  ): Card {
    const u = services.layout.ui;
    const sim = run.sim;
    const color = RARITY_COLOR[def.rarity];
    const glow = this.add.image(0, 0, "fx.glow").setBlendMode(Phaser.BlendModes.ADD).setTint(color);
    glow.setDisplaySize(cw * u * 1.5, ch * u * 1.5);
    glow.setAlpha(def.rarity === "common" ? 0.12 : 0.32);
    const panel = nine(this, "ui.panel", 0, 0, cw, ch);
    panel.setTint(
      def.rarity === "common"
        ? 0xff_ff_ff
        : Phaser.Display.Color.ValueToColor(color).lighten(25).color,
    );
    const icon = this.add.image(0, 0, services.art.get(`icon.mut.${def.id}`).tex);
    const parts: Array<Phaser.GameObjects.GameObject> = [glow, panel, icon];
    const stacks = sim ? stackOf(sim.stacks, def.id) : 0;
    const rarityText = def.rarity.toUpperCase();
    const level =
      def.maxStacks > 1
        ? stacks > 0
          ? `LV ${stacks + 1}/${def.maxStacks}`
          : "NEW"
        : stacks > 0
          ? ""
          : "NEW";
    const textColor = 0xd8_f3_ee;
    if (horizontal) {
      const inner = (cw - 12) * u;
      const name = pixelText(this, 0, 0, def.name.toUpperCase(), {
        bold: true,
        outline: true,
        maxWidth: inner,
        align: 1,
        originY: 0,
      });
      const rar = pixelText(this, 0, 0, rarityText, { color, originY: 0 });
      const desc = pixelText(this, 0, 0, def.short, {
        color: textColor,
        maxWidth: inner,
        align: 1,
        originY: 0,
      });
      const textH = name.height + 2 * u + rar.height + 6 * u + desc.height;
      const room = ch * u - 9 * u - 6 * u - 16 * u - textH;
      const iconScale = Math.max(1, Math.min(Math.round((u * 36) / 32), Math.floor(room / 32)));
      let y = -(ch / 2) * u + 9 * u;
      icon.setScale(iconScale);
      icon.setPosition(0, y + 16 * iconScale);
      y += 32 * iconScale + 6 * u;
      name.setY(Math.round(y));
      y += name.height + 2 * u;
      rar.setY(Math.round(y));
      y += rar.height + 6 * u;
      desc.setY(Math.round(y));
      parts.push(name, rar, desc);
      if (level) {
        parts.push(
          pixelText(this, 0, (ch / 2 - 9) * u, level, {
            bold: true,
            outline: true,
            color: level === "NEW" ? COLORS.gold : COLORS.aqua,
          }),
        );
      }
    } else {
      const iconScale = Math.max(1, Math.round((u * Math.min(ch * 0.55, 36)) / 32));
      icon.setScale(iconScale);
      icon.setPosition(-(cw / 2 - 8) * u + (32 * iconScale) / 2, 0);
      const tx = icon.x + (32 * iconScale) / 2 + 8 * u;
      const right = (cw / 2 - 7) * u;
      const name = pixelText(this, tx, 0, def.name.toUpperCase(), {
        bold: true,
        outline: true,
        originX: 0,
        originY: 0,
        maxWidth: right - tx,
      });
      const rar = pixelText(this, tx, 0, level ? `${rarityText}  ${level}` : rarityText, {
        color,
        originX: 0,
        originY: 0,
      });
      const desc = pixelText(this, tx, 0, def.short, {
        color: textColor,
        maxWidth: right - tx,
        originX: 0,
        originY: 0,
      });
      const total = name.height + 2 * u + rar.height + 4 * u + desc.height;
      let y = -total / 2;
      name.setY(Math.round(y));
      y += name.height + 2 * u;
      rar.setY(Math.round(y));
      y += rar.height + 4 * u;
      desc.setY(Math.round(y));
      parts.push(name, rar, desc);
    }
    const root = this.add.container(hx, hy + 60 * u, parts);
    root.setSize(cw * u, ch * u);
    root.setAlpha(0);
    root.setScale(0.6);
    root.setAngle((i - 1) * 6);
    this.tweens.add({
      targets: root,
      y: hy,
      alpha: 1,
      scale: 1,
      angle: 0,
      delay: 140 + i * 110,
      duration: 460,
      ease: "Back.Out",
      onStart: () => services.audio.play("sfx.draft.hover", { volume: 0.6, rate: 0.9 + i * 0.12 }),
    });
    root.setInteractive({ useHandCursor: true });
    root.on("pointerover", () => this.setFocus(i));
    root.on("pointerdown", () => this.setFocus(i));
    root.on("pointerup", () => this.pick(i));
    return { def, root, panel, glow, homeX: hx, homeY: hy, focus: 0 };
  }

  private moveFocus(d: number): void {
    const n = this.cards.length;
    this.setFocus(this.index < 0 ? (d > 0 ? 0 : n - 1) : (this.index + d + n) % n);
  }

  private setFocus(i: number): void {
    if (this.picked || i === this.index) {
      return;
    }
    this.index = i;
    services.audio.play("sfx.draft.hover", { volume: 0.5 });
  }

  private pick(i: number): void {
    if (!this.armed || this.picked) {
      return;
    }
    const card = this.cards[i];
    const play = this.play;
    if (!card || !play) {
      return;
    }
    this.picked = true;
    this.index = i;
    const evo = this.kind === "evolution";
    const rarity = card.def.rarity;
    services.audio.play(
      evo
        ? "sfx.evolution.pick"
        : rarity === "epic"
          ? "sfx.draft.pick.epic"
          : rarity === "rare"
            ? "sfx.draft.pick.rare"
            : "sfx.draft.pick.common",
    );
    haptic([12, 20, 30]);
    for (const [j, other] of this.cards.entries()) {
      if (j === i) {
        continue;
      }
      this.tweens.add({
        targets: other.root,
        alpha: 0,
        y: other.root.y + 40 * services.layout.ui,
        angle: (j - i) * 8,
        duration: 280,
        ease: "Quad.In",
      });
    }
    this.tweens.add({
      targets: this.chrome,
      alpha: 0,
      duration: 250,
    });
    const root = card.root;
    this.tweens.add({
      targets: root,
      scale: 1.12,
      duration: 140,
      ease: "Quad.Out",
      yoyo: false,
      onComplete: () => {
        this.tweens.add({
          targets: root,
          x: evo ? services.layout.w / 2 : run.playerScreenX,
          y: evo ? services.layout.h / 2 : run.playerScreenY,
          scale: 0.05,
          angle: 200,
          alpha: 0.4,
          duration: 380,
          ease: "Cubic.In",
          onComplete: () => {
            if (evo) {
              play.evolutionPicked(card.def.id);
            } else {
              play.onDraftPicked(card.def.id, false);
            }
            this.scene.stop();
          },
        });
      },
    });
    const dim = this.dim;
    if (dim) {
      this.tweens.add({ targets: dim, alpha: 0, delay: 250, duration: 300 });
    }
  }

  update(_t: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t += dt;
    for (const [i, c] of this.cards.entries()) {
      const target = i === this.index && !this.picked ? 1 : 0;
      c.focus += (target - c.focus) * Math.min(1, dt * 14);
      if (!this.picked && this.armed) {
        c.root.setScale(1 + c.focus * 0.06);
        c.root.y =
          c.homeY -
          c.focus * 4 * services.layout.ui +
          Math.sin(this.t * 2 + i) * services.layout.ui * 0.6;
      }
      const base = c.def.rarity === "common" ? 0.12 : 0.3;
      c.glow.setAlpha(base + c.focus * 0.25 + Math.sin(this.t * 3 + i) * 0.05);
    }
  }
}
