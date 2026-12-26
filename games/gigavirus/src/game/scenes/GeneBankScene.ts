import Phaser from "phaser";
import {
  GENES,
  buyGene,
  defaultGene,
  geneLevel,
  maxLevel,
  nextCost,
} from "../../sim/meta/genes.ts";
import type { GeneDef } from "../../sim/meta/genes.ts";
import { PLAYTEST } from "../playtest.ts";
import { haptic, services } from "../services.ts";
import type { DnaCounter } from "../ui/metaUi.ts";
import {
  MenuBackdrop,
  burst,
  ensureMetaTextures,
  formatDna,
  goScene,
  menuHeader,
  pips,
  sfx,
} from "../ui/metaUi.ts";
import { wholeScale } from "../ui/fitPlan.ts";
import { MenuView } from "../ui/menuView.ts";
import { COLORS, PixelButton, bindPress, nine, pixelText } from "../ui/widgets.ts";
import { transitionBusy } from "./TransitionScene.ts";

interface Cell {
  gene: GeneDef;
  root: Phaser.GameObjects.Container;
  panel: Phaser.GameObjects.NineSlice;
  icon: Phaser.GameObjects.Image;
  cost: Phaser.GameObjects.BitmapText;
  pips: Array<Phaser.GameObjects.Rectangle>;
  x: number;
  y: number;
}

const CELL_W = 52;
const CELL_H = 56;
const CELL_H_SHORT = 52;
const GAP = 4;
const COLS = 3;

interface DetailText {
  parts: Array<Phaser.GameObjects.BitmapText>;
  iconScale: number;
  bottom: number;
}

export class GeneBankScene extends Phaser.Scene {
  private backdrop!: MenuBackdrop;
  private view!: MenuView;
  private cells: Array<Cell> = [];
  private selected = 0;
  private dna: DnaCounter | null = null;
  private detail!: Phaser.GameObjects.Container;
  private detailBox = { x: 0, y: 0, w: 0, h: 0 };
  private buyBtn: PixelButton | null = null;
  private leaving = false;
  private from = "Title";
  private unit: number | null = null;
  private cellH = CELL_H;
  private compact = false;
  private detailShort = false;

  constructor() {
    super("GeneBank");
  }

  init(data: { from?: string; unit?: number } | undefined): void {
    this.unit = data?.unit ?? null;
    this.from = data?.from ?? "Title";
  }

  create(): void {
    this.cells = [];
    this.leaving = false;
    ensureMetaTextures(this);
    const L = services.layout;
    L.setUnit(this.unit);
    const u = L.ui;
    this.backdrop = new MenuBackdrop(this);
    this.view = new MenuView(this);
    const meta = services.save.data.meta;
    const header = menuHeader(this, "GENE BANK", COLORS.gold, () => this.back(), meta.dna);
    this.dna = header.dna;
    const start = defaultGene(meta);
    let headerBottom = header.bottom;
    const wide = L.w > L.h;
    if (start.cost !== null && start.cost > meta.dna) {
      const next = pixelText(
        this,
        L.w - L.safe.right - 8 * u,
        header.bottom + 1 * u,
        `NEXT: ${formatDna(start.cost)} DNA`,
        { bold: true, outline: true, color: COLORS.gold, originX: 1, originY: 0 },
      );
      const rowY = L.safe.top + 14 * u;
      const right = header.dna ? header.dna.root.x - header.dna.width - 8 * u : next.x;
      const titleRight = header.title.x + header.title.width / 2;
      if (wide && header.bottom <= rowY + 12 * u && right - next.width >= titleRight + 8 * u) {
        next.setOrigin(1, 0.5).setPosition(Math.round(right), rowY);
      } else {
        headerBottom = next.y + next.height;
      }
    }
    const gridW = COLS * CELL_W + (COLS - 1) * GAP;
    const rows = Math.ceil(GENES.length / COLS);
    const top = headerBottom + 6 * u;
    const bottom = L.h - L.safe.bottom - 6 * u;
    this.compact = wide && top + (rows * (CELL_H + GAP) - GAP) * u > bottom;
    this.cellH = this.compact ? CELL_H_SHORT : CELL_H;
    const gridH = rows * (this.cellH + GAP) - GAP;
    let gx: number;
    let gy: number;
    if (wide) {
      const detailW = Math.min(190, L.uiW - gridW - 30);
      const detailH = this.fitDetail(detailW, gridH);
      const total = (gridW + 10 + detailW) * u;
      const tall = Math.max(gridH, detailH);
      gx = Math.round(L.w / 2 - total / 2);
      gy = Math.round(top + Math.max(0, (bottom - top - tall * u) / 2));
      this.detailBox = { x: gx + (gridW + 10) * u, y: gy, w: detailW, h: detailH };
    } else {
      gx = Math.round(L.w / 2 - (gridW * u) / 2);
      const detailW = Math.min(L.uiW - 12, 236);
      const room = Math.min(150, Math.floor((bottom - top) / u) - gridH - 8);
      const detailH = this.fitDetail(detailW, room);
      const total = (gridH + 8 + detailH) * u;
      gy = Math.round(top + Math.max(0, (bottom - top - total) / 2));
      this.detailBox = {
        x: Math.round(L.w / 2 - (detailW * u) / 2),
        y: gy + (gridH + 8) * u,
        w: detailW,
        h: detailH,
      };
    }
    for (const [i, gene] of GENES.entries()) {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const x = gx + (col * (CELL_W + GAP) + CELL_W / 2) * u;
      const y = gy + (row * (this.cellH + GAP) + this.cellH / 2) * u;
      this.cells.push(this.makeCell(gene, i, x, y));
    }
    this.detail = this.add.container(0, 0);
    this.select(start.index, false);
    this.installKeys();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.rebuild, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.rebuild, this);
      this.input.keyboard?.removeAllListeners();
      L.setUnit(null);
    });
    if (PLAYTEST && services.debug) {
      this.input.keyboard?.on("keydown-G", () => {
        services.save.data.meta.dna += 500;
        services.save.save();
        this.dna?.set(services.save.data.meta.dna, 400);
        this.refresh();
      });
    }
    this.view.fit();
    if (this.view.zoom < 1) {
      this.scene.restart({ from: this.from, unit: Math.round(this.view.zoom * u) });
    }
  }

  private readonly rebuild = (): void => {
    this.scene.restart({ from: this.from });
  };

  private makeCell(gene: GeneDef, i: number, x: number, y: number): Cell {
    const u = services.layout.ui;
    const panel = nine(this, "ui.panel", 0, 0, CELL_W, this.cellH);
    const art = services.art.get(gene.icon);
    const iconScale = Math.max(1, Math.floor((u * 26) / 32));
    const icon = this.add.image(0, -12 * u, art.tex).setScale(iconScale);
    const level = geneLevel(services.save.data.meta.genes, gene.id);
    const row = pips(this, 0, 4 * u, level, maxLevel(gene), maxLevel(gene) > 3 ? 4 : 5);
    const cost = pixelText(this, 0, 15 * u, "", { bold: true, outline: true });
    const root = this.add.container(x, y, [panel, icon, ...row, cost]);
    root.setSize(CELL_W * u, this.cellH * u);
    root.setInteractive({ useHandCursor: true });
    bindPress(
      root,
      () => {
        if (this.selected === i) {
          this.buy();
        } else {
          this.select(i, true);
        }
      },
      { onDown: () => root.setScale(0.94), onRelease: () => root.setScale(1) },
    );
    const cell: Cell = { gene, root, panel, icon, cost, pips: row, x, y };
    this.paintCell(cell);
    root.setAlpha(0);
    root.setScale(0.6);
    this.tweens.add({
      targets: root,
      alpha: 1,
      scale: 1,
      delay: 120 + i * 40,
      duration: 340,
      ease: "Back.Out",
    });
    return cell;
  }

  private paintCell(cell: Cell): void {
    const meta = services.save.data.meta;
    const level = geneLevel(meta.genes, cell.gene.id);
    const cost = nextCost(cell.gene, level);
    const selected = this.cells[this.selected] === cell;
    if (cost === null) {
      cell.cost.setText("MAX").setTint(COLORS.aqua);
      cell.panel.setTint(0xff_e6_a8);
    } else {
      cell.cost.setText(formatDna(cost)).setTint(cost <= meta.dna ? COLORS.gold : 0x9a_6a_62);
      cell.panel.setTint(cost <= meta.dna ? 0xff_ff_ff : 0x9c_b4_b0);
    }
    if (selected) {
      cell.panel.setTint(0xc8_ff_f2);
    }
    cell.icon.setAlpha(cost !== null && cost > meta.dna && level === 0 ? 0.6 : 1);
    cell.pips.forEach((p, i) => {
      const on = i < level;
      p.setFillStyle(on ? COLORS.gold : 0x16_3a_38);
      p.setStrokeStyle(
        Math.max(1, Math.round(services.layout.ui / 2)),
        on ? 0xff_ff_ff : 0x2c_5a_56,
        on ? 0.6 : 1,
      );
    });
  }

  private refresh(): void {
    for (const c of this.cells) {
      this.paintCell(c);
    }
    this.buildDetail(false);
  }

  private select(i: number, sound: boolean): void {
    const n = this.cells.length;
    this.selected = ((i % n) + n) % n;
    if (sound) {
      services.audio.play("sfx.draft.hover", { volume: 0.5 });
    }
    for (const c of this.cells) {
      this.paintCell(c);
    }
    const cell = this.cells[this.selected];
    if (cell) {
      this.tweens.add({
        targets: cell.root,
        scale: { from: 1.08, to: 1 },
        duration: 200,
        ease: "Back.Out",
      });
    }
    this.buildDetail(true);
  }

  private fitDetail(w: number, room: number): number {
    this.detailShort = room < 120;
    let need = this.detailNeed(w);
    if (need > room && !this.detailShort) {
      this.detailShort = true;
      need = this.detailNeed(w);
    }
    return Math.max(room, need);
  }

  private detailNeed(w: number): number {
    const u = services.layout.ui;
    let worst = 0;
    for (const gene of GENES) {
      for (let level = 0; level <= maxLevel(gene); level++) {
        const texts = this.detailText(0, 0, w, gene, level);
        const bottom = texts.bottom;
        for (const t of texts.parts) {
          t.destroy();
        }
        worst = Math.max(worst, bottom);
      }
    }
    const tail = (2 + 8 + 14) * u;
    return Math.ceil((worst + tail) / u);
  }

  private detailText(cx: number, top: number, w: number, gene: GeneDef, level: number): DetailText {
    const u = services.layout.ui;
    const max = maxLevel(gene);
    const cost = nextCost(gene, level);
    const iconScale = Math.max(1, Math.floor((u * (this.detailShort ? 30 : 40)) / 32));
    let y = top + 8 * u + 32 * iconScale + 4 * u;
    const name = pixelText(this, cx, y, gene.name.toUpperCase(), {
      bold: true,
      outline: true,
      color: COLORS.gold,
      originY: 0,
      maxWidth: (w - 12) * u,
      align: 1,
    });
    y += name.height + 3 * u;
    const lv = pixelText(this, cx, y, `LEVEL ${level}/${max}`, {
      color: COLORS.dim,
      originY: 0,
    });
    y += lv.height + 3 * u;
    const desc = pixelText(this, cx, y, gene.short, {
      color: 0xd8_f3_ee,
      originY: 0,
      maxWidth: (w - 12) * u,
      align: 1,
    });
    y += desc.height + 3 * u;
    const effect = pixelText(
      this,
      cx,
      y,
      cost === null
        ? `Now: ${gene.effect(level)}`
        : level === 0
          ? `Gives: ${gene.effect(1)}`
          : `${gene.effect(level)}  >  ${gene.effect(level + 1)}`,
      { color: COLORS.aqua, originY: 0, maxWidth: (w - 12) * u, align: 1 },
    );
    y += effect.height;
    return { parts: [name, lv, desc, effect], iconScale, bottom: y - top };
  }

  private buildDetail(animate: boolean): void {
    const u = services.layout.ui;
    const box = this.detailBox;
    this.detail.removeAll(true);
    this.buyBtn = null;
    const cell = this.cells[this.selected];
    if (!cell) {
      return;
    }
    const gene = cell.gene;
    const meta = services.save.data.meta;
    const level = geneLevel(meta.genes, gene.id);
    const cost = nextCost(gene, level);
    const cx = box.x + (box.w * u) / 2;
    const panel = nine(this, "ui.panel", cx, box.y + (box.h * u) / 2, box.w, box.h);
    this.detail.add(panel);
    const texts = this.detailText(cx, box.y, box.w, gene, level);
    const iconScale = texts.iconScale;
    const shown = wholeScale(iconScale, this.view.zoom);
    const icon = this.add
      .image(cx, box.y + 8 * u + 16 * iconScale, cell.icon.texture.key)
      .setScale(shown);
    this.detail.add([icon, ...texts.parts]);
    const by = box.y + (box.h - 14) * u;
    if (cost === null) {
      const maxed = pixelText(this, cx, by, "FULLY SPLICED", {
        bold: true,
        outline: true,
        color: COLORS.aqua,
      });
      this.detail.add(maxed);
    } else {
      const afford = cost <= meta.dna;
      const btn = new PixelButton(this, cx, by, `BUY  ${formatDna(cost)}`, () => this.buy(), {
        width: Math.min(110, box.w - 16),
        height: 16,
        color: afford ? 0xff_d3_6b : 0x6f_7f_7c,
      });
      const dnaIcon = this.add.image(0, 0, "fx.dna").setScale(u);
      dnaIcon.setPosition(Math.round(btn.label.width / 2 + 5 * u), 0);
      btn.label.setX(Math.round(-4 * u));
      btn.add(dnaIcon);
      this.buyBtn = btn;
      this.detail.add(btn);
    }
    if (animate) {
      this.detail.setAlpha(0);
      this.tweens.add({ targets: this.detail, alpha: 1, duration: 160 });
      icon.setScale(shown * 0.6);
      this.tweens.add({
        targets: icon,
        scale: shown,
        duration: 280,
        ease: "Back.Out",
        onComplete: () => icon.setScale(wholeScale(iconScale, this.view.zoom)),
      });
    }
  }

  private buy(): void {
    const cell = this.cells[this.selected];
    if (!cell || this.leaving) {
      return;
    }
    const save = services.save;
    const res = buyGene(save.data.meta, cell.gene.id);
    if (!res.ok) {
      services.audio.play("sfx.ui.deny");
      if (res.reason === "dna") {
        this.dna?.deny();
        const b = this.buyBtn;
        if (b) {
          const x = b.x;
          this.tweens.add({
            targets: b,
            x: x + 3 * services.layout.ui,
            duration: 40,
            yoyo: true,
            repeat: 2,
            onComplete: () => {
              b.x = x;
            },
          });
        }
      }
      return;
    }
    save.save();
    sfx("sfx.ui.buy", "sfx.draft.pick.rare", { volume: 0.9 });
    haptic([12, 20, 30]);
    this.dna?.set(save.data.meta.dna, 500, () =>
      services.audio.play("sfx.mote", { volume: 0.25, rate: 1.4 }),
    );
    this.dna?.pulse(0xff_9e_f2);
    this.refresh();
    const pip = cell.pips[res.level - 1];
    if (pip) {
      pip.setScale(2.2);
      this.tweens.add({ targets: pip, scale: 1, duration: 360, ease: "Back.Out" });
      burst(
        this,
        cell.root.x + pip.x,
        cell.root.y + pip.y,
        [COLORS.gold, 0xff_ff_ff, 0xff_9e_f2],
        14,
        90,
      );
    }
    burst(
      this,
      cell.root.x,
      cell.root.y - 9 * services.layout.ui,
      [COLORS.gold, COLORS.aqua],
      22,
      160,
    );
    this.tweens.add({
      targets: cell.root,
      scaleX: { from: 1.18, to: 1 },
      scaleY: { from: 0.86, to: 1 },
      duration: 320,
      ease: "Back.Out",
    });
    const flash = this.add
      .image(cell.root.x, cell.root.y, "fx.glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(COLORS.gold)
      .setDisplaySize(CELL_W * services.layout.ui * 2, this.cellH * services.layout.ui * 2);
    this.tweens.add({ targets: flash, alpha: 0, duration: 450, onComplete: () => flash.destroy() });
  }

  private installKeys(): void {
    const kb = this.input.keyboard;
    if (!kb) {
      return;
    }
    kb.on("keydown", (ev: KeyboardEvent) => {
      switch (ev.code) {
        case "ArrowLeft":
        case "KeyA":
          this.select(this.selected - 1, true);
          break;
        case "ArrowRight":
        case "KeyD":
          this.select(this.selected + 1, true);
          break;
        case "ArrowUp":
        case "KeyW":
          this.select(this.selected - COLS, true);
          break;
        case "ArrowDown":
        case "KeyS":
          this.select(this.selected + COLS, true);
          break;
        case "Enter":
        case "Space":
          this.buy();
          break;
        case "Escape":
          this.back();
          break;
        default:
          break;
      }
    });
  }

  update(_t: number, deltaMs: number): void {
    this.backdrop.update(Math.min(0.05, deltaMs / 1000));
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
