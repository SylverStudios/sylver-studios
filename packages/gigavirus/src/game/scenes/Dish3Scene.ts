import Phaser from "phaser";
import { len } from "../../sim/math.ts";
import { formatSeed, parseSeed, randomSeed } from "../../sim/rng.ts";
import { C3, C3_KITS, c3Kit } from "../../sim/proto/colony3.ts";
import type { C3Config } from "../../sim/proto/colony3.ts";
import { c3Frame } from "../proto/colony3View.ts";
import { stageGallery } from "../proto/dish3Gallery.ts";
import { D3DodgePilot } from "../../sim/proto/d3pilot.ts";
import {
  D3,
  DISH3_BUILD,
  Dish3,
  colonyCarry,
  d3Record,
  dish3Camera,
  tuneD3,
} from "../../sim/proto/dish3.ts";
import type {
  D3Camera,
  D3CameraParams,
  D3Carry,
  D3Event,
  D3Overrides,
  D3RunRecord,
} from "../../sim/proto/dish3.ts";
import type { Controls } from "../input/controls.ts";
import { TouchDash, touchHandling, touchTeach } from "../input/touchDash.ts";
import type { DashSide, DashSpot } from "../input/touchDash.ts";
import { controlVariant, handParam, variantLines } from "../input/touchVariant.ts";
import { Dish3View } from "../proto/dish3View.ts";
import type { D3Rect } from "../proto/dish3View.ts";
import { resetInput, run } from "../run.ts";
import { flashScale, flickerRate, haptic, services } from "../services.ts";
import { COLORS, PixelButton, pixelText, touchUnits } from "../ui/widgets.ts";
import { colony3Log, colony3UrlConfig } from "./Colony3Scene.ts";
import type { Colony3Data } from "./Colony3Scene.ts";
import { transitionTo } from "./TransitionScene.ts";

const LOG_KEY = "gigavirus.dish3.log";
const LOG_MAX = 200;
const STEP = 1 / 120;
const GOLD = 0xff_d3_6b;
const SEAM = 0xff_b5_3a;
const CAMERA_KEYS: ReadonlyArray<Exclude<keyof D3Camera, "fixed">> = [
  "dish",
  "zoom14",
  "zoom26",
  "zoomEase",
  "lag",
  "lead",
  "leadMax",
  "leadDecay",
  "velTau",
  "dashLag",
  "wallAllow",
  "refW",
  "refH",
];

export interface Dish3Data {
  cfg?: C3Config;
  seed?: number;
  cam?: D3Camera;
}

export interface BossHandoff extends Colony3Data {
  dish: D3Carry;
  from: "dish3";
}

export function bossHandoff(sim: Dish3, cfg: C3Config): BossHandoff {
  const dish = sim.carry();
  return {
    cfg: colony3UrlConfig(cfg.kit),
    seed: sim.seed,
    carry: colonyCarry(dish),
    dish,
    from: "dish3",
  };
}

function num(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key);
  if (raw === null || raw === "") {
    return undefined;
  }
  const v = Number.parseFloat(raw);
  return Number.isFinite(v) ? v : undefined;
}

export function dish3UrlCamera(search = window.location.search): D3Camera {
  const params = new URLSearchParams(search);
  const o: D3CameraParams = { fixed: params.get("fixed") === "1" };
  for (const k of CAMERA_KEYS) {
    const v = num(params, k);
    if (v !== undefined) {
      o[k] = v;
    }
  }
  return dish3Camera(o);
}

function dish3Slow(search = window.location.search): number {
  return num(new URLSearchParams(search), "slow") ?? 1;
}

export function dish3UrlWorld(search = window.location.search): D3Overrides {
  const params = new URLSearchParams(search);
  const over: Record<string, number> = {};
  for (const [k, raw] of params) {
    if (k.startsWith("w.")) {
      const v = Number.parseFloat(raw);
      if (Number.isFinite(v)) {
        over[k.slice(2)] = v;
      }
    }
  }
  return tuneD3(over);
}

export function dish3Start(): Dish3Data {
  const s = services;
  dish3UrlWorld();
  return {
    cfg: colony3UrlConfig(s.protoKit),
    seed: (s.seedParam ? parseSeed(s.seedParam) : undefined) ?? randomSeed(),
    cam: dish3UrlCamera(),
  };
}

export function dish3Log(): Array<string> {
  try {
    const raw = window.localStorage.getItem(LOG_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function appendLog(rec: D3RunRecord): void {
  try {
    const list = dish3Log();
    list.push(JSON.stringify(rec));
    window.localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(-LOG_MAX)));
  } catch {
    // storage unavailable: the result card still shows the run
  }
}

function atOf(line: string): string {
  try {
    const v: unknown = JSON.parse(line);
    if (v && typeof v === "object" && "at" in v && typeof v.at === "string") {
      return v.at;
    }
  } catch {
    return "";
  }
  return "";
}

export function joinedLog(): Array<string> {
  const dish = dish3Log();
  const boss = colony3Log().map((l) => ({ at: atOf(l), l }));
  return dish.map((line, i) => {
    const at = atOf(line);
    const next = i + 1 < dish.length ? atOf(dish[i + 1] ?? "") : "~";
    const fight = boss.find((b) => b.at > at && b.at < next);
    if (!fight || !line.includes('"result":"admit"')) {
      return line;
    }
    return line.replace(/"boss":null/, `"boss":${fight.l}`);
  });
}

function pct(v: number): string {
  return v < 0 ? "-" : `${Math.round(v * 100)}%`;
}

function secs(t: number): string {
  return t < 0 ? "-" : `${t.toFixed(1)}s`;
}

export class Dish3Scene extends Phaser.Scene {
  sim!: Dish3;
  private cfg: C3Config = colony3UrlConfig("fresh");
  private cam: D3Camera = dish3Camera();
  private seed = 1;
  private rect: D3Rect = { x: 0, y: 0, w: 1, h: 1 };
  private land = false;
  private view!: Dish3View;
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
  private clock = 0;
  private pilot: D3DodgePilot | null = null;
  private slow = 1;
  private gallery = false;
  private ate = false;
  private sawLunge = false;
  private bar = { x: 0, y: 0, w: 0, h: 0 };
  private dash!: TouchDash;

  constructor() {
    super("Dish3");
  }

  init(data: Dish3Data): void {
    const start = data.cfg ? data : dish3Start();
    this.cfg = start.cfg ?? colony3UrlConfig("fresh");
    this.seed = start.seed ?? randomSeed();
    this.cam = start.cam ?? dish3UrlCamera();
  }

  create(): void {
    run.paused = false;
    resetInput();
    this.overlay = [];
    this.paused = false;
    this.ended = false;
    this.acc = 0;
    this.slow = services.debug ? Math.min(1, Math.max(0.05, dish3Slow())) : 1;
    this.gallery = services.debug && new URLSearchParams(window.location.search).has("gallery");
    this.stopT = 0;
    this.clock = 0;
    this.ate = false;
    this.teach = null;
    this.pauseBtn = null;
    this.computeRect();
    this.sim = new Dish3({ ...this.cfg }, this.seed, this.cam);
    this.fitSim();
    this.view = new Dish3View(this, this.rect, services.layout.dpr);
    this.pilot =
      services.debug && Number.isFinite(services.bot)
        ? new D3DodgePilot(services.bot > 0 ? {} : { react: 0.45, every: 0.2 })
        : null;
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
    this.hud = this.add.graphics().setDepth(40);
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

  private computeRect(): void {
    const L = services.layout;
    const d = L.dpr;
    const f = c3Frame(L.cssW, L.cssH, d, {
      top: L.safe.top / d,
      right: L.safe.right / d,
      bottom: L.safe.bottom / d,
      left: L.safe.left / d,
    });
    this.land = f.rot;
    this.rect = {
      x: f.dishLeft,
      y: f.dishTop,
      w: f.dishRight - f.dishLeft,
      h: f.dishBottom - f.dishTop,
    };
  }

  private fitSim(): void {
    const d = services.layout.dpr;
    this.sim.setScreen(this.rect.w / d, this.rect.h / d);
    if (this.gallery) {
      stageGallery(this.sim);
    }
    this.sim.setCoreD(Math.max(C3.coreD, C3.coreFloorCss / Math.max(0.1, this.cam.zoom26)));
  }

  private readonly onResize = (): void => {
    this.computeRect();
    this.fitSim();
    this.view.rect = this.rect;
    this.view.dpr = services.layout.dpr;
    this.layoutHud();
  };

  private layoutHud(): void {
    const L = services.layout;
    const u = L.ui;
    const d = L.dpr;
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
    const r = this.rect;
    const pipBottom = L.safe.top + 6 * u + 10 * d;
    if (this.land) {
      const w = Math.max(40 * d, Math.min(r.x - L.safe.left - 12 * u, 120 * d));
      this.bar = { x: L.safe.left + 6 * u, y: pipBottom + 8 * d, w, h: 6 * d };
      this.label.setText(`DISH V3\n${kit.label}${life}\n${formatSeed(this.seed)}`);
      this.label.setPosition(L.safe.left + 6 * u, this.bar.y + this.bar.h + 8 * d);
    } else {
      const w = Math.min(180 * d, r.w * 0.55);
      this.bar = { x: L.w / 2 - w / 2, y: L.safe.top + 6 * u + 2 * d, w, h: 6 * d };
      this.label.setText(`DISH V3  ${kit.label}${life}  ${formatSeed(this.seed)}`);
      this.label.setPosition(L.safe.left + 6 * u, L.h - L.safe.bottom - this.label.height - 3 * u);
    }
    this.dash.relayout();
    this.teach?.destroy();
    this.teach = null;
    if (!this.teachDone() && !this.pilot) {
      const desk = this.deskTeach();
      const text = desk
        ? this.land
          ? "WASD /\nARROWS\nTO STEER\n\nAIM +\nCLICK TO\nDASH\n\nEAT MINT\nDODGE\nMAGENTA"
          : "WASD / ARROWS TO STEER    AIM + CLICK TO DASH\nEAT MINT    DODGE MAGENTA"
        : touchTeach(
            this.dash.variant,
            this.land,
            this.land ? "\n\nEAT MINT\nDODGE\nMAGENTA" : "\nEAT MINT    DODGE MAGENTA",
          );
      const x = this.land ? (r.x + r.w + L.w - L.safe.right) / 2 : L.w / 2;
      const y = this.land ? L.h * 0.3 : r.y + r.h + 14 * d;
      this.teach = pixelText(this, x, y, text, {
        size: 1,
        outline: true,
        color: GOLD,
        align: 1,
        originY: this.land ? 0.5 : 0,
      }).setDepth(41);
      const top = by + (size * u) / 2 + 8 * u;
      if (this.land && this.teach.y - this.teach.height / 2 < top) {
        this.teach.setY(top + this.teach.height / 2);
      }
    }
  }

  private touchUi(): boolean {
    return !this.pilot && (services.layout.touch || this.controls.devices.has("touch"));
  }

  private placeDash(side: DashSide, r: number): DashSpot | null {
    if (!this.touchUi()) {
      return null;
    }
    const L = services.layout;
    const u = L.ui;
    const d = L.dpr;
    const rect = this.rect;
    const pad = 10 * u;
    const right = side === "right";
    let x = right ? L.w - L.safe.right - pad - r : L.safe.left + pad + r;
    let y = L.h - L.safe.bottom - pad - r;
    if (this.land) {
      x = right ? (rect.x + rect.w + L.w - L.safe.right) / 2 : (L.safe.left + rect.x) / 2;
    } else {
      const labelTop = L.h - L.safe.bottom - this.label.height - 3 * u;
      y = Math.max(rect.y + rect.h + r + 6 * u, labelTop - 6 * u - r - 5 * d);
    }
    return { x, y };
  }

  private readonly autoPause = (): void => {
    if (!this.paused && !this.ended) {
      this.openPause();
    }
  };

  private desktop(): boolean {
    return run.input.scheme !== "touch" && this.controls.devices.has("mouse+keys");
  }

  private cursorAim(): { x: number; y: number } | null {
    const i = run.input;
    if (!this.desktop() || !this.controls.cursorSeen) {
      return null;
    }
    const p = this.sim.player;
    const dx = i.mouseX - this.view.sx(p.x);
    const dy = i.mouseY - this.view.sy(p.y);
    const dl = len(dx, dy);
    return dl < 1 ? null : { x: dx / dl, y: dy / dl };
  }

  private inputDevice(): string {
    return [...this.controls.devices].join("/") || "none";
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

  update(_time: number, deltaMs: number): void {
    const dtReal = Math.min(deltaMs / 1000, 0.05);
    this.clock += dtReal;
    this.controls.update();
    this.dash.update(dtReal);
    const i = run.input;
    if (i.pauseQueued) {
      i.pauseQueued = false;
      if (!this.paused && !this.ended) {
        this.openPause();
      }
    }
    this.applyHandling();
    const sim = this.sim;
    if (!this.paused && !this.gallery) {
      if (this.stopT > 0) {
        this.stopT -= dtReal;
      } else {
        this.acc += dtReal * this.slow;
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
          const aim = this.pilot ? null : this.cursorAim();
          const input = this.pilot
            ? this.pilot.input(sim)
            : { moveX: i.moveX, moveY: i.moveY, lunge, aimX: aim?.x, aimY: aim?.y };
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
      aimDir =
        this.cursorAim() ??
        (len(i.moveX, i.moveY) > 0.02
          ? { x: i.moveX, y: i.moveY }
          : { x: sim.player.lastMoveX, y: sim.player.lastMoveY });
    } else if (!this.pilot && i.stickActive) {
      aimDir = { x: i.moveX, y: i.moveY };
    }
    this.view.update(this.paused ? 0 : dtReal * this.slow, sim, aimDir, desk);
    const p = sim.player;
    run.playerScreenX = this.view.sx(p.x);
    run.playerScreenY = this.view.sy(p.y);
    run.playerScreenR = this.view.px(p.d / 2);
    this.drawHud();
    if (sim.result !== "none" && !this.ended) {
      this.ended = true;
      this.time.delayedCall(sim.result === "admit" ? 300 : 700, () => this.showResult());
    }
  }

  private handleEvents(events: ReadonlyArray<D3Event>): boolean {
    let stop = false;
    const audio = services.audio;
    for (const e of events) {
      this.view.onEvent(e, this.sim);
      switch (e.type) {
        case "eat":
          audio.play(e.sp === "coccus" || e.sp === "seed" ? "sfx.eat" : "sfx.eat.big", {
            volume: e.sp === "seed" ? 0.5 : 0.75,
            rate: e.sp === "seed" ? 1.3 : 1,
          });
          haptic(10);
          this.ate = true;
          if (this.dash.dashedOnce || this.deskTeach()) {
            this.clearTeach();
          }
          break;
        case "lunge":
          audio.play("sfx.lunge", { volume: 0.6 });
          this.sawLunge = true;
          this.dash.noteLunge(!this.pilot);
          if (this.ate) {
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
        case "flip":
          audio.play("sfx.flip", { volume: 0.8 });
          haptic([25, 20, 40]);
          this.stopT = 0.06;
          stop = true;
          break;
        case "full":
          audio.play("sfx.apex.shrink", { volume: 0.8, rate: 0.8 });
          haptic([30, 30, 30]);
          this.stopT = 0.08;
          stop = true;
          break;
        case "withdraw":
          audio.play("sfx.apex.shrink", { volume: 0.5, rate: 1.4 });
          break;
        case "admit":
          audio.play("sfx.apex.devour", { volume: 0.8 });
          break;
        case "end":
          if (e.result === "lost") {
            audio.play("sfx.death", { volume: 0.8 });
          }
          break;
        case "bud":
        case "tell":
        case "fire":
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
    return this.ate && (this.dash.dashedOnce || this.deskTeach());
  }

  private clearTeach(): void {
    if (this.teach) {
      this.teach.destroy();
      this.teach = null;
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
    const { x: bx, y: by, w: barW, h: barH } = this.bar;
    g.fillStyle(0x05_0b_0d, 0.9);
    g.fillRect(bx - 2 * d, by - 2 * d, barW + 4 * d, barH + 4 * d);
    g.fillStyle(sim.full ? 0x3d_f5_c8 : SEAM, 1);
    g.fillRect(bx, by, barW * sim.growth, barH);
    this.dash.draw(g, !this.dash.dashedOnce && !this.ended, !this.pilot);
    if (this.paused) {
      return;
    }
    const flash = this.stopT > 0 ? flashScale() : 0;
    if (flash > 0) {
      g.fillStyle(0xff_ff_ff, 0.05 * flash);
      g.fillRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h);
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
    this.scene.restart({ cfg, seed, cam: this.cam });
  }

  private quit(): void {
    run.paused = false;
    transitionTo(this, () => {
      this.scene.start("Title");
    });
  }

  private fightColony(): void {
    run.paused = false;
    const data = bossHandoff(this.sim, this.cfg);
    transitionTo(this, () => {
      this.scene.start("Colony3", data);
    });
  }

  private showResult(): void {
    this.clearOverlay();
    this.controls.suspend();
    this.clearTeach();
    const rec = d3Record(
      this.sim,
      this.land ? "landscape" : "portrait",
      new Date().toISOString(),
      this.pilot ? "bot" : this.inputDevice(),
      this.pilot ? null : { variant: this.dash.record(), dash: this.dash.log },
    );
    appendLog(rec);
    const L = services.layout;
    const u = L.ui;
    const rowH = touchUnits(44);
    const w = Math.min(L.uiW - 12, 210);
    const cx = L.w / 2;
    const kit = c3Kit(rec.kit);
    const meals = Object.entries(rec.meals)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k.toUpperCase()} ${v}`);
    const hits = rec.hitLog.map((h) => `${h.src.toUpperCase()} ${h.cue.toFixed(2)}S`);
    const ent = rec.entry;
    const dash = this.dash.log;
    const lines = [
      `${kit.label}  ${formatSeed(rec.seed)}  ${DISH3_BUILD}`,
      `${rec.orient.toUpperCase()}  ${rec.input.toUpperCase()}${rec.camera.fixed ? "  FIXED VIEW" : ""}`,
      `TIME ${secs(rec.time)}  SIZE ${rec.size.toFixed(1)} OF ${D3.endD}`,
      `MEALS ${rec.mealsTotal}  ${meals.slice(0, 3).join("  ") || "-"}`,
      `CONTESTED ${rec.catches.contested}  LONGEST IDLE ${secs(rec.idleMax)}`,
      `HITS ${rec.hitsTotal}  HELD BACK ${rec.suppressed}`,
      ...(hits.length > 0 ? [`CUE ${hits.slice(0, 3).join("  ")}`] : []),
      `CUE BUDGET ${rec.budget.toFixed(2)}S  EDGE ${rec.hiddenBudget.toFixed(2)}S`,
      `EDIBLE IN VIEW AVG ${rec.edible.visMean.toFixed(1)}  MIN ${rec.edible.visMin}`,
      `BODIES IN VIEW AVG ${rec.visibleBodies.mean.toFixed(1)}  MAX ${rec.visibleBodies.max}`,
      `NO THREAT ${pct(rec.noThreatShare)}  TWO BEARINGS ${pct(rec.twoBearingShare)}`,
      ...(ent
        ? [`ENTRY PIPS ${ent.pips} OF ${ent.maxPips}  CHARGES ${ent.charges}`]
        : rec.killedBy
          ? [`KILLED BY ${rec.killedBy.toUpperCase()}  CUE ${secs(rec.killCue)}`]
          : []),
      ...(this.pilot || !rec.input.includes("touch") ? [] : variantLines(this.dash.variant)),
      ...(this.pilot
        ? []
        : [
            `DASHES ${dash.accepted}  PAD ${dash.pad}  FINGER ${dash.finger}  RE-TAP ${dash.retap}`,
            `KEYS ${dash.keys + dash.mouse}  NO CHARGE ${dash.dry}`,
          ]),
    ];
    const half = (w - 12) / 2;
    const won = rec.result === "admit";
    const lineH = 10;
    const textH = 24 * u + lines.length * lineH * u;
    const nButtons = won ? 6 : 5;
    const rowsStack = Math.ceil(nButtons / 2);
    const stackH = textH + rowsStack * (rowH + 3) * u + 6 * u;
    const room = L.h - L.safe.top - L.safe.bottom - 8 * u;
    const side = stackH > room && L.uiW - 12 >= w + half + 10;
    const boxW = side ? w + half + 10 : w;
    const h = side ? Math.max(textH + 6 * u, nButtons * (rowH + 3) * u + 11 * u) : stackH;
    const top = Math.max(L.safe.top + 4 * u, L.h / 2 - h / 2);
    const tx = side ? cx - (boxW * u) / 2 + (w * u) / 2 : cx;
    const bg = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.55).setOrigin(0, 0).setDepth(60);
    bg.setInteractive();
    const box = this.add
      .rectangle(cx, top + h / 2, boxW * u, h, 0x0b_16_18, 0.96)
      .setStrokeStyle(u, won ? 0x3d_f5_c8 : 0xff_4b_2b, 0.7)
      .setDepth(60);
    this.overlay.push(
      bg,
      box,
      pixelText(this, tx, top + 10 * u, won ? "THE COLONY STIRS" : "DISSOLVED", {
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
      y += lineH * u;
    }
    y = side ? top + 7 * u + (rowH * u) / 2 : y + 4 * u + (rowH * u) / 2;
    const xs = side
      ? [cx + (boxW * u) / 2 - (half / 2 + 5) * u]
      : [cx - ((half + 2) * u) / 2, cx + ((half + 2) * u) / 2];
    const at = C3_KITS.findIndex((k) => k.id === this.cfg.kit);
    const other = C3_KITS[(at + 1) % C3_KITS.length] ?? C3_KITS[0];
    let copy: PixelButton | null = null;
    const buttons: Array<[string, () => void]> = [
      ...(won ? ([["FIGHT COLONY", () => this.fightColony()]] as Array<[string, () => void]>) : []),
      ["RETRY", () => this.restart(this.cfg, this.seed)],
      ["NEW SEED", () => this.restart(this.cfg, randomSeed())],
      ...(other
        ? ([
            [`TRY ${other.label}`, () => this.restart(colony3UrlConfig(other.id), this.seed)],
          ] as Array<[string, () => void]>)
        : []),
      ["COPY LOG", () => this.copyLog(copy)],
      ["TITLE", () => this.quit()],
    ];
    for (const [i, [label, fn]] of buttons.entries()) {
      const col = i % xs.length;
      const row = Math.floor(i / xs.length);
      const btn = new PixelButton(this, xs[col] ?? cx, y + row * (rowH + 3) * u, label, fn, {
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
    const list = joinedLog();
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
