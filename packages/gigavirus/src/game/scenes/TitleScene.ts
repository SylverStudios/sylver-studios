import Phaser from "phaser";
import { STAGES } from "../../sim/stages.ts";
import { DishBackground } from "../render/background.ts";
import { affordableGenes } from "../../sim/meta/genes.ts";
import { FEATS } from "../../sim/meta/feats.ts";
import { activeModifiers } from "../../sim/meta/resistance.ts";
import { strainById } from "../../sim/meta/strains.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { DnaCounter, ensureMetaTextures, goScene, sfx } from "../ui/metaUi.ts";
import { COLORS, MenuNav, PixelButton, pixelText } from "../ui/widgets.ts";
import { TAGLINE, logoScale } from "./PreloadScene.ts";
import { transitionBusy, transitionTo } from "./TransitionScene.ts";

const DRIFTERS = [
  "mob.dish.coccus",
  "mob.dish.bacillus",
  "mob.dish.vibrio",
  "mob.dish.paramecium",
  "mob.dish.amoeba",
  "mob.dish.rotifer",
  "mob.dish.mote",
  "mob.dish.coccus",
  "mob.dish.vibrio",
];

interface Drifter {
  body: Phaser.GameObjects.Image;
  outline: Phaser.GameObjects.Image | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  scale: number;
}

function resistanceLabel(): string {
  const meta = services.save.data.meta;
  return meta.resistance > 0 ? `LEVEL ${meta.resistance}/${meta.resistanceMax}` : "OFF";
}

export class TitleScene extends Phaser.Scene {
  private bg!: DishBackground;
  private drifters: Array<Drifter> = [];
  private logo!: Phaser.GameObjects.Image | Phaser.GameObjects.BitmapText;
  private logoBase = 1;
  private t = 0;
  private leaving = false;

  constructor() {
    super("Title");
  }

  create(): void {
    this.leaving = false;
    this.t = 0;
    this.drifters = [];
    const stage = STAGES[0];
    if (!stage) {
      return;
    }
    this.bg = new DishBackground(this, stage);
    this.bg.state.zoom = 1.6;
    this.spawnDrifters();
    this.build();
    services.audio.music("music.title", 1.6);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.rebuild, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.rebuild, this);
      this.input.keyboard?.removeAllListeners();
    });
  }

  private readonly rebuild = (): void => {
    this.scene.restart();
  };

  private spawnDrifters(): void {
    const L = services.layout;
    for (const key of DRIFTERS) {
      const art = services.art.get(key);
      const scale = Math.max(1, Math.round(L.ui * (0.4 + Math.random() * 0.5)));
      const outline = art.outline
        ? this.add
            .image(0, 0, art.outline)
            .setTint(Math.random() < 0.5 ? COLORS.aqua : COLORS.danger)
        : null;
      outline?.setOrigin(
        (art.originX * art.fw + art.outlinePad) / (art.fw + art.outlinePad * 2),
        (art.originY * art.fh + art.outlinePad) / (art.fh + art.outlinePad * 2),
      );
      outline?.setAlpha(0.55);
      const body = this.add.image(0, 0, art.tex).setOrigin(art.originX, art.originY).setAlpha(0.75);
      const a = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * 10;
      this.drifters.push({
        body,
        outline,
        x: Math.random() * L.w,
        y: Math.random() * L.h,
        vx: Math.cos(a) * speed * L.dpr,
        vy: Math.sin(a) * speed * L.dpr,
        phase: Math.random() * Math.PI * 2,
        scale,
      });
    }
  }

  private build(): void {
    const L = services.layout;
    const u = L.ui;
    const safe = L.safe;
    const portrait = L.portrait;
    const shade = this.add.image(0, 0, "fx.vignette").setOrigin(0, 0).setDisplaySize(L.w, L.h);
    void shade;
    const tagline = pixelText(this, L.w / 2, 0, TAGLINE, {
      size: 1,
      outline: true,
      color: 0xbf_e9_e0,
      maxWidth: Math.min(L.w * 0.86, 260 * u),
      align: 1,
      originY: 0,
    });
    const hasLogo = this.textures.exists("ui.logo");
    const logoFh = hasLogo ? services.art.get("ui.logo").fh : 30 * u;
    this.logoBase = hasLogo ? logoScale(portrait ? 0.86 : 0.6) : 1;
    const rowSpace = 6 * u;
    const blockH = 99 * u + rowSpace * 2;
    const footTop = L.h - safe.bottom - 16 * u;
    const spare = (): number =>
      footTop - safe.top - 4 * u - logoFh * this.logoBase - 7 * u - tagline.height - blockH;
    while (!portrait && hasLogo && spare() < 0 && this.logoBase > 1) {
      this.logoBase--;
    }
    const logoH = logoFh * this.logoBase;
    const free = Math.max(0, spare());
    const logoY = portrait ? L.h * 0.26 : safe.top + 4 * u + free * 0.45 + logoH / 2;
    const glow = this.add.image(L.w / 2, logoY, "fx.glow").setBlendMode(Phaser.BlendModes.ADD);
    glow
      .setTint(COLORS.magenta)
      .setAlpha(0.2)
      .setDisplaySize(Math.min(L.w, 360 * u) * 0.95, 90 * u);
    if (hasLogo) {
      this.logo = this.add.image(L.w / 2, logoY, "ui.logo").setScale(this.logoBase);
    } else {
      this.logoBase = u * 4;
      this.logo = pixelText(this, L.w / 2, logoY, "GIGAVIRUS", {
        size: 4,
        bold: true,
        outline: true,
        color: COLORS.magenta,
      });
    }
    tagline.y = Math.round(logoY + logoH / 2 + 5 * u);
    this.children.bringToTop(tagline);

    const items: Array<PixelButton> = [];
    const smallW = Math.min(78, Math.floor((L.uiW - 16) / 2) - 2);
    const bw = smallW * 2 + 4;
    const afterTag = tagline.y + tagline.height + 13 * u;
    const startY = portrait ? Math.max(L.h * 0.52, afterTag) : afterTag + free * 0.2;
    const gap = 18 * u + rowSpace;
    const play = new PixelButton(this, L.w / 2, startY, "PLAY", () => this.play(), {
      width: bw,
      height: 22,
      size: 2,
      color: 0xff_b8_f7,
    });
    items.push(play);

    const rowY = startY + 28 * u;
    const off = (smallW / 2 + 2) * u;
    const meta = services.save.data.meta;
    const affordable = affordableGenes(meta);
    const newStrain = meta.strains.some(
      (id) => id !== "classic" && !meta.seenUnlocks.includes(`strain:${id}`),
    );
    const newMutation = FEATS.some(
      (f) => meta.feats.includes(f.id) && !meta.seenUnlocks.includes(`mut:${f.unlocks}`),
    );
    const bank = new PixelButton(
      this,
      L.w / 2 - off,
      rowY,
      "GENE BANK",
      () => this.go("GeneBank"),
      { width: smallW, badge: affordable > 0 ? `${affordable} READY` : undefined },
    );
    const strains = new PixelButton(
      this,
      L.w / 2 + off,
      rowY,
      "STRAINS",
      () => this.go("Strains"),
      { width: smallW, badge: newStrain ? "NEW" : undefined },
    );
    const codex = new PixelButton(
      this,
      L.w / 2 - off,
      rowY + gap,
      "CODEX",
      () => this.go("Codex"),
      {
        width: smallW,
        badge: newMutation ? "NEW" : undefined,
      },
    );
    const settings = new PixelButton(
      this,
      L.w / 2 + off,
      rowY + gap,
      "SETTINGS",
      () => this.openSettings(),
      { width: smallW },
    );
    items.push(bank, strains, codex, settings);
    const strain = strainById(meta.strain);
    const loadY = rowY + gap * 2;
    const strainBtn = new PixelButton(
      this,
      L.w / 2 - off,
      loadY,
      strain.name.toUpperCase(),
      () => this.go("Strains"),
      { width: smallW, color: strain.colors[1] ?? COLORS.pink, badge: "STRAIN" },
    );
    const resLocked = meta.resistanceMax <= 0;
    const resBtn: PixelButton = new PixelButton(
      this,
      L.w / 2 + off,
      loadY,
      resLocked ? "RESISTANCE" : resistanceLabel(),
      () => this.cycleResistance(resBtn),
      {
        width: smallW,
        locked: resLocked,
        tag: resLocked ? "Win a run to unlock" : undefined,
        badge: resLocked ? "WIN A RUN" : "RESISTANCE",
        color: meta.resistance > 0 ? 0xff_a0_88 : undefined,
      },
    );
    items.push(strainBtn, resBtn);
    this.resInfo = pixelText(this, L.w / 2, loadY + 10 * u, "", {
      size: 1,
      outline: true,
      originY: 0,
      color: 0xff_a0_88,
      maxWidth: Math.min(L.w * 0.9, 300 * u),
      align: 1,
    });
    this.updateResInfo();
    for (const [i, b] of items.entries()) {
      const y = b.y;
      b.setAlpha(0);
      b.y = y + 10 * u;
      this.tweens.add({
        targets: b,
        alpha: 1,
        y,
        delay: 200 + i * 70,
        duration: 420,
        ease: "Back.Out",
      });
    }
    new MenuNav(this, items);
    this.input.keyboard?.on("keydown-ENTER", () => {
      if (!services.audio.isUnlocked) {
        this.play();
      }
    });

    const s = services.save.data.stats;
    const foot =
      s.runs > 0
        ? `BEST ${s.bestScore.toLocaleString("en-US")}   RUNS ${s.runs}   WINS ${s.wins}`
        : "A VIRUS IN A PETRI DISH";
    this.buildDna();
    pixelText(this, L.w / 2, L.h - safe.bottom - 10 * u, foot, {
      size: 1,
      outline: true,
      color: COLORS.dim,
    });
  }

  private resInfo: Phaser.GameObjects.BitmapText | null = null;

  private buildDna(): void {
    ensureMetaTextures(this);
    const L = services.layout;
    const u = L.ui;
    const meta = services.save.data.meta;
    const result = run.result;
    const earned = result && result.ending === "quit" ? result.dna.total : 0;
    const counter = new DnaCounter(
      this,
      L.w - L.safe.right - 8 * u,
      L.safe.top + 12 * u,
      meta.dna - earned,
      1,
    );
    counter.root.setAlpha(0);
    this.tweens.add({ targets: counter.root, alpha: 1, delay: 300, duration: 300 });
    if (earned > 0) {
      run.result = null;
      this.time.delayedCall(700, () => {
        const pop = pixelText(this, counter.root.x, counter.root.y + 12 * u, `+${earned} DNA`, {
          bold: true,
          outline: true,
          color: COLORS.gold,
          originX: 1,
        });
        this.tweens.add({ targets: pop, y: pop.y + 6 * u, alpha: 0, delay: 900, duration: 600 });
        counter.set(meta.dna, 900, () =>
          sfx("sfx.dna.tick", "sfx.mote", { volume: 0.3, rate: 1.5 }),
        );
        counter.pulse();
      });
    }
  }

  private updateResInfo(): void {
    const meta = services.save.data.meta;
    const mods = activeModifiers(meta.resistance);
    const latest = mods.at(-1);
    const dna = `DNA x${(1 + 0.25 * meta.resistance).toFixed(2)}`;
    this.resInfo?.setText(
      !latest
        ? ""
        : mods.length === 1
          ? `${latest.modifier}. ${dna}`
          : `${latest.modifier} + ${mods.length - 1} more. ${dna}`,
    );
  }

  private cycleResistance(btn: PixelButton): void {
    const meta = services.save.data.meta;
    meta.resistance = meta.resistance >= meta.resistanceMax ? 0 : meta.resistance + 1;
    services.save.save();
    btn.label.setText(resistanceLabel());
    if (meta.resistance > 0) {
      services.audio.play("sfx.enemy.alert", { volume: 0.5, rate: 0.8 + meta.resistance * 0.08 });
    }
    this.updateResInfo();
  }

  private go(key: string): void {
    if (this.leaving || transitionBusy()) {
      return;
    }
    this.leaving = true;
    goScene(this, key);
  }

  private play(): void {
    if (this.leaving || transitionBusy()) {
      return;
    }
    this.leaving = true;
    services.audio.play("sfx.stage.intro", { volume: 0.4, rate: 1.4 });
    transitionTo(this, () => this.scene.start("Play"));
  }

  private openSettings(): void {
    this.scene.launch("Settings", { from: "Title" });
    this.scene.bringToTop("Settings");
    this.scene.pause();
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t += dt;
    const L = services.layout;
    const s = this.bg.state;
    s.camX = Math.sin(this.t * 0.05) * 420;
    s.camY = Math.cos(this.t * 0.04) * 380;
    if (this.logo) {
      const k = Math.sin(this.t * 2.2) * 0.02;
      this.logo.setScale(this.logoBase * (1 + k), this.logoBase * (1 - k));
    }
    for (const d of this.drifters) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const pad = 80 * L.dpr;
      if (d.x < -pad) {
        d.x = L.w + pad;
      }
      if (d.x > L.w + pad) {
        d.x = -pad;
      }
      if (d.y < -pad) {
        d.y = L.h + pad;
      }
      if (d.y > L.h + pad) {
        d.y = -pad;
      }
      const wob = Math.sin(this.t * 2 + d.phase) * 0.04;
      const ang = Math.atan2(d.vy, d.vx);
      d.body
        .setPosition(d.x, d.y)
        .setRotation(ang)
        .setScale(d.scale * (1 + wob), d.scale * (1 - wob));
      d.outline
        ?.setPosition(d.x, d.y)
        .setRotation(ang)
        .setScale(d.scale * (1 + wob), d.scale * (1 - wob));
    }
  }
}
