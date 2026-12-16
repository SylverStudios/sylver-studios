import Phaser from "phaser";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { RETAP, RetapDetector } from "./gesture.ts";
import type { RetapTuning } from "./gesture.ts";

export interface ButtonZone {
  x: number;
  y: number;
  r: number;
}

export type InputDevice = "touch" | "mouse+keys";

export type FingerDash = "release" | "down" | "off";

export interface ControlsOptions {
  cursorAim?: boolean;
  retap?: RetapTuning | null;
  stickRadius?: number;
  stickDead?: number;
  stickCurve?: number;
  stickFollow?: number;
  finger?: FingerDash;
}

export class Controls {
  private readonly scene: Phaser.Scene;
  private readonly cursorAim: boolean;
  readonly devices = new Set<InputDevice>();
  cursorSeen = false;
  private readonly keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  lungeZone: ButtonZone = { x: 0, y: 0, r: 0 };
  blockZones: Array<ButtonZone> = [];
  private touchTaps = new Map<number, number>();
  private readonly quarantine = new Set<number>();
  private suspended = false;
  private retap: RetapDetector | null;
  private readonly stickCss: number;
  private readonly deadCss: number;
  private readonly curve: number;
  private readonly follow: number;
  private readonly finger: FingerDash;
  private lastStickX = 0;
  private lastStickY = 0;

  constructor(scene: Phaser.Scene, opts: ControlsOptions = {}) {
    this.scene = scene;
    this.cursorAim = opts.cursorAim ?? false;
    this.retap = opts.retap === null ? null : new RetapDetector(opts.retap ?? RETAP);
    this.stickCss = opts.stickRadius ?? 44;
    this.deadCss = opts.stickDead ?? this.stickCss * 0.12;
    this.curve = opts.stickCurve ?? 1;
    this.follow = opts.stickFollow ?? 1.6;
    this.finger = opts.finger ?? "release";
    const kb = scene.input.keyboard;
    if (kb) {
      const codes = Phaser.Input.Keyboard.KeyCodes;
      const map = {
        up: codes.UP,
        down: codes.DOWN,
        left: codes.LEFT,
        right: codes.RIGHT,
        w: codes.W,
        a: codes.A,
        s: codes.S,
        d: codes.D,
        space: codes.SPACE,
        shift: codes.SHIFT,
      };
      for (const [name, code] of Object.entries(map)) {
        this.keys[name] = kb.addKey(code, true, false);
      }
      kb.on("keydown", (ev: KeyboardEvent) => {
        if (ev.code === "Space" || ev.key === "Shift") {
          run.input.lungeQueued = true;
          run.input.lungeAtCursor = false;
          run.input.scheme = "keyboard";
          this.devices.add("mouse+keys");
        }
        if (ev.code === "Escape" || ev.code === "KeyP") {
          run.input.pauseQueued = true;
        }
        if (ev.code.startsWith("Arrow") || ["KeyW", "KeyA", "KeyS", "KeyD"].includes(ev.code)) {
          run.input.scheme = "keyboard";
          this.devices.add("mouse+keys");
        }
      });
    }
    const input = scene.input;
    input.on("pointerdown", (p: Phaser.Input.Pointer) => this.down(p));
    input.on("pointermove", (p: Phaser.Input.Pointer) => this.move(p));
    input.on("pointerup", (p: Phaser.Input.Pointer) => this.up(p));
    input.on("pointerupoutside", (p: Phaser.Input.Pointer) => this.up(p));
  }

  private isTouch(p: Phaser.Input.Pointer): boolean {
    const ev = p.event;
    return (
      p.wasTouch ||
      ev.type.startsWith("touch") ||
      ("pointerType" in ev && ev.pointerType === "touch")
    );
  }

  suspend(): void {
    this.suspended = true;
    this.touchTaps.clear();
    this.retap?.reset();
    for (const p of this.scene.input.manager.pointers) {
      if (p.isDown) {
        this.quarantine.add(p.id);
      }
    }
  }

  resume(): void {
    this.suspended = false;
  }

  setRetap(tuning: RetapTuning | null): void {
    this.retap = tuning ? new RetapDetector(tuning) : null;
  }

  private inZone(x: number, y: number, z: ButtonZone): boolean {
    return z.r > 0 && Math.hypot(x - z.x, y - z.y) <= z.r;
  }

  private down(p: Phaser.Input.Pointer): void {
    const i = run.input;
    if (run.paused || this.suspended) {
      this.quarantine.add(p.id);
      return;
    }
    this.quarantine.delete(p.id);
    for (const z of this.blockZones) {
      if (this.inZone(p.x, p.y, z)) {
        return;
      }
    }
    if (this.isTouch(p)) {
      services.layout.touch = true;
      i.scheme = "touch";
      this.devices.add("touch");
      if (this.inZone(p.x, p.y, this.lungeZone)) {
        i.lungeQueued = true;
        return;
      }
      if (!i.stickActive) {
        const dpr = services.layout.dpr;
        const retap = this.retap?.retouch(this.scene.time.now, p.x / dpr, p.y / dpr) ?? false;
        i.stickActive = true;
        i.stickId = p.id;
        i.stickOX = retap ? p.x - this.lastStickX : p.x;
        i.stickOY = retap ? p.y - this.lastStickY : p.y;
        i.stickX = p.x;
        i.stickY = p.y;
        if (retap) {
          i.lungeQueued = true;
        }
      } else if (this.finger === "down") {
        i.lungeQueued = true;
      } else if (this.finger === "release") {
        this.touchTaps.set(p.id, this.scene.time.now);
      }
      return;
    }
    i.scheme = "mouse";
    this.devices.add("mouse+keys");
    if (this.cursorAim) {
      this.cursorSeen = true;
      i.mouseX = p.x;
      i.mouseY = p.y;
      if (p.leftButtonDown() || p.rightButtonDown()) {
        i.lungeQueued = true;
        i.lungeAtCursor = true;
      }
      return;
    }
    if (p.rightButtonDown()) {
      i.lungeQueued = true;
      return;
    }
    if (p.leftButtonDown()) {
      i.mouseSteer = true;
      i.mouseX = p.x;
      i.mouseY = p.y;
    }
  }

  private move(p: Phaser.Input.Pointer): void {
    const i = run.input;
    if (this.quarantine.has(p.id)) {
      return;
    }
    if (i.stickActive && p.id === i.stickId) {
      i.stickX = p.x;
      i.stickY = p.y;
      const radius = this.stickRadius();
      const dx = i.stickX - i.stickOX;
      const dy = i.stickY - i.stickOY;
      const d = Math.hypot(dx, dy);
      const leash = radius * this.follow;
      if (leash > 0 && d > leash) {
        i.stickOX = i.stickX - (dx / d) * leash;
        i.stickOY = i.stickY - (dy / d) * leash;
      }
      return;
    }
    if (!this.isTouch(p)) {
      i.mouseX = p.x;
      i.mouseY = p.y;
      if (this.cursorAim) {
        this.cursorSeen = true;
        this.devices.add("mouse+keys");
      }
      if (i.mouseSteer && !p.leftButtonDown()) {
        i.mouseSteer = false;
      }
    }
  }

  private up(p: Phaser.Input.Pointer): void {
    const i = run.input;
    if (this.quarantine.delete(p.id)) {
      return;
    }
    if (i.stickActive && p.id === i.stickId) {
      const dpr = services.layout.dpr;
      this.lastStickX = i.stickX - i.stickOX;
      this.lastStickY = i.stickY - i.stickOY;
      this.retap?.lift(this.scene.time.now, i.stickX / dpr, i.stickY / dpr);
      i.stickActive = false;
      i.stickId = -1;
      return;
    }
    const tapStart = this.touchTaps.get(p.id);
    if (tapStart !== undefined) {
      this.touchTaps.delete(p.id);
      if (this.scene.time.now - tapStart < 350) {
        i.lungeQueued = true;
      }
      return;
    }
    if (!this.isTouch(p) && !p.leftButtonDown()) {
      i.mouseSteer = false;
    }
  }

  stickRadius(): number {
    return this.stickCss * services.layout.dpr;
  }

  update(): void {
    const i = run.input;
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.left?.isDown || k.a?.isDown) {
      x -= 1;
    }
    if (k.right?.isDown || k.d?.isDown) {
      x += 1;
    }
    if (k.up?.isDown || k.w?.isDown) {
      y -= 1;
    }
    if (k.down?.isDown || k.s?.isDown) {
      y += 1;
    }
    i.lungeHeld = Boolean(k.space?.isDown || k.shift?.isDown);
    if (x !== 0 || y !== 0) {
      const d = Math.hypot(x, y);
      i.moveX = x / d;
      i.moveY = y / d;
      return;
    }
    if (i.stickActive) {
      const dx = i.stickX - i.stickOX;
      const dy = i.stickY - i.stickOY;
      const d = Math.hypot(dx, dy);
      const radius = this.stickRadius();
      const dead = this.deadCss * services.layout.dpr;
      if (d < dead) {
        i.moveX = 0;
        i.moveY = 0;
      } else {
        const mag = Math.min(1, (d - dead) / (radius - dead)) ** this.curve;
        i.moveX = (dx / d) * mag;
        i.moveY = (dy / d) * mag;
      }
      return;
    }
    if (i.mouseSteer) {
      const dx = i.mouseX - run.playerScreenX;
      const dy = i.mouseY - run.playerScreenY;
      const d = Math.hypot(dx, dy);
      const full = Math.max(run.playerScreenR * 2.5, 60 * services.layout.dpr);
      if (d < run.playerScreenR * 0.4) {
        i.moveX = 0;
        i.moveY = 0;
      } else {
        const mag = Math.min(1, d / full);
        i.moveX = (dx / d) * mag;
        i.moveY = (dy / d) * mag;
      }
      return;
    }
    i.moveX = 0;
    i.moveY = 0;
  }
}
