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
import type { C3Carry, C3Config, C3Event, C3RunRecord } from "../../sim/proto/colony3.ts";
import { cameraFromUrl, cameraLine } from "../camera/cameraUrl.ts";
import type { Controls } from "../input/controls.ts";
import { DragSteer } from "../input/dragSteer.ts";
import type { DragMove } from "../input/dragSteer.ts";
import { TouchDash, touchHandling, touchTeach } from "../input/touchDash.ts";
import type { DashSide, DashSpot } from "../input/touchDash.ts";
import { controlVariant, handParam, variantLines } from "../input/touchVariant.ts";
import { c3Frame, Colony3View, coreFloor } from "../proto/colony3View.ts";
import type { C3Frame } from "../proto/colony3View.ts";
import { pageSearch } from "../playtest.ts";
import { resetInput, run } from "../run.ts";
import { flashScale, flickerRate, haptic, services } from "../services.ts";
import { COLORS, PixelButton, pixelText, touchUnits } from "../ui/widgets.ts";
import { transitionTo } from "./TransitionScene.ts";

const LOG_KEY = "gigavirus.colony3.log";
const LOG_MAX = 200;
const STEP = 1 / 120;
const GOLD = 0xff_d3_6b;
const HUNT_TINT = 0x7d_ff_c4;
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

function gripParam(search = pageSearch()): number | "kit" | undefined {
  const v = new URLSearchParams(search).get("grip");
  if (v === null) {
    return undefined;
  }
  if (v === "kit" || v === "on") {
    return "kit";
  }
  if (v === "off") {
    return 0;
  }
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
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
  private bitten = false;
  private teachDesk = false;
  private clock = 0;
  private bar = { x: 0, y: 0, w: 0, h: 0 };
  private dash!: TouchDash;
  private drag: DragSteer | null = null;
  private dragMove: DragMove = { x: 0, y: 0 };
  private sawLunge = false;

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
    this.bitten = false;
    this.clock = 0;
    this.teach = null;
    this.pauseBtn = null;
    this.frame = this.computeFrame();
    this.sim = new Colony3({ ...this.cfg }, this.seed, this.carry);
    this.fitCamera();
    this.view = new Colony3View(this, this.frame);
    this.dash = new TouchDash(
      this,
      controlVariant(),
      {
        blocked: () => this.paused || this.ended,
        simTime: () => this.sim.t,
        charge: () => {
          const p = this.sim.player;
          return {
            charges: p.charges,
            max: this.sim.kit.lungeCharges,
            lungeT: p.lungeT,
            rechargeT: p.rechargeT,
            recharge: this.sim.cfg.lungeRecharge,
          };
        },
        place: (side, r) => this.placeDash(side, r),
      },
      C3.stickCurve,
      handParam(),
    );
    this.controls = this.dash.controls;
    this.drag = this.dash.variant.drag ? new DragSteer(this.dash.variant.gain ?? 1) : null;
    this.dragMove = { x: 0, y: 0 };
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
    this.dash.relayout();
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
          ? touchTeach(this.dash.variant, f.rot, seeds)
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

  private touchUi(): boolean {
    return (
      !this.pilot && this.cfg.feed && (services.layout.touch || this.controls.devices.has("touch"))
    );
  }

  private placeDash(side: DashSide, r: number): DashSpot | null {
    if (!this.touchUi()) {
      return null;
    }
    const L = services.layout;
    const u = L.ui;
    const d = L.dpr;
    const f = this.frame;
    const pad = 10 * u;
    const right = side === "right";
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
    return { x, y };
  }

  private readonly autoPause = (): void => {
    if (!this.paused && !this.ended) {
      this.openPause();
    }
  };

  private worldInput(): { x: number; y: number } {
    const i = run.input;
    if (this.dragging()) {
      return this.dragMove;
    }
    return this.view.toWorldDir(i.moveX, i.moveY);
  }

  private dragging(): boolean {
    const i = run.input;
    return this.drag !== null && i.scheme === "touch" && i.stickActive;
  }

  private dragAim(): { x: number; y: number } | null {
    if (!this.drag || run.input.scheme !== "touch") {
      return null;
    }
    const p = this.sim.player;
    if (len(p.vx, p.vy) > 5) {
      return { x: p.vx, y: p.vy };
    }
    return len(this.dragMove.x, this.dragMove.y) > 0 ? this.dragMove : null;
  }

  private stepDrag(dt: number): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    const i = run.input;
    const p = this.sim.player;
    this.dragMove = drag.update(dt, {
      active: !this.paused && !this.pilot && i.scheme === "touch" && i.stickActive,
      fingerX: i.stickX,
      fingerY: i.stickY,
      dpr: services.layout.dpr,
      cssPerWorld: this.view.frame.s,
      playerX: p.x,
      playerY: p.y,
      toWorld: (dx, dy) => this.view.toWorldDir(dx, dy),
    });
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
    }
    const i = run.input;
    if (i.pauseQueued) {
      i.pauseQueued = false;
      if (!this.paused && !this.ended) {
        this.openPause();
      }
    }
    this.dash.update(dtReal);
    this.stepDrag(dtReal);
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
            this.dash.log.keys++;
          } else if (i.scheme === "mouse") {
            this.dash.log.mouse++;
          }
        }
        const asked = lunge && this.acc >= STEP && !this.pilot;
        while (this.acc >= STEP) {
          this.acc -= STEP;
          const dir = this.pilot ? null : this.worldInput();
          const aim = this.pilot ? null : (this.cursorAim() ?? this.dragAim());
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
          this.dash.log.dry++;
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
          this.dash.noteLunge(!this.pilot);
          if (this.bitten && this.cfg.feed) {
            this.clearTeach();
          }
          break;
        case "ready":
          audio.play("sfx.lunge.ready", { volume: 0.35 });
          this.dash.noteReady();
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
            if (this.dash.dashedOnce || this.deskTeach()) {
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
    if (this.cfg.feed && this.sim.hunt) {
      return true;
    }
    return this.bitten && (!this.cfg.feed || this.dash.dashedOnce || this.deskTeach());
  }

  private clearTeach(): void {
    this.bitten = true;
    if (this.teach) {
      this.teach.destroy();
      this.teach = null;
    }
  }

  private applyHandling(): void {
    if (this.pilot) {
      return;
    }
    const h = touchHandling(this.dash.variant, this.cfg, c3Kit(this.cfg.kit));
    if (h) {
      this.sim.cfg.accelT = h.accelT;
      this.sim.cfg.brakeT = h.brakeT;
    }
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
    this.dash.draw(g, !this.dash.dashedOnce && !this.ended, !this.pilot && !this.drag);
    if (this.drag?.active && !this.paused) {
      const pl = sim.player;
      const cx = this.view.sx(pl.x + this.drag.ox, pl.y + this.drag.oy);
      const cy = this.view.sy(pl.x + this.drag.ox, pl.y + this.drag.oy);
      g.lineStyle(1.5 * d, 0xff_ff_ff, 0.85);
      g.strokeCircle(cx, cy, 6 * d);
    }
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
    const right = this.dash.side === "right";
    const ox = f.rot
      ? right
        ? (L.safe.left + f.dishLeft) / 2
        : (f.dishRight + L.w - L.safe.right) / 2
      : L.w * (right ? 0.32 : 0.68);
    const oy = f.rot
      ? L.h * 0.68
      : Math.min(L.h - L.safe.bottom - 70 * L.dpr, f.dishBottom + 70 * L.dpr);
    this.dash.drawDemo(g, ox, oy, Math.cos(sa), Math.sin(sa));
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
    if (this.drag) {
      this.dash.log.drag = { ...this.drag.log };
    }
    const rec = c3Record(
      this.sim,
      this.orient(),
      new Date().toISOString(),
      this.pilot ? "bot" : this.inputDevice(),
      this.pilot ? null : this.dash.log,
      this.pilot ? null : this.dash.record(),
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
            `HANDLING BUILD ${rec.handling.accel}S / STOP ${rec.handling.grip > 0 ? rec.handling.grip : rec.handling.brake}S  GRIP ${rec.handling.arm.toUpperCase()}  LUNGE ${rec.lunge}PX / ${rec.recharge}S`,
            `${rec.orient.toUpperCase()}  ${rec.input.toUpperCase()}`,
            ...(rec.entry.carried
              ? [
                  `ENTERED WITH ${rec.entry.capsid}/${kit.capsid} PIPS  ${rec.entry.charges}/${kit.lungeCharges} DASH${kit.dormancy && rec.entry.dormantUsed ? "  LIFE SPENT" : ""}`,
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
            ...(rec.dash?.drag
              ? [
                  `DRAG GRABS ${rec.dash.drag.grabs}  ACTIVE ${secs(rec.dash.drag.activeT)}  AT LEASH ${secs(rec.dash.drag.leashT)}  MEAN OFFSET ${rec.dash.drag.offset}PX`,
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
