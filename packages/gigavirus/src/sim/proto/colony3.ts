import { clamp, len, TAU } from "../math.ts";
import { Rng } from "../rng.ts";
import { C3Field, dishClamp, dishSd, routeExists } from "./c3route.ts";
import type { FieldHazard, RouteOpts, Walker } from "./c3route.ts";

const DEG = Math.PI / 180;

export const PROTO3_BUILD = "c3-full-1";

export const C3 = {
  P: 195,
  accel: 23,
  stickCurve: 0.75,
  bodyD: 26,
  bodyDMax: 32,
  coreD: 9,
  coreFloorCss: 8,
  feedPad: 7,
  lungeDist: 78,
  lungeTime: 0.19,
  lungePass: 0.105,
  lungeRecharge: 1.5,
  recovery: 0.85,
  dormantRecovery: 2,
  kick: 24,
  kickTime: 0.12,
  bumpKick: 10,
  grace: 0.13,
  biteStop: 0.05,
  snap: 20 * DEG,
  seamHalf: 42.5 * DEG,
  seamSpinLo: 20 * DEG,
  seamSpinHi: 35 * DEG,
  motherD: 70,
  dishW: 358,
  dishH: [398, 454, 508],
  corner: 72,
  wallOpen: 0.55,
  entrance: 1,
  breaks: [0.68, 0.36],
  growth: [
    [0, 0],
    [0.08, 56],
    [0.32, 125],
    [0.64, 242],
    [0.8, 348],
    [1, 400],
  ],
  richBites: 2,
  richValue: 30,
  scrapBits: 5,
  scrapAuto: 3,
  looseReady: 0.22,
  looseSideLo: 28,
  looseSideHi: 38,
  looseAlongLo: 10,
  looseAlongHi: 28,
  kickSteer: 40 * DEG,
  kickSteerFor: 0.06,
  scrapLife: 6.5,
  scrapDrag: 3.2,
  foodR: 3.5,
  fanFood: 12,
  fanBits: 4,
  driftAx: 50,
  driftAy: 34,
  driftSpeed: 0.21,
  driftCy: -66,
  playerY: 96,
  pollenFirst: 2.6,
  pollenFirstWind: 0.9,
  pollenEvery: [1.7, 2.1, 1.9],
  pollenWind: 0.5,
  pollenSlots: 12,
  pollenSpeed: 0.42,
  pollenLifeLo: 2.5,
  pollenLifeHi: 3.1,
  pollenTurn: 21 * DEG,
  needleD: 8,
  slingFirst: 2.5,
  slingSwell: 0.65,
  slingSpeed: 0.75,
  slingStagger: 0.85,
  slingFirstStagger: 1,
  slingFanSpeed: 0.58,
  slingFanSpread: 20 * DEG,
  slingFanAt: 0.45,
  slingBackSpeed: 0.6,
  slingRest: 1,
  daughterD: 27,
  socketEvery: 3.2,
  socketWind: 0.45,
  fanLife: 2.6,
  siteY: [20, 90],
  nurseEvery: [0, 2.4, 3.2],
  nurseSwell: 0.6,
  nurseSpeed: 0.34,
  podD: [27, 29, 31],
  podFanAt: 1.1,
  podFanSpread: 25 * DEG,
  podFanSpeed: 0.5,
  podFanLife: 3,
  podFans: 2,
  podFanGap: 1.4,
  approachPad: 24,
  rakeFlex: 0.65,
  rakeGlide: 1.6,
  rakeDist: 100,
  rakeBeads: 7,
  rakeSpacing: 0.17,
  rakeSpeed: 0.36,
  rakeLife: 4.2,
  rakeRest: 0.4,
  scarBlush: 0.7,
  scarLock: 0.15,
  scarSweep: 65 * DEG,
  scarDur: 1.35,
  scarWidth: 14,
  scarGap: 0.7,
  scarRest: 0.4,
  bandLen: 560,
  crossEvery: 3,
  crossGap: 0.65,
  crossWind: 0.5,
  crossShots: 7,
  crossStep: 12 * DEG,
  crossPivot: 12 * DEG,
  crossSpeeds: [0.51, 0.68],
  crossD: 9,
  crossStagger: 0.035,
  crossLife: 3.4,
  crossOut: 45,
  crossOff: 35 * DEG,
  crossLead: 0.9,
  snapAfter: 0.15,
  glideAfter: 1.5,
  stitchWind: 0.45,
  stitchFanSpeed: 0.88,
  stitchSpread: 10 * DEG,
  stitchFlex: 0.4,
  stitchGlide: 1,
  stitchDist: 70,
  stitchBeads: 7,
  stitchSpacing: 0.13,
  stitchSpeed: 0.46,
  stitchTurn: 0.8,
  stitchLife: 3.2,
  cap: 52,
  tiredSpeed: 0.18,
  vetoMargin: 5,
  vetoReact: 0.3,
  vetoSpeed: 0.8,
  vetoDt: 1 / 30,
  vetoPostpone: 0.22,
  contestPad: 16,
  contestWindow: 0.5,
  sourceApart: 45 * DEG,
} as const;

export const PHASE_NAMES: ReadonlyArray<string> = ["BUD", "SPLIT", "BLOOM"];

export type C3KitId = "fresh" | "adapted" | "evolved";

export interface C3Kit {
  id: C3KitId;
  label: string;
  bite: number;
  capsid: number;
  lungeCharges: number;
  dormancy: boolean;
}

export const C3_FRESH: C3Kit = {
  id: "fresh",
  label: "FRESH",
  bite: 0.04,
  capsid: 3,
  lungeCharges: 1,
  dormancy: false,
};

export const C3_KITS: ReadonlyArray<C3Kit> = [
  C3_FRESH,
  { id: "adapted", label: "ADAPTED", bite: 0.06, capsid: 3, lungeCharges: 1, dormancy: true },
  { id: "evolved", label: "EVOLVED", bite: 0.09, capsid: 5, lungeCharges: 2, dormancy: true },
];

export function c3Kit(id: string | null | undefined): C3Kit {
  return C3_KITS.find((k) => k.id === id) ?? C3_FRESH;
}

export interface C3Config {
  kit: C3KitId;
  lungeDist: number;
  lungeRecharge: number;
  startPhase: number;
  budOnly: boolean;
}

export function colony3Config(
  kit: string | null | undefined,
  lunge?: number,
  recharge?: number,
  phase?: number,
  full = false,
): C3Config {
  const startPhase =
    phase !== undefined && Number.isFinite(phase) ? clamp(Math.round(phase), 0, 2) : 0;
  return {
    kit: c3Kit(kit).id,
    lungeDist: lunge !== undefined && Number.isFinite(lunge) ? clamp(lunge, 30, 200) : C3.lungeDist,
    lungeRecharge:
      recharge !== undefined && Number.isFinite(recharge)
        ? clamp(recharge, 0.3, 8)
        : C3.lungeRecharge,
    startPhase,
    budOnly: !full && startPhase === 0,
  };
}

export type C3Family =
  | "pollen"
  | "sling"
  | "socket"
  | "nurse"
  | "rake"
  | "scar"
  | "cross"
  | "stitch";
export type C3Result = "none" | "won" | "lost" | "bud";

export interface C3Shot {
  id: number;
  fam: C3Family;
  x0: number;
  y0: number;
  a: number;
  v: number;
  turn: number;
  t0: number;
  life: number;
  r: number;
  x: number;
  y: number;
  alive: boolean;
}

export function shotAt(s: C3Shot, t: number, out: Walker): boolean {
  const u = t - s.t0;
  if (u < 0 || u > s.life) {
    return false;
  }
  if (Math.abs(s.turn) < 1e-6) {
    out.x = s.x0 + Math.cos(s.a) * s.v * u;
    out.y = s.y0 + Math.sin(s.a) * s.v * u;
    return true;
  }
  const k = s.v / s.turn;
  const a1 = s.a + s.turn * u;
  out.x = s.x0 + k * (Math.sin(a1) - Math.sin(s.a));
  out.y = s.y0 - k * (Math.cos(a1) - Math.cos(s.a));
  return true;
}

export function shotHeading(s: C3Shot, t: number): number {
  return s.a + s.turn * Math.max(0, t - s.t0);
}

export type C3BodyState = "dock" | "swell" | "out" | "back";

export interface C3Body {
  id: number;
  kind: "daughter" | "pod";
  fam: C3Family;
  d: number;
  slot: number;
  alive: boolean;
  edible: boolean;
  x: number;
  y: number;
  state: C3BodyState;
  swellAt: number;
  launchAt: number;
  backAt: number;
  dockAt: number;
  lx: number;
  ly: number;
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  tx: number;
  ty: number;
  fanAt: number;
  fanDone: boolean;
  fanRot: number;
  fanDrop: number;
  fanAim: number;
  fansLeft: number;
}

export interface C3Band {
  id: number;
  slot: number;
  px: number;
  py: number;
  a0: number;
  dir: number;
  blushAt: number;
  lockAt: number;
  liveAt: number;
  endAt: number;
  locked: boolean;
  postponed: boolean;
  alive: boolean;
}

export interface C3Food {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  readyAt: number;
  value: number;
  t0: number;
  life: number;
  alive: boolean;
}

export interface C3Aim {
  kind: "none" | "seam" | "rind";
  dx: number;
  dy: number;
  x: number;
  y: number;
  tau: number;
}

interface Drift {
  cx: number;
  cy: number;
  ax: number;
  ay: number;
  phi0: number;
  w: number;
  t0: number;
}

interface Move {
  t0: number;
  t1: number;
  drift: Drift | null;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface C3Cand {
  shots: Array<C3Shot>;
  bodies: Array<C3Body>;
  bands: Array<C3Band>;
  moves: Array<Move>;
}

export type C3Anchor = "lobe" | "socket" | "mother" | "site" | "glide";

export interface C3Volley {
  id: number;
  fam: C3Family;
  anchor: C3Anchor;
  slot: number;
  show: number;
  fire: number;
  state: "planned" | "shown";
  postponed: boolean;
  angles: Array<number>;
  lead: number;
  gx: number;
  gy: number;
  turns: ReadonlyArray<number>;
  make: (rot: number, drop: number) => C3Cand;
  rot: number;
}

export interface C3Mother {
  x: number;
  y: number;
  r: number;
  mass: number;
  seamA: number;
  seamDir: number;
  edible: boolean;
  tiredAt: number;
}

export interface C3Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  d: number;
  food: number;
  capsid: number;
  maxCapsid: number;
  charges: number;
  rechargeT: number;
  recovery: number;
  grace: number;
  lungeT: number;
  lungeX: number;
  lungeY: number;
  lungeSeam: boolean;
  kickT: number;
  kickX: number;
  kickY: number;
  kickNx: number;
  kickNy: number;
  kickSteer: boolean;
  faceX: number;
  faceY: number;
  dormantUsed: boolean;
  lastMoveX: number;
  lastMoveY: number;
}

export type C3Event =
  | { type: "bite"; x: number; y: number; nx: number; ny: number; mass: number }
  | { type: "bump"; x: number; y: number; nx: number; ny: number }
  | { type: "lunge"; x: number; y: number; dx: number; dy: number; seam: boolean }
  | { type: "ready" }
  | { type: "hit"; src: string; x: number; y: number; capsid: number }
  | { type: "dormant"; x: number; y: number }
  | { type: "eat"; kind: "scrap" | "daughter" | "pod" | "fan"; x: number; y: number }
  | { type: "flip"; x: number; y: number; first: boolean; id: number }
  | { type: "fire"; fam: C3Family; x: number; y: number }
  | { type: "phase"; phase: number }
  | { type: "tired"; x: number; y: number }
  | { type: "end"; result: C3Result };

export interface C3PhaseLoad {
  time: number;
  shotSum: number;
  shotMax: number;
  liveSum: number;
  liveMax: number;
  noThreat: number;
  twoSrc: number;
  enteredAt: number;
}

export interface C3Veto {
  checked: number;
  pinned: number;
  rotate: number;
  drop: number;
  postpone: number;
  unsolved: number;
  capTrim: number;
}

export interface C3Metrics {
  measured: number;
  noThreat: number;
  twoSrc: number;
  phases: Array<C3PhaseLoad>;
  approaches: number;
  contested: number;
  hits: Record<string, number>;
  bites: number;
  lunges: number;
  freeLunges: number;
  bumps: number;
  daughtersEaten: number;
  podsEaten: number;
  firstReversal: number;
  firstBite: number;
  veto: C3Veto;
}

export interface C3Input {
  moveX: number;
  moveY: number;
  lunge: boolean;
  aimX?: number;
  aimY?: number;
}

interface Approach {
  t: number;
  contested: boolean;
  counted: boolean;
}

const AIM_OFFSETS: ReadonlyArray<number> = (() => {
  const out: Array<number> = [0];
  for (let d = 2; d <= 20; d += 2) {
    out.push(d * DEG, -d * DEG);
  }
  return out;
})();

const SOCKETS: ReadonlyArray<number> = [Math.PI - 0.6, 0.6];
const LOBES: ReadonlyArray<number> = [Math.PI + 0.35, -0.35];
const POD_FAN: ReadonlyArray<number> = [-1, -1 / 3, 1 / 3, 1];

function wrapPi(a: number): number {
  let r = (a + Math.PI) % TAU;
  if (r < 0) {
    r += TAU;
  }
  return r - Math.PI;
}

function driftAt(d: Drift, t: number, out: Walker): void {
  const phi = d.phi0 + d.w * (t - d.t0);
  out.x = d.cx + d.ax * Math.cos(phi);
  out.y = d.cy + d.ay * Math.sin(phi);
}

export function growthBudget(removed: number): number {
  const pts = C3.growth;
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    if (removed <= x1) {
      const [x0, y0] = pts[i - 1];
      return y0 + ((y1 - y0) * (removed - x0)) / (x1 - x0);
    }
  }
  return pts.at(-1)?.[1] ?? 0;
}

function easeOut(u: number): number {
  const v = 1 - u;
  return 1 - v * v * v;
}

function smooth(u: number): number {
  const v = u < 0 ? 0 : u > 1 ? 1 : u;
  return v * v * (3 - 2 * v);
}

function shot(
  fam: C3Family,
  x0: number,
  y0: number,
  a: number,
  v: number,
  t0: number,
  life: number,
  r: number,
  turn = 0,
): C3Shot {
  return { id: 0, fam, x0, y0, a, v, turn, t0, life, r, x: x0, y: y0, alive: false };
}

function emptyCand(): C3Cand {
  return { shots: [], bodies: [], bands: [], moves: [] };
}

export class Colony3 {
  readonly cfg: C3Config;
  readonly kit: C3Kit;
  readonly seed: number;
  private readonly rng: Rng;
  t = 0;
  phase = 0;
  result: C3Result = "none";
  hw: number = C3.dishW / 2;
  hh: number = C3.dishH[0] / 2;
  readonly rc: number = C3.corner;
  coreD: number = C3.coreD;
  readonly player: C3Player;
  readonly mother: C3Mother;
  shots: Array<C3Shot> = [];
  queued: Array<C3Shot> = [];
  bodies: Array<C3Body> = [];
  bands: Array<C3Band> = [];
  food: Array<C3Food> = [];
  volleys: Array<C3Volley> = [];
  events: Array<C3Event> = [];
  readonly metrics: C3Metrics;
  sitesAwakeAt = Number.POSITIVE_INFINITY;
  endT = -1;
  private nextId = 1;
  private moves: Array<Move> = [];
  private tentative: Array<Move> | null = null;
  private readonly home: Drift;
  private readonly spinPhase: number;
  private ringA: number;
  private nextPollen: number = C3.pollenFirst;
  private pollenSide = 0;
  private pollenCount = 0;
  private slingNext: number = C3.slingFirst;
  private slingCycle = 0;
  private slingCurve = 1;
  private socketNext = -1;
  private socketSide = 0;
  private nurseNext = -1;
  private nurseSide = 0;
  private splitNext = -1;
  private splitCycle = 0;
  private crossNext = -1;
  private crossSide = 0;
  private snapNext = -1;
  private snapX = 0;
  private snapY = 0;
  private glideNext = -1;
  private openFrom = 0;
  private openTo = 0;
  private openAt = -1;
  private reserve = 0;
  private released = 0;
  private readonly flippedCohorts = new Set<number>();
  private approaches: Array<Approach> = [];
  private readonly tmp: Walker = { x: 0, y: 0, vx: 0, vy: 0 };

  constructor(cfg: C3Config, seed: number) {
    this.cfg = cfg;
    this.kit = c3Kit(cfg.kit);
    this.seed = seed;
    this.rng = new Rng(seed);
    const dir = this.rng.chance(0.5) ? 1 : -1;
    this.home = {
      cx: 0,
      cy: C3.driftCy,
      ax: C3.driftAx,
      ay: C3.driftAy,
      phi0: Math.PI / 2,
      w: (dir * C3.driftSpeed * C3.P) / ((C3.driftAx + C3.driftAy) / 2),
      t0: C3.entrance,
    };
    this.moves.push({
      t0: C3.entrance,
      t1: Number.POSITIVE_INFINITY,
      drift: this.home,
      ax: 0,
      ay: 0,
      bx: 0,
      by: 0,
    });
    this.spinPhase = this.rng.range(0, TAU);
    this.ringA = this.rng.range(0, TAU);
    const seamDir = this.rng.chance(0.5) ? 1 : -1;
    this.mother = {
      x: 0,
      y: 0,
      r: C3.motherD / 2,
      mass: 1,
      seamA: Math.PI / 2 - seamDir * 30 * DEG,
      seamDir,
      edible: false,
      tiredAt: -1,
    };
    this.player = {
      x: 0,
      y: C3.playerY,
      vx: 0,
      vy: 0,
      d: C3.bodyD,
      food: 0,
      capsid: this.kit.capsid,
      maxCapsid: this.kit.capsid,
      charges: this.kit.lungeCharges,
      rechargeT: 0,
      recovery: 0,
      grace: 0,
      lungeT: -1,
      lungeX: 0,
      lungeY: -1,
      lungeSeam: false,
      kickT: -1,
      kickX: 0,
      kickY: 0,
      kickNx: 0,
      kickNy: -1,
      kickSteer: false,
      faceX: 0,
      faceY: -1,
      dormantUsed: false,
      lastMoveX: 0,
      lastMoveY: -1,
    };
    this.metrics = {
      measured: 0,
      noThreat: 0,
      twoSrc: 0,
      phases: [0, 1, 2].map(() => ({
        time: 0,
        shotSum: 0,
        shotMax: 0,
        liveSum: 0,
        liveMax: 0,
        noThreat: 0,
        twoSrc: 0,
        enteredAt: -1,
      })),
      approaches: 0,
      contested: 0,
      hits: {},
      bites: 0,
      lunges: 0,
      freeLunges: 0,
      bumps: 0,
      daughtersEaten: 0,
      podsEaten: 0,
      firstReversal: -1,
      firstBite: -1,
      veto: { checked: 0, pinned: 0, rotate: 0, drop: 0, postpone: 0, unsolved: 0, capTrim: 0 },
    };
    this.metrics.phases[0].enteredAt = 0;
    for (const slot of [0, 1]) {
      this.bodies.push(this.newDaughter(slot));
    }
    if (cfg.startPhase > 0) {
      this.skipTo(cfg.startPhase);
    }
    this.motherAt(0, this.tmp);
    this.mother.x = this.tmp.x;
    this.mother.y = this.tmp.y;
  }

  private skipTo(phase: number): void {
    const mass = C3.breaks[phase - 1];
    this.mother.mass = mass;
    this.mother.r = this.motherR();
    this.released = growthBudget(1 - mass);
    this.player.food = this.released * 0.85;
    this.player.d = this.sizeFor(this.player.food);
    this.metrics.bites = Math.round((1 - mass) / this.kit.bite);
    for (const b of this.bodies) {
      b.alive = false;
    }
    this.hh = C3.dishH[phase] / 2;
    this.setupPhase(phase, C3.entrance + 0.8);
    this.nextPollen = C3.entrance + 1.2;
    this.pollenCount = 1;
    for (let i = 0; i < phase; i++) {
      this.flippedCohorts.add(i);
    }
  }

  private newDaughter(slot: number): C3Body {
    return this.newBody("daughter", "sling", C3.daughterD, slot);
  }

  private newBody(kind: "daughter" | "pod", fam: C3Family, d: number, slot: number): C3Body {
    return {
      id: this.nextId++,
      kind,
      fam,
      d,
      slot,
      alive: true,
      edible: false,
      x: 0,
      y: 0,
      state: "dock",
      swellAt: Number.POSITIVE_INFINITY,
      launchAt: Number.POSITIVE_INFINITY,
      backAt: Number.POSITIVE_INFINITY,
      dockAt: Number.POSITIVE_INFINITY,
      lx: 0,
      ly: 0,
      fx: 0,
      fy: 0,
      cx: 0,
      cy: 0,
      tx: Number.NaN,
      ty: Number.NaN,
      fanAt: Number.POSITIVE_INFINITY,
      fanDone: true,
      fanRot: 0,
      fanDrop: -1,
      fanAim: Number.NaN,
      fansLeft: 0,
    };
  }

  get bodyR(): number {
    return this.player.d / 2;
  }

  get coreR(): number {
    return this.coreD / 2;
  }

  get bite(): number {
    return this.kit.bite;
  }

  setCoreD(d: number): void {
    this.coreD = Math.max(C3.coreD, d);
  }

  sizeFor(food: number): number {
    return Math.min(C3.bodyDMax, Math.sqrt(C3.bodyD * C3.bodyD + food));
  }

  motherR(mass: number = this.mother.mass): number {
    return (C3.motherD / 2) * Math.sqrt(Math.max(0, mass));
  }

  private moveAt(m: Move, t: number, out: Walker): void {
    if (m.drift) {
      driftAt(m.drift, t, out);
      return;
    }
    const u = smooth((t - m.t0) / (m.t1 - m.t0));
    out.x = m.ax + (m.bx - m.ax) * u;
    out.y = m.ay + (m.by - m.ay) * u;
  }

  motherAt(t: number, out: Walker): void {
    const m = this.mother;
    if (m.tiredAt >= 0 && t >= m.tiredAt) {
      out.x = m.x;
      out.y = m.y;
      return;
    }
    if (t < C3.entrance) {
      driftAt(this.home, C3.entrance, out);
      const u = easeOut(Math.max(0, t) / C3.entrance);
      const sy = -this.hh - C3.motherD * 0.6;
      out.x *= u;
      out.y = sy + (out.y - sy) * u;
      return;
    }
    const lists = this.tentative ? [this.tentative, this.moves] : [this.moves];
    let best: Move | null = null;
    for (const list of lists) {
      for (const mv of list) {
        if (mv.t0 <= t && (!best || mv.t0 >= best.t0)) {
          best = mv;
        }
      }
    }
    if (best) {
      this.moveAt(best, t, out);
      return;
    }
    driftAt(this.home, t, out);
  }

  socketAt(slot: number, t: number, d: number, out: Walker): void {
    this.motherAt(t, out);
    const a = SOCKETS[slot % SOCKETS.length];
    const rr = this.mother.r + d / 2 - 6;
    out.x += Math.cos(a) * rr;
    out.y += Math.sin(a) * rr;
  }

  siteAt(slot: number, out: Walker): void {
    out.x = (slot === 0 ? -1 : 1) * this.hw;
    out.y = C3.siteY[slot % C3.siteY.length];
  }

  lobeAngle(slot: number): number {
    return LOBES[slot % LOBES.length];
  }

  bodyAt(b: C3Body, t: number, out: Walker): void {
    if (b.kind === "pod") {
      if (t < b.launchAt) {
        out.x = b.lx;
        out.y = b.ly;
        return;
      }
      const u = Math.min(1, (t - b.launchAt) / (b.backAt - b.launchAt));
      out.x = b.lx + (b.fx - b.lx) * u;
      out.y = b.ly + (b.fy - b.ly) * u;
      return;
    }
    if (t < b.launchAt) {
      this.socketAt(b.slot, t, b.d, out);
      return;
    }
    if (t < b.backAt) {
      const u = (t - b.launchAt) / (b.backAt - b.launchAt);
      out.x = b.lx + (b.fx - b.lx) * u;
      out.y = b.ly + (b.fy - b.ly) * u;
      return;
    }
    if (t < b.dockAt) {
      const u = (t - b.backAt) / (b.dockAt - b.backAt);
      this.socketAt(b.slot, t, b.d, out);
      const sx = out.x;
      const sy = out.y;
      const v = 1 - u;
      out.x = v * v * b.fx + 2 * u * v * b.cx + u * u * sx;
      out.y = v * v * b.fy + 2 * u * v * b.cy + u * u * sy;
      return;
    }
    this.socketAt(b.slot, t, b.d, out);
  }

  bandAngle(b: C3Band, t: number): number {
    const u = clamp((t - b.liveAt) / C3.scarDur, 0, 1);
    return b.a0 + b.dir * C3.scarSweep * u;
  }

  bandLive(b: C3Band, t: number): boolean {
    return b.alive && b.locked && t >= b.liveAt && t <= b.endAt;
  }

  seamAngle(k: number): number {
    return this.mother.seamA + k * Math.PI;
  }

  spinRate(t: number): number {
    const mid = (C3.seamSpinLo + C3.seamSpinHi) / 2;
    const amp = (C3.seamSpinHi - C3.seamSpinLo) / 2;
    return mid + amp * Math.sin(0.4 * t + this.spinPhase);
  }

  onSeam(angle: number, pad = 0): boolean {
    for (const k of [0, 1]) {
      if (Math.abs(wrapPi(angle - this.seamAngle(k))) <= C3.seamHalf + pad) {
        return true;
      }
    }
    return false;
  }

  lungeProbe(x: number, y: number, dx: number, dy: number): C3Aim {
    const m = this.mother;
    const T = C3.lungeTime;
    const v0 = (2 * this.cfg.lungeDist) / T;
    const R = m.r + this.bodyR;
    const w: Walker = { x, y, vx: 0, vy: 0 };
    const out: C3Aim = {
      kind: "none",
      dx,
      dy,
      x: x + dx * this.cfg.lungeDist,
      y: y + dy * this.cfg.lungeDist,
      tau: T,
    };
    const step = 1 / 240;
    for (let tau = step; tau <= T + 1e-9; tau += step) {
      const d = v0 * (tau - (tau * tau) / (2 * T));
      w.x = x + dx * d;
      w.y = y + dy * d;
      if (dishClamp(w, this.hw, this.hh, this.rc, this.bodyR)) {
        out.x = w.x;
        out.y = w.y;
        out.tau = tau;
        return out;
      }
      if (m.edible) {
        continue;
      }
      this.motherAt(this.t + tau, this.tmp);
      const ox = w.x - this.tmp.x;
      const oy = w.y - this.tmp.y;
      const ol = len(ox, oy);
      if (ol <= R) {
        const nx = ox / (ol || 1);
        const ny = oy / (ol || 1);
        const ang = Math.atan2(ny, nx) - m.seamDir * this.spinRate(this.t) * tau;
        const pad = Math.asin(Math.min(1, (this.bodyR * 0.45) / Math.max(1, m.r)));
        out.kind = this.onSeam(ang, pad) ? "seam" : "rind";
        out.x = this.tmp.x + nx * m.r;
        out.y = this.tmp.y + ny * m.r;
        out.tau = tau;
        return out;
      }
    }
    return out;
  }

  seamTarget(x: number, y: number, dx: number, dy: number): C3Aim | null {
    const dl = len(dx, dy);
    if (dl < 1e-6 || this.mother.edible) {
      return null;
    }
    const base = Math.atan2(dy, dx);
    for (const off of AIM_OFFSETS) {
      const a = base + off;
      const aim = this.lungeProbe(x, y, Math.cos(a), Math.sin(a));
      if (aim.kind === "seam") {
        return aim;
      }
    }
    return null;
  }

  aimPreview(x: number, y: number, dx: number, dy: number): C3Aim {
    const seam = this.seamTarget(x, y, dx, dy);
    if (seam) {
      return seam;
    }
    const dl = len(dx, dy) || 1;
    return this.lungeProbe(x, y, dx / dl, dy / dl);
  }

  drainEvents(): Array<C3Event> {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(e: C3Event): void {
    this.events.push(e);
  }

  step(dt: number, input: C3Input): void {
    this.t += dt;
    if (this.result !== "none") {
      this.spawnQueued();
      this.moveShots();
      return;
    }
    const t = this.t;
    const m = this.mother;
    if (this.openAt >= 0) {
      const u = smooth((t - this.openAt) / C3.wallOpen);
      this.hh = this.openFrom + (this.openTo - this.openFrom) * u;
      if (u >= 1) {
        this.openAt = -1;
      }
    }
    if (m.tiredAt >= 0) {
      this.tiredStep(dt);
    } else {
      this.motherAt(t, this.tmp);
      m.x = this.tmp.x;
      m.y = this.tmp.y;
    }
    m.r = this.motherR();
    m.seamA = wrapPi(m.seamA + m.seamDir * this.spinRate(t) * dt);
    this.pruneMoves();
    this.stepPlayer(dt, input);
    if (this.result !== "none") {
      return;
    }
    this.schedule();
    this.stepVolleys();
    this.stepBands();
    this.stepBodies();
    this.spawnQueued();
    this.moveShots();
    this.stepFood(dt);
    this.checkGrowth();
    this.feed();
    this.checkHits();
    this.measure(dt);
  }

  private pruneMoves(): void {
    const t = this.t;
    let latest = -1;
    for (const [i, mv] of this.moves.entries()) {
      if (mv.t0 <= t && (latest < 0 || mv.t0 >= this.moves[latest].t0)) {
        latest = i;
      }
    }
    if (latest > 0) {
      const cut = this.moves[latest].t0;
      this.moves = this.moves.filter((mv) => mv.t0 >= cut);
    }
  }

  private tiredStep(dt: number): void {
    const m = this.mother;
    const p = this.player;
    const dx = m.x - p.x;
    const dy = m.y - p.y;
    const d = len(dx, dy) || 1;
    const v = C3.tiredSpeed * C3.P;
    const w: Walker = { x: m.x + (dx / d) * v * dt, y: m.y + (dy / d) * v * dt, vx: 0, vy: 0 };
    dishClamp(w, this.hw, this.hh, this.rc, m.r + 6);
    m.x = w.x;
    m.y = w.y;
  }

  private finish(r: C3Result): void {
    if (this.result !== "none") {
      return;
    }
    this.result = r;
    this.endT = this.t;
    this.flushApproaches();
    this.emit({ type: "end", result: r });
  }

  private enterPhase(n: number): void {
    if (n <= this.phase || n > 2) {
      return;
    }
    this.phase = n;
    this.metrics.phases[n].enteredAt = this.t;
    this.openFrom = this.hh;
    this.openTo = C3.dishH[n] / 2;
    this.openAt = this.t;
    this.mother.seamDir = -this.mother.seamDir;
    this.setupPhase(n, this.t);
    this.emit({ type: "phase", phase: n });
  }

  private setupPhase(n: number, t: number): void {
    this.phase = n;
    if (this.metrics.phases[n].enteredAt < 0) {
      this.metrics.phases[n].enteredAt = t;
    }
    this.slingNext = Number.POSITIVE_INFINITY;
    this.socketNext = -1;
    this.volleys = this.volleys.filter((v) => v.state === "shown" || v.fam === "pollen");
    this.sitesAwakeAt = Math.min(this.sitesAwakeAt, t + C3.wallOpen);
    this.nurseNext = t + C3.nurseSwell + (n === 1 ? 0.15 : 1.2);
    this.snapNext = -1;
    this.glideNext = -1;
    if (n === 1) {
      this.splitNext = t;
      this.splitCycle = 0;
      this.crossNext = -1;
    } else {
      this.splitNext = -1;
      this.bands = this.bands.filter((b) => b.locked && b.liveAt <= t);
      this.crossNext = t + C3.crossWind;
    }
  }

  private stepPlayer(dt: number, input: C3Input): void {
    const p = this.player;
    const m = this.mother;
    const mag = Math.min(1, len(input.moveX, input.moveY));
    if (mag > 0.02) {
      p.lastMoveX = input.moveX / mag;
      p.lastMoveY = input.moveY / mag;
    }
    p.recovery = Math.max(0, p.recovery - dt);
    p.grace = Math.max(0, p.grace - dt);
    if (p.charges < this.kit.lungeCharges) {
      p.rechargeT += dt;
      if (p.rechargeT >= this.cfg.lungeRecharge) {
        p.rechargeT = 0;
        p.charges++;
        this.emit({ type: "ready" });
      }
    }
    if (input.lunge && p.lungeT < 0 && p.charges > 0 && this.t >= C3.entrance) {
      this.startLunge(input);
    }
    if (p.lungeT >= 0) {
      const T = C3.lungeTime;
      const v0 = (2 * this.cfg.lungeDist) / T;
      const a = p.lungeT;
      const b = Math.min(T, a + dt);
      const d = v0 * (b - a - (b * b - a * a) / (2 * T));
      p.x += p.lungeX * d;
      p.y += p.lungeY * d;
      p.lungeT = b;
      const v = v0 * (1 - b / T);
      p.vx = p.lungeX * v;
      p.vy = p.lungeY * v;
      if (dishClamp(p, this.hw, this.hh, this.rc, this.bodyR)) {
        p.lungeT = T;
      }
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      const dd = len(dx, dy) || 1;
      if (dd <= m.r + this.bodyR && !m.edible) {
        this.contact(dx / dd, dy / dd, input);
        return;
      }
      if (p.lungeT >= T) {
        this.endLunge();
      }
    } else {
      const speed = C3.P * Math.pow(mag, C3.stickCurve);
      const tx = mag > 0 ? (input.moveX / mag) * speed : 0;
      const ty = mag > 0 ? (input.moveY / mag) * speed : 0;
      const k = 1 - Math.exp(-C3.accel * dt);
      p.vx += (tx - p.vx) * k;
      p.vy += (ty - p.vy) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    if (p.kickT >= 0) {
      if (p.kickT < C3.kickSteerFor) {
        this.steerKick(input);
      }
      const T = C3.kickTime;
      const a = p.kickT;
      const b = Math.min(T, a + dt);
      const f = b - a - (b * b - a * a) / (2 * T);
      p.x += ((2 * p.kickX) / T) * f;
      p.y += ((2 * p.kickY) / T) * f;
      p.kickT = b >= T ? -1 : b;
    }
    dishClamp(p, this.hw, this.hh, this.rc, this.bodyR);
    if (!m.edible) {
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      const dd = len(dx, dy) || 1;
      const minD = m.r + this.bodyR;
      if (dd < minD) {
        const nx = dx / dd;
        const ny = dy / dd;
        p.x = m.x + nx * minD;
        p.y = m.y + ny * minD;
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) {
          p.vx -= vn * nx;
          p.vy -= vn * ny;
        }
        dishClamp(p, this.hw, this.hh, this.rc, this.bodyR);
      }
    }
    const sp = len(p.vx, p.vy);
    if (sp > 8) {
      p.faceX = p.vx / sp;
      p.faceY = p.vy / sp;
    }
  }

  private startLunge(input: C3Input): void {
    const p = this.player;
    const aim = len(input.aimX ?? 0, input.aimY ?? 0);
    const mag = len(input.moveX, input.moveY);
    let dx = p.lastMoveX;
    let dy = p.lastMoveY;
    if (aim > 1e-6) {
      dx = (input.aimX ?? 0) / aim;
      dy = (input.aimY ?? 0) / aim;
    } else if (mag > 0.02) {
      dx = input.moveX / mag;
      dy = input.moveY / mag;
    }
    const seam = this.seamTarget(p.x, p.y, dx, dy);
    if (seam) {
      dx = seam.dx;
      dy = seam.dy;
    }
    const probe = seam ?? this.lungeProbe(p.x, p.y, dx, dy);
    p.lungeT = 0;
    p.lungeX = dx;
    p.lungeY = dy;
    p.lungeSeam = seam !== null;
    p.kickT = -1;
    p.charges--;
    this.metrics.lunges++;
    if (probe.kind === "none") {
      this.metrics.freeLunges++;
    }
    this.approaches.push({
      t: this.t,
      contested: this.crossed(p.x, p.y, probe.x, probe.y, C3.contestWindow),
      counted: seam !== null,
    });
    this.emit({ type: "lunge", x: p.x, y: p.y, dx, dy, seam: seam !== null });
  }

  private endLunge(): void {
    const p = this.player;
    p.lungeT = -1;
    p.vx *= 0.5;
    p.vy *= 0.5;
  }

  private contact(nx: number, ny: number, input: C3Input): void {
    const p = this.player;
    const m = this.mother;
    const angle = Math.atan2(ny, nx);
    const pad = Math.asin(Math.min(1, (this.bodyR * 0.45) / Math.max(1, m.r)));
    p.x = m.x + nx * (m.r + this.bodyR + 0.5);
    p.y = m.y + ny * (m.r + this.bodyR + 0.5);
    p.lungeT = -1;
    p.vx = 0;
    p.vy = 0;
    const cx = m.x + nx * m.r;
    const cy = m.y + ny * m.r;
    if (!this.onSeam(angle, pad)) {
      p.kickX = nx * C3.bumpKick;
      p.kickY = ny * C3.bumpKick;
      p.kickT = 0;
      p.kickSteer = false;
      this.metrics.bumps++;
      this.emit({ type: "bump", x: cx, y: cy, nx, ny });
      return;
    }
    const last = this.approaches.at(-1);
    if (last && this.t - last.t < 0.5) {
      last.counted = true;
    }
    m.mass = Math.max(0, m.mass - this.bite);
    m.r = this.motherR();
    this.metrics.bites++;
    if (this.metrics.firstBite < 0) {
      this.metrics.firstBite = this.t;
    }
    p.kickNx = nx;
    p.kickNy = ny;
    p.kickSteer = true;
    p.kickX = nx * C3.kick;
    p.kickY = ny * C3.kick;
    p.kickT = 0;
    this.steerKick(input);
    p.grace = Math.max(p.grace, C3.grace);
    const fresh =
      this.metrics.bites <= C3.richBites
        ? C3.richValue
        : Math.max(0, growthBudget(1 - m.mass) - this.released);
    this.released += fresh;
    const value = fresh + this.reserve;
    this.reserve = 0;
    const each = value / C3.scrapBits;
    p.food += each * C3.scrapAuto;
    this.emit({ type: "eat", kind: "scrap", x: cx, y: cy });
    const ex = p.kickX / C3.kick;
    const ey = p.kickY / C3.kick;
    for (const side of [-1, 1]) {
      const along = this.bodyR + this.rng.range(C3.looseAlongLo, C3.looseAlongHi);
      const off = side * this.rng.range(C3.looseSideLo, C3.looseSideHi);
      this.dropScrap(cx, cy, cx + ex * along - ey * off, cy + ey * along + ex * off, each);
    }
    this.emit({ type: "bite", x: cx, y: cy, nx, ny, mass: m.mass });
    this.approachExit(cx, cy, ex, ey);
    if (this.phase < 2 && m.mass <= C3.breaks[this.phase] + 1e-9) {
      if (this.cfg.budOnly) {
        this.finish("bud");
      } else {
        this.enterPhase(this.phase + 1);
      }
    }
  }

  private steerKick(input: C3Input): void {
    const p = this.player;
    const mag = len(input.moveX, input.moveY);
    if (!p.kickSteer || mag < 0.1) {
      return;
    }
    const na = Math.atan2(p.kickNy, p.kickNx);
    const rel = wrapPi(Math.atan2(input.moveY, input.moveX) - na);
    if (Math.abs(rel) > Math.PI * 0.6) {
      return;
    }
    const a = na + clamp(rel, -C3.kickSteer, C3.kickSteer);
    p.kickX = Math.cos(a) * C3.kick;
    p.kickY = Math.sin(a) * C3.kick;
  }

  private dropScrap(sx: number, sy: number, tx: number, ty: number, value: number): void {
    const w: Walker = { x: tx, y: ty, vx: 0, vy: 0 };
    dishClamp(w, this.hw, this.hh, this.rc, C3.foodR + 4);
    const m = this.mother;
    const dx = w.x - m.x;
    const dy = w.y - m.y;
    const dd = len(dx, dy) || 1;
    if (dd < m.r + C3.foodR + 3) {
      w.x = m.x + (dx / dd) * (m.r + C3.foodR + 3);
      w.y = m.y + (dy / dd) * (m.r + C3.foodR + 3);
    }
    this.food.push({
      id: this.nextId++,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      sx,
      sy,
      tx: w.x,
      ty: w.y,
      readyAt: this.t + C3.looseReady,
      value,
      t0: this.t,
      life: C3.scrapLife,
      alive: true,
    });
  }

  private approachExit(cx: number, cy: number, ex: number, ey: number): void {
    const last = this.approaches.at(-1);
    if (!last || this.t - last.t > C3.contestWindow || last.contested) {
      return;
    }
    const reach = this.bodyR + C3.kick + 16;
    last.contested = this.crossed(cx, cy, cx + ex * reach, cy + ey * reach, C3.contestWindow);
  }

  private crossed(ax: number, ay: number, bx: number, by: number, window: number): boolean {
    const t0 = this.t;
    const cr = this.coreR + 2;
    const sx = bx - ax;
    const sy = by - ay;
    const sl2 = sx * sx + sy * sy || 1;
    const near = (x: number, y: number, r: number): boolean => {
      const u = clamp(((x - ax) * sx + (y - ay) * sy) / sl2, 0, 1);
      return len(x - ax - sx * u, y - ay - sy * u) <= r + cr;
    };
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let k = 0; k <= 10; k++) {
      const t = t0 + (window * k) / 10;
      for (const list of [this.shots, this.queued]) {
        for (const s of list) {
          if ((s.alive || list === this.queued) && shotAt(s, t, w) && near(w.x, w.y, s.r)) {
            return true;
          }
        }
      }
      for (const b of this.bodies) {
        if (b.alive && !b.edible && this.armed(b, t)) {
          this.bodyAt(b, t, w);
          if (near(w.x, w.y, b.d / 2)) {
            return true;
          }
        }
      }
      for (const b of this.bands) {
        if (b.locked && t >= b.liveAt && t <= b.endAt) {
          const a = this.bandAngle(b, t);
          for (let d = 8; d < C3.bandLen; d += 12) {
            if (near(b.px + Math.cos(a) * d, b.py + Math.sin(a) * d, C3.scarWidth / 2)) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  armed(b: C3Body, t: number): boolean {
    if (b.kind === "pod") {
      return t >= b.launchAt && t < b.backAt;
    }
    return t >= b.launchAt && t < b.dockAt;
  }

  private spill(
    x: number,
    y: number,
    heading: number,
    value: number,
    bits: number,
    spread: number,
    vLo: number,
    vHi: number,
  ): void {
    for (let i = 0; i < bits; i++) {
      const u = bits === 1 ? 0 : i / (bits - 1) - 0.5;
      const a = heading + u * 2 * spread + this.rng.range(-0.12, 0.12);
      const v = this.rng.range(vLo, vHi);
      this.food.push({
        id: this.nextId++,
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        sx: x,
        sy: y,
        tx: x,
        ty: y,
        readyAt: this.t,
        value: value / bits,
        t0: this.t,
        life: C3.scrapLife,
        alive: true,
      });
    }
  }

  private schedule(): void {
    const t = this.t;
    if (this.mother.edible) {
      return;
    }
    const wind = this.pollenCount === 0 ? C3.pollenFirstWind : C3.pollenWind;
    if (t >= this.nextPollen - wind) {
      this.planPollen(this.nextPollen, wind);
      this.nextPollen += C3.pollenEvery[this.phase];
    }
    if (this.phase === 0) {
      this.scheduleBud(t);
      return;
    }
    if (this.nurseNext >= 0 && t >= this.nurseNext - C3.nurseSwell) {
      this.planPod(this.nurseNext);
      this.nurseNext += C3.nurseEvery[this.phase];
    }
    if (this.phase === 1 && this.splitNext >= 0 && t >= this.splitNext) {
      if (this.splitCycle % 2 === 0) {
        this.planGlide("rake", t);
        this.splitNext = t + C3.rakeFlex + C3.rakeGlide + C3.rakeRest;
      } else {
        this.planScar(t);
        this.splitNext = t + C3.scarGap + C3.scarBlush + C3.scarRest;
      }
      this.splitCycle++;
    }
    if (this.phase === 2) {
      if (this.crossNext >= 0 && t >= this.crossNext - C3.crossWind) {
        this.planCross(this.crossNext);
        this.crossNext += C3.crossEvery;
      }
      if (this.snapNext >= 0 && t >= this.snapNext) {
        this.planStitchFan(this.snapNext, this.snapX, this.snapY);
        this.snapNext = -1;
      }
      if (this.glideNext >= 0 && t >= this.glideNext) {
        this.planGlide("stitch", t);
        this.glideNext = -1;
      }
    }
  }

  private scheduleBud(t: number): void {
    const alive = this.bodies.filter((b) => b.alive && b.kind === "daughter");
    if (alive.length > 0 && t >= this.slingNext && alive.every((b) => b.state === "dock")) {
      this.startSlingCycle(alive);
    }
    if (alive.some((b) => !b.edible)) {
      this.socketNext = -1;
      return;
    }
    if (this.socketNext < 0) {
      this.socketNext = t + 1.2;
    }
    if (t >= this.socketNext - C3.socketWind) {
      const slot = this.socketSide;
      this.socketSide = 1 - slot;
      const fire = this.socketNext;
      this.socketAt(slot, fire, C3.daughterD, this.tmp);
      const p = this.player;
      const aim = Math.atan2(p.y - this.tmp.y, p.x - this.tmp.x);
      const s = C3.slingFanSpread;
      this.planFan("socket", "socket", slot, fire - C3.socketWind, fire, [aim - s, aim, aim + s], {
        speed: C3.slingFanSpeed * C3.P,
        life: C3.fanLife,
        r: C3.needleD / 2,
        lead: 0,
        turns: [8, -8, 16, -16],
      });
      this.socketNext += C3.socketEvery;
    }
  }

  anchorAt(anchor: C3Anchor, slot: number, t: number, out: Walker): void {
    if (anchor === "socket") {
      this.socketAt(slot, t, C3.daughterD, out);
      return;
    }
    if (anchor === "site") {
      this.siteAt(slot, out);
      out.x += slot === 0 ? 4 : -4;
      return;
    }
    this.motherAt(t, out);
    if (anchor === "lobe") {
      const a = this.lobeAngle(slot);
      out.x += Math.cos(a) * this.mother.r * 0.4;
      out.y += Math.sin(a) * this.mother.r * 0.4;
    }
  }

  private planFan(
    fam: C3Family,
    anchor: C3Anchor,
    slot: number,
    show: number,
    fire: number,
    angles: Array<number>,
    o: {
      speed: number;
      life: number;
      r: number;
      lead: number;
      turns: ReadonlyArray<number>;
      stagger?: number;
      pivot?: number;
    },
  ): void {
    const stagger = o.stagger ?? 0;
    const pivot = o.pivot ?? 0;
    const n = angles.length;
    const make = (rot: number, drop: number): C3Cand => {
      const out = emptyCand();
      for (const [i, a0] of angles.entries()) {
        if (i === drop) {
          continue;
        }
        const tf = fire + i * stagger;
        this.anchorAt(anchor, slot, tf, this.tmp);
        const a = a0 + rot + (n > 1 ? (i / (n - 1) - 0.5) * pivot : 0);
        const lead = anchor === "lobe" ? this.mother.r * o.lead : o.lead;
        out.shots.push(
          shot(
            fam,
            this.tmp.x + Math.cos(a) * lead,
            this.tmp.y + Math.sin(a) * lead,
            a,
            o.speed,
            tf,
            o.life,
            o.r,
          ),
        );
      }
      return out;
    };
    this.volleys.push({
      id: this.nextId++,
      fam,
      anchor,
      slot,
      show,
      fire,
      state: "planned",
      postponed: false,
      angles: [...angles],
      lead: o.lead,
      gx: 0,
      gy: 0,
      turns: o.turns,
      make,
      rot: 0,
    });
  }

  private planPollen(fire: number, wind: number): void {
    const n = this.pollenCount === 0 ? 9 : this.rng.int(10, 11);
    this.pollenCount++;
    const slots = C3.pollenSlots;
    const gap = slots - n;
    const start = this.rng.int(0, slots - 1);
    const angles: Array<number> = [];
    for (let i = 0; i < slots; i++) {
      if ((i - start + slots) % slots < gap) {
        continue;
      }
      angles.push(this.ringA + (i / slots) * TAU);
    }
    this.ringA = wrapPi(this.ringA + C3.pollenTurn);
    const slot = this.pollenSide;
    this.pollenSide = 1 - slot;
    this.planFan("pollen", "lobe", slot, fire - wind, fire, angles, {
      speed: C3.pollenSpeed * C3.P,
      life: this.rng.range(C3.pollenLifeLo, C3.pollenLifeHi),
      r: C3.needleD / 2,
      lead: 0.65,
      turns: [6, -6, 12, -12],
    });
  }

  private planStitchFan(show: number, x: number, y: number): void {
    const fire = show + C3.stitchWind;
    this.motherAt(fire, this.tmp);
    const aim = Math.atan2(y - this.tmp.y, x - this.tmp.x);
    const s = C3.stitchSpread;
    this.planFan("stitch", "mother", 0, show, fire, [aim - s, aim, aim + s], {
      speed: C3.stitchFanSpeed * C3.P,
      life: 2.4,
      r: C3.needleD / 2,
      lead: this.mother.r + 2,
      turns: [8, -8, 16, -16],
    });
  }

  private planCross(fire: number): void {
    const s = this.crossSide;
    this.crossSide = 1 - s;
    const p = this.player;
    this.snapX = p.x;
    this.snapY = p.y;
    this.snapNext = fire + C3.crossGap + C3.snapAfter;
    this.glideNext = fire + C3.glideAfter;
    const m = this.mother;
    const spin = (p.x - m.x) * p.vy - (p.y - m.y) * p.vx >= 0 ? 1 : -1;
    const px = p.x + p.vx * C3.crossLead;
    const py = p.y + p.vy * C3.crossLead;
    for (const [i, slot] of [s, 1 - s].entries()) {
      const f = fire + i * C3.crossGap;
      this.motherAt(f, this.tmp);
      const mx = this.tmp.x;
      const my = this.tmp.y;
      const bearing = Math.atan2(py - my, px - mx) + i * spin * C3.crossOff;
      const rr = len(p.x - mx, p.y - my) + C3.crossOut;
      this.siteAt(slot, this.tmp);
      const ox = this.tmp.x;
      const oy = this.tmp.y;
      const aim = Math.atan2(my + Math.sin(bearing) * rr - oy, mx + Math.cos(bearing) * rr - ox);
      const angles: Array<number> = [];
      for (let k = 0; k < C3.crossShots; k++) {
        angles.push(aim + (k - (C3.crossShots - 1) / 2) * C3.crossStep);
      }
      this.planFan("cross", "site", slot, f - C3.crossWind, f, angles, {
        speed: C3.crossSpeeds[i] * C3.P,
        life: C3.crossLife,
        r: C3.crossD / 2,
        lead: 6,
        turns: [6, -6, 12, -12],
        stagger: C3.crossStagger,
        pivot: C3.crossPivot,
      });
    }
  }

  private glideBox(r: number) {
    const hh = C3.dishH[this.phase] / 2;
    return { x0: -(this.hw - r - 35), x1: this.hw - r - 35, y0: -hh + r + 25, y1: 10 };
  }

  private pickGlide(fire: number, dist: number, side = 0): number {
    this.motherAt(fire, this.tmp);
    const ax = this.tmp.x;
    const ay = this.tmp.y;
    const box = this.glideBox(this.mother.r);
    let best = 0;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2 + this.rng.range(-12, 12) * DEG;
      const bx = ax + Math.cos(a) * dist;
      const by = ay + Math.sin(a) * dist;
      const out = Math.max(0, box.x0 - bx, bx - box.x1) + Math.max(0, box.y0 - by, by - box.y1);
      const score =
        -out * 10 -
        len(bx - this.home.cx, by - this.home.cy) * 0.5 +
        side * (bx - ax) * 0.6 +
        this.rng.range(0, 30);
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  }

  private glideMoves(fire: number, dur: number, dist: number, a: number): Array<Move> {
    this.motherAt(fire, this.tmp);
    const ax = this.tmp.x;
    const ay = this.tmp.y;
    const box = this.glideBox(this.mother.r);
    const bx = clamp(ax + Math.cos(a) * dist, box.x0, box.x1);
    const by = clamp(ay + Math.sin(a) * dist, box.y0, box.y1);
    const t1 = fire + dur;
    const h = this.home;
    const phi = Math.atan2((by - h.cy) / h.ay, (bx - h.cx) / h.ax);
    const drift: Drift = {
      cx: bx - h.ax * Math.cos(phi),
      cy: by - h.ay * Math.sin(phi),
      ax: h.ax,
      ay: h.ay,
      phi0: phi,
      w: h.w,
      t0: t1,
    };
    return [
      { t0: fire, t1, drift: null, ax, ay, bx, by },
      { t0: t1, t1: Number.POSITIVE_INFINITY, drift, ax: 0, ay: 0, bx: 0, by: 0 },
    ];
  }

  private planGlide(fam: "rake" | "stitch", show: number): void {
    const rake = fam === "rake";
    const fire = show + (rake ? C3.rakeFlex : C3.stitchFlex);
    const dur = rake ? C3.rakeGlide : C3.stitchGlide;
    const dist = rake ? C3.rakeDist : C3.stitchDist;
    const base = this.pickGlide(fire, dist, rake ? (this.nurseSide === 1 ? 1 : -1) : 0);
    const beads = rake ? C3.rakeBeads : C3.stitchBeads;
    const spacing = rake ? C3.rakeSpacing : C3.stitchSpacing;
    const speed = (rake ? C3.rakeSpeed : C3.stitchSpeed) * C3.P;
    const life = rake ? C3.rakeLife : C3.stitchLife;
    const make = (rot: number, drop: number): C3Cand => {
      const ga = base + rot;
      const moves = this.glideMoves(fire, dur, dist, ga);
      const saved = this.tentative;
      this.tentative = moves;
      const out = emptyCand();
      out.moves = moves;
      let idx = 0;
      for (const side of [-1, 1]) {
        const na = ga + (side * Math.PI) / 2;
        for (let k = 0; k < beads; k++, idx++) {
          if (idx === drop) {
            continue;
          }
          const tk = fire + 0.08 + k * spacing;
          this.motherAt(tk, this.tmp);
          const r = this.mother.r + 2;
          out.shots.push(
            shot(
              fam,
              this.tmp.x + Math.cos(na) * r,
              this.tmp.y + Math.sin(na) * r,
              na,
              speed,
              tk,
              life,
              C3.needleD / 2,
              rake ? 0 : -side * C3.stitchTurn,
            ),
          );
        }
      }
      this.tentative = saved;
      return out;
    };
    this.volleys.push({
      id: this.nextId++,
      fam,
      anchor: "glide",
      slot: 0,
      show,
      fire,
      state: "planned",
      postponed: false,
      angles: [base],
      lead: 0,
      gx: Math.cos(base),
      gy: Math.sin(base),
      turns: [10, -10, 20, -20],
      make,
      rot: 0,
    });
  }

  private planPod(launch: number): void {
    const slot = this.nurseSide;
    this.nurseSide = 1 - slot;
    const show = launch - C3.nurseSwell;
    const d = C3.podD[this.phase];
    const base = (slot === 0 ? 0 : Math.PI) + this.rng.range(-18, 18) * DEG;
    const fan = this.phase === 1;
    const make = (rot: number, drop: number): C3Cand => {
      const b = this.newBody("pod", "nurse", d, slot);
      this.siteAt(slot, this.tmp);
      const lx = this.tmp.x + (slot === 0 ? 1 : -1) * (d / 2 + 2);
      const ly = this.tmp.y;
      const a = base + rot;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const hh = C3.dishH[this.phase] / 2;
      let reach = 20;
      while (
        reach < 700 &&
        dishSd(lx + dx * reach, ly + dy * reach, this.hw, hh, this.rc) < -(d / 2 + 2)
      ) {
        reach += 4;
      }
      b.lx = lx;
      b.ly = ly;
      b.fx = lx + dx * reach;
      b.fy = ly + dy * reach;
      b.x = lx;
      b.y = ly;
      b.state = "swell";
      b.swellAt = show;
      b.launchAt = launch;
      b.backAt = launch + reach / (C3.nurseSpeed * C3.P);
      b.edible = this.player.d > d;
      if (fan && !b.edible) {
        b.fanAt = launch + C3.podFanAt;
        b.fanDone = false;
        b.fanDrop = drop;
        b.fansLeft = C3.podFans;
        b.fanAim = this.approachAim(b);
      }
      const out = emptyCand();
      out.bodies.push(b);
      return out;
    };
    this.volleys.push({
      id: this.nextId++,
      fam: "nurse",
      anchor: "site",
      slot,
      show,
      fire: launch,
      state: "planned",
      postponed: false,
      angles: [],
      lead: 0,
      gx: Math.cos(base),
      gy: Math.sin(base),
      turns: [10, -10, 20, -20],
      make,
      rot: 0,
    });
  }

  private approachAim(b: C3Body): number {
    this.bodyAt(b, b.fanAt, this.tmp);
    const ox = this.tmp.x;
    const oy = this.tmp.y;
    const p = this.player;
    const arrive = b.fanAt + 1;
    this.motherAt(arrive, this.tmp);
    const mx = this.tmp.x;
    const my = this.tmp.y;
    const turn = this.mother.seamDir * this.spinRate(this.t) * (arrive - this.t);
    const toward = Math.atan2(p.y - my, p.x - mx);
    const a0 = this.seamAngle(0) + turn;
    const a1 = this.seamAngle(1) + turn;
    const best = Math.abs(wrapPi(a1 - toward)) < Math.abs(wrapPi(a0 - toward)) ? a1 : a0;
    const rr = this.mother.r + this.bodyR + C3.approachPad;
    return Math.atan2(my + Math.sin(best) * rr - oy, mx + Math.cos(best) * rr - ox);
  }

  private planScar(t: number): void {
    const first = this.rng.chance(0.5) ? 0 : 1;
    const hh = C3.dishH[this.phase] / 2;
    for (const [i, slot] of [first, 1 - first].entries()) {
      const blush = t + i * C3.scarGap;
      this.bands.push({
        id: this.nextId++,
        slot,
        px: (slot === 0 ? -1 : 1) * this.hw,
        py: clamp(this.player.y + this.rng.range(-60, 60), -hh + 60, hh - 60),
        a0: 0,
        dir: this.rng.chance(0.5) ? 1 : -1,
        blushAt: blush,
        lockAt: blush + C3.scarLock,
        liveAt: blush + C3.scarBlush,
        endAt: blush + C3.scarBlush + C3.scarDur,
        locked: false,
        postponed: false,
        alive: true,
      });
    }
  }

  private stepVolleys(): void {
    const t = this.t;
    const keep: Array<C3Volley> = [];
    for (const v of this.volleys) {
      if (v.state === "planned" && t >= v.show) {
        this.showVolley(v);
      }
      if (v.state === "shown" && t >= v.fire) {
        this.anchorAt(v.anchor, v.slot, t, this.tmp);
        this.emit({ type: "fire", fam: v.fam, x: this.tmp.x, y: this.tmp.y });
        continue;
      }
      keep.push(v);
    }
    this.volleys = keep;
  }

  private dropOrder(c: C3Cand): Array<number> {
    if (c.shots.length === 0) {
      return c.bodies.some((b) => !b.fanDone) ? [1, 2, 0, 3] : [];
    }
    const p = this.player;
    return c.shots
      .map((s, i) => {
        shotAt(s, s.t0 + 0.4, this.tmp);
        return { i, d: len(this.tmp.x - p.x, this.tmp.y - p.y) };
      })
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .map((o) => o.i);
  }

  private showVolley(v: C3Volley): void {
    const veto = this.metrics.veto;
    if (!v.postponed) {
      veto.checked++;
    }
    const horizon = this.vetoHorizon(v.fire - this.t);
    let pick = v.make(0, -1);
    if (!this.routeOk(horizon, pick)) {
      if (!this.routeOk(horizon, emptyCand())) {
        veto.pinned++;
      } else {
        let found: C3Cand | null = null;
        for (const d of v.turns) {
          const c = v.make(d * DEG, -1);
          if (this.routeOk(horizon, c)) {
            found = c;
            v.rot = d * DEG;
            veto.rotate++;
            break;
          }
        }
        if (!found) {
          for (const i of this.dropOrder(pick)) {
            const c = v.make(0, i);
            if (this.routeOk(horizon, c)) {
              found = c;
              veto.drop++;
              break;
            }
          }
        }
        if (!found && !v.postponed) {
          v.postponed = true;
          v.show += C3.vetoPostpone;
          v.fire += C3.vetoPostpone;
          veto.postpone++;
          return;
        }
        if (found) {
          pick = found;
        } else {
          veto.unsolved++;
        }
      }
    }
    v.state = "shown";
    if (v.rot !== 0) {
      v.angles = v.angles.map((a) => a + v.rot);
      const ga = Math.atan2(v.gy, v.gx) + v.rot;
      v.gx = Math.cos(ga);
      v.gy = Math.sin(ga);
    }
    this.accept(pick);
  }

  private accept(c: C3Cand): void {
    this.moves.push(...c.moves);
    for (const s of [...c.shots].sort((a, b) => a.t0 - b.t0)) {
      if (this.projectedLive(s.t0) >= C3.cap) {
        this.metrics.veto.capTrim++;
        continue;
      }
      this.queued.push(s);
    }
    this.queued.sort((a, b) => a.t0 - b.t0);
    this.bodies.push(...c.bodies);
    this.bands.push(...c.bands);
  }

  private projectedLive(t: number): number {
    let n = 0;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const s of [...this.shots, ...this.queued]) {
      if (s.t0 > t + 1e-9 || (s.t0 <= this.t && !s.alive)) {
        continue;
      }
      if (
        shotAt(s, t, w) &&
        (t - s.t0 <= 0.3 || dishSd(w.x, w.y, this.hw, this.hh, this.rc) <= s.r)
      ) {
        n++;
      }
    }
    return n;
  }

  liveProjectiles(): number {
    let n = 0;
    for (const s of this.shots) {
      if (s.alive) {
        n++;
      }
    }
    return n;
  }

  private stepBands(): void {
    const t = this.t;
    for (const b of this.bands) {
      if (b.alive && !b.locked && t >= b.lockAt) {
        this.lockBand(b);
      }
      if (b.alive && t > b.endAt) {
        b.alive = false;
      }
    }
    this.bands = this.bands.filter((b) => b.alive);
  }

  private lockBand(b: C3Band): void {
    const veto = this.metrics.veto;
    const p = this.player;
    b.a0 = Math.atan2(p.y - b.py, p.x - b.px);
    if (!b.postponed) {
      veto.checked++;
    }
    const horizon = this.vetoHorizon(b.liveAt + C3.scarDur * 0.5 - this.t);
    const cand = emptyCand();
    cand.bands.push(b);
    if (this.routeOk(horizon, cand)) {
      b.locked = true;
      return;
    }
    if (!this.routeOk(horizon, emptyCand())) {
      veto.pinned++;
      b.locked = true;
      return;
    }
    b.dir = -b.dir;
    if (this.routeOk(horizon, cand)) {
      veto.rotate++;
      b.locked = true;
      return;
    }
    b.dir = -b.dir;
    if (!b.postponed) {
      b.postponed = true;
      b.lockAt += C3.vetoPostpone;
      b.liveAt += C3.vetoPostpone;
      b.endAt += C3.vetoPostpone;
      veto.postpone++;
      return;
    }
    veto.unsolved++;
    b.locked = true;
  }

  private startSlingCycle(alive: ReadonlyArray<C3Body>): void {
    const first = this.slingCycle === 0;
    this.slingCycle++;
    const order = [...alive].sort((a, b) => a.slot - b.slot);
    if (this.rng.chance(0.5)) {
      order.reverse();
    }
    const stagger = first ? C3.slingFirstStagger : C3.slingStagger;
    for (const [i, b] of order.entries()) {
      b.swellAt = this.t + i * stagger;
      b.launchAt = Number.POSITIVE_INFINITY;
      b.state = "dock";
      b.tx = Number.NaN;
    }
    this.slingNext = Number.POSITIVE_INFINITY;
  }

  private planFlight(b: C3Body, swellAt: number): void {
    const p = this.player;
    b.swellAt = swellAt;
    b.tx = p.x;
    b.ty = p.y;
    const launch = swellAt + C3.slingSwell;
    this.socketAt(b.slot, launch, b.d, this.tmp);
    const lx = this.tmp.x;
    const ly = this.tmp.y;
    let dx = b.tx - lx;
    let dy = b.ty - ly;
    let dl = len(dx, dy);
    if (dl < 40) {
      this.motherAt(launch, this.tmp);
      dx = b.tx - this.tmp.x;
      dy = b.ty - this.tmp.y;
      dl = len(dx, dy) || 1;
    }
    dx /= dl;
    dy /= dl;
    let reach = 0;
    const margin = b.d / 2 + 6;
    while (
      reach < 600 &&
      dishSd(lx + dx * (reach + 4), ly + dy * (reach + 4), this.hw, this.hh, this.rc) < -margin
    ) {
      reach += 4;
    }
    const dist = Math.max(40, Math.min(clamp(dl + 70, 160, 320), reach));
    const v = C3.slingSpeed * C3.P;
    b.lx = lx;
    b.ly = ly;
    b.fx = lx + dx * dist;
    b.fy = ly + dy * dist;
    b.launchAt = launch;
    b.backAt = launch + dist / v;
    const side = this.slingCurve;
    this.slingCurve = -side;
    b.cx = clamp(
      b.fx - dy * side * dist * 0.55 - dx * dist * 0.3,
      -this.hw + margin,
      this.hw - margin,
    );
    b.cy = clamp(
      b.fy + dx * side * dist * 0.55 - dy * dist * 0.3,
      -this.hh + margin,
      this.hh - margin,
    );
    b.dockAt = b.backAt + (dist * 1.25) / (C3.slingBackSpeed * C3.P);
    b.fanAt = launch + (dist / v) * C3.slingFanAt;
    b.fanDone = b.edible;
    b.fanRot = 0;
    b.fanDrop = -1;
  }

  private vetoSling(b: C3Body): void {
    const veto = this.metrics.veto;
    veto.checked++;
    const horizon = this.vetoHorizon(b.launchAt - this.t);
    if (b.edible || this.routeOk(horizon, emptyCand())) {
      return;
    }
    const saved = this.bodies;
    this.bodies = saved.filter((o) => o !== b);
    const base = this.routeOk(horizon, emptyCand());
    this.bodies = saved;
    if (!base) {
      veto.pinned++;
      return;
    }
    for (const d of [10, -10, 20, -20]) {
      b.fanRot = d * DEG;
      if (this.routeOk(horizon, emptyCand())) {
        veto.rotate++;
        return;
      }
    }
    b.fanRot = 0;
    for (const i of [1, 0, 2]) {
      b.fanDrop = i;
      if (this.routeOk(horizon, emptyCand())) {
        veto.drop++;
        return;
      }
    }
    b.fanDrop = -1;
    this.planFlight(b, this.t + C3.vetoPostpone);
    if (this.routeOk(horizon, emptyCand())) {
      veto.postpone++;
      return;
    }
    veto.unsolved++;
  }

  private vetoPodFan(b: C3Body): void {
    const veto = this.metrics.veto;
    veto.checked++;
    const horizon = this.vetoHorizon(b.fanAt - this.t);
    if (this.routeOk(horizon, emptyCand())) {
      return;
    }
    b.fanDone = true;
    const base = this.routeOk(horizon, emptyCand());
    b.fanDone = false;
    if (!base) {
      veto.pinned++;
      return;
    }
    for (const d of [10, -10, 20, -20]) {
      b.fanRot = d * DEG;
      if (this.routeOk(horizon, emptyCand())) {
        veto.rotate++;
        return;
      }
    }
    b.fanRot = 0;
    for (const i of [1, 2, 0, 3]) {
      b.fanDrop = i;
      if (this.routeOk(horizon, emptyCand())) {
        veto.drop++;
        return;
      }
    }
    b.fanDrop = -1;
    b.fanDone = true;
    veto.drop++;
  }

  fanShots(b: C3Body): Array<C3Shot> {
    this.bodyAt(b, b.fanAt, this.tmp);
    const head =
      (Number.isFinite(b.fanAim) ? b.fanAim : Math.atan2(b.fy - b.ly, b.fx - b.lx)) + b.fanRot;
    const pod = b.kind === "pod";
    const offs = pod ? POD_FAN : [-1, 0, 1];
    const spread = pod ? C3.podFanSpread : C3.slingFanSpread;
    const speed = (pod ? C3.podFanSpeed : C3.slingFanSpeed) * C3.P;
    const life = pod ? C3.podFanLife : C3.fanLife;
    const out: Array<C3Shot> = [];
    for (const [i, o] of offs.entries()) {
      if (i === b.fanDrop) {
        continue;
      }
      out.push(
        shot(
          b.fam,
          this.tmp.x,
          this.tmp.y,
          head + o * spread,
          speed,
          b.fanAt,
          life,
          C3.needleD / 2,
        ),
      );
    }
    return out;
  }

  private stepBodies(): void {
    const t = this.t;
    for (const b of this.bodies) {
      if (!b.alive) {
        continue;
      }
      if (b.kind === "pod") {
        b.state = t < b.launchAt ? "swell" : "out";
        if (t >= b.backAt) {
          b.alive = false;
          continue;
        }
      } else {
        this.stepDaughter(b, t);
      }
      this.bodyAt(b, t, this.tmp);
      b.x = this.tmp.x;
      b.y = this.tmp.y;
      if (!b.fanDone && t >= b.fanAt) {
        b.fanDone = true;
        const fire = !b.edible;
        if (fire) {
          let room = C3.cap - this.projectedLive(t);
          for (const s of this.fanShots(b)) {
            if (room <= 0) {
              this.metrics.veto.capTrim++;
              continue;
            }
            room--;
            s.id = this.nextId++;
            s.alive = true;
            this.shots.push(s);
          }
          this.emit({ type: "fire", fam: b.fam, x: b.x, y: b.y });
        }
        if (b.kind === "pod" && b.fansLeft > 1 && fire) {
          b.fansLeft--;
          b.fanAt += C3.podFanGap;
          b.fanAim = Number.NaN;
          b.fanRot = 0;
          b.fanDrop = -1;
          b.fanDone = b.fanAt >= b.backAt;
          if (!b.fanDone) {
            this.vetoPodFan(b);
          }
        }
      }
    }
    this.bodies = this.bodies.filter((b) => b.alive);
  }

  private stepDaughter(b: C3Body, t: number): void {
    if (b.state === "dock" && t >= b.swellAt && Number.isNaN(b.tx)) {
      this.planFlight(b, t);
      this.vetoSling(b);
    }
    if (t < b.swellAt) {
      b.state = "dock";
    } else if (t < b.launchAt) {
      b.state = "swell";
    } else if (t < b.backAt) {
      b.state = "out";
    } else if (t < b.dockAt) {
      b.state = "back";
    } else {
      b.state = "dock";
      if (Number.isFinite(b.dockAt)) {
        b.swellAt = Number.POSITIVE_INFINITY;
        b.launchAt = Number.POSITIVE_INFINITY;
        b.backAt = Number.POSITIVE_INFINITY;
        b.dockAt = Number.POSITIVE_INFINITY;
        b.fanAt = Number.POSITIVE_INFINITY;
        b.tx = Number.NaN;
        if (this.phase === 0 && this.daughtersDocked()) {
          this.slingNext = t + C3.slingRest;
        }
      }
    }
  }

  private daughtersDocked(): boolean {
    return this.bodies.every((o) => !o.alive || o.kind !== "daughter" || o.state === "dock");
  }

  private spawnQueued(): void {
    const t = this.t;
    let i = 0;
    while (i < this.queued.length && this.queued[i].t0 <= t) {
      const s = this.queued[i];
      s.id = this.nextId++;
      s.alive = true;
      this.shots.push(s);
      i++;
    }
    if (i > 0) {
      this.queued = this.queued.slice(i);
    }
  }

  private moveShots(): void {
    const t = this.t;
    const keep: Array<C3Shot> = [];
    for (const s of this.shots) {
      if (!s.alive || !shotAt(s, t, this.tmp)) {
        continue;
      }
      s.x = this.tmp.x;
      s.y = this.tmp.y;
      if (t - s.t0 > 0.3 && dishSd(s.x, s.y, this.hw, this.hh, this.rc) > s.r) {
        continue;
      }
      keep.push(s);
    }
    this.shots = keep;
  }

  private stepFood(dt: number): void {
    const t = this.t;
    const drag = Math.exp(-C3.scrapDrag * dt);
    const m = this.mother;
    const keep: Array<C3Food> = [];
    for (const f of this.food) {
      if (!f.alive) {
        continue;
      }
      if (t - f.t0 > f.life) {
        this.reserve += f.value;
        continue;
      }
      if (t < f.readyAt) {
        const u = easeOut((t - f.t0) / (f.readyAt - f.t0));
        f.x = f.sx + (f.tx - f.sx) * u;
        f.y = f.sy + (f.ty - f.sy) * u;
        keep.push(f);
        continue;
      }
      f.vx *= drag;
      f.vy *= drag;
      const w: Walker = { x: f.x + f.vx * dt, y: f.y + f.vy * dt, vx: f.vx, vy: f.vy };
      if (dishClamp(w, this.hw, this.hh, this.rc, C3.foodR + 2)) {
        w.vx = -w.vx * 0.5;
        w.vy = -w.vy * 0.5;
      }
      f.x = w.x;
      f.y = w.y;
      f.vx = w.vx;
      f.vy = w.vy;
      const dx = f.x - m.x;
      const dy = f.y - m.y;
      const dd = len(dx, dy) || 1;
      if (!m.edible && dd < m.r + C3.foodR) {
        f.x = m.x + (dx / dd) * (m.r + C3.foodR);
        f.y = m.y + (dy / dd) * (m.r + C3.foodR);
      }
      keep.push(f);
    }
    this.food = keep;
  }

  private cohort(d: number): number {
    return d <= C3.podD[0] ? 0 : d <= C3.podD[1] ? 1 : 2;
  }

  private checkGrowth(): void {
    const p = this.player;
    const d = this.sizeFor(p.food);
    p.d = d;
    for (const b of this.bodies) {
      if (b.alive && !b.edible && d > b.d) {
        b.edible = true;
        b.fanDone = true;
        const c = this.cohort(b.d);
        const first = !this.flippedCohorts.has(c);
        this.flippedCohorts.add(c);
        if (this.metrics.firstReversal < 0) {
          this.metrics.firstReversal = this.t;
        }
        this.emit({ type: "flip", x: b.x, y: b.y, first, id: b.id });
      }
    }
    const m = this.mother;
    if (!m.edible && d >= m.r * 2) {
      m.edible = true;
      m.tiredAt = this.t;
      this.volleys = this.volleys.filter((v) => v.state === "shown");
      this.bands = this.bands.filter((b) => b.locked);
      this.emit({ type: "tired", x: m.x, y: m.y });
    }
  }

  private feed(): void {
    const p = this.player;
    const reach = this.bodyR + C3.feedPad;
    for (const f of this.food) {
      if (f.alive && this.t >= f.readyAt && len(f.x - p.x, f.y - p.y) <= reach + C3.foodR) {
        f.alive = false;
        p.food += f.value;
        this.emit({ type: "eat", kind: "scrap", x: f.x, y: f.y });
      }
    }
    for (const b of this.bodies) {
      if (b.alive && b.edible && len(b.x - p.x, b.y - p.y) <= reach + b.d / 2) {
        b.alive = false;
        if (b.kind === "pod") {
          this.metrics.podsEaten++;
        } else {
          this.metrics.daughtersEaten++;
        }
        const v = this.bodyVel(b);
        const heading = len(v.x, v.y) > 1 ? Math.atan2(v.y, v.x) : Math.atan2(b.y - p.y, b.x - p.x);
        this.spill(b.x, b.y, heading, C3.fanFood, C3.fanBits, 35 * DEG, 50, 95);
        this.emit({ type: "eat", kind: b.kind, x: b.x, y: b.y });
        if (
          b.kind === "daughter" &&
          this.phase === 0 &&
          this.daughtersDocked() &&
          !Number.isFinite(this.slingNext)
        ) {
          this.slingNext = this.t + C3.slingRest;
        }
      }
    }
    const m = this.mother;
    if (m.edible && len(m.x - p.x, m.y - p.y) <= m.r + reach) {
      this.finish("won");
    }
  }

  bodyVel(b: C3Body): Walker {
    const out: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    this.bodyAt(b, this.t + 0.05, out);
    return { x: (out.x - b.x) / 0.05, y: (out.y - b.y) / 0.05, vx: 0, vy: 0 };
  }

  get protectedFromShots(): boolean {
    const p = this.player;
    return p.recovery > 0 || p.grace > 0 || (p.lungeT >= 0 && p.lungeT < C3.lungePass);
  }

  bandSegDist(b: C3Band, x: number, y: number): number {
    const a = this.bandAngle(b, this.t);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const ox = x - b.px;
    const oy = y - b.py;
    const u = clamp(ox * dx + oy * dy, 0, C3.bandLen);
    return len(ox - dx * u, oy - dy * u);
  }

  private hitSource(fam: C3Family): string {
    return fam === "sling" ? "sling fan" : fam === "nurse" ? "pod fan" : fam;
  }

  private checkHits(): void {
    const p = this.player;
    if (p.recovery > 0 || p.grace > 0) {
      return;
    }
    const cr = this.coreR;
    const pass = p.lungeT >= 0 && p.lungeT < C3.lungePass;
    if (!pass) {
      for (const s of this.shots) {
        if (s.alive && len(s.x - p.x, s.y - p.y) < cr + s.r) {
          s.alive = false;
          this.hurt(this.hitSource(s.fam));
          return;
        }
      }
      for (const b of this.bands) {
        if (this.bandLive(b, this.t) && this.bandSegDist(b, p.x, p.y) < cr + C3.scarWidth / 2) {
          this.hurt("scar band");
          return;
        }
      }
    }
    for (const b of this.bodies) {
      if (
        b.alive &&
        !b.edible &&
        this.armed(b, this.t) &&
        len(b.x - p.x, b.y - p.y) < cr + b.d / 2
      ) {
        this.hurt(b.kind);
        return;
      }
    }
  }

  private hurt(src: string): void {
    const p = this.player;
    p.capsid--;
    p.recovery = C3.recovery;
    this.metrics.hits[src] = (this.metrics.hits[src] ?? 0) + 1;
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
    this.finish("lost");
  }

  private measureFrom(): number {
    return this.cfg.startPhase > 0 ? C3.entrance + 1.2 : C3.pollenFirst;
  }

  private measure(dt: number): void {
    const t = this.t;
    const keep: Array<Approach> = [];
    for (const a of this.approaches) {
      if (t - a.t < C3.contestWindow) {
        keep.push(a);
        continue;
      }
      this.countApproach(a);
    }
    this.approaches = keep;
    if (t < this.measureFrom() || this.mother.edible) {
      return;
    }
    const mt = this.metrics;
    mt.measured += dt;
    const p = this.player;
    const near = new Map<C3Family, { d: number; a: number }>();
    const note = (fam: C3Family, x: number, y: number, r: number): void => {
      const d = len(x - p.x, y - p.y) - r;
      const cur = near.get(fam);
      if (!cur || d < cur.d) {
        near.set(fam, { d, a: Math.atan2(y - p.y, x - p.x) });
      }
    };
    let shots = 0;
    for (const s of this.shots) {
      if (s.alive) {
        shots++;
        note(s.fam, s.x, s.y, s.r);
      }
    }
    let live = shots;
    for (const b of this.bodies) {
      if (b.alive && !b.edible) {
        live++;
        if (this.armed(b, t)) {
          note(b.fam, b.x, b.y, b.d / 2);
        }
      }
    }
    for (const b of this.bands) {
      if (this.bandLive(b, t)) {
        live++;
        const a = this.bandAngle(b, t);
        const u = clamp((p.x - b.px) * Math.cos(a) + (p.y - b.py) * Math.sin(a), 0, C3.bandLen);
        note("scar", b.px + Math.cos(a) * u, b.py + Math.sin(a) * u, C3.scarWidth / 2);
      }
    }
    const bearings = [...near.values()].map((v) => v.a);
    let apart = false;
    for (let i = 0; i < bearings.length && !apart; i++) {
      for (let j = i + 1; j < bearings.length; j++) {
        if (Math.abs(wrapPi(bearings[i] - bearings[j])) >= C3.sourceApart) {
          apart = true;
          break;
        }
      }
    }
    const ph = mt.phases[this.phase];
    if (near.size === 0) {
      mt.noThreat += dt;
      ph.noThreat += dt;
    }
    if (apart) {
      mt.twoSrc += dt;
      ph.twoSrc += dt;
    }
    ph.time += dt;
    ph.shotSum += shots * dt;
    ph.shotMax = Math.max(ph.shotMax, shots);
    ph.liveSum += live * dt;
    ph.liveMax = Math.max(ph.liveMax, live);
  }

  private countApproach(a: Approach): void {
    if (a.counted) {
      this.metrics.approaches++;
      if (a.contested) {
        this.metrics.contested++;
      }
    }
  }

  flushApproaches(): void {
    for (const a of this.approaches) {
      this.countApproach(a);
    }
    this.approaches = [];
  }

  routeOpts(): RouteOpts {
    return {
      hw: this.hw,
      hh: this.hh,
      rc: this.rc,
      bodyR: this.bodyR,
      speed: C3.vetoSpeed * C3.P,
      accel: C3.accel,
      react: C3.vetoReact,
    };
  }

  field(t0: number, horizon: number, cand: C3Cand = emptyCand(), dt: number = C3.vetoDt): C3Field {
    const saved = this.tentative;
    if (cand.moves.length > 0) {
      this.tentative = cand.moves;
    }
    const hz: Array<FieldHazard> = [];
    const margin = this.coreR + C3.vetoMargin;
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
    for (const s of cand.shots) {
      addShot(s);
    }
    for (const b of [...this.bodies, ...cand.bodies]) {
      if (!b.alive || b.edible) {
        continue;
      }
      hz.push({
        clear: b.d / 2 + margin,
        at: (t, out) => {
          this.bodyAt(b, t, out);
          return this.armed(b, t);
        },
      });
      if (!b.fanDone && Number.isFinite(b.fanAt)) {
        for (const s of this.fanShots(b)) {
          addShot(s);
        }
      }
    }
    const bands = [...this.bands.filter((b) => b.alive && b.locked), ...cand.bands];
    for (const b of bands) {
      for (let dist = 8; dist < C3.bandLen; dist += 12) {
        hz.push({
          clear: C3.scarWidth / 2 + margin,
          at: (t, out) => {
            if (t < b.liveAt || t > b.endAt) {
              return false;
            }
            const a = this.bandAngle(b, t);
            out.x = b.px + Math.cos(a) * dist;
            out.y = b.py + Math.sin(a) * dist;
            return dishSd(out.x, out.y, this.hw, this.hh, this.rc) < 0;
          },
        });
      }
    }
    const steps = Math.max(2, Math.round(horizon / dt) + 1);
    const f = new C3Field(
      t0,
      dt,
      steps,
      hz,
      (t, out) => this.motherAt(t, out),
      this.mother.edible ? 0 : this.mother.r + this.bodyR - 3,
    );
    this.tentative = saved;
    return f;
  }

  private routeOk(horizon: number, cand: C3Cand): boolean {
    const p = this.player;
    const f = this.field(this.t, horizon, cand);
    return routeExists(f, { x: p.x, y: p.y, vx: p.vx, vy: p.vy }, this.routeOpts());
  }

  private vetoHorizon(lead: number): number {
    return clamp(lead + 1.4, 1.6, 2);
  }
}

export interface C3PhaseRecord {
  phase: number;
  time: number;
  mean: number;
  max: number;
  liveMean: number;
  liveMax: number;
  noThreat: number;
  twoSource: number;
}

export interface C3RunRecord {
  v: 5;
  proto: "colony3";
  build: string;
  kit: C3KitId;
  seed: number;
  lunge: number;
  recharge: number;
  fight: "full" | "bud";
  startPhase: number;
  result: C3Result;
  duration: number;
  phase: number;
  mass: number;
  size: number;
  capsid: number;
  hitsTotal: number;
  hits: Record<string, number>;
  bites: number;
  lunges: number;
  freeLunges: number;
  bumps: number;
  approaches: number;
  contestedShare: number;
  noThreatShare: number;
  twoSourceShare: number;
  load: Array<C3PhaseRecord>;
  daughtersEaten: number;
  podsEaten: number;
  firstReversal: number;
  firstBite: number;
  veto: C3Veto;
  vetoRate: number;
  orient: string;
  input: string;
  at: string;
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function c3Record(sim: Colony3, orient: string, at: string, input = "sim"): C3RunRecord {
  sim.flushApproaches();
  const m = sim.metrics;
  const meas = Math.max(1e-6, m.measured);
  const veto = m.veto;
  const fired = veto.rotate + veto.drop + veto.postpone;
  let hitsTotal = 0;
  for (const v of Object.values(m.hits)) {
    hitsTotal += v;
  }
  const load: Array<C3PhaseRecord> = [];
  for (const [i, ph] of m.phases.entries()) {
    if (ph.time > 0) {
      load.push({
        phase: i + 1,
        time: r2(ph.time),
        mean: r2(ph.shotSum / ph.time),
        max: ph.shotMax,
        liveMean: r2(ph.liveSum / ph.time),
        liveMax: ph.liveMax,
        noThreat: r2(ph.noThreat / ph.time),
        twoSource: r2(ph.twoSrc / ph.time),
      });
    }
  }
  return {
    v: 5,
    proto: "colony3",
    build: PROTO3_BUILD,
    kit: sim.kit.id,
    seed: sim.seed,
    lunge: sim.cfg.lungeDist,
    recharge: sim.cfg.lungeRecharge,
    fight: sim.cfg.budOnly ? "bud" : "full",
    startPhase: sim.cfg.startPhase + 1,
    result: sim.result,
    duration: r2(sim.endT >= 0 ? sim.endT : sim.t),
    phase: sim.phase + 1,
    mass: r2(sim.mother.mass),
    size: r2(sim.player.d),
    capsid: sim.player.capsid,
    hitsTotal,
    hits: { ...m.hits },
    bites: m.bites,
    lunges: m.lunges,
    freeLunges: m.freeLunges,
    bumps: m.bumps,
    approaches: m.approaches,
    contestedShare: m.approaches > 0 ? r2(m.contested / m.approaches) : -1,
    noThreatShare: r2(m.noThreat / meas),
    twoSourceShare: r2(m.twoSrc / meas),
    load,
    daughtersEaten: m.daughtersEaten,
    podsEaten: m.podsEaten,
    firstReversal: r2(m.firstReversal),
    firstBite: r2(m.firstBite),
    veto: { ...veto },
    vetoRate: veto.checked > 0 ? r2(fired / veto.checked) : 0,
    orient,
    input,
    at,
  };
}
