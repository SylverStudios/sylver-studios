import Phaser from "phaser";
import { mutationCardText, strainById, strainTierKey } from "../../sim/meta/strains.ts";
import { buildContext, heldBuild } from "../../sim/mutationText.ts";
import type { HeldMutation } from "../../sim/mutationText.ts";
import { runStrain } from "../meta.ts";
import { bodyPortrait } from "../render/bodyParts.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { coarsePointer, MenuView } from "../ui/menuView.ts";
import { LINE_HEIGHT } from "../ui/font.ts";
import { iconTierFrame, tierPips } from "../ui/tierFrame.ts";
import { TIER } from "../ui/tiers.ts";
import { COLORS, isContainer, nine, pixelText } from "../ui/widgets.ts";

type Mode = "full" | "compact" | "dense";

/** The list's width in ui pixels, unless it only fits wider. */
const WIDTH = 432;
/** The build portrait's frame in ui pixels; the body inside is drawn at its 21 px master radius. */
const PORTRAIT = 56;
/** The pip column before a text-only row's name, in ui px: four pips and a gap. */
const DENSE_PIPS = 18;

const MODES: ReadonlyArray<Mode> = ["full", "compact", "dense"];

interface Fit {
  mode: Mode;
  cols: number;
  colW: number;
}

interface Row {
  root: Phaser.GameObjects.Container;
  h: number;
}

export class BuildScene extends Phaser.Scene {
  private from = "Pause";
  private closing = false;

  constructor() {
    super("Build");
  }

  init(data: { from?: string } | undefined): void {
    this.from = data?.from ?? "Pause";
  }

  create(): void {
    this.closing = false;
    const L = services.layout;
    const dim = this.add.rectangle(0, 0, L.w, L.h, 0x01_05_06, 1).setOrigin(0, 0);
    dim.setInteractive();
    dim.on("pointerup", () => this.close());
    const view = new MenuView(this);
    const least = coarsePointer() ? L.ui : Math.min(L.ui, Math.max(2, Math.ceil(2 * L.dpr)));
    const tries: Array<[number, number]> = [];
    for (let unit = L.ui; unit >= least; unit--) {
      tries.push([unit, WIDTH], [unit, Infinity]);
    }
    for (const [i, [unit, width]] of tries.entries()) {
      L.setUnit(unit);
      const before = this.children.length;
      if (this.build(width) || i === tries.length - 1) {
        break;
      }
      for (const o of this.children.list.slice(before)) {
        o.destroy();
      }
    }
    this.input.keyboard?.on("keydown", () => this.close());
    this.scale.on(Phaser.Scale.Events.RESIZE, this.rebuild, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.rebuild, this);
      this.input.keyboard?.removeAllListeners();
    });
    view.fit();
    L.setUnit(null);
  }

  private readonly rebuild = (): void => {
    this.scene.restart({ from: this.from });
  };

  /** Lays the screen out at the current unit, its list at most `width` wide, and says whether the build fits above the hint. */
  private build(width: number): boolean {
    const L = services.layout;
    const u = L.ui;
    const sim = run.sim;
    const ctx = sim ? buildContext(sim) : null;
    const held = ctx ? heldBuild(ctx) : [];
    const pw = Math.min(L.uiW - 12, width);
    const left = L.w / 2 - (pw / 2) * u;
    let y = L.safe.top + 10 * u;
    const title = pixelText(this, L.w / 2, y, "YOUR BUILD", {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.aqua,
      originY: 0,
      fit: pw * u,
    });
    y += title.height + 3 * u;
    if (sim && ctx) {
      const parts = [
        strainById(runStrain()).name.toUpperCase(),
        `CAPSID ${sim.player.capsid}/${ctx.maxCapsid}`,
        `${ctx.choices} CHOICES`,
      ];
      if (run.ctx) {
        parts.push(`${run.ctx.rerolls} REROLL${run.ctx.rerolls === 1 ? "" : "S"}`);
      }
      const sub = pixelText(this, L.w / 2, y, parts.join("   "), {
        color: COLORS.dim,
        originY: 0,
        align: 1,
      });
      if (sub.width > pw * u) {
        sub.setText(`${parts.slice(0, 2).join("   ")}\n${parts.slice(2).join("   ")}`);
      }
      y += sub.height + 4 * u;
      const box = PORTRAIT * u;
      nine(this, "ui.portrait.frame", L.w / 2, y + box / 2, PORTRAIT, PORTRAIT);
      const still = bodyPortrait(
        this,
        sim,
        strainTierKey(runStrain(), sim.player.tier),
        (PORTRAIT / 2 - 7) * u,
      );
      still.setPosition(L.w / 2, y + box / 2);
      y += box + 6 * u;
    }
    const hint = pixelText(
      this,
      L.w / 2,
      L.h - L.safe.bottom - 10 * u,
      L.touch ? "Tap to close" : "Any key or click to close",
      { color: COLORS.dim, outline: true },
    );
    const bottom = hint.y - hint.height / 2 - 6 * u;
    if (held.length === 0) {
      pixelText(this, L.w / 2, y + 10 * u, "No mutations yet", { color: COLORS.dim, originY: 0 });
      return true;
    }
    const fits = this.layout(held, left, y, pw, bottom);
    if (!fits) {
      const rows = this.children.list.filter(isContainer);
      const low = Math.max(...rows.map((o) => o.getBounds().bottom));
      hint.setY(Math.round(Math.max(hint.y, low + 6 * u + hint.height / 2)));
    }
    return fits;
  }

  private layout(
    held: ReadonlyArray<HeldMutation>,
    left: number,
    top: number,
    pw: number,
    bottom: number,
  ): boolean {
    const gap = 6;
    const room = bottom - top;
    let last: Fit = { mode: "dense", cols: 1, colW: pw };
    for (const mode of MODES) {
      const minW = mode === "dense" ? 132 : 168;
      const maxCols = Math.max(1, Math.floor((pw + gap) / (minW + gap)));
      for (let cols = 1; cols <= maxCols; cols++) {
        const colW = (pw - (cols - 1) * gap) / cols;
        const rows = held.map((h) => this.row(h, colW, mode));
        if (this.place(rows, left, top, colW, gap, cols, room)) {
          return true;
        }
        for (const r of rows) {
          r.root.destroy();
        }
        last = { mode, cols, colW };
      }
    }
    const rows = held.map((h) => this.row(h, last.colW, last.mode));
    const perCol = Math.ceil(rows.length / last.cols);
    for (const [i, r] of rows.entries()) {
      const col = Math.floor(i / perCol);
      const above = rows
        .slice(col * perCol, i)
        .reduce((sum, o) => sum + o.h + 2 * services.layout.ui, 0);
      r.root.setPosition(
        Math.round(left + col * (last.colW + gap) * services.layout.ui),
        Math.round(top + above),
      );
    }
    return false;
  }

  private place(
    rows: ReadonlyArray<Row>,
    left: number,
    top: number,
    colW: number,
    gap: number,
    cols: number,
    room: number,
  ): boolean {
    const u = services.layout.ui;
    let col = 0;
    let y = 0;
    for (const r of rows) {
      if (y > 0 && y + r.h > room) {
        col++;
        y = 0;
      }
      if (col >= cols) {
        return false;
      }
      r.root.setPosition(Math.round(left + col * (colW + gap) * u), Math.round(top + y));
      y += r.h + 4 * u;
    }
    return true;
  }

  private row(h: HeldMutation, colW: number, mode: Mode): Row {
    const u = services.layout.ui;
    const stack = h.def.maxStacks > 1 ? `  ${h.stacks}/${h.def.maxStacks}` : "";
    const label = `${h.def.name.toUpperCase()}${stack}`;
    if (mode === "dense") {
      const col = DENSE_PIPS * u;
      const line = pixelText(this, col, 0, h.value ? `${label}:  ${h.value}` : label, {
        color: TIER[h.def.rarity].light,
        originX: 0,
        originY: 0,
        maxWidth: colW * u - col,
      });
      const pips = tierPips(
        this,
        0,
        Math.min(line.height, LINE_HEIGHT * line.scaleY) / 2,
        h.def.rarity,
        u,
        1.5,
      );
      return { root: this.add.container(0, 0, [pips.g, line]), h: line.height };
    }
    const iconScale = Math.max(1, Math.round(u * 0.5));
    const iconW = 32 * iconScale;
    const panel = nine(this, "ui.panel", 0, 0, colW, 10);
    panel.setOrigin(0, 0);
    panel.setAlpha(0.55);
    const icon = this.add.image(4 * u, 4 * u, services.art.get(`icon.mut.${h.def.id}`).tex);
    icon.setOrigin(0, 0).setScale(iconScale);
    const tx = 4 * u + iconW + 4 * u;
    const textW = colW * u - tx - 4 * u;
    const name = pixelText(this, tx, 4 * u, label, {
      bold: true,
      color: TIER[h.def.rarity].light,
      originX: 0,
      originY: 0,
      maxWidth: textW,
    });
    const frame = iconTierFrame(this, 4 * u + iconW / 2, 4 * u + iconW / 2, iconW, h.def.rarity, u);
    const parts: Array<Phaser.GameObjects.GameObject> = [panel, frame, icon, name];
    let y = name.y + name.height + 2 * u;
    if (h.value) {
      const value = pixelText(this, tx, y, h.value, {
        color: COLORS.aqua,
        originX: 0,
        originY: 0,
        maxWidth: textW,
      });
      parts.push(value);
      y += value.height + 2 * u;
    }
    if (mode === "full" || !h.value) {
      const rule = pixelText(this, tx, y, mutationCardText(h.def, runStrain()), {
        color: 0xb8_d8_d2,
        originX: 0,
        originY: 0,
        maxWidth: textW,
      });
      parts.push(rule);
      y += rule.height + 2 * u;
    }
    const height = Math.max(y + 2 * u, 4 * u + iconW + 4 * u);
    panel.setSize(colW, height / u);
    return { root: this.add.container(0, 0, parts), h: height };
  }

  private close(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    services.audio.play("sfx.ui.back");
    this.scene.resume(this.from);
    this.scene.stop();
  }
}
