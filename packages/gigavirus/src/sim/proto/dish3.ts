import { clamp, len, TAU } from "../math.ts";
import { Rng } from "../rng.ts";
import { FollowCamera, knotAt } from "../camera/followCamera.ts";
import type { CameraBounds, CameraTarget, CameraTuning } from "../camera/followCamera.ts";
import { CueClock, hiddenBudget, reactionBudget } from "../camera/reaction.ts";
import { seedAt, seedPath, segPointDist } from "./c3feed.ts";
import type { C3Seed, Dish, SeedFlight, Vec } from "./c3feed.ts";
import { dishHands, newHands, stepDishHands } from "./d3hands.ts";
import { reversalTime } from "../player/hands.ts";
import { C3Field, dishSd, routeExists } from "./c3route.ts";
import type { FieldHazard, RouteOpts, Walker } from "./c3route.ts";
import { C3, c3Kit, gripArm, shotAt } from "./colony3.ts";
import type { C3Carry, C3Config, C3Input, C3Kit, C3Player, C3Shot } from "./colony3.ts";

const DEG = Math.PI / 180;

export const DISH3_BUILD = "d3-3";

export const D3 = {
  startD: 14,
  endD: 26,
  growDiv: 8,
  lungeAfter: 0.5,
  minVirusCss: 22,
  minCueCss: 1,
  visMin: 6,
  visMax: 10,
  visEdible: 2,
  localWant: 11,
  localMax: 14,
  localEdible: 3,
  region: 1.4,
  recycle: 2.4,
  hostileRecycle: 2.4,
  demandRegion: 2.4,
  catchUpSpeed: 0.7,
  pursueSpeed: 0.5,
  offLo: 48,
  offHi: 96,
  budAway: 140,
  budTime: 0.9,
  budGap: 0.35,
  budGapShort: 0.2,
  inStrokes: 2,
  inSpeed: 0.2,
  needleD: 8,
  needleCap: [8, 14],
  openMeals: 2,
  twoBearings: 0.33,
  lastThird: 0.67,
  paraAt: 0.25,
  teacherAt: 0.4,
  teacherUntil: 23,
  attackersMax: 2,
  castSpan: 0.65,
  castInset: 0,
  cutCheck: 1,
  bigFood: [0.25, 0.4],
  armMax: 1,
  armR: 150,
  armNear: 60,
  armHold: 2.4,
  armTurn: 0.15,
  armTol: 0.45,
  idleForce: 2.4,
  activeCap: [1, 2],
  cooldown: [3.4, 2.0],
  contestCool: 0.8,
  vetoMargin: 5,
  vetoReact: 0.3,
  vetoSpeed: 0.8,
  vetoDt: 1 / 30,
  pointBlank: 40,
  railBand: 70,
  railVolley: 260,
  railMerge: 12 * DEG,
  curlTell: 0.65,
  curlSpeed: 0.78,
  curlR: [40, 52, 66, 84],
  curlOver: 50,
  curlMax: 230,
  curlRest: 0.5,
  fanTell: 0.7,
  fanSpread: 19 * DEG,
  fanSpeed: 0.5,
  fanLife: 2.4,
  fanMin: 85,
  fanMax: 280,
  bowTell: 0.85,
  bowSpeed: 0.6,
  bowR: [70, 95, 125, 160],
  bowOver: 60,
  bowMax: 280,
  bowRest: 0.6,
  ringTell: 0.75,
  ringSlots: 8,
  ringSpeed: 0.42,
  ringLife: 2.8,
  ringSeedNear: 0.42,
  ringSeedFar: 0.5,
  ringSeedLife: 5,
  ringMin: 90,
  ringEvery: [4, 5],
  seedD: 12,
  crossAngle: 40 * DEG,
  contestNear: 20,
  contestFar: 190,
  contestAfter: 0.85,
  contestPad: 16,
  contestWindow: 0.5,
  turnAngle: 50 * DEG,
  chaseCone: 35 * DEG,
  chaseMinSpeed: 40,
  leadMin: 0.5,
  guardAhead: 8,
  guardOff: 95,
  guardFood: 6,
  guardClear: 100,
  guardFace: 0,
  swimClear: 30,
  swimLook: 0.9,
  dangerLook: 0.5,
  dodgeAngle: 30 * DEG,
  dodgeWindow: 1,
  threatShot: 110,
  threatBody: 70,
  threatAim: 120,
  sourceApart: 45 * DEG,
  withdrawAfter: 0.4,
  withdrawTime: 1,
  chamberW: 358,
  chamberH: 398,
  chamberRc: 72,
  chamberY: 96,
  chamberIn: 14,
  resolveMax: 3,
  admitMax: 3,
  startle: 30,
  startleCool: 1.2,
  edibleSample: 1,
} as const;

export interface D3Camera {
  dish: number;
  zoom14: number;
  zoom26: number;
  zoomEase: number;
  lag: number;
  lead: number;
  leadMax: number;
  leadDecay: number;
  velTau: number;
  dashLag: number;
  wallAllow: number;
  refW: number;
  refH: number;
  fixed: boolean;
}

export const D3_CAMERA: D3Camera = {
  dish: 1000,
  zoom14: 1.6,
  zoom26: 1.16,
  zoomEase: 0.25,
  lag: 0.09,
  lead: 0.14,
  leadMax: 26,
  leadDecay: 0.18,
  velTau: 0.1,
  dashLag: 0.2,
  wallAllow: 24,
  refW: 358,
  refH: 508,
  fixed: false,
};

export type D3CameraParams = Partial<Record<Exclude<keyof D3Camera, "fixed">, number>> & {
  fixed?: boolean;
};

function pick(v: number | undefined, d: number, lo: number, hi: number): number {
  return v !== undefined && Number.isFinite(v) ? clamp(v, lo, hi) : d;
}

export function dish3Camera(o: D3CameraParams = {}): D3Camera {
  const c = D3_CAMERA;
  return {
    dish: pick(o.dish, c.dish, 300, 4000),
    zoom14: pick(o.zoom14, c.zoom14, 0.2, 6),
    zoom26: pick(o.zoom26, c.zoom26, 0.2, 6),
    zoomEase: pick(o.zoomEase, c.zoomEase, 0.01, 3),
    lag: pick(o.lag, c.lag, 0.005, 2),
    lead: pick(o.lead, c.lead, 0, 1.5),
    leadMax: pick(o.leadMax, c.leadMax, 0, 200),
    leadDecay: pick(o.leadDecay, c.leadDecay, 0.01, 3),
    velTau: pick(o.velTau, c.velTau, 0.005, 3),
    dashLag: pick(o.dashLag, c.dashLag, 0.02, 1),
    wallAllow: pick(o.wallAllow, c.wallAllow, -200, 400),
    refW: pick(o.refW, c.refW, 100, 2000),
    refH: pick(o.refH, c.refH, 100, 2000),
    fixed: o.fixed ?? false,
  };
}

type D3Num = { [K in keyof typeof D3]: (typeof D3)[K] extends number ? K : never }[keyof typeof D3];

export type D3Overrides = Partial<Record<D3Num, number>>;

const D3_MUT: Record<D3Num, number> = D3;
const D3_NUM_KEYS = new Set(
  Object.entries(D3)
    .filter(([, v]) => typeof v === "number")
    .map(([k]) => k),
);
const D3_TUNED: D3Overrides = {};

function isD3Num(k: string): k is D3Num {
  return D3_NUM_KEYS.has(k);
}

export function tuneD3(over: Readonly<Record<string, number>>): D3Overrides {
  for (const [k, v] of Object.entries(over)) {
    if (Number.isFinite(v) && isD3Num(k)) {
      D3_MUT[k] = v;
      D3_TUNED[k] = v;
    }
  }
  return { ...D3_TUNED };
}

export function d3Tuning(c: D3Camera): CameraTuning {
  return {
    follow: !c.fixed,
    viewW: c.refW,
    viewH: c.refH,
    knots: [
      { body: D3.startD, zoom: c.zoom14, past: c.wallAllow },
      { body: D3.endD, zoom: c.zoom26, past: c.wallAllow },
    ],
    zoomEase: c.zoomEase,
    lag: c.lag,
    lead: c.lead,
    leadMax: c.leadMax,
    leadDecay: c.leadDecay,
    velTau: c.velTau,
    dashLag: c.dashLag,
    bias: 0,
    biasEase: 0.3,
  };
}

export type D3Species = "coccus" | "bacillus" | "vibrio" | "para" | "teacher";
export type D3State = "bud" | "swim" | "tell" | "attack" | "rest" | "flee" | "withdraw" | "gone";
export type D3AttackKind = "curl" | "fan" | "bow" | "ring";
export type D3Role = "approach" | "exit" | "ambient" | "demo" | "teach";
export type D3Result = "none" | "lost" | "admit";

interface Kind {
  half: number;
  rad: number;
  cruise: number;
  flee: number;
  src: string;
  shot: string;
}

export const D3_KINDS: Record<D3Species, Kind> = {
  coccus: { half: 0, rad: 0.5, cruise: 0.09, flee: 0.22, src: "coccus", shot: "coccus" },
  bacillus: { half: 0.28, rad: 0.34, cruise: 0.3, flee: 0.5, src: "bacillus", shot: "bacillus" },
  vibrio: { half: 0.25, rad: 0.35, cruise: 0.38, flee: 0.55, src: "vibrio", shot: "vibrio fan" },
  para: { half: 0.25, rad: 0.375, cruise: 0.2, flee: 0.5, src: "paramecium", shot: "paramecium" },
  teacher: {
    half: 0,
    rad: 0.5,
    cruise: 0.14,
    flee: 0.6,
    src: "juvenile colony",
    shot: "colony ring",
  },
};

export interface D3Stroke {
  t0: number;
  T: number;
  x0: number;
  y0: number;
  h0: number;
  k: number;
  dist: number;
  spin: number;
  ease: number;
  n: number;
}

export interface D3Pose {
  x: number;
  y: number;
  h: number;
}

export interface D3Attack {
  id: number;
  kind: D3AttackKind;
  role: D3Role;
  body: number;
  tellAt: number;
  fireAt: number;
  endAt: number;
  aimX: number;
  aimY: number;
  heading: number;
  sign: number;
  side: number;
  gap: number;
  shots: Array<C3Shot>;
  seeds: Array<C3Seed>;
  fired: boolean;
  meal: string;
  seen: boolean;
  hidden: boolean;
  armed: boolean;
}

export interface D3Body {
  id: number;
  sp: D3Species;
  d: number;
  half: number;
  rad: number;
  x: number;
  y: number;
  h: number;
  state: D3State;
  edible: boolean;
  budAt: number;
  liveAt: number;
  rim: boolean;
  nx: number;
  ny: number;
  plan: Array<D3Stroke>;
  atk: D3Attack | null;
  nextAtk: number;
  readyAt: number;
  flipAt: number;
  goneAt: number;
  runNext: boolean;
  inLeft: number;
  startleAt: number;
  phase: number;
  attacks: number;
  suppressAt: number;
}

export type D3RailKind = "attack" | "volley" | "body" | "food";

export interface D3Rail {
  kind: D3RailKind;
  x: number;
  y: number;
  a: number;
  id: number;
  u: number;
}

export type D3Event =
  | { type: "eat"; sp: D3Species | "seed"; x: number; y: number; d: number; size: number }
  | { type: "flip"; id: number; x: number; y: number }
  | { type: "bud"; id: number; x: number; y: number; rim: boolean }
  | { type: "tell"; kind: D3AttackKind; id: number; x: number; y: number }
  | { type: "fire"; kind: D3AttackKind; x: number; y: number }
  | { type: "lunge"; x: number; y: number; dx: number; dy: number }
  | { type: "ready" }
  | { type: "hit"; src: string; x: number; y: number; capsid: number }
  | { type: "dormant"; x: number; y: number }
  | { type: "full"; x: number; y: number }
  | { type: "withdraw" }
  | { type: "admit" }
  | { type: "end"; result: D3Result };

export interface D3Meal {
  t: number;
  sp: string;
  size: number;
  g: number;
  near: boolean;
  exit: boolean;
  turned: boolean;
  dodge: boolean;
  director: boolean;
}

export interface D3Hit {
  t: number;
  src: string;
  size: number;
  cue: number;
}

export interface D3Veto {
  checked: number;
  rotated: number;
  dropped: number;
  capped: number;
}

export interface D3Metrics {
  meals: Array<D3Meal>;
  hits: Array<D3Hit>;
  growth: Array<[number, number]>;
  measured: number;
  noThreat: number;
  twoBearings: number;
  idleMax: number;
  idleAt: number;
  edible: Array<[number, number, number]>;
  edibleMin: number;
  visEdibleMin: number;
  edibleSum: number;
  visSum: number;
  visBodiesSum: number;
  visBodiesMin: number;
  visBodiesMax: number;
  edibleN: number;
  nearest: Array<number>;
  needleMax: number;
  lunges: number;
  attacks: Record<string, number>;
  contests: { approach: number; exit: number; targets: number };
  armed: { armed: number; released: number; disarmed: number };
  teacher: { spawns: number; rings: number; seenAt: number; seeds: number; eatenAt: number };
  veto: D3Veto;
  suppressed: number;
  offscreenFire: number;
  fullAt: number;
  admitAt: number;
  lastThirdAt: number;
}

export interface D3Carry {
  capsid: number;
  maxCapsid: number;
  charges: number;
  rechargeT: number;
  dormantUsed: boolean;
  d: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function colonyCarry(c: D3Carry): C3Carry {
  return {
    capsid: c.capsid,
    charges: c.charges,
    dormantUsed: c.dormantUsed,
    rechargeT: c.rechargeT,
  };
}

interface Target {
  key: string;
  x: number;
  y: number;
  r: number;
  eta: number;
  dist: number;
}

interface ArcPick {
  h0: number;
  k: number;
  dist: number;
  sQ: number;
  score: number;
}

interface Cand {
  body: number;
  plan: Array<D3Stroke> | null;
  shots: Array<C3Shot>;
}

const FLIGHT_NEAR: SeedFlight = {
  v0: D3.ringSeedNear * C3.P,
  v1: C3.seedRebound * C3.P,
  life: D3.ringSeedLife - 0.5,
  steep: C3.seedSteep,
};

const FLIGHT_FAR: SeedFlight = {
  v0: D3.ringSeedFar * C3.P,
  v1: C3.seedRebound * C3.P,
  life: D3.ringSeedLife,
  steep: C3.seedSteep,
};

export function wrapPi(a: number): number {
  let r = (a + Math.PI) % TAU;
  if (r < 0) {
    r += TAU;
  }
  return r - Math.PI;
}

function smooth(u: number): number {
  const v = u < 0 ? 0 : u > 1 ? 1 : u;
  return v * v * (3 - 2 * v);
}

export function easeU(e: number, n: number, u: number): number {
  switch (e) {
    case 1:
      return smooth(u);
    case 2:
      return u - (0.75 * Math.sin(TAU * n * u)) / (TAU * n);
    case 3:
      return 1 - (1 - u) * (1 - u);
    case 4:
      return u - (0.3 * Math.sin(TAU * n * u)) / (TAU * n);
    case 5:
      return u * u;
    default:
      return u;
  }
}

export function strokeAt(s: D3Stroke, t: number, out: D3Pose): void {
  const u = clamp((t - s.t0) / s.T, 0, 1);
  const sd = s.dist * easeU(s.ease, s.n, u);
  const hp = s.h0 + s.k * sd;
  if (Math.abs(s.k) < 1e-7) {
    out.x = s.x0 + Math.cos(s.h0) * sd;
    out.y = s.y0 + Math.sin(s.h0) * sd;
  } else {
    out.x = s.x0 + (Math.sin(hp) - Math.sin(s.h0)) / s.k;
    out.y = s.y0 - (Math.cos(hp) - Math.cos(s.h0)) / s.k;
  }
  out.h = hp + s.spin * smooth(u);
}

export function planAt(plan: ReadonlyArray<D3Stroke>, t: number, out: D3Pose): boolean {
  for (let i = plan.length - 1; i >= 0; i--) {
    if (plan[i].t0 <= t || i === 0) {
      strokeAt(plan[i], t, out);
      return true;
    }
  }
  return false;
}

function stroke(
  t0: number,
  T: number,
  from: D3Pose,
  dist: number,
  k = 0,
  spin = 0,
  ease = 0,
  n = 1,
  h0: number = from.h,
): D3Stroke {
  return { t0, T: Math.max(0.05, T), x0: from.x, y0: from.y, h0, k, dist, spin, ease, n };
}

function needle(x0: number, y0: number, a: number, v: number, t0: number, life: number): C3Shot {
  return {
    id: 0,
    fam: "pollen",
    x0,
    y0,
    a,
    v,
    turn: 0,
    t0,
    life,
    r: D3.needleD / 2,
    x: x0,
    y: y0,
    alive: false,
    carried: false,
  };
}

export function growthOf(d: number): number {
  const a = D3.startD * D3.startD;
  const b = D3.endD * D3.endD;
  return clamp((d * d - a) / (b - a), 0, 1);
}

export function grownBy(d: number, prey: number): number {
  return Math.min(D3.endD, Math.sqrt(d * d + (prey * prey) / D3.growDiv));
}

export function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

export class Dish3 {
  readonly cfg: C3Config;
  readonly kit: C3Kit;
  readonly cam: D3Camera;
  readonly seed: number;
  private readonly rng: Rng;
  t = 0;
  result: D3Result = "none";
  readonly R: number;
  readonly player: C3Player;
  coreD: number = C3.coreD;
  bodies: Array<D3Body> = [];
  shots: Array<C3Shot> = [];
  queued: Array<C3Shot> = [];
  seeds: Array<C3Seed> = [];
  events: Array<D3Event> = [];
  rail: Array<D3Rail> = [];
  readonly metrics: D3Metrics;
  readonly camera: FollowCamera;
  ppu = 1;
  viewW = 0;
  viewH = 0;
  playW: number;
  playH: number;
  full = false;
  withdrawAt = -1;
  chamberX = 0;
  chamberY = 0;
  chamberAt = -1;
  endT = -1;
  killedBy = "";
  killCue = -1;
  meals = 0;
  readonly budget: number;
  readonly hiddenNeed: number;
  private nextId = 1;
  private nextDirect = 0;
  private nextBud = 0;
  private teacherSeen = false;
  private readonly shotOwner = new Map<number, number>();
  private readonly shotCue = new CueClock();
  private readonly bodyCue = new CueClock();
  private readonly shotNeed = new Map<number, number>();
  private readonly shotAtk = new Map<number, number>();
  private readonly contested = new Set<string>();
  private lastThreat = 0;
  private headHist: Array<{ t: number; a: number }> = [];
  private nearMissAt = Number.NEGATIVE_INFINITY;
  private route: Array<Vec> | null = null;
  private dangerAt = -1;
  private dangerH = 0;
  private dodgeAt = Number.NEGATIVE_INFINITY;
  private nextSample = 0;
  private readonly dish: Dish;
  private readonly tmp: D3Pose = { x: 0, y: 0, h: 0 };

  constructor(cfg: C3Config, seed: number, cam: D3Camera = D3_CAMERA) {
    this.cfg = cfg;
    this.kit = c3Kit(cfg.kit);
    this.cam = cam;
    this.seed = seed;
    this.rng = new Rng(seed ^ 0x0d_15_83);
    this.R = cam.dish / 2;
    this.dish = { hw: this.R, hh: this.R, rc: this.R };
    this.camera = new FollowCamera(d3Tuning(cam));
    this.playW = cam.refW;
    this.playH = cam.refH;
    const rev = reversalTime(dishHands(cfg, this.kit));
    this.budget = reactionBudget(rev);
    this.hiddenNeed = hiddenBudget(rev);
    const a0 = this.rng.angle();
    const r0 = this.R * this.rng.range(0.15, 0.35);
    this.player = newHands(this.kit, Math.cos(a0) * r0, Math.sin(a0) * r0, D3.startD);
    this.metrics = {
      meals: [],
      hits: [],
      growth: [[0, D3.startD]],
      measured: 0,
      noThreat: 0,
      twoBearings: 0,
      idleMax: 0,
      idleAt: 0,
      edible: [],
      edibleMin: Number.POSITIVE_INFINITY,
      visEdibleMin: Number.POSITIVE_INFINITY,
      edibleSum: 0,
      visSum: 0,
      visBodiesSum: 0,
      visBodiesMin: Number.POSITIVE_INFINITY,
      visBodiesMax: 0,
      edibleN: 0,
      nearest: [],
      needleMax: 0,
      lunges: 0,
      attacks: {},
      contests: { approach: 0, exit: 0, targets: 0 },
      armed: { armed: 0, released: 0, disarmed: 0 },
      teacher: { spawns: 0, rings: 0, seenAt: -1, seeds: 0, eatenAt: -1 },
      veto: { checked: 0, rotated: 0, dropped: 0, capped: 0 },
      suppressed: 0,
      offscreenFire: 0,
      fullAt: -1,
      admitAt: -1,
      lastThirdAt: -1,
    };
    this.view();
    this.camera.reset(this.camTarget(), this.bounds());
    if (cam.fixed) {
      this.camera.zoom = this.fixedZoom();
    }
    this.view();
    this.opening();
  }

  get camX(): number {
    return this.camera.x;
  }

  get camY(): number {
    return this.camera.y;
  }

  get zoom(): number {
    return this.camera.zoom;
  }

  get bodyR(): number {
    return this.player.d / 2;
  }

  get coreR(): number {
    return this.coreD / 2;
  }

  get growth(): number {
    return growthOf(this.player.d);
  }

  get shortSpan(): number {
    return 2 * Math.min(this.viewW, this.viewH);
  }

  get castR(): number {
    return D3.castSpan * this.shortSpan;
  }

  setCoreD(d: number): void {
    this.coreD = Math.max(C3.coreD, d);
  }

  setScreen(playWCss: number, playHCss: number): void {
    this.playW = Math.max(60, playWCss);
    this.playH = Math.max(60, playHCss);
    this.view();
  }

  zoomTarget(d: number = this.player.d): number {
    return knotAt(this.camera.tuning.knots, d).zoom;
  }

  private fit(): number {
    const land = this.playW > this.playH;
    const rw = land ? this.cam.refH : this.cam.refW;
    const rh = land ? this.cam.refW : this.cam.refH;
    return Math.min(this.playW / rw, this.playH / rh);
  }

  private fixedZoom(): number {
    return Math.min(this.playW, this.playH) / (this.cam.dish + 24) / this.fit();
  }

  private bounds(): CameraBounds {
    return { hw: this.R, hh: this.R };
  }

  private camTarget(): CameraTarget {
    const p = this.player;
    let x = p.x;
    let y = p.y;
    if (this.chamberAt >= 0) {
      const u = smooth((this.t - this.chamberAt) / D3.withdrawTime);
      x += (this.chamberX - x) * u;
      y += (this.chamberY - y) * u;
    }
    return { x, y, vx: p.vx, vy: p.vy, body: p.d, dash: p.lungeT >= 0 };
  }

  private view(): void {
    const fit = this.fit();
    const cam = this.camera;
    cam.tuning.viewW = this.playW / fit;
    cam.tuning.viewH = this.playH / fit;
    cam.floor = this.cam.fixed ? 0 : Math.max(D3.minVirusCss / this.player.d, D3.minCueCss) / fit;
    this.ppu = cam.zoom * fit;
    this.viewW = cam.halfW;
    this.viewH = cam.halfH;
  }

  onScreen(x: number, y: number, pad = 0): boolean {
    return (
      Math.abs(x - this.camX) <= this.viewW + pad && Math.abs(y - this.camY) <= this.viewH + pad
    );
  }

  inRegion(x: number, y: number, k: number = D3.region): boolean {
    return Math.abs(x - this.camX) <= this.viewW * k && Math.abs(y - this.camY) <= this.viewH * k;
  }

  carry(): D3Carry {
    const p = this.player;
    return {
      capsid: p.capsid,
      maxCapsid: p.maxCapsid,
      charges: p.charges,
      rechargeT: p.rechargeT,
      dormantUsed: p.dormantUsed,
      d: p.d,
      x: p.x - this.chamberX,
      y: p.y - this.chamberY,
      vx: p.vx,
      vy: p.vy,
    };
  }

  drainEvents(): Array<D3Event> {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(e: D3Event): void {
    this.events.push(e);
  }

  bodyAt(b: D3Body, t: number, out: D3Pose): void {
    if (b.plan.length === 0 || b.state === "bud") {
      out.x = b.x;
      out.y = b.y;
      out.h = b.h;
      return;
    }
    planAt(b.plan, t, out);
  }

  hostile(b: D3Body): boolean {
    return (
      !b.edible &&
      (b.state === "swim" || b.state === "tell" || b.state === "attack" || b.state === "rest")
    );
  }

  active(b: D3Body): boolean {
    return b.state !== "bud" && b.state !== "withdraw" && b.state !== "gone";
  }

  capsuleDist(b: D3Body, pose: D3Pose, x: number, y: number): number {
    if (b.half <= 0) {
      return len(x - pose.x, y - pose.y);
    }
    const cx = Math.cos(pose.h) * b.half;
    const cy = Math.sin(pose.h) * b.half;
    return segPointDist(pose.x - cx, pose.y - cy, pose.x + cx, pose.y + cy, x, y).d;
  }

  liveNeedles(): number {
    let n = 0;
    for (const s of this.shots) {
      if (s.alive) {
        n++;
      }
    }
    return n;
  }

  ownerOf(s: C3Shot): D3Body | undefined {
    const id = this.shotOwner.get(s.id);
    return this.bodies.find((b) => b.id === id);
  }

  private opening(): void {
    const p = this.player;
    const away = Math.atan2(-p.y, -p.x) + this.rng.range(-0.6, 0.6);
    const near = Math.min(this.viewW, this.viewH);
    const bd = Math.min(120, 0.85 * near);
    const bx = p.x + Math.cos(away) * bd;
    const by = p.y + Math.sin(away) * bd;
    const bac = this.addBody("bacillus", 16, bx, by, away + Math.PI / 2, false);
    bac.nextAtk = 2.4;
    const c = Math.cos(away);
    const s = Math.sin(away);
    for (const [dx, dy] of [
      [26, 20],
      [-14, 30],
    ]) {
      this.addBody(
        "coccus",
        this.rng.range(10, 12),
        bx + dx * c - dy * s,
        by + dx * s + dy * c,
        this.rng.angle(),
        false,
      );
    }
    const rings: Array<[number, number]> = [
      [-1.2, 62],
      [1.1, 70],
      [2.5, 58],
      [-2.3, 125],
      [0.4, 150],
      [3.1, 165],
      [-0.6, 175],
    ];
    for (const [off, r] of rings) {
      const a = away + off + this.rng.range(-0.2, 0.2);
      const rr = Math.min(r, 0.9 * near) * this.rng.range(0.9, 1.1);
      const x = p.x + Math.cos(a) * rr;
      const y = p.y + Math.sin(a) * rr;
      if (dishSd(x, y, this.R, this.R, this.R) < -20) {
        this.addBody("coccus", this.rng.range(10, 12), x, y, this.rng.angle(), false);
      }
    }
    this.nextBud = 2;
  }

  private sizeFor(sp: D3Species): number {
    const d = this.player.d;
    switch (sp) {
      case "coccus":
        return this.rng.range(10, 12);
      case "bacillus":
        return 16;
      case "vibrio":
        return clamp(Math.round(d + 5), 19, 27);
      case "para":
        return 28;
      case "teacher":
        return 24;
    }
  }

  private addBody(
    sp: D3Species,
    d: number,
    x: number,
    y: number,
    h: number,
    bud: boolean,
    rim = false,
  ): D3Body {
    const kd = D3_KINDS[sp];
    const b: D3Body = {
      id: this.nextId++,
      sp,
      d,
      half: kd.half * d,
      rad: kd.rad * d,
      x,
      y,
      h,
      state: bud ? "bud" : "swim",
      edible: this.player.d > d,
      budAt: this.t,
      liveAt: bud ? this.t + D3.budTime : this.t,
      rim,
      nx: Math.cos(h),
      ny: Math.sin(h),
      plan: [],
      atk: null,
      nextAtk: this.t + this.rng.range(1.5, 3),
      readyAt: this.t,
      flipAt: -1,
      goneAt: -1,
      runNext: true,
      inLeft: bud ? D3.inStrokes : 0,
      startleAt: Number.NEGATIVE_INFINITY,
      phase: this.rng.range(0, TAU),
      attacks: 0,
      suppressAt: Number.NEGATIVE_INFINITY,
    };
    if (!bud) {
      b.plan.push(stroke(this.t, 0.3, { x, y, h }, 0));
      if (b.edible && sp !== "coccus") {
        b.state = "flee";
      }
    }
    this.bodies.push(b);
    if (bud) {
      this.emit({ type: "bud", id: b.id, x, y, rim });
      if (sp === "teacher") {
        this.metrics.teacher.spawns++;
      }
    }
    return b;
  }

  step(dt: number, input: C3Input): void {
    this.t += dt;
    if (this.result !== "none") {
      this.spawnShots();
      this.moveShots();
      this.stepSeeds();
      return;
    }
    const p = this.player;
    const hs = stepDishHands(
      p,
      input,
      dishHands(this.cfg, this.kit),
      dt,
      this.dish,
      this.t >= D3.lungeAfter,
    );
    if (hs.ready) {
      this.emit({ type: "ready" });
    }
    if (hs.lunge) {
      this.metrics.lunges++;
      this.emit({ type: "lunge", ...hs.lunge });
    }
    this.headHist.push({ t: this.t, a: Math.atan2(p.vy, p.vx) });
    while (this.headHist.length > 0 && this.t - this.headHist[0].t > 0.9) {
      this.headHist.shift();
    }
    this.stepCam(dt);
    this.stepBodies();
    if (this.t >= this.nextDirect) {
      this.nextDirect = this.t + 0.1;
      this.direct();
    }
    this.spawnShots();
    this.moveShots();
    this.stepSeeds();
    this.stepCues();
    this.feed();
    this.hits();
    if (this.result !== "none") {
      return;
    }
    this.measure(dt);
    this.stepAdmit();
  }

  private stepCam(dt: number): void {
    const cam = this.camera;
    if (this.cam.fixed) {
      cam.step(dt, this.camTarget(), this.bounds(), { zoom: this.fixedZoom() });
      this.view();
      return;
    }
    cam.step(dt, this.camTarget(), this.bounds(), { noLead: this.chamberAt >= 0 });
    const lim = this.R - Math.min(cam.halfW, cam.halfH) + this.cam.wallAllow;
    const cr = len(cam.x, cam.y);
    if (lim > 0 && cr > lim) {
      cam.x *= lim / cr;
      cam.y *= lim / cr;
    }
    this.view();
  }

  private stepBodies(): void {
    const t = this.t;
    const p = this.player;
    for (const b of this.bodies) {
      if (b.state === "gone") {
        continue;
      }
      if (b.state === "bud") {
        if (t >= b.liveAt) {
          b.edible = p.d > b.d;
          b.state = b.edible && b.sp !== "coccus" ? "flee" : "swim";
          b.plan = [stroke(t, 0.05, { x: b.x, y: b.y, h: b.h }, 0)];
        }
        continue;
      }
      if (b.state === "withdraw") {
        this.bodyAt(b, t, this.tmp);
        b.x = this.tmp.x;
        b.y = this.tmp.y;
        b.h = this.tmp.h;
        if (t >= b.goneAt) {
          b.state = "gone";
        }
        continue;
      }
      if (b.edible && !b.atk && t - b.startleAt > D3.startleCool) {
        const gap = len(b.x - p.x, b.y - p.y) - b.rad - b.half - this.bodyR;
        if (gap < D3.startle + (b.sp === "coccus" ? 0 : 25)) {
          b.startleAt = t;
          this.replan(b);
        }
      }
      let guard = 0;
      while (this.planEnd(b) < t + 0.05 && guard++ < 4) {
        this.extend(b);
      }
      this.bodyAt(b, t, this.tmp);
      b.x = this.tmp.x;
      b.y = this.tmp.y;
      b.h = this.tmp.h;
      const a = b.atk;
      if (a) {
        if (!a.fired && !this.onScreen(b.x, b.y, 4)) {
          if (this.railed(b.id)) {
            a.hidden = true;
          } else {
            a.seen = false;
          }
        }
        if (!a.fired && !a.armed && t >= a.fireAt) {
          this.fire(b, a);
        }
        if (t >= a.endAt) {
          b.atk = null;
          b.state = b.edible ? "flee" : "swim";
          b.readyAt = t + D3.contestCool;
          const g = this.growth;
          const cd = D3.cooldown[0] + (D3.cooldown[1] - D3.cooldown[0]) * g;
          b.nextAtk = t + cd + this.rng.range(-0.4, 0.4);
        }
      }
      const keep = t - 1.5;
      while (b.plan.length > 2 && b.plan[1].t0 + b.plan[1].T < keep) {
        b.plan.shift();
      }
    }
  }

  private planEnd(b: D3Body): number {
    const s = b.plan.at(-1);
    return s ? s.t0 + s.T : Number.NEGATIVE_INFINITY;
  }

  private endPose(b: D3Body): D3Pose {
    const s = b.plan.at(-1);
    const out: D3Pose = { x: b.x, y: b.y, h: b.h };
    if (s) {
      strokeAt(s, s.t0 + s.T, out);
    }
    return out;
  }

  private replan(b: D3Body): void {
    const t = this.t;
    this.bodyAt(b, t, this.tmp);
    b.plan = b.plan.filter((s) => s.t0 <= t);
    b.plan.push(stroke(t, 0.02, { ...this.tmp }, 0));
    b.x = this.tmp.x;
    b.y = this.tmp.y;
    b.h = this.tmp.h;
  }

  private inside(s: D3Stroke, pad: number): boolean {
    const w: D3Pose = { x: 0, y: 0, h: 0 };
    for (let i = 1; i <= 8; i++) {
      strokeAt(s, s.t0 + (s.T * i) / 8, w);
      if (dishSd(w.x, w.y, this.R, this.R, this.R) > -pad) {
        return false;
      }
    }
    return true;
  }

  private pad(b: D3Body): number {
    return b.rad + b.half + 4;
  }

  private headingTo(from: D3Pose, x: number, y: number): number {
    return Math.atan2(y - from.y, x - from.x);
  }

  private tryRun(
    b: D3Body,
    t0: number,
    from: D3Pose,
    want: number,
    T: number,
    dist: number,
    k: number,
    ease: number,
    n: number,
  ): boolean {
    const offs = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6, Math.PI];
    const pad = this.pad(b);
    const shy = !b.edible && b.sp !== "coccus";
    for (const o of offs) {
      const h = want + o;
      const turn = wrapPi(h - from.h);
      if (Math.abs(turn) > 0.35) {
        const tS = stroke(t0, 0.25, from, 1, 0, turn, 1, 1);
        const mid: D3Pose = { x: 0, y: 0, h: 0 };
        strokeAt(tS, t0 + 0.25, mid);
        const s2 = stroke(t0 + 0.25, T, mid, dist, k, 0, ease, n, h);
        if (this.inside(s2, pad) && (!shy || this.wide(b, s2))) {
          b.plan.push(tS, s2);
          return true;
        }
        continue;
      }
      const s = stroke(t0, T, from, dist, k, 0, ease, n, h);
      if (this.inside(s, pad) && (!shy || this.wide(b, s))) {
        b.plan.push(s);
        return true;
      }
    }
    return false;
  }

  private wide(b: D3Body, s: D3Stroke): boolean {
    const p = this.player;
    const w: D3Pose = { x: 0, y: 0, h: 0 };
    const clear = this.coreR + b.rad + D3.swimClear;
    for (let i = 0; i <= 8; i++) {
      const t = s.t0 + (s.T * i) / 8;
      strokeAt(s, t, w);
      const u = clamp(t - this.t, 0, D3.swimLook);
      if (this.capsuleDist(b, w, p.x + p.vx * u, p.y + p.vy * u) < clear) {
        return false;
      }
    }
    return true;
  }

  private patrol(b: D3Body): Vec {
    const p = this.player;
    const v = clamp(len(p.vx, p.vy), D3.vetoSpeed * C3.P, C3.P);
    for (const leg of this.mealRoute(v).toReversed()) {
      const m = leg.tg;
      if (len(m.x - b.x, m.y - b.y) <= this.castR + 60) {
        const ab = Math.atan2(b.y - m.y, b.x - m.x);
        const ap = Math.atan2(p.y - m.y, p.x - m.x);
        const a = ab + wrapPi(ap - ab) * D3.guardFace;
        const gx = m.x + Math.cos(a) * D3.guardOff;
        const gy = m.y + Math.sin(a) * D3.guardOff;
        if (len(gx - p.x, gy - p.y) >= D3.guardClear) {
          return { x: gx, y: gy };
        }
      }
    }
    let best: { x: number; y: number } | null = null;
    let bd = Number.POSITIVE_INFINITY;
    for (const o of this.bodies) {
      if (o === b || !o.edible || !this.active(o) || !this.inRegion(o.x, o.y, 1)) {
        continue;
      }
      const dp = len(o.x - p.x, o.y - p.y);
      const d = len(o.x - b.x, o.y - b.y) + dp * 0.5;
      if (d < bd) {
        bd = d;
        best = { x: o.x, y: o.y };
      }
    }
    const ax = p.x + p.vx * 0.8;
    const ay = p.y + p.vy * 0.8;
    if (!best || len(best.x - ax, best.y - ay) > this.castR) {
      const a = Math.atan2(b.y - ay, b.x - ax);
      return { x: ax + Math.cos(a) * 85, y: ay + Math.sin(a) * 85 };
    }
    const dx = best.x - p.x;
    const dy = best.y - p.y;
    const dl = len(dx, dy);
    if (dl < 80) {
      const a = dl > 1 ? Math.atan2(dy, dx) : Math.atan2(b.y - p.y, b.x - p.x);
      best = { x: p.x + Math.cos(a) * 90, y: p.y + Math.sin(a) * 90 };
    }
    return best;
  }

  private extend(b: D3Body): void {
    const t0 = Math.max(this.planEnd(b), this.t);
    const from = this.endPose(b);
    const P = C3.P;
    const p = this.player;
    const kd = D3_KINDS[b.sp];
    if (b.state === "tell" || b.state === "attack" || b.state === "rest") {
      b.plan.push(stroke(t0, 0.3, from, 2, 0, 0, 3));
      return;
    }
    const dp = len(from.x - p.x, from.y - p.y);
    const lag = !b.edible && b.sp !== "coccus" && dp > this.castR + 20;
    if (b.inLeft > 0 || lag) {
      b.inLeft = Math.max(0, b.inLeft - 1);
      const behind = !this.onScreen(from.x, from.y, 20);
      const want = this.headingTo(from, p.x, p.y) + this.rng.range(-0.6, 0.6);
      const T = this.rng.range(0.7, 1.1);
      const v =
        (lag ? (behind ? D3.catchUpSpeed : D3.pursueSpeed) : Math.max(kd.cruise, D3.inSpeed)) * P;
      const dist = Math.min(v * T, Math.max(10, dp - 90));
      if (this.tryRun(b, t0, from, want, T, dist, 0, 2, 1)) {
        return;
      }
    }
    if (b.edible) {
      this.extendFlee(b, t0, from);
      return;
    }
    switch (b.sp) {
      case "coccus": {
        const T = this.rng.range(0.7, 1.1);
        const want = from.h + this.rng.range(-1.2, 1.2);
        if (!this.tryRun(b, t0, from, want, T, this.rng.range(6, 16), 0, 2, 1)) {
          b.plan.push(stroke(t0, T, from, 0, 0, this.rng.range(-1, 1), 1));
        }
        return;
      }
      case "bacillus":
      case "vibrio": {
        if (!b.runNext) {
          b.runNext = true;
          const tgt = this.patrol(b);
          const want = this.headingTo(from, tgt.x, tgt.y) + this.rng.range(-0.6, 0.6);
          const T = b.sp === "vibrio" ? this.rng.range(0.25, 0.4) : 0.32;
          b.plan.push(stroke(t0, T, from, 2, 0, wrapPi(want - from.h), 1));
          return;
        }
        b.runNext = false;
        const T = b.sp === "vibrio" ? this.rng.range(0.5, 0.8) : this.rng.range(0.8, 1.3);
        const dist = kd.cruise * P * T;
        const k = this.rng.range(-0.006, 0.006);
        if (!this.tryRun(b, t0, from, from.h, T, dist, k, 2, b.sp === "vibrio" ? 1 : 2)) {
          b.runNext = true;
          b.plan.push(stroke(t0, 0.3, from, 1, 0, Math.PI * this.rng.sign() * 0.6, 1));
        }
        return;
      }
      case "para":
      case "teacher": {
        const tgt = this.patrol(b);
        const want = this.headingTo(from, tgt.x, tgt.y) + this.rng.range(-0.5, 0.5);
        const T = b.sp === "para" ? this.rng.range(1.3, 1.9) : this.rng.range(1, 1.5);
        const dist = kd.cruise * P * T;
        const k = b.sp === "para" ? this.rng.range(-0.006, 0.006) : 0;
        if (!this.tryRun(b, t0, from, want, T, dist, k, 2, b.sp === "para" ? 3 : 1)) {
          b.plan.push(stroke(t0, 0.5, from, 0, 0, Math.PI * 0.5 * this.rng.sign(), 1));
        }
        return;
      }
    }
  }

  private extendFlee(b: D3Body, t0: number, from: D3Pose): void {
    const p = this.player;
    const kd = D3_KINDS[b.sp];
    const dp = len(from.x - p.x, from.y - p.y);
    const away = Math.atan2(from.y - p.y, from.x - p.x);
    if (b.sp === "coccus") {
      if (dp < this.bodyR + b.rad + D3.startle + 20) {
        if (this.tryRun(b, t0, from, away + this.rng.range(-0.6, 0.6), 0.45, 16, 0, 3, 1)) {
          return;
        }
      }
      const T = this.rng.range(0.7, 1.1);
      const want = from.h + this.rng.range(-1.2, 1.2);
      if (!this.tryRun(b, t0, from, want, T, this.rng.range(6, 16), 0, 2, 1)) {
        b.plan.push(stroke(t0, T, from, 0, 0, this.rng.range(-1, 1), 1));
      }
      return;
    }
    if (!b.runNext) {
      b.runNext = true;
      const want = away + this.rng.range(-0.9, 0.9);
      b.plan.push(stroke(t0, 0.3, from, 3, 0, wrapPi(want - from.h), 1));
      return;
    }
    b.runNext = false;
    const near = dp < 170;
    const v = (near ? kd.flee : 0.3) * C3.P;
    const T = this.rng.range(0.6, 1);
    const want = near
      ? from.h
      : this.inRegion(from.x, from.y, 1)
        ? from.h + this.rng.range(-1, 1)
        : this.headingTo(from, p.x, p.y) + this.rng.range(-0.8, 0.8);
    const k = this.rng.range(-0.008, 0.008);
    if (!this.tryRun(b, t0, from, want, T, v * T, k, 2, 1)) {
      b.runNext = true;
      b.plan.push(stroke(t0, 0.3, from, 2, 0, Math.PI * 0.7 * this.rng.sign(), 1));
    }
  }

  private flipBody(b: D3Body): void {
    b.edible = true;
    b.flipAt = this.t;
    const a = b.atk;
    if (a && !a.fired) {
      this.queued = this.queued.filter((s) => !a.shots.includes(s));
      b.atk = null;
    } else if (a && (a.kind === "curl" || a.kind === "bow")) {
      b.atk = null;
    }
    if (b.state === "bud") {
      return;
    }
    if (!b.atk) {
      b.state = b.sp === "coccus" ? "swim" : "flee";
      b.runNext = true;
      this.replan(b);
    }
    this.emit({ type: "flip", id: b.id, x: b.x, y: b.y });
  }

  private fire(b: D3Body, a: D3Attack): void {
    a.fired = true;
    if (!this.onScreen(b.x, b.y, 4)) {
      this.metrics.offscreenFire++;
    } else if (a.kind === "ring" && a.seen && !a.hidden) {
      this.teacherSeen = true;
      this.metrics.teacher.seenAt = r2(this.t);
    }
    if (a.kind === "ring") {
      this.metrics.teacher.rings++;
    }
    if (a.kind === "fan" || a.kind === "ring") {
      for (const s of a.shots) {
        this.queued.push(s);
        this.shotNeed.set(s.id, a.hidden || !a.seen ? this.hiddenNeed : this.budget);
        if (a.seen) {
          this.shotCue.start(s.id, a.tellAt);
        }
      }
      for (const s of a.seeds) {
        s.state = "fly";
        this.seeds.push(s);
      }
      b.state = "rest";
    } else {
      b.state = "attack";
    }
    this.emit({ type: "fire", kind: a.kind, x: b.x, y: b.y });
  }

  private spawnShots(): void {
    const keep: Array<C3Shot> = [];
    for (const s of this.queued) {
      if (this.t >= s.t0) {
        s.alive = true;
        this.shots.push(s);
      } else {
        keep.push(s);
      }
    }
    this.queued = keep;
  }

  private moveShots(): void {
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const s of this.shots) {
      if (!s.alive) {
        continue;
      }
      if (!shotAt(s, this.t, w) || dishSd(w.x, w.y, this.R, this.R, this.R) > -s.r * 0.5) {
        s.alive = false;
        continue;
      }
      s.x = w.x;
      s.y = w.y;
    }
    const before = this.shots.length;
    this.shots = this.shots.filter((s) => s.alive || this.t - s.t0 < s.life + 1);
    if (this.shots.length !== before) {
      const ids = new Set(this.shots.map((s) => s.id));
      for (const k of this.shotOwner.keys()) {
        if (!ids.has(k) && !this.queued.some((q) => q.id === k) && !this.pendingShot(k)) {
          this.shotOwner.delete(k);
          this.shotCue.forget(k);
          this.shotNeed.delete(k);
          this.shotAtk.delete(k);
        }
      }
    }
  }

  private pendingShot(id: number): boolean {
    for (const b of this.bodies) {
      if (b.atk && !b.atk.fired && b.atk.shots.some((s) => s.id === id)) {
        return true;
      }
    }
    return false;
  }

  private stepSeeds(): void {
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const s of this.seeds) {
      if (s.state === "fly") {
        const u = this.t - s.t0;
        if (u >= s.life) {
          s.state = "dissolve";
          s.doneAt = this.t;
          continue;
        }
        seedAt(s.segs, Math.max(0, u), w);
        s.x = w.x;
        s.y = w.y;
      } else if (s.state === "dissolve" && this.t - s.doneAt > C3.setDissolve) {
        s.state = "gone";
      }
    }
    this.seeds = this.seeds.filter((s) => s.state !== "gone");
  }

  railed(id: number): boolean {
    return this.rail.some((r) => r.id === id);
  }

  private stepCues(): void {
    const t = this.t;
    const p = this.player;
    const rail: Array<D3Rail> = [];
    const push = (kind: D3RailKind, x: number, y: number, id: number, u: number): void => {
      rail.push({ kind, x, y, a: Math.atan2(y - this.camY, x - this.camX), id, u });
    };
    for (const b of this.bodies) {
      if (!this.active(b) || this.onScreen(b.x, b.y, -2)) {
        continue;
      }
      if (b.atk && !b.edible) {
        const a = b.atk;
        const u = a.fired ? 1 : clamp((t - a.tellAt) / Math.max(0.05, a.fireAt - a.tellAt), 0, 1);
        push("attack", b.x, b.y, b.id, u);
        continue;
      }
      if (this.hostile(b) && this.inRegion(b.x, b.y, 1) === false) {
        const ex = Math.max(0, Math.abs(b.x - this.camX) - this.viewW);
        const ey = Math.max(0, Math.abs(b.y - this.camY) - this.viewH);
        if (len(ex, ey) < D3.railBand) {
          const pv = this.bodyVel(b);
          const toward = pv.x * (p.x - b.x) + pv.y * (p.y - b.y) >= 0;
          const mine = p.vx * (b.x - p.x) + p.vy * (b.y - p.y) > 0;
          if (toward || mine) {
            push("body", b.x, b.y, b.id, 0.5);
          }
        }
      }
    }
    const volleys = new Map<number, C3Shot>();
    for (const s of this.shots) {
      if (!s.alive || this.onScreen(s.x, s.y, -1)) {
        continue;
      }
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const dl = len(dx, dy);
      if (dl > D3.railVolley) {
        continue;
      }
      if (Math.cos(s.a) * dx + Math.sin(s.a) * dy <= 0) {
        continue;
      }
      const key = this.shotOwner.get(s.id) ?? -s.id;
      const cur = volleys.get(key);
      if (!cur || len(p.x - cur.x, p.y - cur.y) > dl) {
        volleys.set(key, s);
      }
    }
    for (const [key, s] of volleys) {
      push("volley", s.x, s.y, -1000 - key, 1);
    }
    let visFood = 0;
    for (const b of this.bodies) {
      if (b.edible && this.active(b) && this.onScreen(b.x, b.y)) {
        visFood++;
      }
    }
    if (visFood < 2) {
      const food = this.bodies
        .filter((b) => b.edible && this.active(b) && !this.onScreen(b.x, b.y))
        .sort((a, b) => len(a.x - p.x, a.y - p.y) - len(b.x - p.x, b.y - p.y))
        .slice(0, 2 - visFood);
      for (const b of food) {
        push("food", b.x, b.y, b.id, 0);
      }
    }
    const rank: Record<D3RailKind, number> = { attack: 0, volley: 1, body: 2, food: 3 };
    rail.sort((a, b) => rank[a.kind] - rank[b.kind]);
    const kept: Array<D3Rail> = [];
    for (const r of rail) {
      if (kept.some((k) => Math.abs(wrapPi(k.a - r.a)) < D3.railMerge)) {
        if (r.kind !== "food") {
          const twin = kept.find((k) => Math.abs(wrapPi(k.a - r.a)) < D3.railMerge);
          if (twin && rank[twin.kind] <= rank[r.kind]) {
            this.cueIds.add(r.id);
          }
        }
        continue;
      }
      kept.push(r);
    }
    this.rail = kept;
    for (const r of kept) {
      this.cueIds.add(r.id);
    }
    for (const s of this.shots) {
      if (!s.alive) {
        continue;
      }
      const owner = this.shotOwner.get(s.id) ?? -s.id;
      const vis = this.onScreen(s.x, s.y, s.r) || this.cueIds.has(-1000 - owner);
      this.shotCue.update(s.id, t, vis);
    }
    for (const b of this.bodies) {
      const vis =
        this.active(b) && (this.onScreen(b.x, b.y, b.rad + b.half) || this.cueIds.has(b.id));
      this.bodyCue.update(b.id, t, vis);
    }
    this.cueIds.clear();
  }

  private readonly cueIds = new Set<number>();

  bodyVel(b: D3Body): Vec {
    const w0: D3Pose = { x: 0, y: 0, h: 0 };
    const w1: D3Pose = { x: 0, y: 0, h: 0 };
    this.bodyAt(b, this.t - 0.03, w0);
    this.bodyAt(b, this.t + 0.03, w1);
    return { x: (w1.x - w0.x) / 0.06, y: (w1.y - w0.y) / 0.06 };
  }

  private feed(): void {
    if (this.withdrawAt >= 0) {
      return;
    }
    const p = this.player;
    const pose: D3Pose = { x: 0, y: 0, h: 0 };
    for (const b of this.bodies) {
      if (!b.edible || !this.active(b)) {
        continue;
      }
      pose.x = b.x;
      pose.y = b.y;
      pose.h = b.h;
      if (this.capsuleDist(b, pose, p.x, p.y) <= this.bodyR + b.rad) {
        b.state = "gone";
        b.goneAt = this.t;
        b.atk = null;
        this.eat(b.sp, b.d, b.x, b.y, "b" + b.id);
      }
    }
    for (const s of this.seeds) {
      if (s.state === "fly" && this.t >= s.t0 && len(s.x - p.x, s.y - p.y) <= this.bodyR + s.r) {
        s.state = "eaten";
        s.doneAt = this.t;
        this.eat("seed", D3.seedD, s.x, s.y, "s" + s.id);
      }
    }
  }

  private eat(sp: D3Species | "seed", d: number, x: number, y: number, key: string): void {
    const p = this.player;
    const g0 = this.growth;
    const was = p.d;
    if (!this.full) {
      p.d = grownBy(p.d, d);
    }
    this.meals++;
    if (sp === "seed") {
      this.metrics.teacher.seeds++;
    } else if (sp === "teacher") {
      this.metrics.teacher.eatenAt = r2(this.t);
    }
    const exit = this.exitCrossed();
    const near = this.t - this.nearMissAt <= D3.contestWindow;
    this.metrics.meals.push({
      t: r2(this.t),
      sp,
      size: r2(p.d),
      g: r2(g0),
      near,
      exit,
      turned: this.turned(),
      dodge: this.t - this.dodgeAt <= D3.dodgeWindow,
      director: this.contested.has(key),
    });
    this.metrics.growth.push([r2(this.t), r2(p.d)]);
    this.emit({ type: "eat", sp, x, y, d, size: p.d });
    if (this.metrics.lastThirdAt < 0 && this.growth >= D3.lastThird) {
      this.metrics.lastThirdAt = this.t;
    }
    if (p.d > was) {
      for (const b of this.bodies) {
        if (!b.edible && b.state !== "gone" && b.state !== "withdraw" && p.d > b.d) {
          this.flipBody(b);
        }
      }
    }
    if (!this.full && p.d >= D3.endD - 1e-9) {
      this.full = true;
      this.metrics.fullAt = this.t;
      this.emit({ type: "full", x: p.x, y: p.y });
    }
  }

  private turned(): boolean {
    const h = this.headHist;
    if (h.length < 2) {
      return false;
    }
    const last = h.at(-1)?.a ?? 0;
    for (const e of h) {
      if (this.t - e.t <= 0.8 && Math.abs(wrapPi(last - e.a)) >= D3.turnAngle) {
        return true;
      }
    }
    return false;
  }

  private exitCrossed(): boolean {
    const p = this.player;
    const sp = len(p.vx, p.vy);
    const ex = sp > 1 ? p.vx / sp : 0;
    const ey = sp > 1 ? p.vy / sp : 0;
    const reach = this.bodyR + 30;
    return this.crossed(p.x, p.y, p.x + ex * reach, p.y + ey * reach, this.t, D3.contestWindow);
  }

  crossed(ax: number, ay: number, bx: number, by: number, from: number, window: number): boolean {
    const cr = this.coreR + 2;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    const pose: D3Pose = { x: 0, y: 0, h: 0 };
    for (let k = 0; k <= 10; k++) {
      const t = from + (window * k) / 10;
      for (const list of [this.shots, this.queued]) {
        for (const s of list) {
          if ((s.alive || list === this.queued) && shotAt(s, t, w)) {
            if (segPointDist(ax, ay, bx, by, w.x, w.y).d <= s.r + cr) {
              return true;
            }
          }
        }
      }
      for (const b of this.bodies) {
        if (!this.hostile(b)) {
          continue;
        }
        this.bodyAt(b, t, pose);
        if (segPointDist(ax, ay, bx, by, pose.x, pose.y).d <= b.rad + b.half + cr) {
          return true;
        }
      }
    }
    return false;
  }

  private hits(): void {
    const p = this.player;
    if (p.recovery > 0) {
      return;
    }
    const t = this.t;
    const cr = this.coreR;
    const pass = p.lungeT >= 0 && p.lungeT < C3.lungePass;
    if (!pass) {
      for (const s of this.shots) {
        if (s.alive && len(s.x - p.x, s.y - p.y) < cr + s.r) {
          s.alive = false;
          const cue = this.shotCue.age(s.id, t);
          if (cue < (this.shotNeed.get(s.id) ?? this.hiddenNeed)) {
            this.metrics.suppressed++;
            continue;
          }
          const owner = this.ownerOf(s);
          this.hurt(owner ? D3_KINDS[owner.sp].shot : "needle", cue);
          return;
        }
      }
    }
    const pose: D3Pose = { x: 0, y: 0, h: 0 };
    for (const b of this.bodies) {
      if (!this.hostile(b)) {
        continue;
      }
      pose.x = b.x;
      pose.y = b.y;
      pose.h = b.h;
      if (this.capsuleDist(b, pose, p.x, p.y) < cr + b.rad) {
        const cue = this.bodyCue.age(b.id, t);
        const need = b.atk && (b.atk.hidden || !b.atk.seen) ? this.hiddenNeed : this.budget;
        if (cue < need) {
          if (t - b.suppressAt > C3.recovery) {
            this.metrics.suppressed++;
          }
          b.suppressAt = t;
          continue;
        }
        this.hurt(D3_KINDS[b.sp].src, cue);
        return;
      }
    }
  }

  private hurt(src: string, cue: number): void {
    const p = this.player;
    p.capsid--;
    p.recovery = C3.recovery;
    this.metrics.hits.push({ t: r2(this.t), src, size: r2(p.d), cue: r2(cue) });
    this.emit({ type: "hit", src, x: p.x, y: p.y, capsid: p.capsid });
    if (p.capsid > 0) {
      return;
    }
    if (this.kit.dormancy && !p.dormantUsed) {
      p.dormantUsed = true;
      p.capsid = 1;
      p.recovery = C3.dormantRecovery;
      this.emit({ type: "dormant", x: p.x, y: p.y });
      return;
    }
    this.killedBy = src;
    this.killCue = r2(cue);
    this.finish("lost");
  }

  private finish(r: D3Result): void {
    if (this.result !== "none") {
      return;
    }
    this.result = r;
    this.endT = this.t;
    if (r === "admit") {
      this.metrics.admitAt = this.t;
    }
    this.emit({ type: "end", result: r });
  }

  private stepAdmit(): void {
    if (!this.full) {
      return;
    }
    const t = this.t;
    if (this.withdrawAt < 0) {
      const busy = this.bodies.some((b) => b.atk !== null && b.atk.endAt > t && b.state !== "gone");
      if (
        (!busy && t >= this.metrics.fullAt + D3.withdrawAfter) ||
        t >= this.metrics.fullAt + D3.resolveMax
      ) {
        this.withdraw();
      }
      return;
    }
    const clear = this.liveNeedles() === 0 && this.queued.length === 0;
    if ((t >= this.withdrawAt + D3.withdrawTime && clear) || t >= this.withdrawAt + D3.admitMax) {
      this.emit({ type: "admit" });
      this.finish("admit");
    }
  }

  chamberFor(x: number, y: number): Vec {
    let cx = x;
    let cy = y - D3.chamberY;
    const hw = D3.chamberW / 2 + D3.chamberIn;
    const hh = D3.chamberH / 2 + D3.chamberIn;
    for (let i = 0; i < 24; i++) {
      let worst = 0;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        const rr = D3.chamberRc * 0.3;
        const px = cx + sx * (hw - rr);
        const py = cy + sy * (hh - rr);
        worst = Math.max(worst, len(px, py) + rr - this.R);
      }
      if (worst <= 0) {
        break;
      }
      const cl = len(cx, cy) || 1;
      const step = Math.min(cl, worst + 2);
      cx -= (cx / cl) * step;
      cy -= (cy / cl) * step;
    }
    return { x: cx, y: cy };
  }

  private withdraw(): void {
    const t = this.t;
    const p = this.player;
    this.withdrawAt = t;
    this.chamberAt = t;
    const c = this.chamberFor(p.x, p.y);
    this.chamberX = c.x;
    this.chamberY = c.y;
    this.queued = [];
    for (const b of this.bodies) {
      if (b.state === "gone") {
        continue;
      }
      this.bodyAt(b, t, this.tmp);
      const from: D3Pose = { ...this.tmp };
      let out = Math.atan2(from.y - c.y, from.x - c.x);
      const toRim = this.R - len(from.x, from.y);
      const dist = Math.max(30, Math.min(160, toRim + b.rad));
      const s = stroke(t, D3.withdrawTime, from, dist, 0, 0, 5, 1, out);
      if (!this.inside(s, -b.rad * 2)) {
        out = Math.atan2(from.y, from.x);
      }
      b.atk = null;
      b.state = "withdraw";
      b.goneAt = t + D3.withdrawTime;
      b.plan = [stroke(t, D3.withdrawTime, from, dist, 0, wrapPi(out - from.h), 5, 1, out)];
    }
    for (const s of this.seeds) {
      if (s.state === "fly") {
        s.state = "dissolve";
        s.doneAt = t;
      }
    }
    this.emit({ type: "withdraw" });
  }

  private direct(): void {
    this.recycle();
    if (this.withdrawAt >= 0 || this.full) {
      return;
    }
    this.watchDanger();
    this.populate();
    this.contest();
    this.ambient();
  }

  private watchDanger(): void {
    const p = this.player;
    const t = this.t;
    const sp = len(p.vx, p.vy);
    const h = Math.atan2(p.vy, p.vx);
    const look = D3.dangerLook;
    const ahead =
      sp > D3.chaseMinSpeed &&
      this.crossed(p.x, p.y, p.x + p.vx * look, p.y + p.vy * look, t, look);
    if (this.dangerAt >= 0 && t - this.dangerAt > D3.dodgeWindow) {
      this.dangerAt = -1;
    }
    if (ahead) {
      if (this.dangerAt < 0) {
        this.dangerAt = t;
        this.dangerH = h;
      }
      return;
    }
    if (
      this.dangerAt >= 0 &&
      (sp <= D3.chaseMinSpeed || Math.abs(wrapPi(h - this.dangerH)) >= D3.dodgeAngle)
    ) {
      this.dodgeAt = t;
      this.dangerAt = -1;
    }
  }

  private recycle(): void {
    for (const b of this.bodies) {
      if (b.state === "gone" || b.atk || b.state === "withdraw") {
        continue;
      }
      const far =
        this.hostile(b) && b.sp !== "teacher" && !this.inRegion(b.x, b.y, D3.hostileRecycle);
      if ((far || !this.inRegion(b.x, b.y, D3.recycle)) && !this.railed(b.id)) {
        b.state = "gone";
        b.goneAt = this.t;
      }
    }
    this.bodies = this.bodies.filter((b) => b.state !== "gone" || this.t - b.goneAt < 0.5);
  }

  local(): Array<D3Body> {
    return this.bodies.filter(
      (b) => b.state !== "gone" && b.state !== "withdraw" && this.inRegion(b.x, b.y),
    );
  }

  visible(): Array<D3Body> {
    return this.bodies.filter((b) => this.active(b) && this.onScreen(b.x, b.y));
  }

  edibleOptions(onScreen = false): number {
    let n = 0;
    const where = (x: number, y: number): boolean =>
      onScreen ? this.onScreen(x, y) : this.inRegion(x, y);
    for (const b of this.bodies) {
      if (this.active(b) && b.edible && where(b.x, b.y)) {
        n++;
      }
    }
    for (const s of this.seeds) {
      if (s.state === "fly" && where(s.x, s.y)) {
        n++;
      }
    }
    return n;
  }

  private wantHostile(): Array<D3Species> {
    const d = this.player.d;
    const g = this.growth;
    const want: Array<D3Species> = [];
    if (d < 16) {
      want.push("bacillus");
    }
    if (this.meals >= D3.openMeals) {
      want.push("vibrio");
    }
    if (g >= D3.paraAt) {
      want.push("para");
    }
    if (g >= D3.twoBearings) {
      want.push("vibrio");
    }
    return want.slice(-D3.attackersMax);
  }

  private populate(): void {
    if (this.t < this.nextBud) {
      return;
    }
    const p = this.player;
    const local = this.local();
    let opts = this.edibleOptions();
    const visOpts = this.edibleOptions(true);
    for (const b of local) {
      if (b.state === "bud" && p.d > b.d) {
        opts++;
      }
    }
    const have = new Map<D3Species, number>();
    for (const b of this.bodies) {
      if (
        b.state !== "gone" &&
        b.state !== "withdraw" &&
        b.d >= p.d &&
        b.sp !== "teacher" &&
        this.inRegion(b.x, b.y, D3.demandRegion)
      ) {
        have.set(b.sp, (have.get(b.sp) ?? 0) + 1);
      }
    }
    const vis = this.visible().length;
    const short = vis < D3.visMin;
    let sp: D3Species | null = null;
    let meal = false;
    if (this.wantTeacher()) {
      sp = "teacher";
    } else if (opts < D3.localEdible || visOpts < D3.visEdible) {
      sp = this.foodSpecies();
      meal = true;
    } else {
      for (const w of this.wantHostile()) {
        const n = have.get(w) ?? 0;
        if (n > 0) {
          have.set(w, n - 1);
          continue;
        }
        sp = w;
        break;
      }
      if (!sp && (short || (local.length < D3.localWant && vis < D3.visMax))) {
        sp = this.foodSpecies();
        meal = true;
      }
    }
    if (!sp) {
      return;
    }
    if (local.length >= D3.localMax) {
      if (opts >= D3.localEdible && visOpts >= D3.visEdible && !short) {
        return;
      }
      const drop = local
        .filter(
          (b) => b.state !== "bud" && !b.atk && !this.onScreen(b.x, b.y, 30) && !this.hostile(b),
        )
        .sort((a, b) => len(b.x - p.x, b.y - p.y) - len(a.x - p.x, a.y - p.y))[0];
      if (!drop) {
        return;
      }
      drop.state = "gone";
      drop.goneAt = this.t;
    }
    if (this.bud(sp, short, meal)) {
      this.nextBud = this.t + (short ? D3.budGapShort : D3.budGap);
    } else {
      this.nextBud = this.t + 0.2;
    }
  }

  private wantTeacher(): boolean {
    if (this.teacherSeen || this.growth < D3.teacherAt || this.player.d >= D3.teacherUntil) {
      return false;
    }
    return !this.bodies.some((b) => b.sp === "teacher" && b.state !== "gone" && !b.edible);
  }

  teacherPending(): D3Body | null {
    if (this.teacherSeen) {
      return null;
    }
    for (const b of this.bodies) {
      if (b.sp === "teacher" && this.hostile(b) && this.inRegion(b.x, b.y, 1)) {
        return b;
      }
    }
    return null;
  }

  private teach(): void {
    const b = this.teacherPending();
    if (!b || b.atk || b.state !== "swim" || this.t < b.readyAt || this.t < b.liveAt) {
      return;
    }
    if (!this.onScreen(b.x, b.y, -(b.rad + 4))) {
      return;
    }
    this.commitRing(b, "teach", "");
  }

  private foodSpecies(): D3Species {
    const d = this.player.d;
    const r = this.rng.next();
    if (d >= 17 && r < D3.bigFood[0]) {
      return "bacillus";
    }
    if (d >= 21 && r < D3.bigFood[1]) {
      return "vibrio";
    }
    return "coccus";
  }

  private bud(sp: D3Species, short = false, meal = false): boolean {
    const p = this.player;
    const food = sp === "vibrio" && (meal || this.edibleOptions() < D3.localEdible);
    const d = food ? Math.max(19, Math.floor(p.d - 2)) : this.sizeFor(sp);
    const kd = D3_KINDS[sp];
    const pad = kd.half * d + kd.rad * d + 6;
    const cands: Array<{ x: number; y: number; h: number; rim: boolean; w: number }> = [];
    const hx = this.viewW;
    const hy = this.viewH;
    for (let i = 0; i < 40; i++) {
      const side = this.rng.int(0, 3);
      const off = this.rng.range(D3.offLo, short ? (D3.offLo + D3.offHi) / 2 : D3.offHi);
      let x = this.camX;
      let y = this.camY;
      if (side === 0) {
        x += hx + off;
        y += this.rng.range(-hy - off, hy + off);
      } else if (side === 1) {
        x -= hx + off;
        y += this.rng.range(-hy - off, hy + off);
      } else if (side === 2) {
        y += hy + off;
        x += this.rng.range(-hx - off, hx + off);
      } else {
        y -= hy + off;
        x += this.rng.range(-hx - off, hx + off);
      }
      let rim = false;
      const sd = dishSd(x, y, this.R, this.R, this.R);
      if (sd > -pad) {
        const r = len(x, y) || 1;
        x = (x / r) * (this.R - pad);
        y = (y / r) * (this.R - pad);
        rim = true;
      }
      if (len(x - p.x, y - p.y) < D3.budAway) {
        continue;
      }
      if (!rim && this.onScreen(x, y, pad + 4)) {
        continue;
      }
      const h = Math.atan2(p.y - y, p.x - x);
      cands.push({ x, y, h, rim, w: 1 });
    }
    const pv = len(p.vx, p.vy);
    const guard = d >= p.d && sp !== "coccus" && pv > D3.chaseMinSpeed;
    const guards =
      d < p.d && D3.guardFood > 1
        ? this.bodies.filter(
            (b) => this.hostile(b) && b.sp !== "coccus" && this.inRegion(b.x, b.y, 1),
          )
        : [];
    for (const c of cands) {
      for (const b of this.bodies) {
        if (b.state !== "gone" && len(b.x - c.x, b.y - c.y) < 50) {
          c.w *= 0.15;
        }
      }
      const ahead = (c.x - p.x) * p.vx + (c.y - p.y) * p.vy;
      for (const g of guards) {
        const dg = len(g.x - c.x, g.y - c.y);
        if (dg >= 50 && dg <= this.castR) {
          c.w *= D3.guardFood;
          break;
        }
      }
      if (guard) {
        const cos = ahead / ((len(c.x - p.x, c.y - p.y) || 1) * pv);
        c.w *= 1 + D3.guardAhead * Math.max(0, cos) ** 2;
      } else if (ahead > 0) {
        c.w *= short ? 4 : 1.6;
      }
      if (c.rim && this.onScreen(c.x, c.y)) {
        c.w *= 0.7;
      }
    }
    const pick = this.rng.weighted(cands, (c) => c.w);
    if (!pick) {
      return false;
    }
    const b = this.addBody(sp, d, pick.x, pick.y, pick.h, true, pick.rim);
    b.nx = Math.cos(pick.h);
    b.ny = Math.sin(pick.h);
    return true;
  }

  private activeAttacks(): number {
    let n = 0;
    for (const b of this.bodies) {
      if (b.atk && b.state !== "gone") {
        n++;
      }
    }
    return n;
  }

  private activeCap(): number {
    return this.meals < D3.openMeals ? D3.activeCap[0] : D3.activeCap[1];
  }

  private needleCap(): number {
    return this.growth < 0.5 ? D3.needleCap[0] : D3.needleCap[1];
  }

  private attackers(): Array<D3Body> {
    const p = this.player;
    return this.bodies.filter(
      (b) =>
        this.hostile(b) &&
        b.state === "swim" &&
        !b.atk &&
        b.sp !== "coccus" &&
        this.t >= b.liveAt &&
        this.onScreen(b.x, b.y, -(b.rad + b.half) * D3.castInset) &&
        len(b.x - p.x, b.y - p.y) <= this.castR,
    );
  }

  private contest(): void {
    if (this.meals < D3.openMeals) {
      return;
    }
    const p = this.player;
    const sp = len(p.vx, p.vy);
    const v = clamp(sp, D3.vetoSpeed * C3.P, C3.P);
    const legs = this.mealRoute(v);
    this.route = legs.map((l) => ({ x: l.tg.x, y: l.tg.y }));
    try {
      this.release(legs, v);
      this.teach();
      if (this.activeAttacks() >= this.activeCap()) {
        return;
      }
      this.arm(legs);
      if (this.activeAttacks() < this.activeCap()) {
        this.contestRoute(legs, v);
      }
    } finally {
      this.route = null;
    }
  }

  private armedCount(): number {
    let n = 0;
    for (const b of this.bodies) {
      if (b.atk && b.atk.armed && b.state !== "gone") {
        n++;
      }
    }
    return n;
  }

  private arm(legs: Array<{ tg: Target; x: number; y: number; t0: number }>): void {
    if (D3.armMax <= 0 || this.armedCount() >= D3.armMax || legs.length === 0) {
      return;
    }
    const p = this.player;
    const t = this.t;
    for (const b of this.attackers()) {
      if (t < b.readyAt || (b.sp !== "bacillus" && b.sp !== "para")) {
        continue;
      }
      for (const leg of legs) {
        const m = leg.tg;
        const dm = len(m.x - b.x, m.y - b.y);
        if (dm > D3.armR || dm < b.rad + b.half + 12) {
          continue;
        }
        if (len(m.x - p.x, m.y - p.y) < D3.armNear && leg.t0 === 0) {
          continue;
        }
        const tell = b.sp === "bacillus" ? D3.curlTell : D3.bowTell;
        const face = Math.atan2(m.y - b.y, m.x - b.x);
        const cross = (m.x - b.x) * (p.y - b.y) - (m.y - b.y) * (p.x - b.x);
        const a = this.newAttack(
          b,
          b.sp === "bacillus" ? "curl" : "bow",
          "approach",
          m.key,
          t + tell,
          t + tell + D3.armHold,
          m.x,
          m.y,
          face,
        );
        a.armed = true;
        a.sign = cross >= 0 ? 1 : -1;
        b.plan = b.plan.filter((s) => s.t0 < t);
        b.plan.push(
          stroke(
            t,
            Math.min(0.4, tell),
            { x: b.x, y: b.y, h: b.h },
            0,
            0,
            wrapPi(face - b.h),
            1,
            1,
          ),
        );
        b.atk = a;
        this.noteAttack(b, a);
        this.metrics.armed.armed++;
        return;
      }
    }
  }

  private release(legs: Array<{ tg: Target; x: number; y: number; t0: number }>, v: number): void {
    const t = this.t;
    for (const b of this.bodies) {
      const a = b.atk;
      if (!a || !a.armed || b.state === "gone" || b.edible) {
        continue;
      }
      if (t >= a.endAt - 1e-6) {
        a.armed = false;
        b.atk = null;
        b.state = "swim";
        b.readyAt = t + D3.contestCool;
        b.nextAtk = t + D3.cooldown[1];
        this.replan(b);
        this.metrics.armed.disarmed++;
        continue;
      }
      if (t < a.fireAt) {
        continue;
      }
      const curl = a.kind === "curl";
      const va = (curl ? D3.curlSpeed : D3.bowSpeed) * C3.P;
      const turn = D3.armTurn;
      for (const leg of legs) {
        const m = leg.tg;
        if (len(m.x - b.x, m.y - b.y) > D3.armR + 40) {
          continue;
        }
        const dx = m.x - leg.x;
        const dy = m.y - leg.y;
        const dl = len(dx, dy) || 1;
        const ux = dx / dl;
        const uy = dy / dl;
        const reach = Math.max(0, dl - this.bodyR - m.r);
        const qs: Array<[number, number, number]> = [];
        for (const f of [0.35, 0.55, 0.75, 0.95]) {
          qs.push([leg.x + ux * reach * f, leg.y + uy * reach * f, leg.t0 + (reach * f) / v]);
        }
        const xd = this.bodyR + 36;
        qs.push([m.x + ux * xd, m.y + uy * xd, leg.t0 + reach / v + 0.35]);
        for (const [qx, qy, tq] of qs) {
          if (tq < turn + 0.2) {
            continue;
          }
          const arc = this.arcThrough(
            b,
            qx,
            qy,
            curl ? D3.curlR : D3.bowR,
            va,
            turn,
            curl ? D3.curlOver : D3.bowOver,
            curl ? D3.curlMax : D3.bowMax,
            Math.atan2(uy, ux),
            tq,
            D3.armTol,
            a.sign,
          );
          if (!arc) {
            continue;
          }
          const plan = this.bodyAttackPlan(
            b,
            arc,
            turn,
            va,
            curl ? D3.curlRest : D3.bowRest,
            curl ? 4 : 1,
          );
          const cand = { body: b.id, plan, shots: [] };
          if (!this.vetoOk(cand, turn) || !this.cuts(cand, turn, "approach")) {
            continue;
          }
          b.plan = b.plan.filter((s) => s.t0 < t);
          b.plan.push(...plan);
          const atkS = plan[1];
          a.armed = false;
          a.fireAt = t + turn;
          a.endAt = atkS.t0 + atkS.T + plan[2].T;
          a.aimX = qx;
          a.aimY = qy;
          a.heading = arc.h0;
          a.sign = Math.sign(arc.k);
          a.meal = m.key;
          this.contested.add(m.key);
          this.metrics.armed.released++;
          this.metrics.contests.targets++;
          this.metrics.contests.approach++;
          break;
        }
        if (!a.armed) {
          break;
        }
      }
    }
  }

  private contestRoute(
    legs: Array<{ tg: Target; x: number; y: number; t0: number }>,
    v: number,
  ): void {
    for (const leg of legs) {
      const tg = leg.tg;
      if (this.contested.has(tg.key)) {
        continue;
      }
      const dx = tg.x - leg.x;
      const dy = tg.y - leg.y;
      const dl = len(dx, dy) || 1;
      const ux = dx / dl;
      const uy = dy / dl;
      const reach = this.bodyR + tg.r;
      const qd = Math.max(dl * 0.55, dl - reach - 10);
      const tQ = leg.t0 + qd / v;
      const tX = leg.t0 + Math.max(0, dl - reach) / v + 0.35;
      if (tX < D3.leadMin) {
        continue;
      }
      const used: Array<D3Body> = [];
      let a1: D3Body | null = null;
      if (tQ >= D3.leadMin) {
        const qx = leg.x + ux * qd;
        const qy = leg.y + uy * qd;
        a1 = this.contestAt(qx, qy, tQ, Math.atan2(uy, ux), "approach", tg.key, used);
      }
      let a2: D3Body | null = null;
      if (this.growth >= D3.twoBearings && this.activeAttacks() < this.activeCap()) {
        const xd = this.bodyR + 36;
        a2 = this.contestAt(
          tg.x + ux * xd,
          tg.y + uy * xd,
          tX,
          Math.atan2(uy, ux),
          "exit",
          tg.key,
          used,
        );
      }
      if (a1 || a2) {
        this.contested.add(tg.key);
        this.metrics.contests.targets++;
        if (a1) {
          this.metrics.contests.approach++;
        }
        if (a2) {
          this.metrics.contests.exit++;
        }
        return;
      }
    }
  }

  private visibleMeals(): Array<Target> {
    const out: Array<Target> = [];
    for (const b of this.bodies) {
      if (b.edible && this.active(b) && this.onScreen(b.x, b.y)) {
        out.push({ key: "b" + b.id, x: b.x, y: b.y, r: b.rad, dist: 0, eta: 0 });
      }
    }
    for (const s of this.seeds) {
      if (s.state === "fly" && this.onScreen(s.x, s.y)) {
        out.push({ key: "s" + s.id, x: s.x, y: s.y, r: s.r, dist: 0, eta: 0 });
      }
    }
    return out;
  }

  chased(): Target | null {
    const p = this.player;
    const sp = len(p.vx, p.vy);
    let best: Target | null = null;
    let bg = Number.POSITIVE_INFINITY;
    for (const m of this.visibleMeals()) {
      const dx = m.x - p.x;
      const dy = m.y - p.y;
      const dl = len(dx, dy) || 1;
      const gap = dl - this.bodyR - m.r;
      if (sp > D3.chaseMinSpeed && (dx * p.vx + dy * p.vy) / (dl * sp) < Math.cos(D3.chaseCone)) {
        continue;
      }
      if (gap < bg) {
        bg = gap;
        best = { ...m, dist: Math.max(0, gap) };
      }
    }
    return best;
  }

  private mealRoute(v: number): Array<{ tg: Target; x: number; y: number; t0: number }> {
    const p = this.player;
    const a = this.chased();
    if (!a) {
      return [];
    }
    const legs = [{ tg: a, x: p.x, y: p.y, t0: 0 }];
    const t1 = a.dist / v;
    let best: Target | null = null;
    let bd = Number.POSITIVE_INFINITY;
    for (const m of this.visibleMeals()) {
      if (m.key === a.key) {
        continue;
      }
      const d = len(m.x - a.x, m.y - a.y);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    if (best) {
      legs.push({ tg: best, x: a.x, y: a.y, t0: t1 });
    }
    return legs;
  }

  private contestAt(
    qx: number,
    qy: number,
    tWant: number,
    across: number,
    role: D3Role,
    meal: string,
    used: Array<D3Body>,
  ): D3Body | null {
    const list = this.attackers()
      .filter((b) => this.t >= b.readyAt && !used.includes(b))
      .filter((b) => {
        if (used.length === 0) {
          return true;
        }
        const a0 = Math.atan2(used[0].y - qy, used[0].x - qx);
        const a1 = Math.atan2(b.y - qy, b.x - qx);
        return Math.abs(wrapPi(a0 - a1)) >= D3.sourceApart;
      })
      .sort((a, b) => len(a.x - qx, a.y - qy) - len(b.x - qx, b.y - qy));
    for (const b of list.slice(0, 3)) {
      let ok = false;
      if (b.sp === "bacillus") {
        ok = this.commitCurl(b, qx, qy, tWant, across, role, meal);
      } else if (b.sp === "vibrio") {
        ok = this.commitFan(b, qx, qy, tWant, role, meal);
      } else if (b.sp === "para") {
        ok = this.commitBow(b, qx, qy, tWant, across, role, meal);
      } else if (b.sp === "teacher") {
        ok = this.commitRing(b, role, meal);
      }
      if (ok) {
        used.push(b);
        return b;
      }
    }
    return null;
  }

  private ambient(): void {
    const t = this.t;
    const p = this.player;
    const idle = t - this.lastThreat > D3.idleForce;
    if (!idle && this.meals >= D3.openMeals && this.chased()) {
      return;
    }
    for (const b of this.attackers()) {
      if (this.activeAttacks() >= this.activeCap()) {
        return;
      }
      if (t < b.nextAtk && !(idle && t >= b.readyAt)) {
        continue;
      }
      const lead = 0.45;
      const ax = p.x + p.vx * lead;
      const ay = p.y + p.vy * lead;
      let ok = false;
      if (this.meals < D3.openMeals) {
        if (b.sp === "bacillus") {
          ok = this.demoCurl(b);
        }
      } else if (b.sp === "bacillus") {
        ok = this.commitCurl(b, ax, ay, null, Math.atan2(p.vy, p.vx), "ambient", "");
      } else if (b.sp === "vibrio") {
        ok = this.commitFan(b, ax, ay, null, "ambient", "");
      } else if (b.sp === "para") {
        const h = len(p.vx, p.vy) > 40 ? Math.atan2(p.vy, p.vx) : Math.atan2(-p.y, -p.x);
        const cx = p.x + Math.cos(h) * 70;
        const cy = p.y + Math.sin(h) * 70;
        ok = this.commitBow(b, cx, cy, null, h, "ambient", "");
      } else if (b.sp === "teacher") {
        ok = this.commitRing(b, "ambient", "");
      }
      if (!ok) {
        b.nextAtk = t + 0.5;
      } else if (idle) {
        this.lastThreat = t;
      }
    }
  }

  private demoCurl(b: D3Body): boolean {
    const p = this.player;
    let best: D3Body | null = null;
    let bd = Number.POSITIVE_INFINITY;
    for (const o of this.bodies) {
      if (o.sp !== "coccus" || !this.active(o) || !this.onScreen(o.x, o.y)) {
        continue;
      }
      if (len(o.x - p.x, o.y - p.y) < 90) {
        continue;
      }
      const d = len(o.x - b.x, o.y - b.y);
      if (d < bd && d > 30) {
        bd = d;
        best = o;
      }
    }
    if (!best) {
      return false;
    }
    return this.commitCurl(b, best.x, best.y, null, b.h + Math.PI / 2, "demo", "");
  }

  private arcThrough(
    b: D3Body,
    qx: number,
    qy: number,
    Rs: ReadonlyArray<number>,
    v: number,
    tell: number,
    over: number,
    maxL: number,
    across: number,
    tWant: number | null,
    tol = 0.5,
    sign = 0,
  ): ArcPick | null {
    const p = this.player;
    const bx = b.x;
    const by = b.y;
    const mx = (bx + qx) / 2;
    const my = (by + qy) / 2;
    const cdx = qx - bx;
    const cdy = qy - by;
    const c = len(cdx, cdy) / 2;
    if (c < 15) {
      return null;
    }
    const nx = -cdy / (2 * c);
    const ny = cdx / (2 * c);
    let best: ArcPick | null = null;
    const pad = this.pad(b);
    const w: D3Pose = { x: 0, y: 0, h: 0 };
    for (const R of Rs) {
      if (c > R) {
        continue;
      }
      const hgt = Math.sqrt(R * R - c * c);
      for (const side of [1, -1]) {
        const ccx = mx + nx * hgt * side;
        const ccy = my + ny * hgt * side;
        for (const sg of [1, -1]) {
          const k = sg / R;
          const h0 = Math.atan2(k * (bx - ccx), -k * (by - ccy));
          const phB = Math.atan2(by - ccy, bx - ccx);
          const phQ = Math.atan2(qy - ccy, qx - ccx);
          let dph = sg * (phQ - phB);
          dph = ((dph % TAU) + TAU) % TAU;
          const sQ = R * dph;
          if (sQ < 45 || sQ > maxL - 20) {
            continue;
          }
          const L = Math.min(maxL, sQ + over, R * 1.35 * Math.PI);
          if (L < sQ + 15) {
            continue;
          }
          const hQ = h0 + k * sQ;
          if (Math.abs(Math.sin(hQ - across)) < Math.sin(D3.crossAngle)) {
            continue;
          }
          const s: D3Stroke = {
            t0: 0,
            T: L / v,
            x0: bx,
            y0: by,
            h0,
            k,
            dist: L,
            spin: 0,
            ease: 0,
            n: 1,
          };
          if (!this.inside(s, pad)) {
            continue;
          }
          let blank = false;
          for (let tau = 0; tau <= Math.min(0.5, s.T); tau += 0.05) {
            strokeAt(s, tau, w);
            const fx = p.x + p.vx * Math.min(0.3, tell + tau);
            const fy = p.y + p.vy * Math.min(0.3, tell + tau);
            if (len(w.x - fx, w.y - fy) < this.coreR + b.rad + b.half + D3.pointBlank * 0.6) {
              blank = true;
              break;
            }
          }
          if (blank) {
            continue;
          }
          const arrive = tell + sQ / v;
          let score = tWant === null ? Math.abs(sQ - 110) / 60 : Math.abs(arrive - tWant);
          if (tWant !== null && score > tol) {
            continue;
          }
          if (sign !== 0 && sg !== sign) {
            score += tol;
          }
          if (!best || score < best.score) {
            best = { h0, k, dist: L, sQ, score };
          }
        }
      }
    }
    return best;
  }

  private bodyAttackPlan(
    b: D3Body,
    arc: ArcPick,
    tell: number,
    v: number,
    rest: number,
    ease: number,
  ): Array<D3Stroke> {
    const t = this.t;
    const from: D3Pose = { x: b.x, y: b.y, h: b.h };
    const out: Array<D3Stroke> = [];
    out.push(stroke(t, tell, from, 0, 0, wrapPi(arc.h0 - from.h), 1, 1));
    const p1: D3Pose = { x: b.x, y: b.y, h: arc.h0 };
    const T = arc.dist / v;
    const n = Math.max(1, Math.round(arc.dist / 70));
    const atk = stroke(t + tell, T, p1, arc.dist, arc.k, 0, ease, n, arc.h0);
    out.push(atk);
    const p2: D3Pose = { x: 0, y: 0, h: 0 };
    strokeAt(atk, t + tell + T, p2);
    out.push(stroke(t + tell + T, rest, p2, 10, arc.k * 0.3, 0, 3, 1));
    return out;
  }

  private newAttack(
    b: D3Body,
    kind: D3AttackKind,
    role: D3Role,
    meal: string,
    fireAt: number,
    endAt: number,
    aimX: number,
    aimY: number,
    heading: number,
  ): D3Attack {
    return {
      id: this.nextId++,
      kind,
      role,
      body: b.id,
      tellAt: this.t,
      fireAt,
      endAt,
      aimX,
      aimY,
      heading,
      sign: 0,
      side: 0,
      gap: 0,
      shots: [],
      seeds: [],
      fired: false,
      meal,
      seen: true,
      hidden: false,
      armed: false,
    };
  }

  private commitBodyAttack(
    b: D3Body,
    kind: "curl" | "bow",
    plan: Array<D3Stroke>,
    arc: ArcPick,
    tell: number,
    role: D3Role,
    meal: string,
    qx: number,
    qy: number,
  ): boolean {
    if (!this.vetoOk({ body: b.id, plan, shots: [] }, tell)) {
      this.metrics.veto.dropped++;
      return false;
    }
    if (!this.cuts({ body: b.id, plan, shots: [] }, tell, role)) {
      return false;
    }
    const t = this.t;
    b.plan = b.plan.filter((s) => s.t0 < t);
    b.plan.push(...plan);
    const atkS = plan[1];
    const a = this.newAttack(
      b,
      kind,
      role,
      meal,
      t + tell,
      atkS.t0 + atkS.T + plan[2].T,
      qx,
      qy,
      arc.h0,
    );
    a.sign = Math.sign(arc.k);
    b.atk = a;
    this.noteAttack(b, a);
    return true;
  }

  private noteAttack(b: D3Body, a: D3Attack): void {
    b.state = "tell";
    b.attacks++;
    const key = a.kind + ":" + a.role;
    this.metrics.attacks[key] = (this.metrics.attacks[key] ?? 0) + 1;
    this.emit({ type: "tell", kind: a.kind, id: b.id, x: b.x, y: b.y });
  }

  private commitCurl(
    b: D3Body,
    qx: number,
    qy: number,
    tWant: number | null,
    across: number,
    role: D3Role,
    meal: string,
  ): boolean {
    const v = D3.curlSpeed * C3.P;
    const arc = this.arcThrough(
      b,
      qx,
      qy,
      D3.curlR,
      v,
      D3.curlTell,
      D3.curlOver,
      D3.curlMax,
      across,
      tWant,
    );
    if (!arc) {
      return false;
    }
    const plan = this.bodyAttackPlan(b, arc, D3.curlTell, v, D3.curlRest, 4);
    return this.commitBodyAttack(b, "curl", plan, arc, D3.curlTell, role, meal, qx, qy);
  }

  private commitBow(
    b: D3Body,
    qx: number,
    qy: number,
    tWant: number | null,
    across: number,
    role: D3Role,
    meal: string,
  ): boolean {
    const v = D3.bowSpeed * C3.P;
    const arc = this.arcThrough(
      b,
      qx,
      qy,
      D3.bowR,
      v,
      D3.bowTell,
      D3.bowOver,
      D3.bowMax,
      across,
      tWant,
    );
    if (!arc) {
      return false;
    }
    const plan = this.bodyAttackPlan(b, arc, D3.bowTell, v, D3.bowRest, 1);
    return this.commitBodyAttack(b, "bow", plan, arc, D3.bowTell, role, meal, qx, qy);
  }

  private needleRoom(n: number, at: number): boolean {
    let live = n;
    for (const s of this.shots) {
      if (s.alive && s.t0 + s.life > at) {
        live++;
      }
    }
    live += this.queued.length;
    for (const b of this.bodies) {
      if (b.atk && !b.atk.fired) {
        live += b.atk.shots.length;
      }
    }
    return live <= this.needleCap();
  }

  private tagShots(b: D3Body, a: D3Attack, shots: Array<C3Shot>): void {
    for (const s of shots) {
      s.id = this.nextId++;
      this.shotOwner.set(s.id, b.id);
      this.shotAtk.set(s.id, a.id);
    }
    a.shots = shots;
  }

  private commitFan(
    b: D3Body,
    qx: number,
    qy: number,
    tWant: number | null,
    role: D3Role,
    meal: string,
  ): boolean {
    const p = this.player;
    const t = this.t;
    const dPlayer = len(b.x - p.x, b.y - p.y);
    const dq = len(qx - b.x, qy - b.y);
    if (dPlayer < D3.fanMin || dq < 50 || dq > D3.fanMax) {
      return false;
    }
    const fireAt = t + D3.fanTell;
    const tp = this.teacherPending();
    if (tp && this.onScreen(tp.x, tp.y, 40) && !tp.atk) {
      return false;
    }
    if (!this.needleRoom(3, fireAt)) {
      this.metrics.veto.capped++;
      return false;
    }
    const v = D3.fanSpeed * C3.P;
    if (tWant !== null) {
      const arrive = D3.fanTell + dq / v;
      if (Math.abs(arrive - tWant) > 0.7) {
        return false;
      }
    }
    const base = Math.atan2(qy - b.y, qx - b.x);
    for (const rot of [0, 10 * DEG, -10 * DEG, 20 * DEG, -20 * DEG]) {
      const a = base + rot;
      const side =
        Math.abs(wrapPi(a - Math.PI / 2 - b.h)) < Math.abs(wrapPi(a + Math.PI / 2 - b.h)) ? 1 : -1;
      const hb = a - (side * Math.PI) / 2;
      const ox = b.x + Math.cos(a) * (b.rad + 2);
      const oy = b.y + Math.sin(a) * (b.rad + 2);
      const shots = [-D3.fanSpread, 0, D3.fanSpread].map((o) =>
        needle(ox, oy, a + o, v, fireAt, D3.fanLife),
      );
      const from: D3Pose = { x: b.x, y: b.y, h: b.h };
      const plan: Array<D3Stroke> = [stroke(t, D3.fanTell, from, 0, 0, wrapPi(hb - b.h), 1, 1)];
      const p1: D3Pose = { x: b.x, y: b.y, h: hb };
      plan.push(stroke(fireAt, 0.4, p1, 12, 0, 0, 3, 1, a + Math.PI));
      if (!this.vetoOk({ body: b.id, plan, shots }, D3.fanTell)) {
        continue;
      }
      if (!this.cuts({ body: b.id, plan, shots }, D3.fanTell, role)) {
        continue;
      }
      if (rot !== 0) {
        this.metrics.veto.rotated++;
      }
      b.plan = b.plan.filter((s) => s.t0 < t);
      b.plan.push(...plan);
      const atk = this.newAttack(b, "fan", role, meal, fireAt, fireAt + 0.4, qx, qy, a);
      atk.side = side;
      this.tagShots(b, atk, shots);
      b.atk = atk;
      this.noteAttack(b, atk);
      return true;
    }
    this.metrics.veto.dropped++;
    return false;
  }

  private commitRing(b: D3Body, role: D3Role, meal: string): boolean {
    const p = this.player;
    const t = this.t;
    const dp = len(b.x - p.x, b.y - p.y);
    if (dp < D3.ringMin) {
      return false;
    }
    const fireAt = t + D3.ringTell;
    if (!this.needleRoom(6, fireAt)) {
      this.metrics.veto.capped++;
      return false;
    }
    const aP = Math.atan2(p.y - b.y, p.x - b.x);
    const room = (a: number): number => {
      const x = b.x + Math.cos(a) * 120;
      const y = b.y + Math.sin(a) * 120;
      return -dishSd(x, y, this.R, this.R, this.R);
    };
    const step = TAU / D3.ringSlots;
    let sides = room(aP + 2.36) > room(aP - 2.36) ? [1, -1] : [-1, 1];
    const next = this.route?.at(-1);
    if (next) {
      const am = Math.atan2(next.y - b.y, next.x - b.x);
      const off = (sg: number): number => Math.abs(wrapPi(aP + sg * 3 * step - am));
      sides = off(1) <= off(-1) ? [1, -1] : [-1, 1];
    }
    const v = D3.ringSpeed * C3.P;
    for (const sg of sides) {
      for (const rot of [0, 8 * DEG, -8 * DEG]) {
        const base = aP + rot;
        const shots: Array<C3Shot> = [];
        for (let i = 0; i < D3.ringSlots; i++) {
          const rel = wrapPi(step / 2 + i * step);
          if (Math.abs(rel - sg * 2.5 * step) < 0.01 || Math.abs(rel - sg * 3.5 * step) < 0.01) {
            continue;
          }
          const a = base + rel;
          shots.push(
            needle(
              b.x + Math.cos(a) * (b.rad + 2),
              b.y + Math.sin(a) * (b.rad + 2),
              a,
              v,
              fireAt,
              D3.ringLife,
            ),
          );
        }
        const gapA = base + sg * 3 * step;
        const plan = [stroke(t, D3.ringTell, { x: b.x, y: b.y, h: b.h }, 0, 0, 0, 1, 1)];
        plan.push(stroke(fireAt, 0.6, { x: b.x, y: b.y, h: b.h }, 6, 0, 0, 3, 1, aP + Math.PI));
        if (!this.vetoOk({ body: b.id, plan, shots }, D3.ringTell)) {
          continue;
        }
        if (rot !== 0) {
          this.metrics.veto.rotated++;
        }
        const mk = (a: number, fl: SeedFlight, route: number): C3Seed => {
          const ox = b.x + Math.cos(a) * (b.rad + D3.seedD / 2 + 1);
          const oy = b.y + Math.sin(a) * (b.rad + D3.seedD / 2 + 1);
          return {
            id: this.nextId++,
            set: b.id,
            route,
            idx: route,
            r: D3.seedD / 2,
            t0: fireAt,
            life: fl.life,
            ox,
            oy,
            a,
            segs: seedPath(ox, oy, Math.cos(a), Math.sin(a), fl, this.dish, D3.seedD / 2),
            state: "wait",
            doneAt: -1,
            fromX: b.x,
            fromY: b.y,
            x: ox,
            y: oy,
          };
        };
        b.plan = b.plan.filter((s) => s.t0 < t);
        b.plan.push(...plan);
        const atk = this.newAttack(b, "ring", role, meal, fireAt, fireAt + 0.6, p.x, p.y, base);
        atk.sign = sg;
        atk.gap = gapA;
        atk.seeds = [mk(base, FLIGHT_NEAR, 0), mk(gapA, FLIGHT_FAR, 1)];
        this.tagShots(b, atk, shots);
        b.atk = atk;
        this.noteAttack(b, atk);
        return true;
      }
    }
    this.metrics.veto.dropped++;
    return false;
  }

  routeOpts(): RouteOpts {
    return {
      hw: this.R,
      hh: this.R,
      rc: this.R,
      bodyR: this.bodyR,
      speed: D3.vetoSpeed * C3.P,
      accel: Math.LN10 / this.cfg.accelT,
      brake: Math.LN10 / this.cfg.brakeT,
      grip: this.cfg.gripT > 0 ? Math.LN10 / this.cfg.gripT : undefined,
      react: D3.vetoReact,
    };
  }

  field(
    t0: number,
    horizon: number,
    cand: Cand | null = null,
    dt: number = D3.vetoDt,
    armedPad = 0,
  ): C3Field {
    const hz: Array<FieldHazard> = [];
    const margin = this.coreR + D3.vetoMargin;
    const addShot = (s: C3Shot): void => {
      hz.push({ clear: s.r + margin, at: (t, out) => shotAt(s, t, out) });
    };
    for (const s of this.shots) {
      if (s.alive) {
        addShot(s);
      }
    }
    for (const s of this.queued) {
      addShot(s);
    }
    for (const b of this.bodies) {
      if (b.atk && !b.atk.fired) {
        for (const s of b.atk.shots) {
          addShot(s);
        }
      }
    }
    if (cand) {
      for (const s of cand.shots) {
        addShot(s);
      }
    }
    for (const b of this.bodies) {
      if (!this.hostile(b)) {
        continue;
      }
      const plan = cand && cand.body === b.id && cand.plan ? cand.plan : null;
      const pose: D3Pose = { x: 0, y: 0, h: 0 };
      const where = (t: number): D3Pose => {
        if (plan && t >= plan[0].t0) {
          planAt(plan, t, pose);
        } else {
          this.bodyAt(b, t, pose);
        }
        return pose;
      };
      const offs = b.half > 0 ? [-1, 0, 1] : [0];
      const pad = b.atk && b.atk.armed ? armedPad : 0;
      for (const o of offs) {
        hz.push({
          clear: b.rad + margin + pad,
          at: (t, out) => {
            const q = where(t);
            out.x = q.x + Math.cos(q.h) * b.half * o;
            out.y = q.y + Math.sin(q.h) * b.half * o;
            return true;
          },
        });
      }
    }
    const steps = Math.max(2, Math.round(horizon / dt) + 1);
    return new C3Field(
      t0,
      dt,
      steps,
      hz,
      (_t, out) => {
        out.x = 1e6;
        out.y = 1e6;
      },
      0,
    );
  }

  private cuts(cand: Cand, lead: number, role: D3Role): boolean {
    const route = this.route;
    if (!route || D3.cutCheck <= 0 || (role !== "approach" && role !== "exit")) {
      return true;
    }
    const p = this.player;
    const horizon = clamp(lead + 1.4, 1.6, 2.4);
    const f1 = this.field(this.t, horizon, cand);
    const f0 = this.field(this.t, horizon);
    const v = clamp(len(p.vx, p.vy), D3.vetoSpeed * C3.P, C3.P);
    const pts: Array<Vec> = [{ x: p.x, y: p.y }, ...route];
    let seg = 0;
    let x = p.x;
    let y = p.y;
    for (let k = 1; k < f1.steps; k++) {
      let step = v * f1.dt;
      while (step > 0 && seg < pts.length - 1) {
        const q = pts[seg + 1];
        const dl = len(q.x - x, q.y - y);
        if (dl <= step) {
          x = q.x;
          y = q.y;
          step -= dl;
          seg++;
        } else {
          x += ((q.x - x) / dl) * step;
          y += ((q.y - y) / dl) * step;
          step = 0;
        }
      }
      if (f1.gap(k, x, y) < 0 && f0.gap(k, x, y) >= 0) {
        return true;
      }
    }
    return false;
  }

  private vetoOk(cand: Cand, lead: number): boolean {
    this.metrics.veto.checked++;
    const p = this.player;
    const horizon = clamp(lead + 1.4, 1.6, 2.4);
    const f = this.field(this.t, horizon, cand);
    return routeExists(f, { x: p.x, y: p.y, vx: p.vx, vy: p.vy }, this.routeOpts());
  }

  private measure(dt: number): void {
    const t = this.t;
    const p = this.player;
    const mt = this.metrics;
    let near = false;
    const bySrc = new Map<number, number>();
    for (const s of this.shots) {
      if (!s.alive) {
        continue;
      }
      const d = len(s.x - p.x, s.y - p.y) - s.r;
      if (d < this.coreR + D3.contestPad) {
        near = true;
      }
      if (d < D3.threatShot) {
        const own = this.shotOwner.get(s.id) ?? -s.id;
        if (!bySrc.has(own)) {
          bySrc.set(own, Math.atan2(s.y - p.y, s.x - p.x));
        }
      }
    }
    for (const b of this.bodies) {
      if (!this.hostile(b)) {
        continue;
      }
      const pose: D3Pose = { x: b.x, y: b.y, h: b.h };
      const d = this.capsuleDist(b, pose, p.x, p.y) - b.rad;
      if (d < this.coreR + D3.contestPad) {
        near = true;
      }
      const aimed = b.atk !== null && len(b.atk.aimX - p.x, b.atk.aimY - p.y) < D3.threatAim;
      if (d < D3.threatBody || aimed) {
        if (!bySrc.has(b.id)) {
          bySrc.set(b.id, Math.atan2(b.y - p.y, b.x - p.x));
        }
      }
    }
    if (near) {
      this.nearMissAt = t;
    }
    if (this.full) {
      return;
    }
    mt.measured += dt;
    mt.needleMax = Math.max(mt.needleMax, this.liveNeedles());
    const sources = [...bySrc.values()];
    if (sources.length === 0) {
      mt.noThreat += dt;
      if (t - this.lastThreat > mt.idleMax) {
        mt.idleMax = t - this.lastThreat;
        mt.idleAt = this.lastThreat;
      }
    } else {
      this.lastThreat = t;
    }
    let apart = false;
    for (let i = 0; i < sources.length && !apart; i++) {
      for (let j = i + 1; j < sources.length; j++) {
        if (Math.abs(wrapPi(sources[i] - sources[j])) >= D3.sourceApart) {
          apart = true;
          break;
        }
      }
    }
    if (apart) {
      mt.twoBearings += dt;
    }
    if (t >= this.nextSample) {
      this.nextSample = t + D3.edibleSample;
      const n = this.edibleOptions();
      const ns = this.edibleOptions(true);
      const vis = this.visible().length;
      mt.edible.push([r2(t), n, ns]);
      mt.edibleMin = Math.min(mt.edibleMin, n);
      mt.visEdibleMin = Math.min(mt.visEdibleMin, ns);
      mt.edibleSum += n;
      mt.visSum += ns;
      mt.visBodiesSum += vis;
      mt.visBodiesMin = Math.min(mt.visBodiesMin, vis);
      mt.visBodiesMax = Math.max(mt.visBodiesMax, vis);
      mt.edibleN++;
      let nd = Number.POSITIVE_INFINITY;
      for (const b of this.bodies) {
        if (b.edible && this.active(b)) {
          nd = Math.min(nd, len(b.x - p.x, b.y - p.y) - b.rad - this.bodyR);
        }
      }
      if (Number.isFinite(nd)) {
        mt.nearest.push(Math.round(nd));
      }
    }
  }
}

export interface D3RunRecord {
  v: string;
  build: string;
  at: string;
  seed: number;
  kit: string;
  handling: { accel: number; brake: number; grip: number; arm: string };
  lunge: number;
  recharge: number;
  orient: string;
  input: string;
  control: unknown;
  camera: D3Camera;
  world: D3Overrides;
  budget: number;
  hiddenBudget: number;
  result: string;
  killedBy: string;
  killCue: number;
  time: number;
  fullAt: number;
  size: number;
  growth: Array<[number, number]>;
  meals: Record<string, number>;
  mealsTotal: number;
  hits: Record<string, number>;
  hitsTotal: number;
  hitLog: Array<D3Hit>;
  cueMin: number;
  suppressed: number;
  catches: {
    total: number;
    contested: number;
    share: number;
    director: number;
    lastThird: {
      total: number;
      near: number;
      exit: number;
      dodge: number;
      danger: number;
      preyTurn: number;
      share: number;
    };
  };
  idleMax: number;
  idleAt: number;
  noThreatShare: number;
  twoBearingShare: number;
  edible: {
    min: number;
    mean: number;
    visMin: number;
    visMean: number;
    samples: Array<[number, number, number]>;
  };
  visibleBodies: { min: number; mean: number; max: number };
  nearestMedian: number;
  needleMax: number;
  lunges: number;
  attacks: Record<string, number>;
  contests: { approach: number; exit: number; targets: number };
  armed: { armed: number; released: number; disarmed: number };
  teacher: { spawns: number; rings: number; seenAt: number; seeds: number; eatenAt: number };
  veto: D3Veto;
  offscreenFire: number;
  entry: {
    pips: number;
    maxPips: number;
    size: number;
    charges: number;
    dormantUsed: boolean;
  } | null;
  boss: unknown;
}

export function d3Record(
  sim: Dish3,
  orient: string,
  at: string,
  input = "sim",
  control: unknown = null,
): D3RunRecord {
  const mt = sim.metrics;
  const meals: Record<string, number> = {};
  for (const m of mt.meals) {
    meals[m.sp] = (meals[m.sp] ?? 0) + 1;
  }
  const hits: Record<string, number> = {};
  for (const h of mt.hits) {
    hits[h.src] = (hits[h.src] ?? 0) + 1;
  }
  const contested = mt.meals.filter((m) => m.near || m.exit).length;
  const late = mt.meals.filter((m) => m.g >= D3.lastThird);
  const danger = late.filter((m) => m.near || m.exit || m.dodge).length;
  const preyTurn = late.filter((m) => m.turned && !m.near && !m.exit && !m.dodge).length;
  const time = mt.fullAt >= 0 ? mt.fullAt : sim.endT >= 0 ? sim.endT : sim.t;
  const p = sim.player;
  const near = [...mt.nearest].sort((a, b) => a - b);
  const n = Math.max(1, mt.edibleN);
  return {
    v: "dish3-v1",
    build: DISH3_BUILD,
    at,
    seed: sim.seed,
    kit: sim.cfg.kit,
    handling: {
      accel: r2(sim.cfg.accelT),
      brake: r2(sim.cfg.brakeT),
      grip: r2(sim.cfg.gripT),
      arm: gripArm(sim.cfg),
    },
    lunge: sim.cfg.lungeDist,
    recharge: sim.cfg.lungeRecharge,
    orient,
    input,
    control,
    camera: sim.cam,
    world: { ...D3_TUNED },
    budget: r2(sim.budget),
    hiddenBudget: r2(sim.hiddenNeed),
    result: sim.result,
    killedBy: sim.killedBy,
    killCue: sim.killCue,
    time: r2(time),
    fullAt: r2(mt.fullAt),
    size: r2(p.d),
    growth: mt.growth,
    meals,
    mealsTotal: mt.meals.length,
    hits,
    hitsTotal: mt.hits.length,
    hitLog: mt.hits,
    cueMin: mt.hits.length > 0 ? Math.min(...mt.hits.map((h) => h.cue)) : -1,
    suppressed: mt.suppressed,
    catches: {
      total: mt.meals.length,
      contested,
      share: mt.meals.length > 0 ? r2(contested / mt.meals.length) : -1,
      director: mt.meals.filter((m) => m.director).length,
      lastThird: {
        total: late.length,
        near: late.filter((m) => m.near).length,
        exit: late.filter((m) => m.exit).length,
        dodge: late.filter((m) => m.dodge).length,
        danger,
        preyTurn,
        share: late.length > 0 ? r2(danger / late.length) : -1,
      },
    },
    idleMax: r2(mt.idleMax),
    idleAt: r2(mt.idleAt),
    noThreatShare: mt.measured > 0 ? r2(mt.noThreat / mt.measured) : -1,
    twoBearingShare: mt.measured > 0 ? r2(mt.twoBearings / mt.measured) : -1,
    edible: {
      min: Number.isFinite(mt.edibleMin) ? mt.edibleMin : -1,
      mean: r2(mt.edibleSum / n),
      visMin: Number.isFinite(mt.visEdibleMin) ? mt.visEdibleMin : -1,
      visMean: r2(mt.visSum / n),
      samples: mt.edible.filter((_, i) => i % 5 === 0),
    },
    visibleBodies: {
      min: Number.isFinite(mt.visBodiesMin) ? mt.visBodiesMin : -1,
      mean: r2(mt.visBodiesSum / n),
      max: mt.visBodiesMax,
    },
    nearestMedian: near.length > 0 ? near[Math.floor(near.length / 2)] : -1,
    needleMax: mt.needleMax,
    lunges: mt.lunges,
    attacks: mt.attacks,
    contests: mt.contests,
    armed: mt.armed,
    teacher: mt.teacher,
    veto: mt.veto,
    offscreenFire: mt.offscreenFire,
    entry:
      sim.result === "admit"
        ? {
            pips: p.capsid,
            maxPips: p.maxCapsid,
            size: r2(p.d),
            charges: p.charges,
            dormantUsed: p.dormantUsed,
          }
        : null,
    boss: null,
  };
}
