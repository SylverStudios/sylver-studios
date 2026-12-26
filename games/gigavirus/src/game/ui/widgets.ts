import Phaser from "phaser";
import { PressGate } from "../input/gesture.ts";
import { services } from "../services.ts";
import {
  FONT,
  FONT_BOLD,
  FONT_BOLD_OUTLINE,
  FONT_OUTLINE,
  LINE_HEIGHT,
  TEXT_PITCH,
} from "./font.ts";
import { CAP_PX } from "./bodyFloor.ts";
import { lockArtScale } from "./lockArt.ts";
import { MIN_TOUCH_CSS, unitsFor } from "./touch.ts";
import { stepFocus } from "./focusStep.ts";
import { TIER } from "./tiers.ts";

const PRESS_SLOP_CSS = 14;

export function touchUnits(cssPx: number): number {
  const L = services.layout;
  return unitsFor(cssPx, L.dpr, L.ui);
}

export function touchReach(visible: number): number {
  return Math.max(visible, MIN_TOUCH_CSS * services.layout.dpr);
}

export interface PressOptions {
  armed?: () => boolean;
  onDown?: () => void;
  onRelease?: () => void;
}

export function bindPress(
  obj: Phaser.GameObjects.GameObject,
  onPress: () => void,
  options: PressOptions = {},
): PressGate {
  const gate = new PressGate(PRESS_SLOP_CSS * services.layout.dpr);
  const end = (wasPressed: boolean): void => {
    if (wasPressed && !gate.pressed) {
      options.onRelease?.();
    }
  };
  obj.on("pointerdown", (p: Phaser.Input.Pointer) => {
    if (gate.down({ id: p.id, x: p.x, y: p.y }, options.armed?.() ?? true)) {
      options.onDown?.();
    }
  });
  obj.on("pointermove", (p: Phaser.Input.Pointer) => {
    const was = gate.pressed;
    gate.move({ id: p.id, x: p.x, y: p.y });
    end(was);
  });
  obj.on("pointerout", (p: Phaser.Input.Pointer) => {
    const was = gate.pressed;
    gate.out(p.id);
    end(was);
  });
  obj.on("pointerup", (p: Phaser.Input.Pointer) => {
    const was = gate.pressed;
    const fire = gate.up(p.id);
    end(was);
    if (fire) {
      onPress();
    }
  });
  return gate;
}

export const COLORS = {
  aqua: 0x3d_f5_c8,
  danger: 0xff_4b_2b,
  hazard: 0xf5_e6_63,
  magenta: 0xe0_3c_ff,
  pink: 0xff_9e_f2,
  white: 0xff_ff_ff,
  ink: 0x06_1a_1c,
  panel: 0x0c_2b_2a,
  dim: 0x7f_b7_ae,
  gold: 0xff_d3_6b,
  evolution: TIER.evolution.base,
  lime: 0xd3_ef_6a,
};

export interface TextOptions {
  size?: number;
  bold?: boolean;
  outline?: boolean;
  color?: number;
  originX?: number;
  originY?: number;
  align?: 0 | 1 | 2;
  maxWidth?: number;
  fit?: number;
  scale?: number;
}

export function uiScale(): number {
  return services.layout.ui;
}

/** A badge chip's height in screen pixels at label scale \`s\`: the label's whole line and a pixel of frame each side. */
function chipHeight(s: number): number {
  return (LINE_HEIGHT + 2) * s;
}

/** How far a badge chip centered on an edge reaches past it, in ui pixels. */
export function badgeRise(): number {
  return Math.ceil(chipHeight(textScale(0.75)) / 2 / uiScale());
}

/** The center of a badge on a button `h` ui pixels high, from the button's center: clear of the label's capitals. */
function badgeY(h: number, labelY: number, labelScale: number): number {
  const u = uiScale();
  const capTop = labelY - (CAP_PX / 2 + 1) * labelScale;
  return Math.round(Math.min(-(h / 2) * u, capTop - chipHeight(textScale(0.75)) / 2 - u / 2));
}

/** The gap in ui pixels that keeps the badge of a button `h` high off what is above it, and at least `least`. */
export function badgeGap(h: number, least: number): number {
  const top = chipHeight(textScale(0.75)) / 2 - badgeY(h, -uiScale() / 2, textScale());
  return Math.max(least, Math.ceil(top / uiScale() - h / 2) + 1);
}

export function textScale(size = 1): number {
  return Math.max(1, Math.round(uiScale() * size * TEXT_PITCH));
}

/** The pitch of single-line rows in ui pixels: `least`, or more where the text needs it to keep its lines apart. */
export function linePitch(least: number): number {
  return Math.max(least, Math.ceil(((CAP_PX + 5) * textScale()) / uiScale()));
}

export function titleRoom(): number {
  return services.layout.w * 0.8;
}

export function pixelText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  options: TextOptions = {},
): Phaser.GameObjects.BitmapText {
  const font = options.bold
    ? options.outline
      ? FONT_BOLD_OUTLINE
      : FONT_BOLD
    : options.outline
      ? FONT_OUTLINE
      : FONT;
  const t = scene.add.bitmapText(Math.round(x), Math.round(y), font, text);
  const s = options.scale ?? textScale(options.size);
  t.setScale(s);
  t.setOrigin(options.originX ?? 0.5, options.originY ?? 0.5);
  if (options.align !== undefined) {
    t.setCenterAlign();
  }
  if (options.align === 0) {
    t.setLeftAlign();
  }
  if (options.align === 2) {
    t.setRightAlign();
  }
  if (options.maxWidth) {
    t.setMaxWidth(Math.floor(options.maxWidth));
  }
  if (options.fit && t.width > options.fit) {
    t.setScale(Math.max(1, Math.floor((options.fit / t.width) * s)));
  }
  t.setTint(options.color ?? COLORS.white);
  return t;
}

export function snap(v: number): number {
  return Math.round(v);
}

export function nine(
  scene: Phaser.Scene,
  key: string,
  x: number,
  y: number,
  wUi: number,
  hUi: number,
): Phaser.GameObjects.NineSlice {
  const info = services.art.get(key);
  const [l, t, r, b] = info.slice;
  const ns = scene.add.nineslice(
    snap(x),
    snap(y),
    info.tex,
    0,
    Math.max(wUi, l + r + 1),
    Math.max(hUi, t + b + 1),
    l,
    r,
    t,
    b,
  );
  ns.setScale(uiScale());
  return ns;
}

export interface ButtonOptions {
  width?: number;
  height?: number;
  size?: number;
  locked?: boolean;
  tag?: string;
  badge?: string;
  color?: number;
  hold?: number;
  lockArt?: string;
  onFocus?: (on: boolean) => void;
  onDeny?: () => void;
}

const BUTTONS = new WeakSet<Phaser.GameObjects.GameObject>();

export function isPixelButton(o: Phaser.GameObjects.GameObject): o is PixelButton {
  return BUTTONS.has(o);
}

export function isContainer(o: Phaser.GameObjects.GameObject): o is Phaser.GameObjects.Container {
  return o.type === "Container";
}

export function isText(o: Phaser.GameObjects.GameObject): o is Phaser.GameObjects.BitmapText {
  return o.type === "BitmapText";
}

function hasBounds(
  o: Phaser.GameObjects.GameObject,
): o is Phaser.GameObjects.GameObject & { getBounds(): Phaser.Geom.Rectangle } {
  return "getBounds" in o && typeof o.getBounds === "function";
}

function shown(o: Phaser.GameObjects.GameObject): boolean {
  return o.active && !("visible" in o && o.visible === false);
}

function targetAt(
  o: Phaser.GameObjects.GameObject,
  self: PixelButton,
  wx: number,
  wy: number,
): boolean {
  if (o === self || !shown(o)) {
    return false;
  }
  if (o.input?.enabled) {
    if (isPixelButton(o)) {
      if (o.faceContains(wx, wy)) {
        return true;
      }
    } else if (hasBounds(o)) {
      const b = o.getBounds();
      if (b.contains(wx, wy) && !b.contains(self.x, self.y)) {
        return true;
      }
    }
  }
  return isContainer(o) && o.list.some((c) => targetAt(c, self, wx, wy));
}

export const crispUp = new WeakSet<Phaser.GameObjects.GameObject>();

export function badgeChip(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color = COLORS.gold,
  anchor: "left" | "right" = "right",
): Phaser.GameObjects.Container {
  const left = anchor === "left";
  const label = pixelText(scene, 0, 0, text, {
    size: 0.75,
    color,
    originX: left ? 0 : 1,
    outline: true,
  });
  const s = label.scaleX;
  const chip = scene.add.graphics();
  const w = label.width + 2 * s;
  const h = chipHeight(s);
  const x0 = left ? -s : -w + s;
  chip.fillStyle(0x0b_16_18, 0.94);
  chip.fillRect(x0, -h / 2, w, h);
  chip.lineStyle(s, color, 0.8);
  chip.strokeRect(x0, -h / 2, w, h);
  const badge = scene.add.container(x, y, [chip, label]);
  crispUp.add(badge);
  return badge;
}

export class PixelButton extends Phaser.GameObjects.Container {
  readonly bg: Phaser.GameObjects.NineSlice;
  readonly label: Phaser.GameObjects.BitmapText;
  private readonly onPress: () => void;
  readonly locked: boolean;
  private focused = false;
  private pressT = 0;
  private readonly baseTint: number;
  private readonly tag: string;
  private readonly faceW: number;
  private readonly faceH: number;
  private readonly hold: number;
  private holdT = -1;
  private holdDone = false;
  private keyHolding = false;
  private holdFill: Phaser.GameObjects.Rectangle | null = null;
  private readonly onFocus: ((on: boolean) => void) | undefined;
  private readonly onDeny: (() => void) | undefined;
  readonly lockIcon: Phaser.GameObjects.Sprite | null = null;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    text: string,
    onPress: () => void,
    options: ButtonOptions = {},
  ) {
    super(scene, snap(x), snap(y));
    const u = uiScale();
    const w = options.width ?? 96;
    const h = options.height ?? 18;
    this.locked = options.locked ?? false;
    this.onPress = onPress;
    this.bg = nine(scene, "ui.button", 0, 0, w, h);
    this.baseTint = this.locked ? 0x5b_6f_6c : (options.color ?? 0xff_ff_ff);
    this.bg.setTint(this.baseTint);
    this.label = pixelText(scene, 0, -u * 0.5, text, {
      size: options.size ?? 1,
      bold: true,
      color: this.locked ? 0x7d_91_8d : COLORS.white,
    });
    if ((options.size ?? 1) > 1) {
      this.label.y += this.label.scaleY;
    }
    this.add([this.bg, this.label]);
    this.tag = options.tag ?? "";
    let badge: Phaser.GameObjects.Container | null = null;
    if (options.badge) {
      const y = badgeY(h, this.label.y, this.label.scaleY);
      badge = badgeChip(scene, (w / 2) * u - 3 * u, y, options.badge);
      this.add(badge);
    }
    this.onFocus = options.onFocus;
    this.onDeny = options.onDeny;
    if (this.locked && options.lockArt && services.art.has(options.lockArt)) {
      const art = services.art.get(options.lockArt);
      const icon = scene.add.sprite(0, 0, art.tex, 0);
      icon.setScale(lockArtScale(services.layout.dpr, h * u - 4 * u, art.fh));
      this.lockIcon = icon;
      this.add(icon);
      if (badge) {
        icon.y = u;
        this.bringToTop(badge);
      }
    } else if (this.locked) {
      const lock = scene.add.graphics();
      const lx = -this.label.width / 2 - 9 * u;
      lock.fillStyle(0x9a_ab_a7, 1);
      lock.fillRect(lx + u, -4 * u, u, 3 * u);
      lock.fillRect(lx + 4 * u, -4 * u, u, 3 * u);
      lock.fillRect(lx + 2 * u, -5 * u, 2 * u, u);
      lock.fillRect(lx, -u, 6 * u, 5 * u);
      lock.fillStyle(0x2c_38_36, 1);
      lock.fillRect(lx + 2 * u + Math.floor(u / 2), 0, u, 2 * u);
      this.label.x += 4 * u;
      lock.x = 4 * u;
      this.add(lock);
    }
    this.faceW = w * u;
    this.faceH = h * u;
    this.hold = this.locked ? 0 : (options.hold ?? 0);
    this.setSize(this.faceW, this.faceH);
    const reachW = touchReach(this.faceW);
    const reachH = touchReach(this.faceH);
    this.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(
        (this.faceW - reachW) / 2,
        (this.faceH - reachH) / 2,
        reachW,
        reachH,
      ),
      hitAreaCallback: (area: Phaser.Geom.Rectangle, x: number, y: number) =>
        this.reaches(area, x, y),
      useHandCursor: !this.locked,
    });
    this.on("pointerover", () => this.setFocus(true));
    this.on("pointerout", () => this.setFocus(false));
    bindPress(this, () => this.released(), {
      onDown: () => {
        this.pressT = 1;
        this.setScale(0.94);
        if (this.hold > 0) {
          this.startHold();
        }
      },
      onRelease: () => {
        this.setScale(this.focused ? 1.04 : 1);
        this.stopHold();
      },
    });
    BUTTONS.add(this);
    scene.add.existing(this);
  }

  get isFocused(): boolean {
    return this.focused;
  }

  faceContains(wx: number, wy: number): boolean {
    const p = this.getWorldTransformMatrix().applyInverse(wx, wy);
    return Math.abs(p.x) <= this.faceW / 2 && Math.abs(p.y) <= this.faceH / 2;
  }

  private reaches(area: Phaser.Geom.Rectangle, x: number, y: number): boolean {
    if (!Phaser.Geom.Rectangle.Contains(area, x, y)) {
      return false;
    }
    if (x >= 0 && x <= this.faceW && y >= 0 && y <= this.faceH) {
      return true;
    }
    const p = this.getWorldTransformMatrix().transformPoint(
      x - this.displayOriginX,
      y - this.displayOriginY,
    );
    return !this.scene.children.list.some((o) => targetAt(o, this, p.x, p.y));
  }

  private startHold(): void {
    this.holdT = 0;
    this.holdDone = false;
    if (!this.holdFill) {
      const u = uiScale();
      this.holdFill = this.scene.add.rectangle(
        -this.faceW / 2 + 2 * u,
        0,
        0,
        this.faceH - 5 * u,
        0xff_ff_ff,
        0.4,
      );
      this.holdFill.setOrigin(0, 0.5);
      this.addAt(this.holdFill, 1);
    }
    this.holdFill.setVisible(true);
    this.holdFill.setSize(0, this.faceH - 5 * uiScale());
  }

  private stopHold(): void {
    this.holdT = -1;
    this.holdFill?.setVisible(false);
  }

  keyDown(): void {
    if (this.hold <= 0) {
      this.activate();
      return;
    }
    if (this.keyHolding) {
      return;
    }
    this.keyHolding = true;
    this.holdDone = false;
    this.setScale(0.94);
    this.startHold();
  }

  keyUp(): void {
    if (!this.keyHolding) {
      return;
    }
    this.keyHolding = false;
    this.stopHold();
    this.setScale(this.focused ? 1.04 : 1);
    if (!this.holdDone) {
      this.note("HOLD TO CONFIRM");
    }
    this.holdDone = false;
  }

  cancelHold(): void {
    if (!this.keyHolding) {
      return;
    }
    this.keyHolding = false;
    this.holdDone = false;
    this.stopHold();
    this.setScale(this.focused ? 1.04 : 1);
  }

  private released(): void {
    if (this.hold <= 0) {
      this.activate();
      return;
    }
    if (!this.holdDone) {
      this.note("HOLD TO CONFIRM");
    }
    this.holdDone = false;
  }

  private note(text: string): void {
    const u = uiScale();
    const note = pixelText(this.scene, this.x, this.y - this.height / 2 - 4 * u, text, {
      outline: true,
      color: COLORS.gold,
      originY: 1,
    });
    note.setDepth(this.depth + 1);
    this.scene.tweens.add({
      targets: note,
      y: note.y - 8 * u,
      alpha: { from: 1, to: 0 },
      delay: 500,
      duration: 500,
      onComplete: () => note.destroy(),
    });
  }

  setFocus(on: boolean): void {
    if (this.focused === on) {
      return;
    }
    this.focused = on;
    this.onFocus?.(on);
    if (on && !this.locked) {
      services.audio.play("sfx.draft.hover", { volume: 0.5 });
    }
    this.bg.setTint(on && !this.locked ? 0xc8_ff_f2 : this.baseTint);
    if (!on) {
      this.setScale(1);
    } else {
      this.setScale(1.04);
    }
  }

  activate(): void {
    if (this.locked) {
      services.audio.play("sfx.ui.deny");
      this.scene.tweens.add({
        targets: this,
        x: this.x + 3 * uiScale(),
        duration: 40,
        yoyo: true,
        repeat: 2,
      });
      if (this.tag) {
        this.note(this.tag);
      }
      this.onDeny?.();
      return;
    }
    services.audio.play("sfx.ui.click");
    this.scene.tweens.add({
      targets: this,
      scaleX: { from: 0.9, to: 1 },
      scaleY: { from: 1.08, to: 1 },
      duration: 160,
      ease: "Back.Out",
    });
    this.onPress();
  }

  preUpdate(_time: number, delta: number): void {
    if (this.pressT > 0) {
      this.pressT = Math.max(0, this.pressT - 0.1);
    }
    if (this.holdT < 0 || !this.holdFill) {
      return;
    }
    this.holdT += delta / this.hold;
    const u = uiScale();
    this.holdFill.setSize(Math.min(1, this.holdT) * (this.faceW - 4 * u), this.faceH - 5 * u);
    if (this.holdT >= 1) {
      this.stopHold();
      this.holdDone = true;
      this.keyHolding = false;
      this.activate();
    }
  }
}

export class MenuNav {
  private index = 0;
  private readonly items: Array<PixelButton>;

  constructor(
    scene: Phaser.Scene,
    items: Array<PixelButton>,
    onBack?: () => void,
    onMove?: (index: number) => void,
  ) {
    this.items = items;
    const kb = scene.input.keyboard;
    if (!kb) {
      return;
    }
    const cancel = () => this.items[this.index]?.cancelHold();
    const move = (d: number) => {
      if (this.items.length === 0) {
        return;
      }
      cancel();
      this.items[this.index]?.setFocus(false);
      this.index = stepFocus(
        this.items.map((b) => b.active && b.visible),
        this.index,
        d,
      );
      onMove?.(this.index);
      this.items[this.index]?.setFocus(true);
    };
    kb.on("keydown-UP", () => move(-1));
    kb.on("keydown-W", () => move(-1));
    kb.on("keydown-LEFT", () => move(-1));
    kb.on("keydown-DOWN", () => move(1));
    kb.on("keydown-S", () => move(1));
    kb.on("keydown-RIGHT", () => move(1));
    const down = (e: KeyboardEvent) => {
      const b = this.items[this.index];
      if (!e.repeat && b?.active && b.visible) {
        b.keyDown();
      }
    };
    const up = () => this.items[this.index]?.keyUp();
    kb.on("keydown-ENTER", down);
    kb.on("keydown-SPACE", down);
    kb.on("keyup-ENTER", up);
    kb.on("keyup-SPACE", up);
    scene.game.events.on(Phaser.Core.Events.BLUR, cancel);
    scene.game.events.on(Phaser.Core.Events.HIDDEN, cancel);
    scene.events.on(Phaser.Scenes.Events.PAUSE, cancel);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      cancel();
      scene.game.events.off(Phaser.Core.Events.BLUR, cancel);
      scene.game.events.off(Phaser.Core.Events.HIDDEN, cancel);
      scene.events.off(Phaser.Scenes.Events.PAUSE, cancel);
    });
    if (onBack) {
      kb.on("keydown-ESC", onBack);
    }
  }
}

export function countUp(
  scene: Phaser.Scene,
  text: Phaser.GameObjects.BitmapText,
  to: number,
  duration: number,
  format: (n: number) => string = (n) => Math.round(n).toLocaleString("en-US"),
  onTick?: () => void,
): void {
  const state = { v: 0 };
  let last = -1;
  scene.tweens.add({
    targets: state,
    v: to,
    duration,
    ease: "Cubic.Out",
    onUpdate: () => {
      const s = format(state.v);
      if (s !== text.text) {
        text.setText(s);
        const now = Math.floor(state.v / Math.max(1, to / 20));
        if (now !== last) {
          last = now;
          onTick?.();
        }
      }
    },
  });
}
