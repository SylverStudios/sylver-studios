import Phaser from "phaser";
import { len } from "../../sim/math.ts";
import type { C3ControlVariant, C3DashLog } from "../../sim/proto/colony3.ts";
import { run } from "../run.ts";
import { flickerRate, services } from "../services.ts";
import { COLORS, pixelText } from "../ui/widgets.ts";
import { Controls } from "./controls.ts";
import type { ButtonZone, FixedStick } from "./controls.ts";
import { pressTick } from "./tick.ts";
import { FIXED_CATCH, FIXED_RETAP_OUTER, retapTuning } from "./touchVariant.ts";

const GOLD = 0xff_d3_6b;
const CHARGE = 0xff_b5_3a;
export const DASH_R = 32;
const MISS_MS = 600;
const TRY_MAX = 60;
const REGRIP_MS = 200;
const REGRIP_TURN = 100;

export type DashSide = "left" | "right";
export type DashHow = "pad" | "finger" | "retap" | "none";

export interface DashSpot {
  x: number;
  y: number;
}

export interface DashCharge {
  charges: number;
  max: number;
  lungeT: number;
  rechargeT: number;
  recharge: number;
}

export interface TouchDashHost {
  blocked(): boolean;
  simTime(): number;
  charge(): DashCharge;
  place(side: DashSide, r: number): DashSpot | null;
  padRadius?(): number;
}

export const PAD_ART_R = 30;

export function padArtScale(dpr: number): number {
  return Math.max(2, Math.round((46 * dpr) / PAD_ART_R));
}

export interface Handling {
  accelT: number;
  brakeT: number;
}

interface Lift {
  x: number;
  y: number;
  at: number;
  hold: number;
  throw: number;
  a: number;
}

interface Regrip {
  at: number;
  a: number;
  idx: number;
}

interface LiftRing {
  x: number;
  y: number;
  at: number;
}

export function emptyDashLog(): C3DashLog {
  return {
    accepted: 0,
    dry: 0,
    pad: 0,
    finger: 0,
    retap: 0,
    keys: 0,
    mouse: 0,
    late: 0,
    far: 0,
    short: 0,
    accidental: 0,
    haptic: "",
    tries: [],
  };
}

export function touchPointer(p: Phaser.Input.Pointer): boolean {
  const ev = p.event;
  return (
    p.wasTouch || ev.type.startsWith("touch") || ("pointerType" in ev && ev.pointerType === "touch")
  );
}

export function dashHow(v: C3ControlVariant): DashHow {
  return v.pad ? "pad" : v.finger ? "finger" : v.retap ? "retap" : "none";
}

export function touchTeach(v: C3ControlVariant, rot: boolean, extra: string): string {
  switch (dashHow(v)) {
    case "pad":
      return rot
        ? `DRAG TO\nSTEER${extra}\n\nTAP DASH\nWITH YOUR\nOTHER\nTHUMB`
        : `DRAG TO STEER\nTAP DASH WITH YOUR OTHER THUMB${extra}`;
    case "finger":
      return rot
        ? `DRAG TO\nSTEER${extra}\n\nTAP A\n2ND\nFINGER\nTO DASH`
        : `DRAG TO STEER\nTAP A 2ND FINGER TO DASH${extra}`;
    case "retap":
      return rot
        ? `DRAG TO\nSTEER${extra}\n\nLIFT +\nTAP TO\nDASH`
        : `DRAG TO STEER    LIFT + TAP TO DASH${extra}`;
    case "none":
      return rot ? `DRAG TO\nSTEER${extra}` : `DRAG TO STEER${extra}`;
  }
}

export function touchHandling(v: C3ControlVariant, base: Handling, kit: Handling): Handling | null {
  const th = v.touchHandling;
  if (th <= 0) {
    return null;
  }
  if (run.input.scheme !== "touch") {
    return { accelT: base.accelT, brakeT: base.brakeT };
  }
  return { accelT: th, brakeT: th * (kit.brakeT / kit.accelT) };
}

function inZone(z: ButtonZone, x: number, y: number): boolean {
  return z.r > 0 && len(x - z.x, y - z.y) <= z.r;
}

export class TouchDash {
  readonly log: C3DashLog = emptyDashLog();
  readonly controls: Controls;
  side: DashSide;
  btn: ButtonZone = { x: 0, y: 0, r: 0 };
  dashedOnce = false;
  showLabel = true;
  private sideSet: boolean;
  private fixedSide: boolean;
  private label: Phaser.GameObjects.BitmapText | null = null;
  private clock = 0;
  private stickPid = -1;
  private stickDownAt = Number.NEGATIVE_INFINITY;
  private lastLift: Lift = { x: 0, y: 0, at: Number.NEGATIVE_INFINITY, hold: 0, throw: 0, a: 0 };
  private regrip: Regrip | null = null;
  private ring: LiftRing | null = null;
  private wasStick = false;
  private padFlashAt = Number.NEGATIVE_INFINITY;
  private readyAt = Number.NEGATIVE_INFINITY;
  private readonly fixedStick: FixedStick = {
    base: () => this.baseSpot(),
    catchCss: FIXED_CATCH,
    retapOuterCss: FIXED_RETAP_OUTER,
  };

  constructor(
    private readonly scene: Phaser.Scene,
    public variant: C3ControlVariant,
    private readonly host: TouchDashHost,
    simCurve: number,
    hand: DashSide | null,
  ) {
    this.side = hand ?? "right";
    this.sideSet = hand !== null;
    this.fixedSide = hand !== null;
    scene.game.canvas.addEventListener("pointerdown", this.domDown, { passive: true });
    scene.input.on("pointerdown", this.noteDown, this);
    scene.input.on("pointerup", this.noteUp, this);
    scene.input.on("pointerupoutside", this.noteUp, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.game.canvas.removeEventListener("pointerdown", this.domDown);
    });
    this.controls = new Controls(scene, {
      cursorAim: true,
      retap: variant.retap ? retapTuning(variant) : null,
      stickRadius: variant.throw,
      stickDead: variant.dead,
      stickCurve: variant.curve / simCurve,
      stickFollow: variant.follow,
      finger: variant.finger ? "down" : "off",
      fixed: variant.fixed ? this.fixedStick : null,
    });
  }

  how(): DashHow {
    return dashHow(this.variant);
  }

  setVariant(v: C3ControlVariant): void {
    const pad = this.variant.pad;
    this.variant = v;
    this.controls.setRetap(v.retap ? retapTuning(v) : null);
    this.controls.setFixed(v.fixed ? this.fixedStick : null, v.follow);
    if (v.pad !== pad) {
      this.relayout();
    }
  }

  setHand(hand: DashSide | null): void {
    if (!hand) {
      if (this.fixedSide) {
        this.fixedSide = false;
        this.sideSet = false;
      }
      return;
    }
    this.fixedSide = true;
    this.sideSet = true;
    if (hand !== this.side) {
      this.side = hand;
      this.relayout();
    }
  }

  baseSpot(): DashSpot | null {
    if (!this.variant.fixed) {
      return null;
    }
    const r = (this.host.padRadius?.() ?? DASH_R) * services.layout.dpr;
    return this.host.place(this.side === "right" ? "left" : "right", r);
  }

  flashAge(): number {
    return this.clock - this.padFlashAt;
  }

  relayout(): void {
    this.label?.destroy();
    this.label = null;
    const r = (this.host.padRadius?.() ?? DASH_R) * services.layout.dpr;
    const spot = this.variant.pad ? this.host.place(this.side, r) : null;
    if (!spot) {
      this.btn = { x: 0, y: 0, r: 0 };
      this.controls.lungeZone = { x: 0, y: 0, r: 0 };
      return;
    }
    this.btn = { x: spot.x, y: spot.y, r };
    this.controls.lungeZone = { x: spot.x, y: spot.y, r: r + 6 * services.layout.dpr };
    if (!this.showLabel) {
      return;
    }
    this.label = pixelText(this.scene, spot.x, spot.y, "DASH", {
      size: 1,
      outline: true,
      color: COLORS.white,
    }).setDepth(41);
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.btn.r === 0 && this.variant.pad && this.host.place(this.side, 1)) {
      this.relayout();
    }
    const i = run.input;
    if (this.wasStick && !i.stickActive) {
      const base = this.controls.fixedBase();
      this.ring = base
        ? { x: base.x, y: base.y, at: this.clock }
        : { x: i.stickX, y: i.stickY, at: this.clock };
    }
    if (i.stickActive && !this.wasStick) {
      this.ring = null;
    }
    this.wasStick = i.stickActive;
    this.checkRegrip();
  }

  noteLunge(counted: boolean): void {
    this.dashedOnce = true;
    if (counted) {
      this.log.accepted++;
    }
  }

  noteReady(): void {
    this.readyAt = this.clock;
  }

  stickThrow(): number {
    const i = run.input;
    if (!i.stickActive) {
      return 0;
    }
    return Math.min(
      1,
      len(i.stickX - i.stickOX, i.stickY - i.stickOY) / this.controls.stickRadius(),
    );
  }

  record(): C3ControlVariant {
    return { ...this.variant, hand: `${this.variant.hand === "auto" ? "auto-" : ""}${this.side}` };
  }

  private noteTry(k: string, gap: number, tip: number, thr: number, why: string): number {
    const list = this.log.tries;
    if (list.length >= TRY_MAX) {
      return -1;
    }
    list.push({
      k,
      t: Math.round(this.host.simTime() * 10) / 10,
      gap: Math.round(gap),
      tip: Math.round(tip),
      throw: Math.round(thr * 100) / 100,
      why,
      acc: false,
    });
    return list.length - 1;
  }

  private readonly domDown = (e: PointerEvent): void => {
    if (e.pointerType !== "touch" || run.paused || this.host.blocked()) {
      return;
    }
    const z = this.controls.lungeZone;
    if (z.r <= 0) {
      return;
    }
    const c = this.scene.game.canvas;
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) * c.width) / Math.max(1, r.width);
    const y = ((e.clientY - r.top) * c.height) / Math.max(1, r.height);
    if (inZone(z, x, y)) {
      const kind = pressTick();
      if (this.log.haptic.length < 12) {
        this.log.haptic += kind[0] ?? "";
      }
    }
  };

  private readonly noteDown = (p: Phaser.Input.Pointer): void => {
    if (
      run.paused ||
      this.host.blocked() ||
      !touchPointer(p) ||
      this.controls.blockZones.some((z) => inZone(z, p.x, p.y))
    ) {
      return;
    }
    const now = this.scene.time.now;
    const i = run.input;
    if (inZone(this.controls.lungeZone, p.x, p.y)) {
      this.padFlashAt = this.clock;
      this.log.pad++;
      this.noteTry("pad", -1, -1, this.stickThrow(), "");
      return;
    }
    if (i.stickActive) {
      if (this.variant.finger) {
        this.log.finger++;
        this.noteTry("finger", -1, -1, this.stickThrow(), "");
      }
      return;
    }
    if (!this.sideSet) {
      this.sideSet = true;
      const side = p.x < services.layout.w / 2 ? "right" : "left";
      if (side !== this.side) {
        this.side = side;
        this.relayout();
      }
    }
    if (!this.controls.grabs(p.x, p.y)) {
      return;
    }
    const d = services.layout.dpr;
    const l = this.lastLift;
    const gap = now - l.at;
    const tip = len(p.x / d - l.x, p.y / d - l.y);
    const tune = retapTuning(this.variant);
    const late = gap > tune.windowMs;
    const far = tip > tune.radius;
    const short = l.hold < tune.minHoldMs;
    const inner = !this.controls.retapLands(p.x, p.y);
    if (this.variant.retap) {
      if (!late && !far && !short && !inner) {
        this.log.retap++;
        const idx = this.noteTry("retap", gap, tip, l.throw, "");
        this.regrip = { at: now, a: l.a, idx };
      } else if (gap <= MISS_MS) {
        const why = [
          late ? "late" : "",
          far ? "far" : "",
          short ? "short" : "",
          inner ? "inner" : "",
        ].filter(Boolean);
        this.log.late += late ? 1 : 0;
        this.log.far += far ? 1 : 0;
        this.log.short += short ? 1 : 0;
        this.noteTry("miss", gap, tip, l.throw, why.join("+"));
      }
    }
    this.stickPid = p.id;
    this.stickDownAt = now;
  };

  private readonly noteUp = (p: Phaser.Input.Pointer): void => {
    if (p.id !== this.stickPid) {
      return;
    }
    const i = run.input;
    const d = services.layout.dpr;
    const now = this.scene.time.now;
    this.lastLift = {
      x: p.x / d,
      y: p.y / d,
      at: now,
      hold: now - this.stickDownAt,
      throw: this.stickThrow(),
      a: Math.atan2(i.stickY - i.stickOY, i.stickX - i.stickOX),
    };
    this.stickPid = -1;
  };

  private checkRegrip(): void {
    const r = this.regrip;
    if (!r || this.scene.time.now - r.at < REGRIP_MS) {
      return;
    }
    this.regrip = null;
    if (this.variant.fixed) {
      return;
    }
    const i = run.input;
    if (!i.stickActive || this.stickThrow() * this.variant.throw < this.variant.dead) {
      return;
    }
    const a = Math.atan2(i.stickY - i.stickOY, i.stickX - i.stickOX);
    const turn = Math.abs(Math.atan2(Math.sin(a - r.a), Math.cos(a - r.a))) * (180 / Math.PI);
    if (turn > REGRIP_TURN) {
      this.log.accidental++;
      const t = this.log.tries[r.idx];
      if (t) {
        t.acc = true;
      }
    }
  }

  draw(g: Phaser.GameObjects.Graphics, teach: boolean, showStick: boolean): void {
    this.drawPad(g, teach);
    this.drawStick(g, showStick);
  }

  private drawPad(g: Phaser.GameObjects.Graphics, teach: boolean): void {
    const b = this.btn;
    if (b.r <= 0) {
      return;
    }
    const d = services.layout.dpr;
    const c = this.host.charge();
    const ready = c.charges > 0 && c.lungeT < 0;
    const pulse = teach ? 0.5 + 0.5 * Math.sin(this.clock * flickerRate(6)) : 0;
    g.fillStyle(0x05_0b_0d, 0.85);
    g.fillCircle(b.x, b.y, b.r + 2 * d);
    g.fillStyle(GOLD, ready ? 0.22 + 0.18 * pulse : 0.08);
    g.fillCircle(b.x, b.y, b.r);
    if (!ready && c.charges <= 0) {
      const u = Math.min(1, c.rechargeT / c.recharge);
      g.fillStyle(GOLD, 0.28);
      g.slice(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2, false);
      g.fillPath();
    }
    const flash = 1 - (this.clock - this.padFlashAt) / 0.16;
    if (flash > 0) {
      g.fillStyle(0xff_ff_ff, 0.55 * flash);
      g.fillCircle(b.x, b.y, b.r);
    }
    const glow = 1 - (this.clock - this.readyAt) / 0.3;
    if (glow > 0) {
      g.lineStyle(3 * d, GOLD, glow);
      g.strokeCircle(b.x, b.y, b.r + (2 + 8 * (1 - glow)) * d);
    }
    g.lineStyle(2 * d, ready ? GOLD : COLORS.dim, ready ? 0.9 : 0.5);
    g.strokeCircle(b.x, b.y, b.r);
    if (teach) {
      g.lineStyle(2 * d, GOLD, 0.6 * pulse);
      g.strokeCircle(b.x, b.y, b.r + (4 + 6 * pulse) * d);
    }
    const ringR = b.r + 5 * d;
    const start = -Math.PI / 2;
    const span = (Math.PI * 2) / Math.max(1, c.max);
    g.lineStyle(3 * d, CHARGE, 0.95);
    for (let k = 0; k < c.charges; k++) {
      g.beginPath();
      g.arc(b.x, b.y, ringR, start + k * span + 0.1, start + (k + 1) * span - 0.1, false);
      g.strokePath();
    }
    if (c.charges < c.max) {
      const u = Math.min(1, c.rechargeT / c.recharge);
      g.lineStyle(2 * d, CHARGE, 0.35);
      g.beginPath();
      g.arc(
        b.x,
        b.y,
        ringR,
        start + c.charges * span + 0.1,
        start + c.charges * span + 0.1 + (span - 0.2) * u,
        false,
      );
      g.strokePath();
    }
    this.label?.setAlpha(ready ? 1 : 0.45);
  }

  drawStick(g: Phaser.GameObjects.Graphics, showStick: boolean): void {
    const i = run.input;
    const L = services.layout;
    const R = this.controls.stickRadius();
    const line = Math.max(2, 1.5 * L.dpr);
    if (i.stickActive && showStick) {
      g.lineStyle(line, 0xff_ff_ff, 0.28);
      g.strokeCircle(i.stickOX, i.stickOY, R);
      const dx = i.stickX - i.stickOX;
      const dy = i.stickY - i.stickOY;
      const dl = len(dx, dy);
      const k = dl > R ? R / dl : 1;
      g.fillStyle(0xff_ff_ff, 0.35);
      g.fillCircle(i.stickOX + dx * k, i.stickOY + dy * k, R * 0.32);
    }
    const ring = this.ring;
    const tune = retapTuning(this.variant);
    if (ring && this.variant.retap && this.lastLift.hold >= tune.minHoldMs) {
      const age = (this.clock - ring.at) * 1000;
      const win = tune.windowMs;
      if (age < win) {
        const a = 0.9 * (1 - (age / win) * 0.5);
        g.lineStyle(line, GOLD, a);
        if (this.variant.fixed) {
          g.strokeCircle(ring.x, ring.y, R);
        } else {
          g.strokeCircle(ring.x, ring.y, tune.radius * L.dpr * (1 - (age / win) * 0.4));
          g.fillStyle(GOLD, a);
          g.fillCircle(ring.x, ring.y, 3 * L.dpr);
        }
      }
    }
  }

  drawDemo(g: Phaser.GameObjects.Graphics, ox: number, oy: number, ax: number, ay: number): void {
    const L = services.layout;
    const R = 30 * L.dpr;
    const cyc = this.clock % 2.2;
    const line = Math.max(2, 1.5 * L.dpr);
    const drag = 0.9;
    const gap = 0.1;
    g.lineStyle(line, GOLD, 0.25);
    g.strokeCircle(ox, oy, R);
    const gx = ox + ax * R;
    const gy = oy + ay * R;
    const how = this.how();
    if (cyc < drag) {
      const u = cyc / drag;
      g.fillStyle(GOLD, 0.75);
      g.fillCircle(ox + ax * R * u, oy + ay * R * u, 7 * L.dpr);
    } else if (how !== "retap") {
      g.fillStyle(GOLD, 0.75);
      g.fillCircle(gx, gy, 7 * L.dpr);
      const b = this.btn;
      const tap =
        how === "pad" && b.r > 0 ? b : how === "finger" ? { x: ox, y: oy - R * 2.6, r: 0 } : null;
      if (tap && cyc < drag + 0.45) {
        const u = (cyc - drag) / 0.45;
        g.fillStyle(GOLD, 0.9 * (1 - u * 0.5));
        g.fillCircle(tap.x, tap.y, 7 * L.dpr);
        g.lineStyle(line, GOLD, 0.9 * (1 - u));
        g.strokeCircle(tap.x, tap.y, (8 + 16 * u) * L.dpr + tap.r);
      }
    } else if (cyc < drag + gap) {
      g.lineStyle(line, GOLD, 0.8);
      g.strokeCircle(gx, gy, 7 * L.dpr);
    } else if (cyc < drag + gap + 0.35) {
      const u = (cyc - drag - gap) / 0.35;
      g.fillStyle(GOLD, 0.9 * (1 - u * 0.5));
      g.fillCircle(gx, gy, 7 * L.dpr);
      g.lineStyle(line, GOLD, 0.9 * (1 - u));
      g.strokeCircle(gx, gy, (8 + 16 * u) * L.dpr);
    }
  }
}
