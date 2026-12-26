import Phaser from "phaser";
import { services } from "../services.ts";
import { EPS, IDENTITY, minUnit, planFit, wholeScale } from "./fitPlan.ts";
import type { Box, FitPlan } from "./fitPlan.ts";
import { crispUp, isPixelButton } from "./widgets.ts";

type GO = Phaser.GameObjects.GameObject;
type Fill = Phaser.GameObjects.Rectangle | Phaser.GameObjects.Image;
type Moving = GO & Phaser.GameObjects.Components.Transform & Bounded;
type Crisp = Phaser.GameObjects.BitmapText | Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

const SLOP_CSS = 14;

interface Bounded {
  getBounds(): Phaser.Geom.Rectangle;
}

function hasBounds(o: GO): o is GO & Bounded {
  return "getBounds" in o && typeof o.getBounds === "function";
}

function isMoving(o: GO & Bounded): o is Moving {
  return "scaleX" in o && "scaleY" in o && "x" in o && "y" in o;
}

function isRect(o: GO): o is Phaser.GameObjects.Rectangle {
  return o.type === "Rectangle";
}

function isImage(o: GO): o is Phaser.GameObjects.Image {
  return o.type === "Image";
}

function isContainer(o: GO): o is Phaser.GameObjects.Container {
  return o.type === "Container";
}

function shown(o: GO): boolean {
  return o.active && !("visible" in o && o.visible === false);
}

function isGlow(o: GO): boolean {
  return (
    o.type === "Graphics" ||
    o.type === "ParticleEmitter" ||
    ("blendMode" in o && o.blendMode === Phaser.BlendModes.ADD)
  );
}

function inkBounds(o: GO & Bounded): Phaser.Geom.Rectangle | null {
  if (!isContainer(o)) {
    return Phaser.Geom.Rectangle.Clone(o.getBounds());
  }
  let out: Phaser.Geom.Rectangle | null = null;
  for (const child of o.list) {
    if (!shown(child) || isGlow(child) || !hasBounds(child)) {
      continue;
    }
    const b = inkBounds(child);
    if (b && b.width > 0 && b.height > 0) {
      out = out ? Phaser.Geom.Rectangle.Union(out, b, out) : b;
    }
  }
  return out;
}

function screenSized(o: GO): o is Fill {
  return (isRect(o) || isImage(o)) && o.originX === 0 && o.originY === 0 && o.x <= 0 && o.y <= 0;
}

function isFill(o: GO): o is Fill {
  const L = services.layout;
  return screenSized(o) && o.displayWidth >= L.w * 0.98 && o.displayHeight >= L.h * 0.98;
}

function sizeFill(o: Fill, w: number, h: number): void {
  if (isRect(o)) {
    o.setSize(w, h);
    if (o.input) {
      o.input.hitArea = new Phaser.Geom.Rectangle(0, 0, w, h);
    }
  } else {
    o.setDisplaySize(w, h);
  }
}

export function coarsePointer(): boolean {
  return window.matchMedia?.("(pointer: coarse)").matches ?? false;
}

function read(o: Moving, key: string): number | null {
  switch (key) {
    case "x":
      return o.x;
    case "y":
      return o.y;
    case "scale":
    case "scaleX":
      return o.scaleX;
    case "scaleY":
      return o.scaleY;
    case "angle":
      return o.angle;
    case "rotation":
      return o.rotation;
    default:
      return null;
  }
}

function write(o: Moving, key: string, v: number): void {
  switch (key) {
    case "x":
      o.x = v;
      return;
    case "y":
      o.y = v;
      return;
    case "scale":
      o.setScale(v);
      return;
    case "scaleX":
      o.scaleX = v;
      return;
    case "scaleY":
      o.scaleY = v;
      return;
    case "angle":
      o.angle = v;
      return;
    case "rotation":
      o.rotation = v;
  }
}

function settleTweens(scene: Phaser.Scene, o: GO, saved: Array<[Moving, string, number]>): void {
  if (hasBounds(o) && isMoving(o)) {
    for (const tween of scene.tweens.getTweensOf(o)) {
      if (tween.loop !== 0) {
        continue;
      }
      for (const td of tween.data) {
        if (!("getEndValue" in td) || td.yoyo || td.repeat !== 0) {
          continue;
        }
        const now = read(o, td.key);
        if (now === null || tween.targets[td.targetIndex] !== o) {
          continue;
        }
        const end = td.getEndValue(o, td.key, now, td.targetIndex, tween.totalTargets, tween);
        if (Number.isFinite(end)) {
          saved.push([o, td.key, now]);
          write(o, td.key, end);
        }
      }
    }
  }
  if (isContainer(o)) {
    for (const child of o.list) {
      settleTweens(scene, child, saved);
    }
  }
}

function restingScale(scene: Phaser.Scene, o: GO & { scaleX: number }): number {
  for (const tween of scene.tweens.getTweensOf(o)) {
    if (tween.loop !== 0) {
      continue;
    }
    for (const td of tween.data) {
      if (
        "getEndValue" in td &&
        (td.key === "scale" || td.key === "scaleX") &&
        !td.yoyo &&
        td.repeat === 0 &&
        tween.targets[td.targetIndex] === o
      ) {
        const end = td.getEndValue(o, td.key, o.scaleX, td.targetIndex, tween.totalTargets, tween);
        if (Number.isFinite(end)) {
          return end;
        }
      }
    }
  }
  return o.scaleX;
}

function isCrisp(o: GO): o is Crisp {
  return o.type === "BitmapText" || ((o.type === "Image" || o.type === "Sprite") && !isGlow(o));
}

const snapped = new WeakMap<Crisp, { base: number; set: number }>();

function restingBounds(scene: Phaser.Scene, o: GO & Bounded): Phaser.Geom.Rectangle | null {
  const saved: Array<[Moving, string, number]> = [];
  settleTweens(scene, o, saved);
  const b = inkBounds(o);
  for (const [target, key, v] of saved.reverse()) {
    write(target, key, v);
  }
  return b;
}

/**
 * The menu layout rule: a menu is laid out at the normal UI scale, then shown
 * through its own camera. If it does not fit the safe viewport, the camera zooms
 * out in whole UI-pixel steps (crisp), down to a floor (no shrinking on a coarse
 * pointer, where touch targets must stay 44 CSS px); what still does not fit
 * scrolls by wheel, drag or keys, with a visible scroll hint. Everything that
 * existed in the scene when the view was created is the backdrop and keeps
 * filling the screen; everything added after it is content.
 */
export class MenuView {
  readonly scene: Phaser.Scene;
  private readonly backdrop: Set<GO>;
  private readonly decor = new Set<GO>();
  private readonly fixed = new Set<GO>();
  private readonly fills = new Set<Fill>();
  private readonly fresh: Array<GO> = [];
  private cam: Phaser.Cameras.Scene2D.Camera | null = null;
  private overlay: Phaser.Cameras.Scene2D.Camera | null = null;
  private hint: Phaser.GameObjects.Graphics | null = null;
  private plan: FitPlan = IDENTITY;
  private content: Box = { x: 0, y: 0, w: 0, h: 0 };
  private recentre = false;
  private readonly anchor: boolean;
  private drag: { id: number; y: number; scroll: number; active: boolean } | null = null;

  constructor(scene: Phaser.Scene, opts: { anchor?: boolean } = {}) {
    this.scene = scene;
    this.anchor = opts.anchor ?? false;
    this.backdrop = new Set(scene.children.list);
    scene.data.set("menuView", this);
  }

  get zoom(): number {
    return this.plan.zoom;
  }

  get scrollable(): boolean {
    return this.plan.scrollMax - this.plan.scrollMin > EPS;
  }

  get scrollY(): number {
    return this.cam?.scrollY ?? 0;
  }

  get scrollRange(): [number, number] {
    return [this.plan.scrollMin, this.plan.scrollMax];
  }

  decorate<T extends GO>(o: T): T {
    this.decor.add(o);
    return o;
  }

  pin<T extends GO & Phaser.GameObjects.Components.ScrollFactor>(o: T): T {
    this.fixed.add(o);
    o.setScrollFactor(0);
    return o;
  }

  fit(sticky = false): void {
    const keep = sticky && this.cam ? Math.round(this.plan.zoom * services.layout.ui) : undefined;
    if (!this.cam) {
      this.install();
    }
    const L = services.layout;
    const plan = (maxUnit: number | undefined): FitPlan =>
      planFit({
        content: this.content,
        avail: this.avail(),
        view: { w: L.w, h: L.h },
        ui: L.ui,
        minUnit: minUnit(L.ui, L.dpr, coarsePointer()),
        pad: 2 * L.ui,
        recentre: this.recentre,
        maxUnit,
        anchor: this.anchor,
      });
    this.crisp(1);
    this.content = this.measure();
    this.apply(plan(keep));
    if (this.plan.zoom < 1) {
      this.crisp(this.plan.zoom);
      this.content = this.measure();
      this.apply(plan(Math.round(this.plan.zoom * L.ui)));
    }
  }

  scrollTo(y: number): void {
    const cam = this.cam;
    if (!cam) {
      return;
    }
    const next = Math.round(Phaser.Math.Clamp(y, this.plan.scrollMin, this.plan.scrollMax));
    if (next !== cam.scrollY) {
      cam.scrollY = next;
    }
    this.drawHint();
  }

  scrollBy(dy: number): void {
    this.scrollTo(this.scrollY + dy);
  }

  reveal(o: GO): void {
    const cam = this.cam;
    if (!cam || !this.scrollable || !hasBounds(o)) {
      return;
    }
    const L = services.layout;
    const b = restingBounds(this.scene, o);
    if (!b) {
      return;
    }
    const a = this.avail();
    const z = this.plan.zoom;
    const pad = 4 * L.ui;
    const top = b.y - pad - L.h / 2 - (a.y - L.h / 2) / z;
    const bottom = b.bottom + pad - L.h / 2 - (a.y + a.h - L.h / 2) / z;
    if (cam.scrollY > top) {
      this.scrollTo(top);
    } else if (cam.scrollY < bottom) {
      this.scrollTo(bottom);
    }
  }

  /**
   * Pixel type and pixel art stay on whole device pixels through the zoom step: each
   * resting text, and each image meant to sit at a whole scale, is set to the largest
   * whole effective scale (local x containers x zoom) not above the one it was laid out
   * at, so nothing grows into its neighbours. Badge chips, the smallest text, round up
   * instead, chip and label together. A zoom of 1 restores the laid-out scales.
   */
  private crisp(zoom: number): void {
    const visit = (o: GO, parent: number): void => {
      if (isContainer(o)) {
        let k = parent * restingScale(this.scene, o);
        const label = crispUp.has(o) ? o.list.find((c) => c.type === "BitmapText") : undefined;
        if (label && isCrisp(label)) {
          const s = snapped.get(label)?.base ?? label.scaleX;
          const e = s * parent * zoom;
          const up = zoom === 1 ? 1 : Math.ceil(e - 1e-6) / e;
          o.setScale(up);
          k = parent * up;
        }
        for (const child of o.list) {
          visit(child, k);
        }
        return;
      }
      if (!isCrisp(o) || restingScale(this.scene, o) !== o.scaleX) {
        return;
      }
      const prev = snapped.get(o);
      const base = prev && prev.set === o.scaleX ? prev.base : o.scaleX;
      if (o.type !== "BitmapText" && !Number.isInteger(base)) {
        return;
      }
      const local = zoom === 1 ? base : wholeScale(base, parent * zoom);
      snapped.set(o, { base, set: local });
      if (local !== o.scaleX) {
        o.setScale(local);
      }
    };
    for (const o of this.scene.children.list) {
      if (this.isContent(o) && !(isFill(o) && this.fills.has(o))) {
        visit(o, 1);
      }
    }
  }

  private avail(): Box {
    const L = services.layout;
    const s = L.safe;
    return { x: s.left, y: s.top, w: L.w - s.left - s.right, h: L.h - s.top - s.bottom };
  }

  private isContent(o: GO): boolean {
    return !this.backdrop.has(o) && o !== this.hint;
  }

  private measure(): Box {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const L = services.layout;
    for (const o of this.scene.children.list) {
      if (
        !this.isContent(o) ||
        this.decor.has(o) ||
        this.fixed.has(o) ||
        (isFill(o) && this.fills.has(o)) ||
        !shown(o) ||
        !hasBounds(o) ||
        isGlow(o)
      ) {
        continue;
      }
      const b = restingBounds(this.scene, o);
      if (
        !b ||
        b.width <= 0 ||
        b.height <= 0 ||
        (b.width >= L.w * 0.98 && b.height >= L.h * 0.98)
      ) {
        continue;
      }
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.right);
      y1 = Math.max(y1, b.bottom);
    }
    return Number.isFinite(x0)
      ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
      : { x: 0, y: 0, w: 0, h: 0 };
  }

  private install(): void {
    const scene = this.scene;
    const L = services.layout;
    const cam = scene.cameras.add(0, 0, L.w, L.h, false, "menu");
    cam.setRoundPixels(true);
    const overlay = scene.cameras.add(0, 0, L.w, L.h, false, "menu-hint");
    this.cam = cam;
    this.overlay = overlay;
    this.hint = scene.add.graphics();
    scene.cameras.main.ignore(this.hint);
    cam.ignore(this.hint);
    for (const o of scene.children.list) {
      this.assign(o);
    }
    this.settle();
    scene.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, this.assign, this);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.settle, this);
    scene.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    const input = scene.input;
    input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.onKey, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, this.assign, this);
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.settle, this);
      scene.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
      input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
      input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
      input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
      input.keyboard?.off(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.onKey, this);
    });
  }

  private readonly assign = (o: GO): void => {
    if (!this.cam || !this.overlay || o === this.hint) {
      return;
    }
    if (this.backdrop.has(o)) {
      this.cam.ignore(o);
      this.overlay.ignore(o);
      return;
    }
    this.scene.cameras.main.ignore(o);
    this.overlay.ignore(o);
    this.fresh.push(o);
  };

  private readonly settle = (): void => {
    if (this.fresh.length === 0) {
      return;
    }
    for (const o of this.fresh.splice(0)) {
      if (o.active && isFill(o) && !this.fills.has(o)) {
        this.fills.add(o);
        this.placeFill(o);
      }
    }
    if (this.plan.zoom < 1) {
      this.crisp(this.plan.zoom);
    }
  };

  private placeFill(o: Fill): void {
    const L = services.layout;
    const z = this.plan.zoom;
    const w = Math.ceil(L.w / z) + 2;
    const h = Math.ceil(L.h / z) + 2;
    o.setScrollFactor(0);
    o.setPosition(Math.floor(L.w / 2 - w / 2), Math.floor(L.h / 2 - h / 2));
    sizeFill(o, w, h);
  }

  private apply(plan: FitPlan): void {
    const cam = this.cam;
    if (!cam) {
      return;
    }
    const prev = cam.scrollY;
    const wasScrollable = this.scrollable;
    this.plan = plan;
    cam.setZoom(plan.zoom);
    cam.scrollX = plan.scrollX;
    cam.scrollY = wasScrollable ? prev : plan.scrollMin;
    for (const f of this.fills) {
      this.placeFill(f);
    }
    this.scrollTo(cam.scrollY);
  }

  private readonly onResize = (): void => {
    const L = services.layout;
    for (const o of this.backdrop) {
      if (screenSized(o)) {
        sizeFill(o, L.w, L.h);
      }
    }
    this.recentre = true;
    this.fit();
  };

  private readonly onWheel = (_p: unknown, _over: unknown, _dx: number, dy: number): void => {
    if (!this.scrollable || dy === 0) {
      return;
    }
    const px = Math.abs(dy) < 8 ? dy * 40 : dy;
    this.scrollBy((px * services.layout.dpr) / this.plan.zoom);
  };

  private readonly onDown = (p: Phaser.Input.Pointer): void => {
    this.drag = this.scrollable ? { id: p.id, y: p.y, scroll: this.scrollY, active: false } : null;
  };

  private readonly onMove = (p: Phaser.Input.Pointer): void => {
    const d = this.drag;
    if (!d || d.id !== p.id || !p.isDown) {
      return;
    }
    if (!d.active && Math.abs(p.y - d.y) > SLOP_CSS * services.layout.dpr) {
      d.active = true;
    }
    if (d.active) {
      this.scrollTo(d.scroll + (d.y - p.y) / this.plan.zoom);
    }
  };

  private readonly onUp = (p: Phaser.Input.Pointer): void => {
    if (this.drag?.id === p.id) {
      this.drag = null;
    }
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.scrollable) {
      return;
    }
    const page = this.avail().h / this.plan.zoom;
    switch (e.code) {
      case "PageDown":
        this.scrollBy(page * 0.8);
        return;
      case "PageUp":
        this.scrollBy(-page * 0.8);
        return;
      case "Home":
        this.scrollTo(this.plan.scrollMin);
        return;
      case "End":
        this.scrollTo(this.plan.scrollMax);
        return;
      default:
        this.scene.events.once(Phaser.Scenes.Events.POST_UPDATE, this.revealFocus, this);
    }
  };

  private readonly revealFocus = (): void => {
    const focused = this.scene.children.list.find((o) => isPixelButton(o) && o.isFocused);
    if (focused) {
      this.reveal(focused);
    }
  };

  private drawHint(): void {
    const g = this.hint;
    const cam = this.cam;
    if (!g || !cam) {
      return;
    }
    g.clear();
    if (!this.scrollable) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const a = this.avail();
    const { scrollMin, scrollMax, zoom } = this.plan;
    const t = (cam.scrollY - scrollMin) / (scrollMax - scrollMin);
    const trackTop = a.y + 4 * u;
    const trackH = a.h - 8 * u;
    const x = a.x + a.w - 3 * u;
    const thumbH = Math.max(6 * u, (trackH * a.h) / (this.content.h * zoom + 4 * u));
    g.fillStyle(0x03_0c_0e, 0.7);
    g.fillRect(x - u, trackTop - u, 3 * u, trackH + 2 * u);
    g.fillStyle(0x1b_4a_46, 1);
    g.fillRect(x, trackTop, u, trackH);
    g.fillStyle(0x3d_f5_c8, 1);
    g.fillRect(x, Math.round(trackTop + (trackH - thumbH) * t), u, Math.round(thumbH));
    const cx = Math.round(a.x + a.w / 2);
    const chevron = (y: number, down: boolean): void => {
      g.fillStyle(0x03_0c_0e, 0.75);
      g.fillRect(cx - 7 * u, y - 3 * u, 14 * u, 6 * u);
      g.fillStyle(0x3d_f5_c8, 1);
      const tip = down ? y + 2 * u : y - 2 * u;
      const base = down ? y - 2 * u : y + 2 * u;
      g.fillTriangle(cx - 4 * u, base, cx + 4 * u, base, cx, tip);
    };
    if (cam.scrollY > scrollMin + EPS) {
      chevron(a.y + 4 * u, false);
    }
    if (cam.scrollY < scrollMax - EPS) {
      chevron(a.y + a.h - 4 * u, true);
    }
  }
}
