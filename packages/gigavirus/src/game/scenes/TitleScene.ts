import Phaser from "phaser";
import { STAGES } from "../../sim/stages.ts";
import { protoConfig } from "../../sim/proto/colony2.ts";
import { DishBackground } from "../render/background.ts";
import { affordableGenes } from "../../sim/meta/genes.ts";
import { FEATS } from "../../sim/meta/feats.ts";
import { activeModifiers } from "../../sim/meta/resistance.ts";
import { strainById } from "../../sim/meta/strains.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { DnaCounter, ensureMetaTextures, goScene, sfx } from "../ui/metaUi.ts";
import { COLORS, MenuNav, PixelButton, pixelText, touchUnits } from "../ui/widgets.ts";
import { TAGLINE, logoScale } from "./PreloadScene.ts";
import { colony3Start } from "./Colony3Scene.ts";
import { dish3Start } from "./Dish3Scene.ts";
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

const QUIET = 0x8c_a8_a3;

function drawPatch(g: Phaser.GameObjects.Graphics, text: Phaser.GameObjects.BitmapText): void {
  g.clear();
  if (!text.text) {
    return;
  }
  const u = services.layout.ui;
  const b = text.getBounds();
  const x = b.x - 6 * u;
  const y = b.y - 3 * u;
  const w = b.width + 12 * u;
  const h = b.height + 6 * u;
  g.fillStyle(0x03_0c_0e, 0.62);
  g.fillRect(x + u, y, w - 2 * u, h);
  g.fillRect(x, y + u, w, h - 2 * u);
}

function quietPatch(
  scene: Phaser.Scene,
  text: Phaser.GameObjects.BitmapText,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  drawPatch(g, text);
  scene.children.moveBelow(g, text);
  return g;
}

const RES_ON = 0xff_a0_88;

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
    if (services.protoParam === "dish3" && !services.protoUsed) {
      services.protoUsed = true;
      this.scene.start("Dish3", dish3Start());
      return;
    }
    if (services.protoParam === "colony3" && !services.protoUsed) {
      services.protoUsed = true;
      this.scene.start("Colony3", colony3Start());
      return;
    }
    if (services.protoParam === "colony2" && !services.protoUsed) {
      services.protoUsed = true;
      const s = services;
      const cfg = protoConfig(
        s.protoKit,
        Number.isFinite(s.protoBite) ? s.protoBite / (s.protoBite > 1 ? 100 : 1) : undefined,
        Number.isFinite(s.protoPhase) ? s.protoPhase - 1 : undefined,
        s.protoHold,
        s.protoIntensity,
        Number.isFinite(s.protoCapsid) ? s.protoCapsid : null,
      );
      this.scene.start("Play", { proto: cfg });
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
    const meta = services.save.data.meta;
    const resLocked = meta.resistanceMax <= 0;
    const smallW = Math.min(78, Math.floor((L.uiW - 16) / 2) - 2);
    const bw = smallW * 2 + 4;
    const rowH = Math.max(18, touchUnits(44));
    const playH = Math.max(22, touchUnits(52));
    const rowSpace = 6 * u;
    const menuCols = !portrait && L.uiW >= smallW * 3 + 24 ? 3 : 2;
    const menuRows = menuCols === 3 ? 1 : 2;
    const noteH = 10 * u;
    const blockH =
      playH * u +
      rowSpace +
      rowH * u +
      3 * u +
      noteH +
      6 * u +
      menuRows * rowH * u +
      (menuRows - 1) * rowSpace;
    const hasLogo = this.textures.exists("ui.logo");
    const logoFh = hasLogo ? services.art.get("ui.logo").fh : 30 * u;
    this.logoBase = hasLogo ? logoScale(portrait ? 0.86 : 0.6) : 1;
    const footTop = L.h - safe.bottom - 16 * u;
    const spare = (): number =>
      footTop -
      safe.top -
      4 * u -
      logoFh * this.logoBase -
      7 * u -
      tagline.height -
      13 * u -
      blockH;
    while (hasLogo && spare() < 0 && this.logoBase > 1) {
      this.logoBase--;
    }
    const logoH = logoFh * this.logoBase;
    const free = Math.max(0, spare());
    const logoY = portrait
      ? Math.min(L.h * 0.24, safe.top + 4 * u + free * 0.5 + logoH / 2)
      : safe.top + 4 * u + free * 0.4 + logoH / 2;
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
    quietPatch(this, tagline);

    const afterTag = tagline.y + tagline.height + 13 * u;
    const room = Math.max(0, footTop - afterTag - blockH);
    const top = afterTag + room * (portrait ? 0.45 : 0.3);
    const playY = top + (playH * u) / 2;
    const items: Array<PixelButton> = [];
    const play = new PixelButton(this, L.w / 2, playY, "PLAY", () => this.play(), {
      width: bw,
      height: playH,
      size: 2,
      color: 0xff_b8_f7,
    });
    items.push(play);

    const off = (smallW / 2 + 2) * u;
    const setupY = playY + (playH * u) / 2 + rowSpace + (rowH * u) / 2;
    const newStrain = meta.strains.some(
      (id) => id !== "classic" && !meta.seenUnlocks.includes(`strain:${id}`),
    );
    const strain = strainById(meta.strain);
    const strainBtn = new PixelButton(
      this,
      resLocked ? L.w / 2 : L.w / 2 - off,
      setupY,
      strain.name.toUpperCase(),
      () => this.go("Strains"),
      { width: smallW, height: rowH, color: QUIET, badge: newStrain ? "NEW STRAIN" : "STRAIN" },
    );
    items.push(strainBtn);
    if (!resLocked) {
      const resBtn: PixelButton = new PixelButton(
        this,
        L.w / 2 + off,
        setupY,
        resistanceLabel(),
        () => this.cycleResistance(resBtn),
        { width: smallW, height: rowH, badge: "RESISTANCE", color: QUIET },
      );
      resBtn.label.setTint(meta.resistance > 0 ? RES_ON : COLORS.white);
      items.push(resBtn);
    }
    const noteY = setupY + (rowH * u) / 2 + 3 * u;
    this.resInfo = pixelText(this, L.w / 2, noteY, "", {
      size: 1,
      outline: true,
      originY: 0,
      color: resLocked ? COLORS.dim : RES_ON,
      maxWidth: Math.min(L.w * 0.9, 300 * u),
      align: 1,
    });
    this.resPatch = quietPatch(this, this.resInfo);
    this.updateResInfo();

    const affordable = affordableGenes(meta);
    const newMutation = FEATS.some(
      (f) => meta.feats.includes(f.id) && !meta.seenUnlocks.includes(`mut:${f.unlocks}`),
    );
    const menu: Array<[string, () => void, string | undefined]> = [
      ["GENE BANK", () => this.go("GeneBank"), affordable > 0 ? `${affordable} READY` : undefined],
      ["CODEX", () => this.go("Codex"), newMutation ? "NEW" : undefined],
      ["SETTINGS", () => this.openSettings(), undefined],
    ];
    const menuY = noteY + noteH + 6 * u + (rowH * u) / 2;
    const pitchX = (smallW + 4) * u;
    for (const [i, [label, onPress, badge]] of menu.entries()) {
      const col = i % menuCols;
      const row = Math.floor(i / menuCols);
      const inRow = Math.min(menuCols, menu.length - row * menuCols);
      const x = L.w / 2 + (col - (inRow - 1) / 2) * pitchX;
      const y = menuY + row * (rowH * u + rowSpace);
      items.push(
        new PixelButton(this, x, y, label, onPress, {
          width: smallW,
          height: rowH,
          color: QUIET,
          badge,
        }),
      );
    }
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
    const protoW = Math.min(84, Math.floor(L.uiW * 0.4));
    new PixelButton(
      this,
      safe.left + 4 * u + (protoW * u) / 2,
      safe.top + 4 * u + (rowH * u) / 2,
      "COLONY v2",
      () => this.playProto(),
      { width: protoW, height: rowH, color: 0xd3_ef_6a, badge: "PROTOTYPE" },
    );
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
    const footer = pixelText(this, L.w / 2, L.h - safe.bottom - 10 * u, foot, {
      size: 1,
      outline: true,
      color: COLORS.dim,
    });
    quietPatch(this, footer);
  }

  private resInfo: Phaser.GameObjects.BitmapText | null = null;
  private resPatch: Phaser.GameObjects.Graphics | null = null;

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
      meta.resistanceMax <= 0
        ? "Win a run to unlock Resistance"
        : !latest
          ? ""
          : mods.length === 1
            ? `${latest.modifier}. ${dna}`
            : `${latest.modifier} + ${mods.length - 1} more. ${dna}`,
    );
    if (this.resPatch && this.resInfo) {
      drawPatch(this.resPatch, this.resInfo);
    }
  }

  private cycleResistance(btn: PixelButton): void {
    const meta = services.save.data.meta;
    meta.resistance = meta.resistance >= meta.resistanceMax ? 0 : meta.resistance + 1;
    services.save.save();
    btn.label.setText(resistanceLabel());
    btn.label.setTint(meta.resistance > 0 ? RES_ON : COLORS.white);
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

  private playProto(): void {
    if (this.leaving || transitionBusy()) {
      return;
    }
    this.leaving = true;
    services.audio.play("sfx.stage.intro", { volume: 0.4, rate: 1.1 });
    transitionTo(this, () => this.scene.start("Play", { proto: protoConfig("fresh") }));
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
