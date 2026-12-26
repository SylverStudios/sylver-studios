import Phaser from "phaser";
import { codexCreatures, creatureBlurb } from "../../sim/meta/codex.ts";
import type { CodexCreature } from "../../sim/meta/codex.ts";
import {
  FEATS,
  depthOpen,
  depthUnlock,
  featForMutation,
  featMutations,
  featProgress,
} from "../../sim/meta/feats.ts";
import { strainById } from "../../sim/meta/strains.ts";
import { MUTATIONS, PARTNER_NOTE } from "../../sim/mutations.ts";
import type { MutationDef } from "../../sim/mutations.ts";
import { services } from "../services.ts";
import { MenuBackdrop, ensureMetaTextures, goScene, menuHeader } from "../ui/metaUi.ts";
import { MenuView } from "../ui/menuView.ts";
import { tierFrame } from "../ui/tierFrame.ts";
import { TIER, tierLabel } from "../ui/tiers.ts";
import {
  COLORS,
  PixelButton,
  isText,
  linePitch,
  nine,
  pixelText,
  touchUnits,
} from "../ui/widgets.ts";
import { transitionBusy } from "./TransitionScene.ts";

export type CodexTab = "mutations" | "creatures" | "feats" | "records";

const TABS: ReadonlyArray<[CodexTab, string]> = [
  ["mutations", "MUTATIONS"],
  ["creatures", "CREATURES"],
  ["feats", "FEATS"],
  ["records", "RECORDS"],
];

const CELL = 30;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface GridCell {
  root: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Rectangle;
  stroke: number;
  show: () => void;
}

interface DetailArea {
  cx: number;
  y: number;
  w: number;
  bottom: number;
}

export class CodexScene extends Phaser.Scene {
  private backdrop!: MenuBackdrop;
  private tab: CodexTab = "mutations";
  private view: MenuView | null = null;
  private tabButtons: Array<PixelButton> = [];
  private body!: Phaser.GameObjects.Container;
  private detail!: Phaser.GameObjects.Container;
  private cells: Array<GridCell> = [];
  private selected = 0;
  private cols = 1;
  private area: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private detailBox: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private gridBox: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private leaving = false;

  constructor() {
    super("Codex");
  }

  init(data: { tab?: CodexTab } | undefined): void {
    this.tab = data?.tab ?? "mutations";
  }

  create(): void {
    this.leaving = false;
    this.tabButtons = [];
    ensureMetaTextures(this);
    const L = services.layout;
    const u = L.ui;
    this.backdrop = new MenuBackdrop(this);
    this.view = new MenuView(this, { anchor: true });
    const header = menuHeader(this, "CODEX", COLORS.aqua, () => this.back(), null);
    const tabH = Math.max(15, touchUnits(44));
    const tabY = header.bottom + (tabH / 2 + 0.5) * u;
    let labelW = 0;
    for (const [, label] of TABS) {
      const t = pixelText(this, 0, 0, label, { bold: true });
      labelW = Math.max(labelW, Math.ceil(t.width / u));
      t.destroy();
    }
    const perRow = Math.floor((L.uiW - 16 - 3 * 3) / 4) >= Math.max(62, labelW + 6) ? 4 : 2;
    const tabW = Math.min(
      Math.max(80, labelW + 14),
      Math.floor((L.uiW - 16 - (perRow - 1) * 3) / perRow),
    );
    for (const [i, [id, label]] of TABS.entries()) {
      const x = L.w / 2 + ((i % perRow) - (perRow - 1) / 2) * (tabW + 3) * u;
      const y = tabY + Math.floor(i / perRow) * (tabH + 2) * u;
      const b = new PixelButton(this, x, y, label, () => this.showTab(id, true), {
        width: tabW,
        height: tabH,
      });
      this.tabButtons.push(b);
      b.setAlpha(0);
      this.tweens.add({ targets: b, alpha: 1, delay: 100 + i * 50, duration: 260 });
    }
    const top = tabY + (tabH - 2 + (TABS.length / perRow - 1) * (tabH + 2)) * u;
    this.area = {
      x: L.safe.left + 6 * u,
      y: top,
      w: L.w - L.safe.left - L.safe.right - 12 * u,
      h: L.h - L.safe.bottom - 6 * u - top,
    };
    this.body = this.add.container(0, 0);
    this.detail = this.add.container(0, 0);
    this.showTab(this.tab, false);
    this.installKeys();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.rebuild, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.rebuild, this);
      this.input.keyboard?.removeAllListeners();
    });
    this.view.fit();
  }

  private readonly rebuild = (): void => {
    this.scene.restart({ tab: this.tab });
  };

  private showTab(tab: CodexTab, sound: boolean): void {
    this.tab = tab;
    if (sound) {
      services.audio.play("sfx.draft.hover", { volume: 0.5 });
    }
    for (const [i, b] of this.tabButtons.entries()) {
      const on = TABS[i]?.[0] === tab;
      b.bg.setTint(on ? 0x9f_ff_e8 : 0x6f_8f_8a);
      b.label.setTint(on ? COLORS.white : 0xb8_d0_cc);
    }
    this.body.removeAll(true);
    this.detail.removeAll(true);
    this.cells = [];
    this.selected = 0;
    switch (tab) {
      case "mutations":
        this.buildGrid(MUTATIONS.length, (i, x, y) => this.mutationCell(MUTATIONS[i], x, y));
        this.markSeen();
        break;
      case "creatures": {
        const list = codexCreatures();
        this.buildGrid(list.length, (i, x, y) => this.creatureCell(list[i], x, y));
        break;
      }
      case "feats":
        this.buildFeats();
        break;
      case "records":
        this.buildRecords();
        break;
    }
    this.body.setAlpha(0);
    this.tweens.add({ targets: this.body, alpha: 1, duration: 200 });
    if (sound) {
      this.view?.fit(true);
    }
  }

  private buildGrid(count: number, make: (i: number, x: number, y: number) => GridCell): void {
    const L = services.layout;
    const u = L.ui;
    const a = this.area;
    const wide = L.w > L.h;
    const aw = a.w / u;
    const ah = a.h / u;
    let gw: number;
    let gh: number;
    if (wide) {
      const dw = Math.min(170, Math.max(120, aw * 0.42));
      const cols = Math.max(4, Math.floor((aw - dw - 8) / CELL));
      this.cols = Math.min(cols, Math.ceil(count / Math.max(1, Math.floor(ah / CELL))) + 2);
      gw = this.cols * CELL;
      gh = Math.ceil(count / this.cols) * CELL;
      const total = gw + 8 + dw;
      const x0 = a.x + ((aw - total) / 2) * u;
      const y0 = a.y + Math.max(0, (ah - Math.max(gh, 0)) / 2) * u * 0.4;
      this.gridBox = { x: x0, y: y0, w: gw, h: gh };
      this.detailBox = { x: x0 + (gw + 8) * u, y: a.y, w: dw, h: Math.min(ah, 170) };
    } else {
      this.cols = Math.max(4, Math.floor(aw / CELL));
      gw = this.cols * CELL;
      gh = Math.ceil(count / this.cols) * CELL;
      const x0 = a.x + ((aw - gw) / 2) * u;
      this.gridBox = { x: x0, y: a.y, w: gw, h: gh };
      const dh = Math.min(150, ah - gh - 6);
      const dw = Math.min(aw, 236);
      this.detailBox = { x: a.x + ((aw - dw) / 2) * u, y: a.y + (gh + 6) * u, w: dw, h: dh };
    }
    for (let i = 0; i < count; i++) {
      const col = i % this.cols;
      const row = Math.floor(i / this.cols);
      const x = this.gridBox.x + (col * CELL + CELL / 2) * u;
      const y = this.gridBox.y + (row * CELL + CELL / 2) * u;
      const cell = make(i, x, y);
      cell.root.setSize(CELL * u, CELL * u);
      cell.root.setInteractive({ useHandCursor: true });
      cell.root.on("pointerdown", () => this.select(i, true));
      cell.root.setAlpha(0);
      cell.root.setScale(0.5);
      this.tweens.add({
        targets: cell.root,
        alpha: 1,
        scale: 1,
        delay: 60 + i * 14,
        duration: 260,
        ease: "Back.Out",
      });
      this.body.add(cell.root);
      this.cells.push(cell);
    }
    let low = 0;
    for (const cell of this.cells) {
      this.detail.removeAll(true);
      cell.show();
      for (const o of this.detail.list) {
        if (isText(o)) {
          low = Math.max(low, o.getBounds().bottom);
        }
      }
    }
    const need = Math.ceil((low - this.detailBox.y) / u) + 6;
    this.detailBox.h = Math.max(this.detailBox.h, need);
    this.select(0, false);
  }

  private select(i: number, sound: boolean): void {
    const n = this.cells.length;
    if (n === 0) {
      return;
    }
    this.selected = ((i % n) + n) % n;
    if (sound) {
      services.audio.play("sfx.draft.hover", { volume: 0.45 });
    }
    for (const [j, c] of this.cells.entries()) {
      c.frame.setStrokeStyle(
        Math.max(1, Math.round(services.layout.ui / 2)) * (j === this.selected ? 2 : 1),
        j === this.selected ? 0xff_ff_ff : c.stroke,
        1,
      );
      c.root.setDepth(j === this.selected ? 1 : 0);
    }
    const cell = this.cells[this.selected];
    if (cell) {
      this.tweens.add({
        targets: cell.root,
        scale: { from: 1.2, to: 1 },
        duration: 200,
        ease: "Back.Out",
      });
      this.detail.removeAll(true);
      cell.show();
      this.detail.setAlpha(0);
      this.tweens.add({ targets: this.detail, alpha: 1, duration: 150 });
    }
  }

  private frame(color: number): Phaser.GameObjects.Rectangle {
    const u = services.layout.ui;
    const r = this.add.rectangle(0, 0, (CELL - 3) * u, (CELL - 3) * u, 0x06_16_17, 0.9);
    r.setStrokeStyle(Math.max(1, Math.round(u / 2)), color, 1);
    return r;
  }

  private detailPanel(): DetailArea {
    const u = services.layout.ui;
    const b = this.detailBox;
    const cx = b.x + (b.w * u) / 2;
    const panel = nine(this, "ui.panel", cx, b.y + (b.h * u) / 2, b.w, b.h);
    this.detail.add(panel);
    return { cx, y: b.y + 7 * u, w: (b.w - 12) * u, bottom: b.y + (b.h - 6) * u };
  }

  private mutationCell(def: MutationDef, x: number, y: number): GridCell {
    const u = services.layout.ui;
    const meta = services.save.data.meta;
    const feat = featForMutation(def.id);
    const depth = depthUnlock(def.id);
    const earned = feat !== undefined && meta.feats.includes(feat.id);
    const locked =
      (feat !== undefined && !earned && !services.unlockAll) ||
      (depth !== undefined &&
        !depthOpen(depth, services.save.data.stats.stagesCleared, meta.seenSpecies));
    const stroke = locked ? 0x2c_4a_48 : TIER[def.rarity].base;
    const frame = this.frame(stroke);
    const icon = this.add.image(0, 0, services.art.get(`icon.mut.${def.id}`).tex);
    icon.setScale(Math.max(1, Math.floor((u * 24) / 32)));
    const parts: Array<Phaser.GameObjects.GameObject> = [frame];
    if (!locked && def.rarity === "legendary") {
      parts.push(nine(this, "ui.card.legendary", 0, 0, CELL - 5, CELL - 5));
    }
    parts.push(icon);
    if (!locked) {
      parts.push(
        tierFrame(this, (CELL - 3) * u, (CELL - 3) * u, def.rarity, {
          u,
          line: def.rarity === "legendary",
          weightScale: 0.5,
          pip: 1.5,
          corner: 4,
        }),
      );
    }
    if (locked) {
      icon.setTintMode(Phaser.TintModes.FILL).setTint(0x10_26_25);
      parts.push(this.add.image(8 * u, 8 * u, "fx.lock").setScale(u));
    } else if (!def.implemented) {
      icon.setAlpha(0.45);
    }
    if (!locked && earned && !meta.seenUnlocks.includes(`mut:${def.id}`)) {
      const dot = this.add
        .image(10 * u, -10 * u, "fx.dot4")
        .setTint(COLORS.gold)
        .setScale(u);
      this.tweens.add({ targets: dot, alpha: 0.3, duration: 400, yoyo: true, repeat: -1 });
      parts.push(dot);
    }
    const root = this.add.container(x, y, parts);
    return {
      root,
      frame,
      stroke,
      show: () => {
        const d = this.detailPanel();
        const mark = this.detail.length;
        if (this.mutationDetail(def, d, icon.texture.key, locked, feat, depth, false) > d.bottom) {
          for (const o of this.detail.list.slice(mark)) {
            o.destroy();
          }
          this.mutationDetail(def, d, icon.texture.key, locked, feat, depth, true);
        }
      },
    };
  }

  /**
   * A mutation's detail. \`compact\` (used only when the full one would overflow the panel) drops the duplicate large
   * icon, the selected grid cell already shows it, and puts the name and rarity on one line when they fit.
   */
  private mutationDetail(
    def: MutationDef,
    d: DetailArea,
    iconKey: string,
    locked: boolean,
    feat: ReturnType<typeof featForMutation>,
    depth: ReturnType<typeof depthUnlock>,
    compact: boolean,
  ): number {
    type Shown = Phaser.GameObjects.Image | Phaser.GameObjects.BitmapText;
    const shown: Array<Shown> = [];
    const put = (o: Shown | Array<Shown>): void => {
      this.detail.add(o);
      shown.push(...(Array.isArray(o) ? o : [o]));
    };
    const u = services.layout.ui;
    const meta = services.save.data.meta;
    let yy = d.y;
    if (!compact) {
      const big = this.add.image(d.cx, 0, iconKey);
      const s = Math.max(1, Math.floor((u * (this.detailBox.h < 110 ? 24 : 36)) / 32));
      big.setScale(s).setY(yy + 16 * s);
      if (locked) {
        big.setTintMode(Phaser.TintModes.FILL).setTint(0x10_26_25);
      }
      yy += 32 * s + 3 * u;
      put(big);
    }
    const name = pixelText(this, d.cx, yy, locked ? "???" : def.name.toUpperCase(), {
      bold: true,
      outline: true,
      originY: 0,
      maxWidth: d.w,
      align: 1,
      color: locked ? COLORS.dim : COLORS.white,
    });
    const rar = pixelText(
      this,
      d.cx,
      yy,
      `${tierLabel(def.rarity)}${def.maxStacks > 1 ? `  MAX ${def.maxStacks}` : ""}`,
      { color: TIER[def.rarity].light, originY: 0 },
    );
    const gap = 6 * u;
    const row = name.width + gap + rar.width;
    if (compact && row <= d.w && name.height <= rar.height * 1.5) {
      name.setX(d.cx - row / 2 + name.width / 2);
      rar.setX(d.cx + row / 2 - rar.width / 2);
      rar.setY(yy + (name.height - rar.height) / 2);
      yy += Math.max(name.height, rar.height) + 3 * u;
    } else {
      yy += name.height + 2 * u;
      rar.setY(yy);
      yy += rar.height + 3 * u;
    }
    put([name, rar]);
    if (locked && depth && !feat) {
      const how = pixelText(this, d.cx, yy, depth.label.toUpperCase(), {
        bold: true,
        color: COLORS.gold,
        originY: 0,
        maxWidth: d.w,
        align: 1,
      });
      yy += how.height + 2 * u;
      put(how);
    }
    if (locked && feat) {
      const lines = [
        pixelText(this, d.cx, yy, `FEAT: ${feat.name.toUpperCase()}`, {
          bold: true,
          color: COLORS.gold,
          originY: 0,
          maxWidth: d.w,
          align: 1,
        }),
      ];
      yy += lines[0].height + 2 * u;
      const desc = pixelText(this, d.cx, yy, feat.desc, {
        color: 0xd8_f3_ee,
        originY: 0,
        maxWidth: d.w,
        align: 1,
      });
      yy += desc.height + 2 * u;
      const life = {
        deaths: services.save.data.stats.deaths,
        bossesDevoured: services.save.data.stats.bossesDevoured,
      };
      const prog = featProgress(feat, meta.featBest, life);
      const p = pixelText(
        this,
        d.cx,
        yy,
        `${feat.scope === "run" ? "Best" : "So far"} ${prog}/${feat.target}`,
        {
          color: COLORS.dim,
          originY: 0,
        },
      );
      put([...lines, desc, p]);
    } else {
      const desc = pixelText(this, d.cx, yy, def.short, {
        color: 0xd8_f3_ee,
        originY: 0,
        maxWidth: d.w,
        align: 1,
      });
      yy += desc.height + 3 * u;
      put(desc);
      if (feat) {
        put(
          pixelText(
            this,
            d.cx,
            yy,
            `${meta.feats.includes(feat.id) ? "Earned by" : "Unlocks with"} ${feat.name}`,
            {
              color: COLORS.gold,
              originY: 0,
              maxWidth: d.w,
              align: 1,
            },
          ),
        );
      } else if (PARTNER_NOTE.has(def.id)) {
        put(
          pixelText(this, d.cx, yy, PARTNER_NOTE.get(def.id) ?? "", {
            color: COLORS.gold,
            originY: 0,
            maxWidth: d.w,
            align: 1,
          }),
        );
      } else if (!def.implemented) {
        put(
          pixelText(this, d.cx, yy, "Still evolving: not in drafts yet", {
            color: COLORS.dim,
            originY: 0,
            maxWidth: d.w,
            align: 1,
          }),
        );
      }
    }
    return Math.max(...shown.map((o) => o.getBounds().bottom));
  }

  private creatureCell(c: CodexCreature, x: number, y: number): GridCell {
    const u = services.layout.ui;
    const meta = services.save.data.meta;
    const seen = meta.seenSpecies.includes(c.def.id);
    const stroke = seen ? (c.apex ? COLORS.danger : (c.def.colors[0] ?? COLORS.aqua)) : 0x2c_4a_48;
    const frame = this.frame(stroke);
    const art = services.art.get(c.def.artKey);
    const sprite = this.add.sprite(0, 0, art.tex, 0);
    const fit = (CELL - 7) * u;
    const native = Math.max(art.fw, art.fh);
    const scale = native * u <= fit ? Math.max(1, Math.floor(fit / native)) : fit / native;
    sprite.setScale(scale);
    if (!seen) {
      sprite.setTintMode(Phaser.TintModes.FILL).setTint(0x10_26_25);
    }
    return {
      root: this.add.container(x, y, [frame, sprite]),
      frame,
      stroke,
      show: () => {
        const d = this.detailPanel();
        let yy = d.y;
        const big = this.add.sprite(d.cx, 0, art.tex, 0);
        if (art.anim && seen) {
          big.play(art.anim);
        }
        const target = (this.detailBox.h < 110 ? 30 : 46) * u;
        const s = native * 2 <= target ? Math.max(1, Math.floor(target / native)) : target / native;
        big.setScale(s).setY(yy + (art.fh * s) / 2);
        if (!seen) {
          big.setTintMode(Phaser.TintModes.FILL).setTint(0x10_26_25);
        }
        yy += art.fh * s + 3 * u;
        const name = pixelText(this, d.cx, yy, seen ? c.def.name.toUpperCase() : "???", {
          bold: true,
          outline: true,
          originY: 0,
          color: seen ? COLORS.white : COLORS.dim,
        });
        yy += name.height + 2 * u;
        const cls = pixelText(
          this,
          d.cx,
          yy,
          `${c.apex ? "APEX" : c.def.sizeClass}  ${c.stage.name.toUpperCase()}`,
          { color: c.apex ? COLORS.danger : COLORS.dim, originY: 0 },
        );
        yy += cls.height + 3 * u;
        this.detail.add([big, name, cls]);
        const text = seen ? creatureBlurb(c.def) : "Not yet seen";
        const blurb = pixelText(this, d.cx, yy, text, {
          color: 0xd8_f3_ee,
          originY: 0,
          maxWidth: d.w,
          align: 1,
        });
        yy += blurb.height + 3 * u;
        this.detail.add(blurb);
        const eaten = meta.eaten[c.def.id] ?? 0;
        if (seen) {
          this.detail.add(
            pixelText(this, d.cx, yy, `EATEN ${eaten.toLocaleString("en-US")}`, {
              bold: true,
              color: COLORS.aqua,
              originY: 0,
            }),
          );
        }
      },
    };
  }

  private buildFeats(): void {
    const L = services.layout;
    const u = L.ui;
    const a = this.area;
    const meta = services.save.data.meta;
    const stats = services.save.data.stats;
    const life = { deaths: stats.deaths, bossesDevoured: stats.bossesDevoured };
    const cols = a.w / u >= 330 ? 2 : 1;
    const gap = 4;
    const rowsPer = Math.ceil(FEATS.length / cols);
    const colW = Math.min(240, Math.floor((a.w / u - (cols - 1) * gap) / cols));
    let rowH = Math.max(18, Math.min(30, Math.floor((a.h / u - (rowsPer - 1) * 2) / rowsPer)));
    const iconScale = Math.max(1, Math.floor((Math.min(rowH - 4, 18) * u) / 32));
    const textW = colW * u - 14 * u - 32 * iconScale - 6 * u;
    for (const f of FEATS) {
      const name = pixelText(this, 0, 0, f.name.toUpperCase(), { bold: true });
      const desc = pixelText(this, 0, 0, f.desc, { maxWidth: textW });
      rowH = Math.max(rowH, Math.ceil((name.height + desc.height) / u) + 8);
      name.destroy();
      desc.destroy();
    }
    const x0 = a.x + (a.w - (cols * colW + (cols - 1) * gap) * u) / 2;
    for (const [i, f] of FEATS.entries()) {
      const col = Math.floor(i / rowsPer);
      const row = i % rowsPer;
      const x = x0 + col * (colW + gap) * u;
      const y = a.y + row * (rowH + 2) * u;
      const complete = meta.feats.includes(f.id);
      const bg = this.add
        .rectangle(x, y, colW * u, rowH * u, complete ? 0x12_33_24 : 0x06_16_17, 0.85)
        .setOrigin(0, 0);
      bg.setStrokeStyle(Math.max(1, Math.round(u / 2)), complete ? 0x3d_f5_c8 : 0x2c_4a_48, 1);
      const mark = this.add
        .image(x + 7 * u, y + (rowH / 2) * u, complete ? "fx.check" : "fx.lock")
        .setScale(u);
      const iconKey = services.art.get(`icon.mut.${f.unlocks}`).tex;
      const icon = this.add
        .image(x + colW * u - 3 * u - 16 * iconScale, y + (rowH / 2) * u, iconKey)
        .setScale(iconScale);
      if (!complete) {
        icon.setTintMode(Phaser.TintModes.FILL).setTint(0x18_34_33);
      }
      const tx = x + 14 * u;
      const name = pixelText(this, tx, y + 2 * u, f.name.toUpperCase(), {
        bold: true,
        originX: 0,
        originY: 0,
        color: complete ? COLORS.aqua : COLORS.white,
      });
      const prog = featProgress(f, meta.featBest, life);
      const status = complete ? "Done" : `${prog}/${f.target}`;
      const st = pixelText(this, tx + textW, y + 2 * u, status, {
        originX: 1,
        originY: 0,
        color: complete ? COLORS.aqua : COLORS.gold,
      });
      const desc = pixelText(this, tx, y + 2 * u + name.height + 1 * u, f.desc, {
        originX: 0,
        originY: 0,
        color: COLORS.dim,
        maxWidth: textW,
      });
      const barW = textW;
      const items: Array<Phaser.GameObjects.GameObject> = [bg, mark, icon, name, st, desc];
      if (!complete && desc.y + desc.height <= y + (rowH - 5) * u) {
        const by = y + (rowH - 3) * u;
        items.push(
          this.add.rectangle(tx, by, barW, u, 0x1c_3a_38).setOrigin(0, 0.5),
          this.add
            .rectangle(tx, by, Math.max(1, (barW * prog) / f.target), u, COLORS.gold)
            .setOrigin(0, 0.5),
        );
      }
      const rowBox = this.add.container(0, 0, items);
      this.body.add(rowBox);
      rowBox.setAlpha(0);
      this.tweens.add({ targets: rowBox, alpha: 1, delay: 60 + i * 40, duration: 220 });
    }
  }

  private buildRecords(): void {
    const L = services.layout;
    const u = L.ui;
    const a = this.area;
    const meta = services.save.data.meta;
    const s = services.save.data.stats;
    const wide = a.w / u >= 330;
    const colW = Math.min(wide ? 210 : 230, wide ? Math.floor((a.w / u - 12) / 2) : a.w / u);
    const leftX = wide ? a.x + (a.w / 2 - (colW + 6) * u) : a.x + (a.w - colW * u) / 2;
    let y = a.y + 2 * u;
    const head = pixelText(this, leftX + (colW * u) / 2, y, "BEST RUNS", {
      bold: true,
      outline: true,
      color: COLORS.gold,
      originY: 0,
    });
    this.body.add(head);
    y += head.height + 4 * u;
    if (meta.records.length === 0) {
      this.body.add(
        pixelText(this, leftX + (colW * u) / 2, y, "No runs yet. Go eat something.", {
          color: COLORS.dim,
          originY: 0,
        }),
      );
    }
    const rowH = 14;
    const rank = pixelText(this, 0, 0, "#0", { bold: true });
    const scoreX = leftX + Math.max(20 * u, 8 * u + rank.width);
    rank.destroy();
    for (const [i, r] of meta.records.entries()) {
      const yy = y + i * (rowH + 2) * u;
      const bg = this.add
        .rectangle(leftX, yy, colW * u, rowH * u, i === 0 ? 0x33_2a_10 : 0x06_16_17, 0.85)
        .setOrigin(0, 0);
      bg.setStrokeStyle(Math.max(1, Math.round(u / 2)), i === 0 ? COLORS.gold : 0x2c_4a_48);
      const strain = strainById(r.strain);
      const mid = yy + (rowH / 2) * u;
      const score = pixelText(this, scoreX, mid, r.score.toLocaleString("en-US"), {
        bold: true,
        originX: 0,
      });
      const cells = [
        pixelText(this, leftX + 4 * u, mid, `#${i + 1}`, {
          bold: true,
          originX: 0,
          color: i === 0 ? COLORS.gold : COLORS.dim,
        }),
        score,
        pixelText(
          this,
          leftX + colW * u - 4 * u,
          mid,
          `${strain.name.toUpperCase()} ${r.victory ? "WIN" : `S${r.stages + 1}`}${r.resistance > 0 ? ` R${r.resistance}` : ""}`,
          {
            originX: 1,
            color: r.victory ? COLORS.aqua : (strain.colors[1] ?? COLORS.dim),
            fit: leftX + colW * u - 8 * u - scoreX - score.width,
          },
        ),
      ];
      this.body.add([bg, ...cells]);
    }
    const rx = wide ? a.x + a.w / 2 + 6 * u : leftX;
    let ry = wide ? a.y + 2 * u : y + Math.max(1, meta.records.length) * (rowH + 2) * u + 8 * u;
    const head2 = pixelText(this, rx + (colW * u) / 2, ry, "LIFETIME", {
      bold: true,
      outline: true,
      color: COLORS.aqua,
      originY: 0,
    });
    this.body.add(head2);
    ry += head2.height + 4 * u;
    const lines: Array<[string, string]> = [
      ["RUNS", `${s.runs}`],
      ["WINS", `${s.wins}`],
      ["STAGES CLEARED", `${s.stagesCleared}`],
      ["APEXES DEVOURED", `${s.bossesDevoured}`],
      ["CREATURES EATEN", s.totalEaten.toLocaleString("en-US")],
      ["BEST FRENZY", `x${s.bestFrenzy}`],
      ["DNA EARNED", s.dnaEarned.toLocaleString("en-US")],
      ["ABSORBED", `${s.deaths}`],
    ];
    const room = Math.floor((a.h / u - (ry - a.y) / u) / lines.length);
    const lh = Math.max(linePitch(0), Math.min(linePitch(11), room));
    for (const [i, [k, v]] of lines.entries()) {
      const yy = ry + i * lh * u;
      this.body.add([
        pixelText(this, rx + 4 * u, yy, k, { originX: 0, originY: 0, color: COLORS.dim }),
        pixelText(this, rx + colW * u - 4 * u, yy, v, { originX: 1, originY: 0, bold: true }),
      ]);
    }
  }

  private markSeen(): void {
    const meta = services.save.data.meta;
    let changed = false;
    for (const f of FEATS) {
      for (const id of featMutations(f)) {
        const key = `mut:${id}`;
        if (meta.feats.includes(f.id) && !meta.seenUnlocks.includes(key)) {
          meta.seenUnlocks.push(key);
          changed = true;
        }
      }
    }
    if (changed) {
      services.save.save();
    }
  }

  private installKeys(): void {
    const kb = this.input.keyboard;
    if (!kb) {
      return;
    }
    kb.on("keydown", (ev: KeyboardEvent) => {
      const tabIndex = TABS.findIndex(([id]) => id === this.tab);
      switch (ev.code) {
        case "Tab":
        case "KeyE":
        case "PageDown":
          ev.preventDefault();
          this.showTab(TABS[(tabIndex + 1) % TABS.length][0], true);
          break;
        case "KeyQ":
        case "PageUp":
          this.showTab(TABS[(tabIndex + TABS.length - 1) % TABS.length][0], true);
          break;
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
          this.select(this.selected - this.cols, true);
          break;
        case "ArrowDown":
        case "KeyS":
          this.select(this.selected + this.cols, true);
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
