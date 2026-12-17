import Phaser from "phaser";
import { STRAINS, unlockLabel } from "../../sim/meta/strains.ts";
import type { StrainDef } from "../../sim/meta/strains.ts";
import { haptic, services } from "../services.ts";
import { MenuBackdrop, burst, ensureMetaTextures, goScene, menuHeader } from "../ui/metaUi.ts";
import { MenuView } from "../ui/menuView.ts";
import { COLORS, badgeChip, bindPress, nine, pixelText } from "../ui/widgets.ts";
import { transitionBusy } from "./TransitionScene.ts";

interface Card {
  def: StrainDef;
  root: Phaser.GameObjects.Container;
  panel: Phaser.GameObjects.NineSlice;
  body: Phaser.GameObjects.Sprite;
  badge: Phaser.GameObjects.BitmapText;
  unlocked: boolean;
  spin: number;
}

export class StrainsScene extends Phaser.Scene {
  private backdrop!: MenuBackdrop;
  private view!: MenuView;
  private cards: Array<Card> = [];
  private focus = 0;
  private leaving = false;
  private t = 0;

  constructor() {
    super("Strains");
  }

  create(): void {
    this.cards = [];
    this.leaving = false;
    this.t = 0;
    ensureMetaTextures(this);
    const L = services.layout;
    const u = L.ui;
    this.backdrop = new MenuBackdrop(this);
    this.view = new MenuView(this);
    const header = menuHeader(this, "STRAINS", COLORS.pink, () => this.back(), null);
    const meta = services.save.data.meta;
    const cols = L.uiW >= 440 ? 4 : 2;
    const rows = Math.ceil(STRAINS.length / cols);
    const gap = 5;
    const top = header.bottom + 6 * u;
    const bottom = L.h - L.safe.bottom - 14 * u;
    const availH = Math.floor((bottom - top) / u);
    const fitH = Math.floor((availH - (rows - 1) * gap) / rows);
    const side = fitH < 130;
    const cw = Math.min(side ? 176 : 112, Math.floor((L.uiW - 12 - (cols - 1) * gap) / cols));
    const ch = Math.min(side ? 100 : 176, fitH);
    const gx = L.w / 2 - ((cols * cw + (cols - 1) * gap) * u) / 2;
    const gy = top + Math.max(0, (bottom - top - (rows * ch + (rows - 1) * gap) * u) / 2);
    for (const [i, def] of STRAINS.entries()) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = gx + (col * (cw + gap) + cw / 2) * u;
      const y = gy + (row * (ch + gap) + ch / 2) * u;
      this.cards.push(this.makeCard(def, i, x, y, cw, ch, meta.strains.includes(def.id), side));
    }
    const hint = pixelText(
      this,
      L.w / 2,
      L.h - L.safe.bottom - 7 * u,
      L.touch ? "Tap a strain to play as it" : "Click a strain, or arrows + Enter",
      { color: COLORS.dim, outline: true },
    );
    hint.setAlpha(0);
    this.tweens.add({ targets: hint, alpha: 0.9, delay: 500, duration: 400 });
    this.focus = Math.max(
      0,
      STRAINS.findIndex((s) => s.id === meta.strain),
    );
    this.paint();
    for (const def of STRAINS) {
      const key = `strain:${def.id}`;
      if (meta.strains.includes(def.id) && !meta.seenUnlocks.includes(key)) {
        meta.seenUnlocks.push(key);
      }
    }
    services.save.save();
    const kb = this.input.keyboard;
    kb?.on("keydown", (ev: KeyboardEvent) => {
      if (
        ev.code === "ArrowLeft" ||
        ev.code === "KeyA" ||
        ev.code === "ArrowUp" ||
        ev.code === "KeyW"
      ) {
        this.move(-1);
      } else if (
        ev.code === "ArrowRight" ||
        ev.code === "KeyD" ||
        ev.code === "ArrowDown" ||
        ev.code === "KeyS"
      ) {
        this.move(1);
      } else if (ev.code === "Enter" || ev.code === "Space") {
        this.choose(this.focus);
      } else if (ev.code === "Escape") {
        this.back();
      }
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, this.rebuild, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.rebuild, this);
      this.input.keyboard?.removeAllListeners();
    });
    this.view.fit();
  }

  private readonly rebuild = (): void => {
    this.scene.restart();
  };

  private makeCard(
    def: StrainDef,
    i: number,
    x: number,
    cardY: number,
    cw: number,
    ch: number,
    unlocked: boolean,
    side: boolean,
  ): Card {
    const u = services.layout.ui;
    const meta = services.save.data.meta;
    const panel = nine(this, "ui.panel", 0, 0, cw, ch);
    const parts: Array<Phaser.GameObjects.GameObject> = [panel];
    const accent = def.colors[1] ?? COLORS.pink;
    const glow = this.add
      .image(0, 0, "fx.glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(def.colors[0] ?? COLORS.magenta)
      .setAlpha(unlocked ? 0.35 : 0.05);
    const art = services.art.get(`player.${def.id}.t2`);
    const bodyPx = side ? Math.min(44, ch * 0.5) : Math.min(56, ch * 0.32);
    const scale = Math.max(1, Math.round((bodyPx * u) / art.fh));
    const body = this.add.sprite(0, 0, art.tex, 0).setScale(scale);
    if (art.anim) {
      body.play(art.anim);
    }
    const bodyX = side ? -(cw / 2) * u + 28 * u : 0;
    const bodyY = side ? -6 * u : -(ch / 2) * u + 6 * u + (art.fh * scale) / 2;
    body.setPosition(bodyX, bodyY);
    glow.setPosition(bodyX, bodyY).setDisplaySize(art.fh * scale * 1.9, art.fh * scale * 1.9);
    parts.push(glow, body);
    if (!unlocked) {
      body.setTintMode(Phaser.TintModes.FILL).setTint(0x08_14_14);
      body.setAlpha(0.9);
      const lock = this.add.image(bodyX, bodyY, "fx.lock").setScale(u * 2);
      parts.push(lock);
    }
    const textX = side ? -(cw / 2) * u + 56 * u : 0;
    const inner = side ? (cw - 62) * u : (cw - 10) * u;
    const originX = side ? 0 : 0.5;
    const align = side ? 0 : 1;
    let y = side ? -(ch / 2) * u + 6 * u : bodyY + (art.fh * scale) / 2 + 4 * u;
    const name = pixelText(this, textX, y, unlocked ? def.name.toUpperCase() : "???", {
      bold: true,
      outline: true,
      color: unlocked ? accent : COLORS.dim,
      originX,
      originY: 0,
    });
    y += name.height + 1 * u;
    parts.push(name);
    const tag = pixelText(this, textX, y, unlocked ? def.tagline : "Locked", {
      color: COLORS.dim,
      originX,
      originY: 0,
      maxWidth: inner,
      align,
    });
    const tagStep = tag.height + (side ? 2 : 4) * u;
    y += tagStep;
    parts.push(tag);
    if (unlocked) {
      const lines: Array<Phaser.GameObjects.BitmapText> = [];
      for (const rule of def.rules) {
        const t = pixelText(this, textX, y, rule, {
          color: 0xd8_f3_ee,
          originX,
          originY: 0,
          maxWidth: inner,
          align,
        });
        y += t.height + (side ? 0 : 2) * u;
        lines.push(t);
      }
      if (side && y > (ch / 2 - 5) * u) {
        tag.setVisible(false);
        for (const t of lines) {
          t.y -= tagStep;
        }
      }
      parts.push(...lines);
    } else {
      const t = pixelText(this, textX, y, `Unlock: ${unlockLabel(def)}`, {
        color: COLORS.gold,
        originX,
        originY: 0,
        maxWidth: inner,
        align,
      });
      parts.push(t);
    }
    const badgeY = side ? name.y + name.height / 2 : (ch / 2 - 9) * u;
    const badge = pixelText(this, side ? (cw / 2 - 6) * u : 0, badgeY, "", {
      bold: true,
      outline: true,
      originX: side ? 1 : 0.5,
    });
    parts.push(badge);
    if (unlocked && !meta.seenUnlocks.includes(`strain:${def.id}`) && def.id !== "classic") {
      const fresh = badgeChip(this, (cw / 2 - 4) * u, -(ch / 2) * u, "NEW");
      this.tweens.add({ targets: fresh, alpha: 0.4, duration: 500, yoyo: true, repeat: -1 });
      parts.push(fresh);
    }
    const root = this.add.container(x, cardY, parts);
    root.setSize(cw * u, ch * u);
    root.setInteractive({ useHandCursor: unlocked });
    root.on("pointerover", () => this.setFocus(i, false));
    bindPress(root, () => this.choose(i), {
      onDown: () => root.setScale(0.95),
      onRelease: () => root.setScale(1),
    });
    root.setAlpha(0);
    root.setScale(0.7);
    this.tweens.add({
      targets: root,
      alpha: 1,
      scale: 1,
      delay: 120 + i * 80,
      duration: 380,
      ease: "Back.Out",
    });
    return { def, root, panel, body, badge, unlocked, spin: i * 1.3 };
  }

  private paint(): void {
    const meta = services.save.data.meta;
    for (const [i, c] of this.cards.entries()) {
      const selected = meta.strain === c.def.id;
      const focused = i === this.focus;
      c.panel.setTint(
        !c.unlocked ? 0x7a_8c_8a : selected ? 0xff_e6_a8 : focused ? 0xc8_ff_f2 : 0xff_ff_ff,
      );
      c.badge.setText(!c.unlocked ? "LOCKED" : selected ? "SELECTED" : "SELECT");
      c.badge.setTint(!c.unlocked ? 0x5b_6f_6c : selected ? COLORS.gold : COLORS.dim);
    }
  }

  private move(d: number): void {
    this.setFocus((this.focus + d + this.cards.length) % this.cards.length, true);
  }

  private setFocus(i: number, sound: boolean): void {
    if (i === this.focus) {
      return;
    }
    this.focus = i;
    if (sound || this.cards[i]?.unlocked) {
      services.audio.play("sfx.draft.hover", { volume: 0.45 });
    }
    this.paint();
  }

  private choose(i: number): void {
    const card = this.cards[i];
    if (!card || this.leaving) {
      return;
    }
    this.focus = i;
    if (!card.unlocked) {
      services.audio.play("sfx.ui.deny");
      const x = card.root.x;
      this.tweens.add({
        targets: card.root,
        x: x + 3 * services.layout.ui,
        duration: 40,
        yoyo: true,
        repeat: 2,
        onComplete: () => {
          card.root.x = x;
        },
      });
      this.paint();
      return;
    }
    const meta = services.save.data.meta;
    const changed = meta.strain !== card.def.id;
    meta.strain = card.def.id;
    services.save.save();
    this.paint();
    services.audio.play(changed ? "sfx.evolution.pick" : "sfx.ui.click", { volume: 0.8 });
    haptic([10, 20, 10]);
    this.tweens.add({
      targets: card.root,
      scaleX: { from: 1.12, to: 1 },
      scaleY: { from: 0.9, to: 1 },
      duration: 340,
      ease: "Back.Out",
    });
    this.tweens.add({
      targets: card.body,
      scale: { from: card.body.scale * 1.4, to: card.body.scale },
      duration: 420,
      ease: "Back.Out",
    });
    const m = card.body.getWorldTransformMatrix();
    burst(this, m.tx, m.ty, card.def.colors, 26, 200);
    card.badge.setScale(services.layout.ui * 1.8);
    this.tweens.add({
      targets: card.badge,
      scale: services.layout.ui,
      duration: 300,
      ease: "Back.Out",
    });
  }

  update(_t: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t += dt;
    this.backdrop.update(dt);
    const meta = services.save.data.meta;
    for (const c of this.cards) {
      const selected = meta.strain === c.def.id;
      c.spin += dt * (selected ? 0.9 : 0.25);
      c.body.setRotation(c.unlocked ? c.spin : 0);
    }
  }

  private back(): void {
    if (this.leaving || transitionBusy()) {
      return;
    }
    this.leaving = true;
    services.audio.play("sfx.ui.back");
    goScene(this, "Title");
  }
}
