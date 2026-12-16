import Phaser from "phaser";
import { formatSeed, parseSeed, randomSeed } from "../../sim/rng.ts";
import { len } from "../../sim/math.ts";
import { DodgePilot } from "../../sim/proto/c3pilot.ts";
import {
  C3,
  C3_KITS,
  c3Kit,
  c3Record,
  Colony3,
  colony3Config,
  PHASE_NAMES,
} from "../../sim/proto/colony3.ts";
import type {
  C3Carry,
  C3Config,
  C3ControlVariant,
  C3DashLog,
  C3Event,
  C3RunRecord,
} from "../../sim/proto/colony3.ts";
import { cameraFromUrl, cameraLine } from "../camera/cameraUrl.ts";
import { Controls } from "../input/controls.ts";
import { pressTick } from "../input/tick.ts";
import { controlVariant, handParam, TOUCH_RETAP, variantLines } from "../input/touchVariant.ts";
import { c3Frame, Colony3View, coreFloor } from "../proto/colony3View.ts";
import type { C3Frame } from "../proto/colony3View.ts";
import { resetInput, run } from "../run.ts";
import { flashScale, flickerRate, haptic, services } from "../services.ts";
import { COLORS, PixelButton, pixelText, touchUnits } from "../ui/widgets.ts";
import { transitionTo } from "./TransitionScene.ts";

const LOG_KEY = "gigavirus.colony3.log";
const LOG_MAX = 200;
const STEP = 1 / 120;
const GOLD = 0xff_d3_6b;
const HUNT_TINT = 0x7d_ff_c4;
const DASH_R = 32;
const MISS_MS = 600;
const TRY_MAX = 60;
const REGRIP_MS = 200;
const REGRIP_TURN = 100;

function emptyDashLog(): C3DashLog {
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

function touchPointer(p: Phaser.Input.Pointer): boolean {
  const ev = p.event;
  return (
    p.wasTouch || ev.type.startsWith("touch") || ("pointerType" in ev && ev.pointerType === "touch")
  );
}

export function colony3Log(): Array<string> {
  try {
    const raw = window.localStorage.getItem(LOG_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function appendLog(rec: C3RunRecord): void {
  try {
    const list = colony3Log();
    list.push(JSON.stringify(rec));
    window.localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(-LOG_MAX)));
  } catch {
    // storage unavailable: the result card still shows the run
  }
}

function pct(v: number): string {
  return v < 0 ? "-" : `${Math.round(v * 100)}%`;
}

function secs(t: number): string {
  return t < 0 ? "-" : `${t.toFixed(1)}s`;
}

export interface Colony3Data {
  cfg?: C3Config;
  seed?: number;
  carry?: C3Carry;
}

function gripParam(search = window.location.search): number | "kit" | undefined {
  const v = new URLSearchParams(search).get("grip");
  if (v === null) {
    return undefined;
  }
  if (v === "kit" || v === "on") {
    return "kit";
  }
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function colony3UrlConfig(kit: string | null): C3Config {
  const s = services;
  const cfg = colony3Config(
    kit,
    s.protoLunge,
    s.protoRecharge,
    Number.isFinite(s.protoPhase) ? s.protoPhase - 1 : undefined,
    !s.protoBud,
    {
      feed: !s.protoSeams,
      handling: Number.isFinite(s.protoHandling) ? s.protoHandling : undefined,
      brake: Number.isFinite(s.protoBrake) ? s.protoBrake : undefined,
      grip: gripParam(),
    },
  );
  return { ...cfg, camera: cameraFromUrl(cfg.camera) };
}

export function colony3Start(): Colony3Data {
  const s = services;
  return {
    cfg: colony3UrlConfig(s.protoKit),
    seed: (s.seedParam ? parseSeed(s.seedParam) : undefined) ?? randomSeed(),
  };
}

export class Colony3Scene extends Phaser.Scene {
  sim!: Colony3;
  private cfg: C3Config = colony3Config("fresh");
  private seed = 1;
  private carry: C3Carry | null = null;
  private frame!: C3Frame;
  private view!: Colony3View;
  private controls!: Controls;
  private hud!: Phaser.GameObjects.Graphics;
  private teach: Phaser.GameObjects.BitmapText | null = null;
  private label!: Phaser.GameObjects.BitmapText;
  private pauseBtn: PixelButton | null = null;
  private overlay: Array<Phaser.GameObjects.GameObject> = [];
  private paused = false;
  private ended = false;
  private acc = 0;
  private stopT = 0;
  private pilot: DodgePilot | null = null;
  private wasStick = false;
  private lift: { x: number; y: number; at: number } | null = null;
  private bitten = false;
  private teachDesk = false;
  private clock = 0;
  private bar = { x: 0, y: 0, w: 0, h: 0 };
  private dashSide: "left" | "right" = "right";
  private dashSideSet = false;
  private dashBtn = { x: 0, y: 0, r: 0 };
  private dashLabel: Phaser.GameObjects.BitmapText | null = null;
  private dashes: C3DashLog = emptyDashLog();
  private dashedOnce = false;
  private sawLunge = false;
  private stickPid = -1;
  private stickDownAt = Number.NEGATIVE_INFINITY;
  private lastLift = { x: 0, y: 0, at: Number.NEGATIVE_INFINITY, hold: 0, throw: 0, a: 0 };
  private regrip: { at: number; a: number; idx: number } | null = null;
  private variant: C3ControlVariant = controlVariant("");
  private padFlashAt = Number.NEGATIVE_INFINITY;
  private readyAt = Number.NEGATIVE_INFINITY;

  constructor() {
    super("Colony3");
  }

  init(data: Colony3Data): void {
    const start = data.cfg ? data : colony3Start();
    this.cfg = start.cfg ?? colony3Config("fresh");
    this.seed = start.seed ?? randomSeed();
    this.carry = data.carry ?? null;
  }

  create(): void {
    run.paused = false;
    resetInput();
    this.overlay = [];
    this.paused = false;
    this.ended = false;
    this.acc = 0;
    this.stopT = 0;
    this.wasStick = false;
    this.lift = null;
    this.bitten = false;
    this.clock = 0;
    this.teach = null;
    this.pauseBtn = null;
    this.dashLabel = null;
    this.dashes = emptyDashLog();
    this.dashedOnce = false;
    this.stickPid = -1;
    this.stickDownAt = Number.NEGATIVE_INFINITY;
    this.lastLift = { x: 0, y: 0, at: Number.NEGATIVE_INFINITY, hold: 0, throw: 0, a: 0 };
    this.regrip = null;
    const hand = handParam();
    this.dashSide = hand ?? "right";
    this.dashSideSet = hand !== null;
    this.variant = controlVariant();
    this.frame = this.computeFrame();
    this.sim = new Colony3({ ...this.cfg }, this.seed, this.carry);
    this.fitCamera();
    this.view = new Colony3View(this, this.frame);
    this.padFlashAt = Number.NEGATIVE_INFINITY;
    this.readyAt = Number.NEGATIVE_INFINITY;
    this.game.canvas.addEventListener("pointerdown", this.domDown, { passive: true });
    this.input.on("pointerdown", this.noteDown, this);
    this.input.on("pointerup", this.noteUp, this);
    this.input.on("pointerupoutside", this.noteUp, this);
    const v = this.variant;
    this.controls = new Controls(this, {
      cursorAim: true,
      retap: v.retap ? TOUCH_RETAP : null,
      stickRadius: v.throw,
      stickDead: v.dead,
      stickCurve: v.curve / C3.stickCurve,
      stickFollow: v.follow,
      finger: v.finger ? "down" : "off",
    });
    this.hud = this.add.graphics().setDepth(40);
    this.pilot =
      services.debug && Number.isFinite(services.bot)
        ? new DodgePilot(
            this.cfg.feed
              ? { feed: services.bot > 0 ? "careful" : "off", careful: true }
              : { bite: services.bot > 0 },
          )
        : null;
    this.label = pixelText(this, 0, 0, "", {
      size: 1,
      outline: true,
      originX: 0,
      originY: 0,
      color: COLORS.dim,
    }).setDepth(41);
    this.layoutHud();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.game.events.on(Phaser.Core.Events.BLUR, this.autoPause, this);
    this.game.events.on(Phaser.Core.Events.HIDDEN, this.autoPause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      this.game.events.off(Phaser.Core.Events.BLUR, this.autoPause, this);
      this.game.events.off(Phaser.Core.Events.HIDDEN, this.autoPause, this);
      this.game.canvas.removeEventListener("pointerdown", this.domDown);
      run.paused = false;
      resetInput();
    });
  }

  private computeFrame(): C3Frame {
    const L = services.layout;
    const d = L.dpr;
    return c3Frame(L.cssW, L.cssH, d, {
      top: L.safe.top / d,
      right: L.safe.right / d,
      bottom: L.safe.bottom / d,
      left: L.safe.left / d,
    });
  }

  private fitCamera(): void {
    if (this.sim.cfg.camera.follow) {
      this.sim.setCoreD(C3.coreD);
      this.sim.setViewFloor(1 / this.frame.s);
    } else {
      this.sim.setCoreD(coreFloor(this.frame));
    }
  }

  private readonly onResize = (): void => {
    this.frame = this.computeFrame();
    this.view.base = this.frame;
    this.fitCamera();
    this.layoutHud();
  };

  private layoutHud(): void {
    const L = services.layout;
    const u = L.ui;
    const size = touchUnits(44);
    this.pauseBtn?.destroy();
    const bx = L.w - L.safe.right - 4 * u - (size * u) / 2;
    const by = L.safe.top + 4 * u + (size * u) / 2;
    this.pauseBtn = new PixelButton(this, bx, by, "II", () => this.openPause(), {
      width: size,
      height: size,
      color: 0xa8_c8_c0,
    });
    this.pauseBtn.setDepth(45);
    this.controls.blockZones = [{ x: bx, y: by, r: (size * u) / 2 + 4 * u }];
    const kit = c3Kit(this.cfg.kit);
    const life = kit.dormancy ? " +LIFE" : "";
    const f = this.frame;
    const d = L.dpr;
    const pipBottom = L.safe.top + 6 * u + 10 * d;
    const name = this.cfg.feed
      ? `${kit.label} YIELD ${Math.round(kit.bite * 100)}%${life}`
      : `${kit.label} ${Math.round(kit.bite * 100)}%${life}`;
    const hunt = this.sim.hunt !== null;
    if (f.rot) {
      const gutter = f.dishLeft - L.safe.left - 12 * u;
      const w = Math.max(40 * d, Math.min(gutter, 120 * d));
      this.bar = { x: L.safe.left + 6 * u, y: pipBottom + 8 * d, w, h: 6 * d };
      this.label.setText(
        hunt
          ? "HUNT -\nTOUCH TO\nDEVOUR"
          : `COLONY V3 ${this.phaseName()}\n${name}\n${formatSeed(this.seed)}`,
      );
      this.label.setPosition(L.safe.left + 6 * u, this.bar.y + (hunt ? 0 : this.bar.h + 8 * d));
    } else {
      const w = Math.min(180 * d, (f.dishRight - f.dishLeft) * 0.55);
      this.bar = { x: L.w / 2 - w / 2, y: L.safe.top + 6 * u + 2 * d, w, h: 6 * d };
      this.label.setText(
        hunt
          ? "HUNT - TOUCH TO DEVOUR"
          : `COLONY V3 ${this.phaseName()}  ${name}  ${formatSeed(this.seed)}`,
      );
      this.label.setPosition(L.safe.left + 6 * u, L.h - L.safe.bottom - this.label.height - 3 * u);
    }
    this.label.setTint(hunt ? HUNT_TINT : COLORS.dim);
    this.label.setVisible(!this.sim.devoured);
    this.layoutDash();
    this.teach?.destroy();
    this.teach = null;
    this.teachDesk = this.deskTeach();
    if (!this.teachDone()) {
      const feed = this.cfg.feed;
      const act = feed ? "DASH" : "BITE";
      const seeds = feed ? (f.rot ? "\n\nCATCH\nMINT\nSEEDS" : "\nCATCH THE MINT SEEDS") : "";
      const text = this.teachDesk
        ? f.rot
          ? `WASD /\nARROWS\nTO STEER\n\nAIM +\nCLICK TO\n${act}${seeds}`
          : `WASD / ARROWS TO STEER    AIM + CLICK TO ${act}${seeds}`
        : feed
          ? this.touchTeach(f.rot, seeds)
          : f.rot
            ? `DRAG TO\nSTEER${seeds}\n\nLIFT +\nTAP TO\n${act}`
            : `DRAG TO STEER    LIFT + TAP TO ${act}${seeds}`;
      const x = f.rot ? (f.dishRight + L.w - L.safe.right) / 2 : L.w / 2;
      const y = f.rot ? L.h * 0.3 : f.dishBottom + 14 * L.dpr;
      this.teach = pixelText(this, x, y, text, {
        size: 1,
        outline: true,
        color: GOLD,
        align: 1,
      }).setDepth(41);
      const top = by + (size * u) / 2 + 8 * u;
      if (f.rot && this.teach.y - this.teach.height / 2 < top) {
        this.teach.setY(top + this.teach.height / 2);
      }
    }
  }

  private dashHow(): "pad" | "finger" | "retap" | "none" {
    const v = this.variant;
    return v.pad ? "pad" : v.finger ? "finger" : v.retap ? "retap" : "none";
  }

  private touchTeach(rot: boolean, seeds: string): string {
    switch (this.dashHow()) {
      case "pad":
        return rot
          ? `DRAG TO\nSTEER${seeds}\n\nTAP DASH\nWITH YOUR\nOTHER\nTHUMB`
          : `DRAG TO STEER\nTAP DASH WITH YOUR OTHER THUMB${seeds}`;
      case "finger":
        return rot
          ? `DRAG TO\nSTEER${seeds}\n\nTAP A\n2ND\nFINGER\nTO DASH`
          : `DRAG TO STEER\nTAP A 2ND FINGER TO DASH${seeds}`;
      case "retap":
        return rot
          ? `DRAG TO\nSTEER${seeds}\n\nLIFT +\nTAP TO\nDASH`
          : `DRAG TO STEER    LIFT + TAP TO DASH${seeds}`;
      case "none":
        return rot ? `DRAG TO\nSTEER${seeds}` : `DRAG TO STEER${seeds}`;
    }
  }

  private touchUi(): boolean {
    return (
      !this.pilot && this.cfg.feed && (services.layout.touch || this.controls.devices.has("touch"))
    );
  }

  private layoutDash(): void {
    const L = services.layout;
    const u = L.ui;
    const d = L.dpr;
    const f = this.frame;
    this.dashLabel?.destroy();
    this.dashLabel = null;
    if (!this.touchUi() || !this.variant.pad) {
      this.dashBtn = { x: 0, y: 0, r: 0 };
      this.controls.lungeZone = { x: 0, y: 0, r: 0 };
      return;
    }
    const r = DASH_R * d;
    const pad = 10 * u;
    const right = this.dashSide === "right";
    let x = right ? L.w - L.safe.right - pad - r : L.safe.left + pad + r;
    let y = L.h - L.safe.bottom - pad - r;
    if (f.rot) {
      const left0 = L.safe.left;
      const right0 = L.w - L.safe.right;
      x = right ? (f.dishRight + right0) / 2 : (left0 + f.dishLeft) / 2;
    } else {
      const labelTop = L.h - L.safe.bottom - this.label.height - 3 * u;
      y = Math.max(f.dishBottom + r + 6 * u, labelTop - 6 * u - r - 5 * d);
    }
    this.dashBtn = { x, y, r };
    this.controls.lungeZone = { x, y, r: r + 6 * d };
    this.dashLabel = pixelText(this, x, y, "DASH", {
      size: 1,
      outline: true,
      color: COLORS.white,
    }).setDepth(41);
  }

  private inDash(p: Phaser.Input.Pointer): boolean {
    const z = this.controls.lungeZone;
    return z.r > 0 && len(p.x - z.x, p.y - z.y) <= z.r;
  }

  private inBlock(p: Phaser.Input.Pointer): boolean {
    return this.controls.blockZones.some((z) => len(p.x - z.x, p.y - z.y) <= z.r);
  }

  private stickThrow(): number {
    const i = run.input;
    if (!i.stickActive) {
      return 0;
    }
    return Math.min(
      1,
      len(i.stickX - i.stickOX, i.stickY - i.stickOY) / this.controls.stickRadius(),
    );
  }

  private noteTry(k: string, gap: number, tip: number, thr: number, why: string): number {
    const list = this.dashes.tries;
    if (list.length >= TRY_MAX) {
      return -1;
    }
    list.push({
      k,
      t: Math.round(this.sim.t * 10) / 10,
      gap: Math.round(gap),
      tip: Math.round(tip),
      throw: Math.round(thr * 100) / 100,
      why,
      acc: false,
    });
    return list.length - 1;
  }

  private readonly domDown = (e: PointerEvent): void => {
    if (e.pointerType !== "touch" || run.paused || this.paused || this.ended) {
      return;
    }
    const z = this.controls.lungeZone;
    if (z.r <= 0) {
      return;
    }
    const c = this.game.canvas;
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) * c.width) / Math.max(1, r.width);
    const y = ((e.clientY - r.top) * c.height) / Math.max(1, r.height);
    if (len(x - z.x, y - z.y) <= z.r) {
      const kind = pressTick();
      if (this.dashes.haptic.length < 12) {
        this.dashes.haptic += kind[0] ?? "";
      }
    }
  };

  private readonly noteDown = (p: Phaser.Input.Pointer): void => {
    if (run.paused || this.paused || this.ended || !touchPointer(p) || this.inBlock(p)) {
      return;
    }
    const now = this.time.now;
    const i = run.input;
    if (this.inDash(p)) {
      this.padFlashAt = this.clock;
      this.dashes.pad++;
      this.noteTry("pad", -1, -1, this.stickThrow(), "");
      return;
    }
    if (i.stickActive) {
      if (this.variant.finger) {
        this.dashes.finger++;
        this.noteTry("finger", -1, -1, this.stickThrow(), "");
      }
      return;
    }
    const d = services.layout.dpr;
    const l = this.lastLift;
    const gap = now - l.at;
    const tip = len(p.x / d - l.x, p.y / d - l.y);
    const late = gap > TOUCH_RETAP.windowMs;
    const far = tip > TOUCH_RETAP.radius;
    const short = l.hold < TOUCH_RETAP.minHoldMs;
    if (!this.variant.retap) {
      // re-tap is switched off: every touch-down recentres the stick
    } else if (!late && !far && !short) {
      this.dashes.retap++;
      const idx = this.noteTry("retap", gap, tip, l.throw, "");
      this.regrip = { at: now, a: l.a, idx };
    } else if (gap <= MISS_MS) {
      const why = [late ? "late" : "", far ? "far" : "", short ? "short" : ""].filter(Boolean);
      this.dashes.late += late ? 1 : 0;
      this.dashes.far += far ? 1 : 0;
      this.dashes.short += short ? 1 : 0;
      this.noteTry("miss", gap, tip, l.throw, why.join("+"));
    }
    this.stickPid = p.id;
    this.stickDownAt = now;
    if (!this.dashSideSet) {
      this.dashSideSet = true;
      const side = p.x < services.layout.w / 2 ? "right" : "left";
      if (side !== this.dashSide) {
        this.dashSide = side;
        this.layoutDash();
      }
    }
  };

  private readonly noteUp = (p: Phaser.Input.Pointer): void => {
    if (p.id !== this.stickPid) {
      return;
    }
    const i = run.input;
    const d = services.layout.dpr;
    const now = this.time.now;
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
    if (!r || this.time.now - r.at < REGRIP_MS) {
      return;
    }
    this.regrip = null;
    const i = run.input;
    if (!i.stickActive || this.stickThrow() * this.variant.throw < this.variant.dead) {
      return;
    }
    const a = Math.atan2(i.stickY - i.stickOY, i.stickX - i.stickOX);
    const turn = Math.abs(Math.atan2(Math.sin(a - r.a), Math.cos(a - r.a))) * (180 / Math.PI);
    if (turn > REGRIP_TURN) {
      this.dashes.accidental++;
      const t = this.dashes.tries[r.idx];
      if (t) {
        t.acc = true;
      }
    }
  }

  private readonly autoPause = (): void => {
    if (!this.paused && !this.ended) {
      this.openPause();
    }
  };

  private worldInput(): { x: number; y: number } {
    const i = run.input;
    return this.view.toWorldDir(i.moveX, i.moveY);
  }

  private desktop(): boolean {
    return run.input.scheme !== "touch" && this.controls.devices.has("mouse+keys");
  }

  private cursorAim(): { x: number; y: number } | null {
    const i = run.input;
    if (!this.desktop() || !this.controls.cursorSeen) {
      return null;
    }
    const p = this.sim.player;
    const dx = i.mouseX - this.view.sx(p.x, p.y);
    const dy = i.mouseY - this.view.sy(p.x, p.y);
    const dl = len(dx, dy);
    if (dl < 1) {
      return null;
    }
    return this.view.toWorldDir(dx / dl, dy / dl);
  }

  private inputDevice(): string {
    return [...this.controls.devices].join("/") || "none";
  }

  update(_time: number, deltaMs: number): void {
    const dtReal = Math.min(deltaMs / 1000, 0.05);
    this.clock += dtReal;
    this.controls.update();
    if (!this.teachDone() && !this.ended && this.deskTeach() !== this.teachDesk) {
      this.layoutHud();
    } else if (this.dashBtn.r === 0 && this.variant.pad && this.touchUi()) {
      this.layoutDash();
    }
    const i = run.input;
    if (i.pauseQueued) {
      i.pauseQueued = false;
      if (!this.paused && !this.ended) {
        this.openPause();
      }
    }
    this.trackLift();
    this.checkRegrip();
    this.applyHandling();
    const sim = this.sim;
    if (!this.paused) {
      if (this.stopT > 0) {
        this.stopT -= dtReal;
      } else {
        this.acc += dtReal;
        let lunge = i.lungeQueued;
        if (lunge && this.acc >= STEP) {
          i.lungeQueued = false;
          this.sawLunge = false;
          if (i.scheme === "keyboard") {
            this.dashes.keys++;
          } else if (i.scheme === "mouse") {
            this.dashes.mouse++;
          }
        }
        const asked = lunge && this.acc >= STEP && !this.pilot;
        while (this.acc >= STEP) {
          this.acc -= STEP;
          const dir = this.pilot ? null : this.worldInput();
          const aim = this.pilot ? null : this.cursorAim();
          const input = this.pilot
            ? this.pilot.input(sim)
            : { moveX: dir?.x ?? 0, moveY: dir?.y ?? 0, lunge, aimX: aim?.x, aimY: aim?.y };
          lunge = false;
          sim.step(STEP, input);
          if (this.handleEvents(sim.drainEvents())) {
            this.acc = 0;
            break;
          }
        }
        if (asked && !this.sawLunge) {
          this.dashes.dry++;
        }
      }
    }
    const desk = !this.pilot && this.desktop();
    let aimDir: { x: number; y: number } | null = null;
    if (desk) {
      const move = this.worldInput();
      aimDir =
        this.cursorAim() ??
        (len(move.x, move.y) > 0.02 ? move : { x: sim.player.lastMoveX, y: sim.player.lastMoveY });
    } else if (!this.pilot && i.stickActive) {
      aimDir = this.worldInput();
    }
    this.view.update(this.paused ? 0 : dtReal, sim, aimDir, desk);
    const p = sim.player;
    run.playerScreenX = this.view.sx(p.x, p.y);
    run.playerScreenY = this.view.sy(p.x, p.y);
    run.playerScreenR = (p.d / 2) * this.frame.k;
    this.drawHud();
    if (sim.result !== "none" && !this.ended) {
      this.ended = true;
      this.time.delayedCall(700, () => this.showResult());
    }
  }

  private handleEvents(events: ReadonlyArray<C3Event>): boolean {
    let stop = false;
    const audio = services.audio;
    for (const e of events) {
      this.view.onEvent(e, this.sim);
      switch (e.type) {
        case "bite":
          audio.play("sfx.eat.big", { volume: 0.9 });
          haptic(18);
          this.stopT = 0.05;
          stop = true;
          this.bitten = true;
          if (this.teach) {
            this.teach.destroy();
            this.teach = null;
          }
          break;
        case "bump":
          audio.play("sfx.ui.deny", { volume: 0.5 });
          break;
        case "lunge":
          audio.play("sfx.lunge", { volume: 0.6 });
          this.sawLunge = true;
          this.dashedOnce = true;
          if (!this.pilot) {
            this.dashes.accepted++;
          }
          if (this.bitten && this.cfg.feed) {
            this.clearTeach();
          }
          break;
        case "ready":
          audio.play("sfx.lunge.ready", { volume: 0.35 });
          this.readyAt = this.clock;
          break;
        case "hit":
          audio.play("sfx.capsid.break", { volume: 0.9 });
          haptic([30, 40, 30]);
          break;
        case "dormant":
          audio.play("sfx.adrenaline", { volume: 0.8 });
          break;
        case "eat":
          audio.play(e.kind === "scrap" || e.kind === "morsel" ? "sfx.eat" : "sfx.eat.big", {
            volume: e.kind === "scrap" ? 0.45 : e.kind === "morsel" ? 0.6 : 0.8,
            rate: e.kind === "scrap" || e.kind === "morsel" ? 1.3 : 1,
          });
          if (this.cfg.feed && e.kind === "morsel") {
            haptic(10);
            this.bitten = true;
            if (this.dashedOnce || this.deskTeach()) {
              this.clearTeach();
            }
          }
          break;
        case "flip":
          if (this.cfg.feed) {
            audio.play("sfx.flip", { volume: 1 });
            audio.play("sfx.eat.big", { volume: 0.5, rate: 0.8 });
            haptic([25, 20, 40]);
            this.stopT = 0.07;
            stop = true;
            break;
          }
          audio.play("sfx.flip", { volume: e.first ? 0.9 : 0.4, rate: e.first ? 1 : 1.3 });
          break;
        case "hunt":
          audio.play("sfx.apex.shrink", { volume: 0.8, rate: 0.8 });
          haptic([30, 30, 30]);
          this.stopT = 0.08;
          stop = true;
          this.layoutHud();
          break;
        case "devour":
          this.label.setVisible(false);
          haptic([40, 30, 60]);
          this.stopT = 0.1;
          stop = true;
          break;
        case "set":
          audio.play("sfx.lunge.ready", { volume: 0.25, rate: 1.5 });
          break;
        case "throw":
        case "reabsorb":
          break;
        case "fire":
          break;
        case "phase":
          audio.play("sfx.apex.shrink", { volume: 0.5, rate: 1.4 });
          haptic([20, 30, 20]);
          this.layoutHud();
          break;
        case "tired":
          audio.play("sfx.apex.shrink", { volume: 0.7 });
          break;
        case "end":
          audio.play(e.result === "lost" ? "sfx.death" : "sfx.apex.devour", { volume: 0.8 });
          break;
      }
    }
    return stop;
  }

  private deskTeach(): boolean {
    const d = this.controls.devices;
    if (d.has("mouse+keys") && run.input.scheme !== "touch") {
      return true;
    }
    return !d.has("touch") && !services.layout.touch;
  }

  private teachDone(): boolean {
    return this.bitten && (!this.cfg.feed || this.dashedOnce || this.deskTeach());
  }

  private clearTeach(): void {
    this.bitten = true;
    if (this.teach) {
      this.teach.destroy();
      this.teach = null;
    }
  }

  private applyHandling(): void {
    const th = this.variant.touchHandling;
    if (th <= 0 || this.pilot) {
      return;
    }
    const touch = run.input.scheme === "touch";
    const k = c3Kit(this.cfg.kit);
    const c = this.sim.cfg;
    c.accelT = touch ? th : this.cfg.accelT;
    c.brakeT = touch ? th * (k.brakeT / k.accelT) : this.cfg.brakeT;
  }

  private trackLift(): void {
    const i = run.input;
    if (this.wasStick && !i.stickActive) {
      this.lift = { x: i.stickX, y: i.stickY, at: this.clock };
    }
    if (i.stickActive && !this.wasStick) {
      this.lift = null;
    }
    this.wasStick = i.stickActive;
  }

  private drawHud(): void {
    const g = this.hud;
    const L = services.layout;
    const d = L.dpr;
    const u = L.ui;
    const sim = this.sim;
    g.clear();
    const p = sim.player;
    const pipR = 5 * d;
    const px0 = L.safe.left + 6 * u + pipR;
    const py0 = L.safe.top + 6 * u + pipR;
    for (let k = 0; k < p.maxCapsid; k++) {
      const x = px0 + k * (pipR * 2 + 4 * d);
      g.fillStyle(0x05_0b_0d, 1);
      g.fillCircle(x, py0, pipR + 1.5 * d);
      if (k < p.capsid) {
        const last = p.capsid === 1 && k === 0;
        const pulse = last ? 0.6 + 0.4 * Math.sin(this.clock * flickerRate(6)) : 1;
        g.fillStyle(last ? 0xff_4b_2b : COLORS.aqua, pulse);
        g.fillCircle(x, py0, pipR);
      } else {
        g.lineStyle(1.5 * d, COLORS.dim, 0.6);
        g.strokeCircle(x, py0, pipR - d);
      }
    }
    if (sim.kit.dormancy) {
      const x = px0 + p.maxCapsid * (pipR * 2 + 4 * d) + 2 * d;
      g.lineStyle(1.5 * d, p.dormantUsed ? COLORS.dim : COLORS.aqua, p.dormantUsed ? 0.3 : 0.9);
      g.lineBetween(x - pipR * 0.7, py0, x + pipR * 0.7, py0);
      g.lineBetween(x, py0 - pipR * 0.7, x, py0 + pipR * 0.7);
    }
    if (!sim.hunt) {
      const { x: bx, y: by, w: barW, h: barH } = this.bar;
      g.fillStyle(0x05_0b_0d, 0.9);
      g.fillRect(bx - 2 * d, by - 2 * d, barW + 4 * d, barH + 4 * d);
      g.fillStyle(0xff_b5_3a, 1);
      g.fillRect(bx, by, barW * sim.mother.mass, barH);
      g.fillStyle(0xff_ff_ff, 0.9);
      for (const b of [0.68, 0.36]) {
        g.fillRect(bx + barW * b - d * 0.75, by - 2 * d, 1.5 * d, barH + 4 * d);
      }
    }
    this.drawDash(g);
    this.drawStick(g);
    if (
      !this.teachDone() &&
      !this.paused &&
      !this.ended &&
      !run.input.stickActive &&
      !this.teachDesk
    ) {
      this.drawDemo(g);
    }
    if (this.paused) {
      return;
    }
    const flash = this.stopT > 0 ? flashScale() : 0;
    if (flash > 0) {
      g.fillStyle(0xff_ff_ff, 0.06 * flash);
      g.fillRect(0, 0, L.w, L.h);
    }
  }

  private drawDash(g: Phaser.GameObjects.Graphics): void {
    const b = this.dashBtn;
    if (b.r <= 0) {
      return;
    }
    const L = services.layout;
    const d = L.dpr;
    const p = this.sim.player;
    const max = this.sim.kit.lungeCharges;
    const ready = p.charges > 0 && p.lungeT < 0;
    const teach = !this.dashedOnce && !this.ended;
    const pulse = teach ? 0.5 + 0.5 * Math.sin(this.clock * flickerRate(6)) : 0;
    g.fillStyle(0x05_0b_0d, 0.85);
    g.fillCircle(b.x, b.y, b.r + 2 * d);
    g.fillStyle(GOLD, ready ? 0.22 + 0.18 * pulse : 0.08);
    g.fillCircle(b.x, b.y, b.r);
    if (!ready && p.charges <= 0) {
      const u = Math.min(1, p.rechargeT / this.sim.cfg.lungeRecharge);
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
    const span = (Math.PI * 2) / max;
    g.lineStyle(3 * d, 0xff_b5_3a, 0.95);
    for (let k = 0; k < p.charges; k++) {
      g.beginPath();
      g.arc(b.x, b.y, ringR, start + k * span + 0.1, start + (k + 1) * span - 0.1, false);
      g.strokePath();
    }
    if (p.charges < max) {
      const u = Math.min(1, p.rechargeT / this.sim.cfg.lungeRecharge);
      g.lineStyle(2 * d, 0xff_b5_3a, 0.35);
      g.beginPath();
      g.arc(
        b.x,
        b.y,
        ringR,
        start + p.charges * span + 0.1,
        start + p.charges * span + 0.1 + (span - 0.2) * u,
        false,
      );
      g.strokePath();
    }
    this.dashLabel?.setAlpha(ready ? 1 : 0.45);
  }

  private drawStick(g: Phaser.GameObjects.Graphics): void {
    const i = run.input;
    const L = services.layout;
    const R = this.controls.stickRadius();
    const line = Math.max(2, 1.5 * L.dpr);
    if (i.stickActive && !this.pilot) {
      g.lineStyle(line, 0xff_ff_ff, 0.28);
      g.strokeCircle(i.stickOX, i.stickOY, R);
      const dx = i.stickX - i.stickOX;
      const dy = i.stickY - i.stickOY;
      const dl = len(dx, dy);
      const k = dl > R ? R / dl : 1;
      g.fillStyle(0xff_ff_ff, 0.35);
      g.fillCircle(i.stickOX + dx * k, i.stickOY + dy * k, R * 0.32);
    }
    const lift = this.lift;
    if (lift && this.variant.retap && this.lastLift.hold >= TOUCH_RETAP.minHoldMs) {
      const age = (this.clock - lift.at) * 1000;
      const win = TOUCH_RETAP.windowMs;
      if (age < win) {
        const a = 0.9 * (1 - (age / win) * 0.5);
        g.lineStyle(line, GOLD, a);
        g.strokeCircle(lift.x, lift.y, TOUCH_RETAP.radius * L.dpr * (1 - (age / win) * 0.4));
        g.fillStyle(GOLD, a);
        g.fillCircle(lift.x, lift.y, 3 * L.dpr);
      }
    }
  }

  private drawDemo(g: Phaser.GameObjects.Graphics): void {
    const L = services.layout;
    const sim = this.sim;
    const f = this.frame;
    const p = sim.player;
    const m = sim.mother;
    let tx = 0;
    let ty = 0;
    if (this.cfg.feed) {
      let bestD = Number.POSITIVE_INFINITY;
      for (const s of sim.seeds) {
        const d = len(s.x - p.x, s.y - p.y);
        if (s.state === "fly" && d < bestD) {
          bestD = d;
          tx = s.x - p.x;
          ty = s.y - p.y;
        }
      }
      if (!Number.isFinite(bestD)) {
        return;
      }
    } else {
      let best = 0;
      let bestD = Number.POSITIVE_INFINITY;
      for (const k of [0, 1]) {
        const a = sim.seamAngle(k);
        const d = len(m.x + Math.cos(a) * m.r - p.x, m.y + Math.sin(a) * m.r - p.y);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
      tx = m.x + Math.cos(best) * m.r - p.x;
      ty = m.y + Math.sin(best) * m.r - p.y;
    }
    const sa = Math.atan2(
      this.view.sy(p.x + tx, p.y + ty) - this.view.sy(p.x, p.y),
      this.view.sx(p.x + tx, p.y + ty) - this.view.sx(p.x, p.y),
    );
    const ax = Math.cos(sa);
    const ay = Math.sin(sa);
    const right = this.dashSide === "right";
    const ox = f.rot
      ? right
        ? (L.safe.left + f.dishLeft) / 2
        : (f.dishRight + L.w - L.safe.right) / 2
      : L.w * (right ? 0.32 : 0.68);
    const oy = f.rot
      ? L.h * 0.68
      : Math.min(L.h - L.safe.bottom - 70 * L.dpr, f.dishBottom + 70 * L.dpr);
    const R = 30 * L.dpr;
    const cyc = this.clock % 2.2;
    const line = Math.max(2, 1.5 * L.dpr);
    const drag = 0.9;
    const gap = 0.1;
    g.lineStyle(line, GOLD, 0.25);
    g.strokeCircle(ox, oy, R);
    const gx = ox + ax * R;
    const gy = oy + ay * R;
    const how = this.dashHow();
    if (cyc < drag) {
      const u = cyc / drag;
      g.fillStyle(GOLD, 0.75);
      g.fillCircle(ox + ax * R * u, oy + ay * R * u, 7 * L.dpr);
    } else if (how !== "retap") {
      g.fillStyle(GOLD, 0.75);
      g.fillCircle(gx, gy, 7 * L.dpr);
      const b = this.dashBtn;
      const tap =
        how === "pad" && b.r > 0 ? b : how === "finger" ? { x: ox, y: oy - R * 2.6 } : null;
      if (tap && cyc < drag + 0.45) {
        const u = (cyc - drag) / 0.45;
        g.fillStyle(GOLD, 0.9 * (1 - u * 0.5));
        g.fillCircle(tap.x, tap.y, 7 * L.dpr);
        g.lineStyle(line, GOLD, 0.9 * (1 - u));
        g.strokeCircle(tap.x, tap.y, (8 + 16 * u) * L.dpr + ("r" in tap ? tap.r : 0));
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

  openPause(): void {
    if (this.paused || this.ended) {
      return;
    }
    this.paused = true;
    run.paused = true;
    resetInput();
    this.controls.suspend();
    services.audio.play("sfx.ui.click");
    const L = services.layout;
    const u = L.ui;
    const rowH = touchUnits(44);
    const w = Math.min(L.uiW - 12, 120);
    const cx = L.w / 2;
    const top = L.h / 2 - ((rowH + 4) * 3 * u) / 2;
    const bg = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.6).setOrigin(0, 0).setDepth(60);
    bg.setInteractive();
    this.overlay.push(bg);
    const items: Array<[string, () => void]> = [
      ["RESUME", () => this.closePause()],
      ["RESTART", () => this.restart(this.cfg, this.seed)],
      ["TITLE", () => this.quit()],
    ];
    for (const [k, [label, fn]] of items.entries()) {
      const btn = new PixelButton(this, cx, top + (k * (rowH + 4) + rowH / 2) * u, label, fn, {
        width: w,
        height: rowH,
        color: k === 0 ? 0x7d_ff_e0 : 0xa8_c8_c0,
      });
      btn.setDepth(61);
      this.overlay.push(btn);
    }
  }

  private clearOverlay(): void {
    for (const o of this.overlay) {
      o.destroy();
    }
    this.overlay = [];
  }

  private closePause(): void {
    this.clearOverlay();
    this.paused = false;
    run.paused = false;
    resetInput();
    this.controls.resume();
  }

  private restart(cfg: C3Config, seed: number): void {
    this.scene.restart({ cfg, seed, carry: this.carry ?? undefined } satisfies Colony3Data);
  }

  private quit(): void {
    run.paused = false;
    transitionTo(this, () => {
      this.scene.start("Title");
    });
  }

  private phaseName(): string {
    return PHASE_NAMES[this.sim.phase] ?? "";
  }

  private orient(): string {
    return this.frame.rot ? "landscape" : "portrait";
  }

  private showResult(): void {
    this.clearOverlay();
    this.controls.suspend();
    this.teach?.destroy();
    this.teach = null;
    const rec = c3Record(
      this.sim,
      this.orient(),
      new Date().toISOString(),
      this.pilot ? "bot" : this.inputDevice(),
      this.pilot ? null : this.dashes,
      this.pilot
        ? null
        : {
            ...this.variant,
            hand: `${this.variant.hand === "auto" ? "auto-" : ""}${this.dashSide}`,
          },
    );
    appendLog(rec);
    const L = services.layout;
    const u = L.ui;
    const rowH = touchUnits(44);
    const w = Math.min(L.uiW - 12, 210);
    const cx = L.w / 2;
    const kit = c3Kit(rec.kit);
    const hits = Object.entries(rec.hits).map(([k, v]) => `${k.toUpperCase()} ${v}`);
    const loads = rec.load.map(
      (l) =>
        `${PHASE_NAMES[l.phase - 1] ?? "?"} ${secs(l.time)} LIVE ${l.liveMean.toFixed(1)} MAX ${l.liveMax}`,
    );
    const mo = rec.morsels;
    const hu = rec.hunt;
    const lines =
      rec.model === "feed"
        ? [
            `${kit.label} YIELD ${Math.round(rec.yield * 100)}%  SEED ${formatSeed(rec.seed)}`,
            `HANDLING ${rec.handling.accel}S / ${rec.handling.brake}S  GRIP ${rec.handling.grip > 0 ? `${rec.handling.grip}S` : "OFF"}  LUNGE ${rec.lunge}PX / ${rec.recharge}S`,
            `${rec.orient.toUpperCase()}  ${rec.input.toUpperCase()}`,
            ...(rec.entry.carried
              ? [
                  `ENTERED WITH ${rec.entry.capsid}/${kit.capsid} PIPS  ${rec.entry.charges}/${kit.lungeCharges} DASH`,
                ]
              : []),
            `TIME ${secs(rec.duration)}  MASS ${pct(rec.mass)}  SIZE ${rec.size.toFixed(1)}PX`,
            `SEEDS ${mo.eaten}/${mo.thrown} (${pct(Math.max(0, mo.catchRate))})  FADED ${mo.reabsorbed}  CONTESTED ${pct(Math.max(0, mo.contestedShare))}`,
            `LUNGES ${rec.lunges}  ON FOOD ${pct(Math.max(0, rec.lungeFoodShare))}  RIND ${rec.bumps}`,
            cameraLine(this.cfg.camera),
            `MOTHER OFF-SCREEN ${pct(rec.camera.offShare)}  LONGEST ${secs(rec.camera.maxAbsence)}  OFF-SCREEN HITS ${rec.camera.offHits}  BLIND ${rec.camera.blind}`,
            ...(rec.controls && rec.input.includes("touch") ? variantLines(rec.controls) : []),
            ...(rec.dash
              ? [
                  `DASHES ${rec.dash.accepted}  PAD ${rec.dash.pad}  2ND FINGER ${rec.dash.finger}  RE-TAP ${rec.dash.retap}  KEYS ${rec.dash.keys + rec.dash.mouse}  NO CHARGE ${rec.dash.dry}`,
                  `RE-TAP MISSES LATE ${rec.dash.late}  OFF TIP ${rec.dash.far}  SHORT HOLD ${rec.dash.short}  REGRIP ${rec.dash.accidental}`,
                ]
              : []),
            `DAUGHTERS ${rec.daughtersEaten}/2  PODS ${rec.podsEaten}  REVERSAL ${secs(rec.firstReversal)}`,
            `HITS ${rec.hitsTotal}${hits.length > 0 ? `: ${hits.join(" ")}` : ""}`,
            hu
              ? `HUNT ${secs(hu.duration)}  CAUGHT ${hu.caught ? hu.caught.toUpperCase() : "-"}  TUMBLES ${hu.tumbles}`
              : "HUNT -",
            ...(hu
              ? [`NEW ${hu.hitsNew}  CARRIED ${hu.hitsCarried}  OPEN TUMBLES ${hu.broadsides}`]
              : []),
            `NO MOVING THREAT ${pct(rec.noThreatShare)}  TWO SOURCES ${pct(rec.twoSourceShare)}`,
            ...(loads.length > 0 ? loads : ["LIVE -"]),
            `VETO ${rec.veto.rotate + rec.veto.drop + rec.veto.postpone}/${rec.veto.checked} VOLLEYS (${pct(rec.vetoRate)})`,
          ]
        : [
            `${kit.label} BITE ${Math.round(kit.bite * 100)}%  SEED ${formatSeed(rec.seed)}`,
            `LUNGE ${rec.lunge}PX / ${rec.recharge}S   ${rec.orient.toUpperCase()}  ${rec.input.toUpperCase()}`,
            `TIME ${secs(rec.duration)}  MASS ${pct(rec.mass)}  SIZE ${rec.size.toFixed(1)}PX`,
            `BITES ${rec.bites} OF ${rec.lunges} LUNGES  RIND ${rec.bumps}  FIRST ${secs(rec.firstBite)}`,
            `REVERSAL ${secs(rec.firstReversal)}  DAUGHTERS EATEN ${rec.daughtersEaten}/2`,
            `HITS ${rec.hitsTotal}${hits.length > 0 ? `: ${hits.join(" ")}` : ""}`,
            `NO MOVING THREAT ${pct(rec.noThreatShare)}  TWO SOURCES ${pct(rec.twoSourceShare)}`,
            `CONTESTED BITES ${pct(rec.contestedShare)} (${rec.approaches} APPROACHES)`,
            ...(loads.length > 0 ? loads : ["LIVE -"]),
            `VETO ${rec.veto.rotate + rec.veto.drop + rec.veto.postpone}/${rec.veto.checked} VOLLEYS (${pct(rec.vetoRate)})`,
          ];
    const half = (w - 12) / 2;
    const textH = 24 * u + lines.length * 9 * u;
    const stackH = textH + 3 * (rowH + 3) * u + 6 * u;
    const room = L.h - L.safe.top - L.safe.bottom - 8 * u;
    const side = stackH > room && L.uiW - 12 >= w + half + 10;
    const boxW = side ? w + half + 10 : w;
    const h = side ? Math.max(textH + 6 * u, 5 * (rowH + 3) * u + 11 * u) : stackH;
    const top = Math.max(L.safe.top + 4 * u, L.h / 2 - h / 2);
    const tx = side ? cx - (boxW * u) / 2 + (w * u) / 2 : cx;
    const won = rec.result !== "lost";
    const bg = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.55).setOrigin(0, 0).setDepth(60);
    bg.setInteractive();
    const box = this.add
      .rectangle(cx, top + h / 2, boxW * u, h, 0x0b_16_18, 0.96)
      .setStrokeStyle(u, won ? 0x3d_f5_c8 : 0xff_4b_2b, 0.7)
      .setDepth(60);
    const title =
      rec.result === "won" ? "COLONY DEVOURED" : rec.result === "bud" ? "BUD CLEARED" : "DISSOLVED";
    this.overlay.push(
      bg,
      box,
      pixelText(this, tx, top + 10 * u, title, {
        size: 2,
        bold: true,
        outline: true,
        color: won ? COLORS.aqua : 0xff_4b_2b,
        fit: (w - 12) * u,
      }).setDepth(61),
    );
    let y = top + 22 * u;
    for (const line of lines) {
      this.overlay.push(
        pixelText(this, tx, y, line, {
          size: 1,
          outline: true,
          color: COLORS.white,
          originY: 0,
          fit: (w - 8) * u,
        }).setDepth(61),
      );
      y += 9 * u;
    }
    y = side ? top + 7 * u + (rowH * u) / 2 : y + 4 * u + (rowH * u) / 2;
    const xs = side
      ? [cx + (boxW * u) / 2 - (half / 2 + 5) * u]
      : [cx - ((half + 2) * u) / 2, cx + ((half + 2) * u) / 2];
    const at = C3_KITS.findIndex((k) => k.id === this.cfg.kit);
    const other = C3_KITS[(at + 1) % C3_KITS.length];
    let copy: PixelButton | null = null;
    const buttons: Array<[string, () => void]> = [
      ["RETRY", () => this.restart(this.cfg, this.seed)],
      ["NEW SEED", () => this.restart(this.cfg, randomSeed())],
      [`TRY ${other.label}`, () => this.restart(colony3UrlConfig(other.id), this.seed)],
      ["COPY LOG", () => this.copyLog(copy)],
      ["TITLE", () => this.quit()],
    ];
    for (const [i, [label, fn]] of buttons.entries()) {
      const col = i % xs.length;
      const row = Math.floor(i / xs.length);
      const btn = new PixelButton(this, xs[col], y + row * (rowH + 3) * u, label, fn, {
        width: half,
        height: rowH,
        color: i === 0 ? 0x7d_ff_e0 : 0xa8_c8_c0,
      });
      btn.setDepth(61);
      if (label === "COPY LOG") {
        copy = btn;
      }
      this.overlay.push(btn);
    }
    this.controls.resume();
  }

  private copyLog(btn: PixelButton | null): void {
    const list = colony3Log();
    const text = list.join("\n");
    const done = (label: string): void => {
      btn?.label.setText(label);
    };
    const clip = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (!clip) {
      done("NO CLIPBOARD");
      return;
    }
    void clip.writeText(text).then(
      () => done(`COPIED ${list.length}`),
      () => done("COPY FAILED"),
    );
  }
}
