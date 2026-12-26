import Phaser from "phaser";
import { mutationCardText, strainTierKey } from "../../sim/meta/strains.ts";
import { stackOf } from "../../sim/mutations.ts";
import type { MutationDef, Rarity } from "../../sim/mutations.ts";
import { buildContext, stackChange } from "../../sim/mutationText.ts";
import { bodyPortrait } from "../render/bodyParts.ts";
import { runStrain } from "../meta.ts";
import { run } from "../run.ts";
import { haptic, services } from "../services.ts";
import { telemetry } from "../telemetry/index.ts";
import { bodyFloor } from "../ui/bodyFloor.ts";
import { sfx } from "../ui/metaUi.ts";
import {
  COLORS,
  PixelButton,
  badgeChip,
  badgeRise,
  bindPress,
  nine,
  pixelText,
  textScale,
  titleRoom,
} from "../ui/widgets.ts";
import { SHIMMER_BAND, SHIMMER_SIZE, flarePath, shimmerPoint } from "../ui/legendaryShimmer.ts";
import { DraftFanfare } from "../ui/draftFanfare.ts";
import type { CardBox } from "../ui/tiers.ts";
import { tierPanel } from "../ui/tierCard.ts";
import { tierFrame, tierPips } from "../ui/tierFrame.ts";
import {
  ARM_CAP,
  ARM_MIN,
  ArmGate,
  LEGENDARY_CORE,
  TIER,
  TIER_MARK,
  fanfare,
  focusGrow,
  FOCUS_LIFT,
  headroom,
  popClear,
  popLimit,
  revealPlan,
  tierLabel,
} from "../ui/tiers.ts";
import { MenuView } from "../ui/menuView.ts";
import { showUnlockToast } from "../ui/toast.ts";
import { activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

export type DraftKind = "draft" | "evolution";

/** Sparkles that sweep a Legendary card's frame as it lands. */
const SHIMMER_SPARKS = 3;
/** The build portrait beside the title, in ui pixels: the Build screen's frame at a draft's size. */
const PORTRAIT = 30;
/** The picked card's exit: a lift, then the flight into the swimmer; the pick ring finishes inside it. */
const PICK_LIFT = 140;
const PICK_FLY = 380;

/** The menu's scroll-up cue covers this much of the view's top edge (ui px) once the menu has scrolled. */
const SCROLL_CUE = 8;

/** The gap between stacked rows, in ui px: at least `min`, and room for the lower card's tier chip. */
function rowGap(min: number): number {
  return Math.max(min, badgeRise() + 2);
}

/** A banished card's shake and shrink: picks stay shut at least this long. */
const BANISH_SETTLE = 860;
/** Card text keeps this far in from the card edge (ui px), clear of the heaviest frame line and the corner studs. */
const TEXT_INSET = 6;
/** One breath of an Epic or Legendary card's halo, in seconds. */
const BREATHE_S = 2.2;

interface Card {
  def: MutationDef;
  root: Phaser.GameObjects.Container;
  panel: Phaser.GameObjects.NineSlice;
  glow: Phaser.GameObjects.Image;
  homeX: number;
  homeY: number;
  focus: number;
  tint: number;
  w: number;
  h: number;
  sheenIndex: number;
  pop: { v: number };
  popCap: number;
  landed: boolean;
  rarity: Rarity;
  text: TextStack;
  /** The row layout it was built for (size, text sizes); a card built for another layout is rebuilt on a reflow. */
  layout: string;
}

/**
 * A card's name and body as laid out: the menu's crisp pass may change their scales after layout, so the stack is
 * placed again from the live heights whenever a scale changes (`seen`), keeping a centered stack centered.
 */
interface TextStack {
  name: Phaser.GameObjects.BitmapText;
  body: Array<Phaser.GameObjects.BitmapText>;
  nameGap: number;
  gap: number;
  centered: boolean;
  /** The tier and level chips: their label never draws larger than the card name. */
  chips: Array<Phaser.GameObjects.Container>;
  /** The tier pips beside the tier chip (`chips[0]`), laid out for a chip `chipW` wide. */
  pips: Phaser.GameObjects.Graphics;
  chipW: number;
  /** Each chip's width at scale 1. */
  chipWs: Array<number>;
  /** The pips' width, and the room along the top edge for both chips and the pips between them. */
  pipsW: number;
  edge: number;
  seen: string;
}

function textScales(t: TextStack): string {
  return [t.name, ...t.body, ...t.chips].map((o) => o.scaleX).join(",");
}

function chipLabel(chip: Phaser.GameObjects.Container): Phaser.GameObjects.BitmapText | undefined {
  return chip.list.find((o): o is Phaser.GameObjects.BitmapText => o.type === "BitmapText");
}

/** Caps each chip's label at the name's scale (the menu's crisp pass rounds chips up), then sets the pips beside it. */
function fitChips(t: TextStack): void {
  for (const chip of t.chips) {
    const label = chipLabel(chip);
    if (label) {
      chip.setScale(Math.min(chip.scaleX, t.name.scaleX / label.scaleX));
    }
  }
  const label = t.chips[0] ? chipLabel(t.chips[0]) : undefined;
  const k = t.chips[0]?.scaleX ?? 1;
  const total = t.chipWs.reduce((a, b) => a + b, 0);
  if (label && total * k + t.pipsW > t.edge) {
    const fit = (t.edge - t.pipsW) / total;
    const whole = Math.max(1, Math.floor(label.scaleX * fit));
    for (const chip of t.chips) {
      chip.setScale(Math.min(chip.scaleX, whole / label.scaleX));
    }
  }
  placePips(t);
}

function placePips(t: TextStack): void {
  const [tier] = t.chips;
  if (tier) {
    t.pips.setX(t.chipW * tier.scaleX - t.chipW);
  }
}

/** The label scale a stack's chips draw at. */
function chipScale(t: TextStack): number {
  const [tier] = t.chips;
  const label = tier ? chipLabel(tier) : undefined;
  return tier && label ? tier.scaleX * label.scaleX : Infinity;
}

/** Every card in a row draws its chips at the smallest chip scale any of them needed, so the labels match. */
function evenChips(stacks: ReadonlyArray<TextStack>): void {
  const least = Math.min(...stacks.map(chipScale));
  for (const t of stacks) {
    for (const chip of t.chips) {
      const label = chipLabel(chip);
      if (label) {
        chip.setScale(Math.min(chip.scaleX, least / label.scaleX));
      }
    }
    placePips(t);
    t.seen = textScales(t);
  }
}

function placeStack(t: TextStack): void {
  fitChips(t);
  let y = t.centered ? -(t.name.height + t.nameGap + stackHeight(t.body, t.gap)) / 2 : t.name.y;
  t.name.setY(Math.round(y));
  y += t.name.height + t.nameGap;
  for (const b of t.body) {
    b.setY(Math.round(y));
    y += b.height + t.gap;
  }
  t.seen = textScales(t);
}

interface Slot {
  x: number;
  y: number;
}

interface Geometry {
  horizontal: boolean;
  grid: boolean;
  cols: number;
  cw: number;
  ch: number;
  gap: number;
  /** The gap between rows, in ui px: room for the lower card's tier chip. */
  rowGap: number;
  midY: number;
  top: number;
  bottom: number;
}

interface CardFace {
  name: Phaser.GameObjects.BitmapText;
  body: Array<Phaser.GameObjects.BitmapText>;
  change: string | null;
  room: number;
  gap: number;
}

function stackHeight(texts: ReadonlyArray<Phaser.GameObjects.BitmapText>, gap: number): number {
  let h = 0;
  for (const [i, t] of texts.entries()) {
    h += t.height + (i > 0 ? gap : 0);
  }
  return h;
}

function wholeStats(t: Phaser.GameObjects.BitmapText, text: string): void {
  t.setText(text);
  if (/[^;]\n/.test(t.getTextBounds().wrappedText)) {
    t.setText(text.split("; ").join(";\n"));
  }
}

function fitBody(face: CardFace, least: number): Array<Phaser.GameObjects.BitmapText> {
  const { room, gap, change } = face;
  let body = face.body;
  const stats = change ? body.at(-1) : undefined;
  const settle = (): void => {
    if (stats && change) {
      wholeStats(stats, change);
    }
  };
  settle();
  if (body.length > 1 && stackHeight(body, gap) > room) {
    const [rule, ...rest] = body;
    rule?.destroy();
    body = rest;
  }
  const floor = Math.max(bodyFloor(services.layout.dpr), least);
  while (stackHeight(body, gap) > room && body.every((t) => t.scaleX > floor)) {
    for (const t of body) {
      t.setScale(t.scaleX - 1);
    }
    settle();
  }
  return body;
}

export class DraftScene extends Phaser.Scene {
  private kind: DraftKind = "draft";
  private cards: Array<Card> = [];
  private index = -1;
  private armed = false;
  private picked = false;
  private t = 0;
  private chrome: Array<Phaser.GameObjects.GameObject> = [];
  private dim: Phaser.GameObjects.Rectangle | null = null;
  private hint: Phaser.GameObjects.BitmapText | null = null;
  private hintText = "";
  private banishMode = false;
  private rerollBtn: PixelButton | null = null;
  private banishBtn: PixelButton | null = null;
  private buildBtn: PixelButton | null = null;
  private tools = false;
  private regionTop = 0;
  private header: {
    title: Phaser.GameObjects.BitmapText;
    sub: Phaser.GameObjects.BitmapText;
    portrait: Array<Phaser.GameObjects.Container | Phaser.GameObjects.NineSlice>;
    subTop: number;
  } | null = null;
  private grid = false;
  private bodySize = 1;
  /**
   * The least scale card text is laid out at: 1 until the menu camera has to zoom out, then 1/zoom, because the crisp
   * pass never draws text under 1 device px and would otherwise grow it past its frame after layout.
   */
  private textLeast = 1;
  private drop = 0;
  private view: MenuView | null = null;
  private fanfare: DraftFanfare | null = null;
  private armTimer: Phaser.Time.TimerEvent | null = null;
  private gate: ArmGate | null = null;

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
    this.hint = null;
    this.banishMode = false;
    this.rerollBtn = null;
    this.banishBtn = null;
    this.buildBtn = null;
    this.bodySize = 1;
    this.textLeast = 1;
    this.drop = 0;
    this.view = null;
    this.fanfare = null;
    this.armTimer = null;
    this.gate = null;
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
    telemetry.draftRow(offers.map((o) => o.rarity));
    telemetry.event("draft", {
      kind: this.kind,
      offered: offers.map((o) => o.id),
      level: sim.player.level,
    });
    const L = services.layout;
    const u = L.ui;
    const evo = this.kind === "evolution";
    const ctx = run.ctx;
    const reroll = !evo && ctx !== null && ctx.mods.rerolls > 0;
    const banish = !evo && ctx !== null && ctx.mods.banishes > 0;
    this.tools = true;
    const n = offers.length;
    const dim = this.add
      .rectangle(0, 0, L.w, L.h, evo ? 0x0b_04_10 : 0x01_07_08, evo ? 0.74 : 0.55)
      .setOrigin(0, 0);
    dim.setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 260 });
    const view = new MenuView(this);
    this.fanfare = new DraftFanfare(this);
    this.view = view;
    this.grid = !evo && L.w / L.h > 1.05 && n >= 4;
    const grid = this.grid;
    const top = L.safe.top + (grid ? 13 : L.portrait ? 40 : 22) * u;
    const title = pixelText(this, L.w / 2, top, evo ? "EVOLVE" : "MUTATE", {
      size: grid ? 2 : 3,
      bold: true,
      outline: true,
      color: evo ? COLORS.evolution : COLORS.pink,
      fit: titleRoom(),
    });
    const sub = pixelText(this, L.w / 2, top + (grid ? 13 : 20) * u, this.subText(n), {
      size: 1,
      outline: true,
      color: COLORS.dim,
      maxWidth: L.w - 16 * u,
      align: 1,
    });
    sub.setY(Math.max(sub.y, Math.ceil(title.y + title.height / 2 + sub.height / 2 + u)));
    this.regionTop = Math.ceil(
      sub.y + sub.height / 2 + (grid ? 3 : 5) * u + headroom(badgeRise()) * u,
    );
    const portrait = this.portrait(title);
    this.header = { title, sub, portrait, subTop: sub.y - sub.height / 2 };
    for (const [i, o] of [title, sub, ...portrait].entries()) {
      const y = o.y;
      o.setAlpha(0);
      o.y = y - 10 * u;
      this.tweens.add({ targets: o, alpha: 1, y, delay: i * 80, duration: 300, ease: "Back.Out" });
    }

    this.placeCards(offers, 140);
    this.hintText = L.touch
      ? "Tap a card"
      : `Click, or press 1-${n}${reroll ? "   R: reroll" : ""}${banish ? "   B: banish" : ""}   I: build`;
    const hint = pixelText(this, L.w / 2, L.h - L.safe.bottom - 12 * u + this.drop, this.hintText, {
      size: 1,
      outline: true,
      color: COLORS.dim,
    });
    this.hint = hint;
    this.chrome = [title, sub, hint, ...portrait];
    this.dim = dim;
    this.buildTools(reroll, banish);
    hint.setAlpha(0);
    this.tweens.add({ targets: hint, alpha: 0.9, delay: 600, duration: 400 });
    if (evo) {
      for (const [i, text] of play.takeHeldUnlocks().entries()) {
        this.time.delayedCall(900 + i * 2400, () => {
          sfx("sfx.unlock", "sfx.levelup", { volume: 0.8 });
          this.tweens.add({ targets: title, alpha: 0, duration: 140 });
          showUnlockToast(this, title.y, text.kind, text.name.toUpperCase(), text.color, text.icon);
          this.tweens.add({ targets: title, alpha: 1, delay: 2340, duration: 220 });
        });
      }
    }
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
        } else if (ev.code === "KeyR" && this.rerollBtn) {
          this.reroll();
        } else if (ev.code === "KeyB" && this.banishBtn) {
          this.toggleBanish();
        } else if (ev.code === "KeyI") {
          this.openBuild();
        } else if (ev.code === "Escape" && this.banishMode) {
          this.toggleBanish();
        }
      });
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
    view.fit();
    this.settleZoom(offers);
    this.beginDeal(offers.length);
    this.cardsFirst();
  }

  /**
   * Once the menu knows its zoom: if text laid out under 1 device px would be drawn larger than laid out, deal the
   * same cards again with every card's text laid out at that size (cards grow to fit it) and fit again.
   */
  private settleZoom(offers: ReadonlyArray<MutationDef>): void {
    for (let k = 0; k < 3; k++) {
      const zoom = this.cameras.getCamera("menu")?.zoom ?? 1;
      const least = zoom < 1 ? 1 / zoom : 1;
      if (least <= this.textLeast + 1e-6) {
        return;
      }
      this.textLeast = least;
      for (const c of this.cards) {
        this.fanfare?.drop(c.root);
        this.tweens.killTweensOf(c.root);
        c.root.destroy();
      }
      this.cards = [];
      this.placeCards(offers, 140);
      this.view?.fit(true);
    }
  }

  /** A screen point (the swimmer, the screen center) in the menu camera's world, scroll and zoom included. */
  private toMenu(x: number, y: number): Phaser.Math.Vector2 {
    const cam = this.cameras.getCamera("menu") ?? this.cameras.main;
    cam.preRender();
    return cam.getWorldPoint(x, y);
  }

  /** When the menu has to scroll, the first view shows the whole card block, not the title above it. */
  private cardsFirst(): void {
    const view = this.view;
    const cam = this.cameras.getCamera("menu");
    if (!view?.scrollable || !cam || this.cards.length === 0) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const top = Math.min(
      ...this.cards.map((c) => c.homeY - c.h / 2 - 4 * u),
      (this.header?.subTop ?? Infinity) - (1 + SCROLL_CUE) * u,
    );
    const bottom = Math.max(...this.cards.map((c) => c.homeY + c.h / 2)) + 4 * u;
    cam.preRender();
    const seenTop = cam.getWorldPoint(0, L.safe.top).y;
    const seenBottom = cam.getWorldPoint(0, L.h - L.safe.bottom).y;
    if (bottom > seenBottom) {
      view.scrollTo(cam.scrollY + Math.min(bottom - seenBottom, Math.max(0, top - seenTop)));
      cam.preRender();
      this.fitTitle(cam.getWorldPoint(0, L.safe.top).y);
    }
  }

  /**
   * When the cards scroll the title's top out of view, MUTATE and its portrait shrink together (title at a whole
   * scale, never below body text) to fit whole between the scroll-up cue and the subtitle, or both hide; never
   * clipped or covered.
   */
  private fitTitle(seenTop: number): void {
    const head = this.header;
    if (!head) {
      return;
    }
    const u = services.layout.ui;
    const { title, portrait, subTop } = head;
    const box = portrait.length > 0 ? PORTRAIT * u : 0;
    const room = subTop - u - (seenTop + SCROLL_CUE * u);
    const tall = Math.max(title.height, box);
    if (tall <= room) {
      return;
    }
    const scale = title.scaleX;
    const next = Math.floor((scale * room) / tall);
    for (const o of [title, ...portrait]) {
      this.tweens.killTweensOf(o);
    }
    if (next < textScale(1)) {
      for (const o of [title, ...portrait]) {
        o.setVisible(false);
      }
      return;
    }
    const k = next / scale;
    title.setScale(next);
    const y = Math.floor(subTop - u - (tall * k) / 2);
    title.setY(y).setAlpha(1);
    const x = title.x - title.width / 2 - 8 * u * k - (box * k) / 2;
    for (const o of portrait) {
      o.setScale(o.scaleX * k)
        .setPosition(x, y)
        .setAlpha(1);
    }
  }

  private geometry(n: number): Geometry {
    const L = services.layout;
    const u = L.ui;
    const horizontal = L.w / L.h > 1.05;
    const hintY = L.h - L.safe.bottom - 12 * u;
    const regionTop = this.regionTop;
    const regionBottom = hintY - (this.tools ? 28 : 16) * u;
    const regionH = Math.max(40 * u, regionBottom - regionTop) / u;
    const midY = Math.round((regionTop + regionBottom) / 2);
    if (this.grid) {
      const gap = 4;
      const between = rowGap(gap);
      const cols = n >= 5 && Math.floor((L.uiW - 16 - 2 * gap) / 3) >= 100 ? 3 : 2;
      const rows = Math.ceil(n / cols);
      return {
        horizontal,
        grid: true,
        cols,
        gap,
        rowGap: between,
        cw: Math.min(170, Math.floor((L.uiW - 16 - (cols - 1) * gap) / cols)),
        ch: Math.min(90, Math.floor((regionH - (rows - 1) * between) / rows)),
        midY,
        top: regionTop,
        bottom: regionBottom,
      };
    }
    if (horizontal) {
      const gap = n >= 4 ? 5 : 8;
      return {
        horizontal,
        grid: false,
        cols: n,
        gap,
        rowGap: gap,
        cw: Math.min(128, Math.floor((L.uiW - (n >= 4 ? 14 : 24) - (n - 1) * gap) / n)),
        ch: Math.min(176, Math.floor(regionH)),
        midY,
        top: regionTop,
        bottom: regionBottom,
      };
    }
    const gap = rowGap(n >= 5 ? 5 : 8);
    return {
      horizontal,
      grid: false,
      cols: 1,
      gap,
      rowGap: gap,
      cw: Math.min(210, L.uiW - 16),
      ch: Math.min(96, Math.floor((regionH - (n - 1) * gap) / n)),
      midY,
      top: regionTop,
      bottom: regionBottom,
    };
  }

  private slot(g: Geometry, i: number, n: number): Slot {
    const L = services.layout;
    const u = L.ui;
    if (g.grid) {
      const rows = Math.ceil(n / g.cols);
      const row = Math.floor(i / g.cols);
      const inRow = Math.min(g.cols, n - row * g.cols);
      return {
        x: L.w / 2 + ((i % g.cols) - (inRow - 1) / 2) * (g.cw + g.gap) * u,
        y: g.midY + (row - (rows - 1) / 2) * (g.ch + g.rowGap) * u,
      };
    }
    return g.horizontal
      ? { x: L.w / 2 + (i - (n - 1) / 2) * (g.cw + g.gap) * u, y: g.midY }
      : { x: L.w / 2, y: g.midY + (i - (n - 1) / 2) * (g.ch + g.rowGap) * u };
  }

  /** Deals the cards, lowest tier first and Legendary last; returns when the last one has landed, in ms from now. */
  private placeCards(offers: ReadonlyArray<MutationDef>, delay: number): number {
    const n = offers.length;
    const g = this.rowGeometry(offers);
    const plan = revealPlan(
      offers.map((o) => o.rarity),
      delay,
      this.fanfare?.calm ?? false,
    );
    for (const [i, def] of offers.entries()) {
      const at = this.slot(g, i, n);
      this.cards.push(this.makeCard(def, i, at.x, at.y, g, plan.start[i]));
    }
    this.fanfare?.setBoxes(
      this.cards.map((c) => c.root),
      this.boxes(g, n),
    );
    this.placeChrome();
    return plan.readable;
  }

  /**
   * The row's geometry for these offers: one body size for every card, cards grown until the longest copy fits, and
   * the row and tools dropped below the region when it has to grow past it. Sets the body size and drop it used.
   */
  private rowGeometry(offers: ReadonlyArray<MutationDef>): Geometry {
    const n = offers.length;
    const g = this.geometry(n);
    const u = services.layout.ui;
    this.bodySize = this.dealBodySize(offers, g);
    for (let k = 0; k < 6; k++) {
      const over = this.overflow(offers, g);
      if (over <= 0) {
        break;
      }
      g.ch += Math.ceil(over / u);
    }
    const rows = g.grid ? Math.ceil(n / g.cols) : g.horizontal ? 1 : n;
    const total = (rows * g.ch + (rows - 1) * g.rowGap) * u;
    this.drop = Math.max(0, total - (g.bottom - g.top));
    if (this.drop > 0) {
      g.midY = Math.round(g.top + total / 2);
    }
    return g;
  }

  private layoutKey(g: Geometry): string {
    return `${g.cw},${g.ch},${this.bodySize},${this.textLeast}`;
  }

  /**
   * Lays the row out again for `defs` after a banish: the card at `fresh` is dealt in as usual; every other card keeps
   * its place and state, moved to its new slot, and is rebuilt in place (landed, no deal or reveal) only when the row's
   * size or text size changed. Then the menu fits again, and once more if its zoom grew the text.
   */
  private reflowRow(defs: ReadonlyArray<MutationDef>, fresh: number, delay: number): void {
    for (let k = 0; k < 3; k++) {
      const n = defs.length;
      const g = this.rowGeometry(defs);
      const key = this.layoutKey(g);
      const next: Array<Card> = [];
      for (const [j, def] of defs.entries()) {
        const at = this.slot(g, j, n);
        const old = this.cards.find((c) => c.def === def);
        if (old && j !== fresh && old.layout === key) {
          old.homeX = at.x;
          old.homeY = at.y;
          old.root.setPosition(at.x, at.y);
          next.push(old);
          continue;
        }
        if (old) {
          this.fanfare?.drop(old.root);
          this.tweens.killTweensOf(old.root);
          old.root.destroy();
        }
        next.push(this.makeCard(def, j, at.x, at.y, g, delay, j !== fresh));
      }
      this.cards = next;
      this.fanfare?.setBoxes(
        this.cards.map((c) => c.root),
        this.boxes(g, n),
      );
      this.placeChrome();
      this.view?.fit(true);
      const zoom = this.cameras.getCamera("menu")?.zoom ?? 1;
      const least = zoom < 1 ? 1 / zoom : 1;
      if (least <= this.textLeast + 1e-6) {
        return;
      }
      this.textLeast = least;
    }
  }

  /** Every card slot's resting box, for keeping sparks off the faces beside a burst. */
  private boxes(g: Geometry, n: number): Array<CardBox> {
    const u = services.layout.ui;
    return Array.from({ length: n }, (_, i) => {
      const at = this.slot(g, i, n);
      return { x: at.x - (g.cw * u) / 2, y: at.y - (g.ch * u) / 2, w: g.cw * u, h: g.ch * u };
    });
  }

  /** How far a card may pop without reaching the card beside it, across whichever axes have neighbors. */
  private popCap(def: MutationDef, g: Geometry): number {
    const pop = this.fanfareFor(def).pop;
    const across = g.grid || g.horizontal ? popLimit(pop, g.cw, g.gap) : pop;
    const down = g.grid || !g.horizontal ? popLimit(pop, g.ch, g.rowGap) : pop;
    const clear = popClear(pop, g.ch);
    return Math.min(across, down, clear);
  }

  private fanfareFor(def: MutationDef) {
    return fanfare(def.rarity, this.fanfare?.calm ?? false);
  }

  /**
   * Picks stay shut until each of `count` dealt cards reports its landing, at least `min` ms after now and at most
   * ARM_CAP; `then` runs as they open. Time is the scene's own update clock: the Clock's `now` is stale in `create`.
   */
  private beginDeal(count: number, min = ARM_MIN, then?: () => void): void {
    this.armed = false;
    this.gate = new ArmGate(count, this.t * 1000, min);
    this.armTimer?.remove();
    const open = (): void => {
      this.armTimer?.remove();
      this.armTimer = null;
      this.gate = null;
      this.armed = true;
      then?.();
    };
    const check = (): void => {
      const wait = this.gate?.wait(this.t * 1000);
      if (wait === null || wait === undefined) {
        return;
      }
      this.armTimer?.remove();
      this.armTimer = this.time.delayedCall(wait, open);
    };
    this.landed = check;
    this.armTimer = this.time.delayedCall(ARM_CAP, open);
    check();
  }

  /** A dealt card has landed. */
  private onLanded(): void {
    this.gate?.land();
    this.landed();
  }

  private landed: () => void = () => undefined;

  private overflow(offers: ReadonlyArray<MutationDef>, g: Geometry): number {
    let worst = 0;
    for (const def of offers) {
      const face = this.cardFace(def, g, this.bodySize);
      const body = fitBody(face, this.textLeast);
      worst = Math.max(worst, stackHeight(body, face.gap) - face.room);
      face.name.destroy();
      for (const t of body) {
        t.destroy();
      }
    }
    return worst;
  }

  private placeChrome(): void {
    const L = services.layout;
    const u = L.ui;
    this.hint?.setY(L.h - L.safe.bottom - 12 * u + this.drop);
    for (const b of [this.rerollBtn, this.banishBtn, this.buildBtn]) {
      b?.setY(L.h - L.safe.bottom - 27 * u + this.drop);
    }
  }

  private buildTools(reroll: boolean, banish: boolean): void {
    const L = services.layout;
    const u = L.ui;
    const y = L.h - L.safe.bottom - 27 * u + this.drop;
    const count = 1 + (reroll ? 1 : 0) + (banish ? 1 : 0);
    const bw = Math.min(76, Math.floor((L.uiW - 16 - (count - 1) * 6) / count));
    let slot = 0;
    const nextX = () => L.w / 2 + (slot++ - (count - 1) / 2) * (bw + 6) * u;
    if (reroll) {
      this.rerollBtn = new PixelButton(this, nextX(), y, "", () => this.reroll(), {
        width: bw,
        height: 15,
        color: 0xa8_ff_e6,
      });
    }
    if (banish) {
      this.banishBtn = new PixelButton(this, nextX(), y, "", () => this.toggleBanish(), {
        width: bw,
        height: 15,
        color: 0xff_a0_88,
      });
    }
    this.buildBtn = new PixelButton(this, nextX(), y, "BUILD", () => this.openBuild(), {
      width: bw,
      height: 15,
      color: 0xd8_e8_ff,
    });
    this.paintTools();
    for (const b of [this.rerollBtn, this.banishBtn, this.buildBtn]) {
      if (b) {
        b.setAlpha(0);
        this.tweens.add({ targets: b, alpha: 1, delay: 500, duration: 300 });
      }
    }
  }

  private paintTools(): void {
    const ctx = run.ctx;
    if (!ctx) {
      return;
    }
    if (this.rerollBtn) {
      this.rerollBtn.label.setText(`REROLL ${ctx.rerolls}`);
      this.rerollBtn.label.setTint(ctx.rerolls > 0 ? COLORS.white : 0x7d_91_8d);
      this.rerollBtn.bg.setTint(ctx.rerolls > 0 ? 0xa8_ff_e6 : 0x5b_6f_6c);
    }
    if (this.banishBtn) {
      this.banishBtn.label.setText(this.banishMode ? "CANCEL" : `BANISH ${ctx.banishes}`);
      this.banishBtn.label.setTint(ctx.banishes > 0 ? COLORS.white : 0x7d_91_8d);
      this.banishBtn.bg.setTint(
        this.banishMode ? 0xff_50_40 : ctx.banishes > 0 ? 0xff_a0_88 : 0x5b_6f_6c,
      );
    }
  }

  private reroll(): void {
    const ctx = run.ctx;
    const sim = run.sim;
    if (!ctx || !sim || !this.armed || this.picked || ctx.rerolls <= 0) {
      return;
    }
    const current = this.cards.map((c) => c.def.id);
    let fresh = sim.rollDraft(current, Math.max(1, this.cards.length));
    if (fresh.length === 0) {
      fresh = sim.rollDraft([], Math.max(1, this.cards.length));
    }
    if (fresh.length === 0 || !ctx.useReroll()) {
      return;
    }
    telemetry.draftRow(fresh.map((o) => o.rarity));
    telemetry.event("reroll", { offered: fresh.map((o) => o.id) });
    this.setBanishMode(false);
    this.armed = false;
    this.index = -1;
    sfx("sfx.draft.reroll", "sfx.draft.hover", { volume: 0.8 });
    haptic(15);
    for (const [j, c] of this.cards.entries()) {
      const root = c.root;
      this.fanfare?.drop(root);
      this.tweens.add({
        targets: root,
        alpha: 0,
        scale: 0.6,
        angle: (j - 1) * 14,
        y: root.y + 30 * services.layout.ui,
        duration: 200,
        ease: "Quad.In",
        onComplete: () => root.destroy(),
      });
    }
    this.cards = [];
    this.placeCards(fresh, 120);
    this.paintTools();
    this.view?.fit(true);
    this.settleZoom(fresh);
    this.beginDeal(fresh.length, 380);
  }

  private openBuild(): void {
    if (this.picked || !run.sim) {
      return;
    }
    services.audio.play("sfx.ui.click", { volume: 0.6 });
    this.scene.launch("Build", { from: "Draft" });
    this.scene.bringToTop("Build");
    this.scene.pause();
  }

  private toggleBanish(): void {
    const ctx = run.ctx;
    if (!ctx || this.picked || (!this.banishMode && ctx.banishes <= 0)) {
      return;
    }
    this.setBanishMode(!this.banishMode);
    services.audio.play("sfx.ui.click", { volume: 0.6, rate: this.banishMode ? 0.8 : 1.1 });
  }

  private setBanishMode(on: boolean): void {
    this.banishMode = on;
    for (const c of this.cards) {
      c.panel.setTint(on ? 0xff_9a_8a : c.tint);
    }
    this.hint?.setText(on ? "Pick a mutation to banish for this run" : this.hintText);
    this.hint?.setTint(on ? 0xff_8a_70 : COLORS.dim);
    this.paintTools();
  }

  private banishCard(i: number): void {
    const ctx = run.ctx;
    const sim = run.sim;
    const card = this.cards[i];
    if (!ctx || !sim || !card || !ctx.banish(card.def.id)) {
      return;
    }
    telemetry.event("banish", { id: card.def.id });
    this.setBanishMode(false);
    this.armed = false;
    this.index = -1;
    sfx("sfx.draft.banish", "sfx.draft.hover", { volume: 0.9 });
    haptic([25, 30, 25]);
    const root = card.root;
    this.fanfare?.drop(root);
    card.panel.setTint(0xff_40_30);
    this.tweens.add({
      targets: root,
      x: root.x + 3 * services.layout.ui,
      duration: 40,
      yoyo: true,
      repeat: 3,
      onComplete: () => {
        this.tweens.add({
          targets: root,
          scale: 0.1,
          alpha: 0,
          angle: -30,
          duration: 240,
          ease: "Quad.In",
          onComplete: () => root.destroy(),
        });
      },
    });
    const others = this.cards.filter((c) => c !== card).map((c) => c.def.id);
    const replacement = sim.rollDraft(others, 1)[0];
    this.cards = this.cards.filter((c) => c !== card);
    this.beginDeal(replacement ? 1 : 0, BANISH_SETTLE, () => {
      if (this.cards.length === 0) {
        this.play?.onDraftPicked("", false);
        this.scene.stop();
      }
    });
    const defs = this.cards.map((c) => c.def);
    if (replacement) {
      defs.splice(i, 0, replacement);
    }
    if (defs.length > 0) {
      this.header?.sub.setText(this.subText(defs.length));
      this.reflowRow(defs, replacement ? i : -1, 380);
    }
  }

  private subText(n: number): string {
    const sim = run.sim;
    if (this.kind === "evolution") {
      return `Pick 1 of ${n} and heal 1 Capsid`;
    }
    return `Growth level ${(sim?.player.level ?? 1) - (sim?.pendingLevels ?? 0) + 1}: pick 1 of ${n}`;
  }

  private dealBodySize(offers: ReadonlyArray<MutationDef>, g: Geometry): number {
    let size = Math.max(
      textScale(g.horizontal || g.grid ? 0.75 : 1),
      bodyFloor(services.layout.dpr),
      this.textLeast,
    );
    for (const def of offers) {
      const face = this.cardFace(def, g, size);
      const body = fitBody(face, this.textLeast);
      size = Math.min(size, body[0]?.scaleX ?? size);
      face.name.destroy();
      for (const t of body) {
        t.destroy();
      }
    }
    return size;
  }

  private cardFace(def: MutationDef, g: Geometry, size: number): CardFace {
    const u = services.layout.ui;
    const { cw, ch, grid } = g;
    const sim = run.sim;
    const changeText = sim ? stackChange(def, buildContext(sim)) : null;
    const lines: Array<[string, number]> = [[mutationCardText(def, runStrain()), 0xd8_f3_ee]];
    if (changeText) {
      lines.push([changeText, COLORS.aqua]);
    }
    if (g.horizontal && !grid) {
      const inner = (cw - 16) * u;
      const name = pixelText(this, 0, 0, def.name.toUpperCase(), {
        bold: true,
        outline: true,
        maxWidth: (cw - 18) * u,
        align: 1,
        originY: 0,
        scale: Math.max(textScale(), this.textLeast),
      });
      while (name.width > (cw - 18) * u && name.scaleX > this.textLeast + 1 - 1e-6) {
        name.setScale(name.scaleX - 1);
      }
      const body = lines.map(([text, color]) =>
        pixelText(this, 0, 0, text, { color, scale: size, maxWidth: inner, align: 1, originY: 0 }),
      );
      return {
        name,
        body,
        change: changeText,
        room: ch * u - 30 * u - 32 - name.height,
        gap: 4 * u,
      };
    }
    const tx = this.tileTextX(g);
    const width = (cw / 2 - (grid ? 5 : 7)) * u - tx;
    const name = pixelText(this, tx, 0, def.name.toUpperCase(), {
      bold: true,
      outline: true,
      originX: 0,
      originY: 0,
      maxWidth: width,
      scale: Math.max(textScale(), this.textLeast),
    });
    const body = lines.map(([text, color]) =>
      pixelText(this, tx, 0, text, { color, scale: size, maxWidth: width, originX: 0, originY: 0 }),
    );
    return {
      name,
      body,
      change: changeText,
      room: (ch - 2 * TEXT_INSET) * u - name.height - 2 * u,
      gap: 2 * u,
    };
  }

  private tileIconScale(g: Geometry): number {
    const u = services.layout.ui;
    return Math.max(1, Math.round((u * Math.min(g.ch * 0.55, g.grid ? 18 : 36)) / 32));
  }

  private tileTextX(g: Geometry): number {
    const u = services.layout.ui;
    const pad = g.grid ? 5 : 8;
    return -(g.cw / 2 - 2 * pad) * u + 32 * this.tileIconScale(g);
  }

  private makeCard(
    def: MutationDef,
    i: number,
    hx: number,
    hy: number,
    g: Geometry,
    delay: number,
    instant = false,
  ): Card {
    const u = services.layout.ui;
    const { cw, ch, grid } = g;
    const sim = run.sim;
    const tier = TIER[def.rarity];
    const f = this.fanfareFor(def);
    const glow = this.add
      .image(0, 0, "fx.glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tier.base);
    glow.setDisplaySize(cw * u * f.halo, ch * u * f.halo);
    glow.setAlpha(f.glow);
    const legendary = def.rarity === "legendary";
    const panel = tierPanel(this, def.rarity, 0, 0, cw, ch);
    const tint = COLORS.white;
    panel.setTint(tint);
    const frame = tierFrame(this, cw * u, ch * u, def.rarity, {
      u,
      alpha: legendary ? 0.8 : 1,
      pips: false,
    });
    const icon = this.add.image(0, 0, services.art.get(`icon.mut.${def.id}`).tex);
    const parts: Array<Phaser.GameObjects.GameObject> = [glow, panel, frame, icon];
    const sheenIndex = 3;
    const stacks = sim ? stackOf(sim.stacks, def.id) : 0;
    const level =
      def.maxStacks > 1
        ? stacks > 0
          ? `LV ${stacks + 1}/${def.maxStacks}`
          : "NEW"
        : stacks > 0
          ? ""
          : "NEW";
    const face = this.cardFace(def, g, this.bodySize);
    const { name, gap } = face;
    const body = fitBody(face, this.textLeast);
    const bodyH = stackHeight(body, gap);
    let y: number;
    let nameGap: number;
    if (g.horizontal && !grid) {
      const iconScale = Math.max(
        1,
        Math.min(Math.round((u * 36) / 32), Math.floor((face.room + 32 - bodyH) / 32)),
      );
      y = -(ch / 2) * u + 9 * u;
      icon.setScale(iconScale);
      icon.setPosition(0, y + 16 * iconScale);
      y += 32 * iconScale + 6 * u;
      name.setY(Math.round(y));
      nameGap = 4 * u;
      y += name.height + nameGap;
    } else {
      const iconScale = this.tileIconScale(g);
      icon.setScale(iconScale);
      icon.setPosition(-(cw / 2 - (grid ? 5 : 8)) * u + 16 * iconScale, 0);
      nameGap = 2 * u;
      y = -(name.height + nameGap + bodyH) / 2;
      name.setY(Math.round(y));
      y += name.height + nameGap;
    }
    parts.push(name);
    for (const t of body) {
      t.setY(Math.round(y));
      parts.push(t);
      y += t.height + gap;
    }
    const chip = badgeChip(
      this,
      -(cw / 2 - 4) * u,
      -(ch / 2) * u,
      tierLabel(def.rarity),
      tier.light,
      "left",
    );
    const chipW = chip.getBounds().width;
    const pips = tierPips(
      this,
      -(cw / 2 - 4) * u + chipW + 2 * u,
      -(ch / 2) * u + (TIER_MARK[def.rarity].weight * u) / 2,
      def.rarity,
      u,
    );
    parts.push(pips.g, chip);
    const chips = [chip];
    const chipWs = [chipW];
    if (level) {
      const levelColor = level === "NEW" ? COLORS.gold : COLORS.aqua;
      const levelChip = badgeChip(this, (cw / 2 - 4) * u, -(ch / 2) * u, level, levelColor);
      chips.push(levelChip);
      chipWs.push(levelChip.getBounds().width);
      parts.push(levelChip);
    }
    const root = this.add.container(hx, hy + 60 * u, parts);
    root.setSize(cw * u, ch * u);
    root.setAlpha(0);
    root.setScale(0, 0.6);
    root.setAngle((i - 1) * 6);
    const card: Card = {
      def,
      root,
      panel,
      glow,
      homeX: hx,
      homeY: hy,
      focus: 0,
      tint,
      w: cw * u,
      h: ch * u,
      sheenIndex,
      pop: { v: 1 },
      popCap: this.popCap(def, g),
      landed: false,
      rarity: def.rarity,
      text: {
        name,
        body,
        nameGap,
        gap,
        centered: !(g.horizontal && !grid),
        chips,
        pips: pips.g,
        chipW,
        chipWs,
        pipsW: pips.w + 4 * u,
        edge: (cw - 8) * u,
        seen: "",
      },
      layout: this.layoutKey(g),
    };
    fitChips(card.text);
    if (instant) {
      root.setPosition(hx, hy).setAlpha(1).setScale(1).setAngle(0);
      card.landed = true;
    } else if (f.anticipationMs > 0) {
      this.time.delayedCall(delay, () => {
        if (root.active) {
          this.fanfare?.anticipate(hx, hy, cw * u, ch * u, def.rarity);
        }
      });
    }
    if (!instant) {
      this.tweens.add({
        targets: root,
        y: hy,
        alpha: 1,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        delay: delay + f.anticipationMs,
        duration: f.dealMs,
        ease: "Back.Out",
        onStart: () =>
          services.audio.play("sfx.draft.hover", {
            volume: 0.6,
            rate: 0.9 + TIER_MARK[def.rarity].rank * 0.12,
          }),
        onComplete: () => {
          card.landed = true;
          this.onLanded();
          if (this.picked) {
            return;
          }
          this.fanfare?.land(card);
          this.fanfare?.punch(
            card,
            this.cards.map((c) => c.pop),
          );
          if (legendary) {
            this.revealLegendary(root, cw * u, ch * u);
          }
        },
      });
    }
    root.setInteractive({ useHandCursor: true });
    root.on("pointerover", () => this.setFocus(this.cards.indexOf(card)));
    bindPress(root, () => this.pick(this.cards.indexOf(card)), {
      armed: () => this.armed && !this.picked,
      onDown: () => this.setFocus(this.cards.indexOf(card)),
    });
    return card;
  }

  /** The build so far, as the Build screen shows it, framed left of the title; none where it would not fit. */
  private portrait(
    title: Phaser.GameObjects.GameObject & { x: number; y: number; width: number },
  ): Array<Phaser.GameObjects.Container | Phaser.GameObjects.NineSlice> {
    const sim = run.sim;
    const L = services.layout;
    const u = L.ui;
    const box = PORTRAIT * u;
    const x = title.x - title.width / 2 - 8 * u - box / 2;
    if (!sim || x - box / 2 < L.safe.left + 4 * u) {
      return [];
    }
    const frame = nine(this, "ui.portrait.frame", x, title.y, PORTRAIT, PORTRAIT);
    const still = bodyPortrait(
      this,
      sim,
      strainTierKey(runStrain(), sim.player.tier),
      (PORTRAIT / 2 - 4) * u,
    );
    still.setPosition(x, title.y);
    return [frame, still];
  }

  /** A Legendary's shimmer sweep and stinger as its card lands. */
  private revealLegendary(root: Phaser.GameObjects.Container, w: number, h: number): void {
    services.audio.play("sfx.draft.reveal.legendary");
    const info = services.art.get("fx.card.legendary.reveal");
    if (!info.anim) {
      return;
    }
    const u = services.layout.ui;
    const flare = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    flare.lineStyle(SHIMMER_BAND * u, LEGENDARY_CORE, 1);
    flare.strokePoints(
      flarePath(w / u, h / u).map((p) => new Phaser.Math.Vector2(p.x * u, p.y * u)),
      false,
    );
    root.addAt(flare, 2);
    this.tweens.chain({
      targets: flare,
      tweens: [
        { alpha: this.fanfare?.calm ? 0.35 : 1, duration: 140, ease: "Quad.Out" },
        { alpha: 0, duration: 760, ease: "Sine.In" },
      ],
      onComplete: () => flare.destroy(),
    });
    for (let i = 0; i < (this.fanfare?.calm ? 0 : SHIMMER_SPARKS); i++) {
      const fx = this.add.sprite(0, 0, info.tex, 0).setBlendMode(Phaser.BlendModes.ADD);
      fx.setDisplaySize(SHIMMER_SIZE * u, SHIMMER_SIZE * u).setVisible(false);
      root.addAt(fx, 2);
      const sweep = { k: 0 };
      this.tweens.add({
        targets: sweep,
        k: 1,
        delay: i * 90,
        duration: 900,
        ease: "Sine.InOut",
        onStart: () => {
          const p = shimmerPoint(w / u, h / u, 0);
          fx.setPosition(p.x * u, p.y * u).setVisible(true);
          fx.play({ key: info.anim, repeat: -1 });
        },
        onUpdate: () => {
          const p = shimmerPoint(w / u, h / u, sweep.k);
          fx.setPosition(p.x * u, p.y * u);
        },
        onComplete: () => fx.destroy(),
      });
    }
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
    if (!this.armed || this.picked || i < 0) {
      return;
    }
    if (this.banishMode) {
      this.banishCard(i);
      return;
    }
    const card = this.cards[i];
    const play = this.play;
    if (!card || !play) {
      return;
    }
    this.picked = true;
    this.index = i;
    this.input.enabled = false;
    play.resumeControls();
    const evo = this.kind === "evolution";
    const rarity = card.def.rarity;
    services.audio.play(
      evo
        ? "sfx.evolution.pick"
        : rarity === "legendary"
          ? "sfx.draft.pick.legendary"
          : rarity === "epic"
            ? "sfx.draft.pick.epic"
            : rarity === "rare"
              ? "sfx.draft.pick.rare"
              : "sfx.draft.pick.common",
    );
    haptic([12, 20, 30]);
    this.fanfare?.pick(card);
    const target = this.toMenu(
      evo ? services.layout.w / 2 : run.playerScreenX,
      evo ? services.layout.h / 2 : run.playerScreenY,
    );
    this.fanfare?.ringIn(target.x, target.y, rarity, PICK_LIFT + PICK_FLY - 40);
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
      targets: [
        ...this.chrome,
        ...[this.rerollBtn, this.banishBtn, this.buildBtn].filter((b) => b !== null),
      ],
      alpha: 0,
      duration: 250,
    });
    const root = card.root;
    this.tweens.killTweensOf(root);
    root.setAlpha(1).setAngle(0);
    this.tweens.add({
      targets: root,
      scale: 1.12,
      duration: PICK_LIFT,
      ease: "Quad.Out",
      yoyo: false,
      onComplete: () => {
        this.tweens.add({
          targets: root,
          x: target.x,
          y: target.y,
          scale: 0.05,
          angle: 200,
          alpha: 0.4,
          duration: PICK_FLY,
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
    this.fanfare?.update(dt);
    const calm = this.fanfare?.calm ?? false;
    let changed = false;
    for (const c of this.cards) {
      if (c.text.seen !== textScales(c.text)) {
        placeStack(c.text);
        changed = true;
      }
    }
    if (changed) {
      evenChips(this.cards.map((c) => c.text));
    }
    for (const [i, c] of this.cards.entries()) {
      const target = i === this.index && !this.picked ? 1 : 0;
      c.focus += (target - c.focus) * Math.min(1, dt * 14);
      if (!this.picked && c.landed) {
        c.root.setScale(
          (1 + c.focus * focusGrow(c.h / services.layout.ui)) * Math.min(c.pop.v, c.popCap),
        );
        c.root.y =
          c.homeY -
          c.focus * FOCUS_LIFT * services.layout.ui +
          (calm ? 0 : Math.sin(this.t * 2 + i) * services.layout.ui * 0.6);
      }
      const f = this.fanfareFor(c.def);
      const breathe =
        f.breathe > 0
          ? f.breathe * (0.5 + 0.5 * Math.sin((this.t * Math.PI * 2) / BREATHE_S + i))
          : 0;
      c.glow.setAlpha(
        f.glow + breathe + c.focus * 0.25 + (calm ? 0 : Math.sin(this.t * 3 + i) * 0.03),
      );
    }
  }
}
