import { entryPoint, FollowCamera } from "../camera/followCamera.ts";
import type {
  CameraFocus,
  CameraStepOptions,
  CameraTarget,
  CameraTuning,
} from "../camera/followCamera.ts";
import { CueClock, hiddenBudget, reactionBudget } from "../camera/reaction.ts";
import type { CueHit } from "../camera/reaction.ts";
import { clamp, len, TAU } from "../math.ts";
import {
  lungeDir,
  lungeStep,
  rechargeStep,
  reversalTime,
  steerHands,
  stickTarget,
} from "../player/hands.ts";
import type { HandsTuning } from "../player/hands.ts";
import { Rng } from "../rng.ts";
import { seedAt, seedPath, segPointDist } from "./c3feed.ts";
import type { C3Seed, SeedFlight, SeedSeg, Vec } from "./c3feed.ts";
import { C3Field, dishClamp, dishSd, interceptStep, routeExists } from "./c3route.ts";
import type { FieldHazard, RouteOpts, Walker } from "./c3route.ts";

const DEG = Math.PI / 180;

export const PROTO3_BUILD = "c3-feed-14";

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
  scarSpeedCap: 0.55,
  scarWarnMin: 0.8,
  scarWarnPad: 0.25,
  scarAfterSet: 1.7,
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
  glideStroke: 0.75,
  glideStrokeT: 0.8,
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
  seedD: 12,
  seedSpeed: 0.5,
  seedRebound: 0.3,
  seedSteep: 0.5,
  setSizes: [3, 4, 5],
  setFirst: 2.6,
  setWind: 0.4,
  setLife: 6,
  setFade: 0.6,
  setBeat: 3.5,
  setDissolve: 0.5,
  setOffsets: [0, 0.25, 0.5],
  routeTwoGap: 0.35,
  seedApart: 16 * DEG,
  seedPollenApart: 9 * DEG,
  seedPollenBefore: 0.3,
  seedPollenAfter: 0.9,
  pieceNear: [60, 85, 1, 1.6],
  pieceCut: [100, 140, 0.6, 1],
  pieceFar: [130, 160, 1.2, 3.5],
  pieceBank: [50, 140, 3, 5],
  seedTrail: 10,
  rebankNear: 60,
  rebankLane: 30 * DEG,
  rebankSocketPen: 30,
  seedBankFlash: 0.18,
  chevronRate: 1.4,
  pieceRoute: [90, 150, 1.8, 3.2],
  gateSpan: 4.4,
  gateExit: 0.5,
  gateTurns: [8, -8, 16, -16],
  lungeFoodAfter: 0.15,
  swimMid: 1.05,
  swimAmp: 0.2,
  swimStroke: [0.7, 0.9],
  swimEvery: [1.6, 2.4],
  swimFirstRun: 1.1,
  swimTumble: [0.6, 0.8],
  swimTumbleV: 0.3,
  swimTurnLo: 60 * DEG,
  swimTurnHi: 150 * DEG,
  swimPivot: 0.25,
  swimClear: 150,
  swimWallCap: 0.6,
  swimBlocked: 300,
  swimOffTurn: 30,
  swimTell: 0.4,
  swimTellAmp: 0.35,
  swimTellMid: 0.95,
  swimTellRate: 1.6,
  swimEase: 0.08,
  swimSlow: 0.15,
  swimWander: 1.1,
  swimWanderHz: 0.33,
  swimFlee: 2.2,
  swimFleeR: 260,
  swimSeek: 3,
  swimWall: 3.4,
  swimLook: 80,
  swimLookT: 0.7,
  swimHeadOn: 160 * DEG,
  swimHug: 40,
  swimEdge: 6,
  swimRay: 220,
  swimAwayW: 90,
  swimJitter: 20,
  swimChase: 0.9,
  swimTurnMax: 2.8,
  swimDt: 1 / 60,
  swimTail: 0.6,
  swimBend: [0.7, 1.4],
  swimShort: 0.7,
  swimLong: [1, 1.2],
  swimHolds: [0.2, 0.4],
  swimPuffDelay: 0.1,
  swimPush: 0.15,
  swimStartle: 0.8,
  swimStartleT: 0.3,
  swimInsideRun: 1,
  trailWarn: 0.25,
  trailSpeed: 0.35,
  trailLife: 0.9,
  trailSpread: 10 * DEG,
  huntMissNear: 60,
  huntMissFar: 75,
  huntBroadside: 1,
  huntStopsMissed: 3,
  huntRescueSlow: 0.8,
  pollenPuffGap: 0.225,
  cueLead: 1,
  cueDrift: 1,
  huntInsideMax: [110, 210],
  huntInsideGap: [50, 15],
  huntInsideLead: [0, 0.6],
  huntInsideLinger: [0, 1],
  offsetGap: 0.45,
  offsetSpeed: 0.55,
  offsetLife: 1.8,
  offsetStep: 12 * DEG,
  offsetOff: 30 * DEG,
  devourMotes: 40,
  huntFaced: 220,
  huntCrossFirst: 2.5,
  huntCrossEvery: 6,
  huntGuardTurns: [8, -8, 15, -15],
  huntGuardRing: [15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90, 120, -120, 150, -150, 180],
  huntTell: 0.35,
  huntSprayShift: 0.5,
  huntSprayPad: 0.02,
  huntCueMin: 0.6,
  huntFan: [0, 34 * DEG, -34 * DEG, 68 * DEG, -68 * DEG],
  huntSpray: [55 * DEG, 77 * DEG, 99 * DEG],
  huntShotSpeed: 0.65,
  huntLife: 2,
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
  accelT: number;
  brakeT: number;
  gripT: number;
}

export const C3_FRESH: C3Kit = {
  id: "fresh",
  label: "FRESH",
  bite: 0.04,
  capsid: 3,
  lungeCharges: 1,
  dormancy: false,
  accelT: 0.45,
  brakeT: 0.4,
  gripT: 0.2,
};

export const C3_KITS: ReadonlyArray<C3Kit> = [
  C3_FRESH,
  {
    id: "adapted",
    label: "ADAPTED",
    bite: 0.06,
    capsid: 3,
    lungeCharges: 1,
    dormancy: true,
    accelT: 0.3,
    brakeT: 0.26,
    gripT: 0.15,
  },
  {
    id: "evolved",
    label: "EVOLVED",
    bite: 0.09,
    capsid: 5,
    lungeCharges: 2,
    dormancy: true,
    accelT: 0.1,
    brakeT: 0.08,
    gripT: 0.08,
  },
];

const LEGACY_T90 = Math.LN10 / 23;

export function c3Kit(id: string | null | undefined): C3Kit {
  return C3_KITS.find((k) => k.id === id) ?? C3_FRESH;
}

export const C3_CAMERA: CameraTuning = {
  follow: true,
  viewW: C3.dishW,
  viewH: C3.dishH[2],
  knots: [
    { body: 26, zoom: 1.36, past: 24 },
    { body: 28.3, zoom: 1.22, past: 12 },
    { body: 30.3, zoom: 1.1, past: 0 },
    { body: 32, zoom: 1.02, past: 0 },
  ],
  zoomEase: 0.25,
  lag: 0.09,
  lead: 0.14,
  leadMax: 26,
  leadDecay: 0.18,
  velTau: 0.1,
  dashLag: 0.2,
  cueLead: C3.cueLead,
  cueDrift: C3.cueDrift,
  bias: 0.1,
  biasEase: 0.3,
};

export interface C3Config {
  kit: C3KitId;
  camera: CameraTuning;
  lungeDist: number;
  lungeRecharge: number;
  startPhase: number;
  budOnly: boolean;
  feed: boolean;
  accelT: number;
  brakeT: number;
  gripT: number;
}

export interface C3Options {
  camera?: Partial<CameraTuning>;
  grip?: number | "kit";
  feed?: boolean;
  kitHandling?: boolean;
  handling?: number;
  brake?: number;
}

export function colony3Config(
  kit: string | null | undefined,
  lunge?: number,
  recharge?: number,
  phase?: number,
  full = false,
  opts: C3Options = {},
): C3Config {
  const startPhase =
    phase !== undefined && Number.isFinite(phase) ? clamp(Math.round(phase), 0, 2) : 0;
  const k = c3Kit(kit);
  const feed = opts.feed ?? false;
  const kitHandling = opts.kitHandling ?? feed;
  let accelT = kitHandling ? k.accelT : LEGACY_T90;
  let brakeT = kitHandling ? k.brakeT : LEGACY_T90;
  if (opts.handling !== undefined && Number.isFinite(opts.handling)) {
    const h = clamp(opts.handling, 0.05, 1.5);
    brakeT = h * (k.brakeT / k.accelT);
    accelT = h;
  }
  if (opts.brake !== undefined && Number.isFinite(opts.brake)) {
    brakeT = clamp(opts.brake, 0.05, 1.5);
  }
  const grip = opts.grip ?? (kitHandling ? "kit" : 0);
  return {
    kit: k.id,
    camera: { ...C3_CAMERA, ...opts.camera },
    feed,
    gripT:
      grip === "kit" ? k.gripT : Number.isFinite(grip) && grip > 0 ? clamp(grip, 0.03, 1.5) : 0,
    accelT,
    brakeT,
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
  | "stitch"
  | "hunt"
  | "trail";
export type C3Result = "none" | "won" | "lost" | "bud";

export interface C3Shot {
  id: number;
  fam: C3Family;
  shownAt?: number;
  vol?: number;
  cueAt?: number;
  hid?: boolean;
  watch?: boolean;
  held?: boolean;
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
  carried?: boolean;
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
  sweep: number;
  spent: boolean;
  measured: boolean;
}

export interface C3ScarHit {
  t: number;
  warn: number;
  after: number;
  dist: number;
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
  ease?: "lin" | "out" | "stroke";
  strokes?: number;
  path?: SwimPath;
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
  state: "planned" | "shown" | "dropped";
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

export interface C3Carry {
  capsid: number;
  charges: number;
  dormantUsed?: boolean;
  rechargeT?: number;
}

export interface C3Entry {
  capsid: number;
  charges: number;
  rechargeT: number;
  dormantUsed: boolean;
  carried: boolean;
}

function carryCount(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : hi;
}

export function c3Entry(kit: C3Kit, carry: C3Carry | null, recharge: number): C3Entry {
  if (!carry) {
    return {
      capsid: kit.capsid,
      charges: kit.lungeCharges,
      rechargeT: 0,
      dormantUsed: false,
      carried: false,
    };
  }
  const charges = carryCount(carry.charges, 0, kit.lungeCharges);
  const part = carry.rechargeT ?? 0;
  return {
    capsid: carryCount(carry.capsid, 1, kit.capsid),
    charges,
    rechargeT:
      charges < kit.lungeCharges && Number.isFinite(part)
        ? clamp(part, 0, Math.max(0, recharge - 1e-3))
        : 0,
    dormantUsed: carry.dormantUsed === true,
    carried: true,
  };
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
  | {
      type: "eat";
      kind: "scrap" | "daughter" | "pod" | "fan" | "morsel";
      x: number;
      y: number;
    }
  | { type: "set"; x: number; y: number }
  | { type: "throw"; x: number; y: number }
  | { type: "reabsorb"; x: number; y: number }
  | { type: "hunt"; x: number; y: number }
  | { type: "devour"; x: number; y: number; motes: Array<Vec> }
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
  hidden: number;
}

export type C3RailKind = "mother" | "food" | "volley" | "sweep";

export interface C3RailCue {
  kind: C3RailKind;
  x: number;
  y: number;
  key: number;
  edible: boolean;
  sweep?: number;
}

export interface C3CamLog {
  suppressed: number;
  held: number;
  heldMarks: number;
  deferred: number;
  pre: number;
  off: number;
  phasePre: Array<number>;
  phaseOff: Array<number>;
  shotN: number;
  shotOff: number;
  seedN: number;
  seedOff: number;
  setHidden: number;
  absences: number;
  maxAbsence: number;
  offHits: number;
  blind: number;
  hits: Array<CueHit>;
}

export interface C3CamRecord {
  mode: "follow" | "fixed";
  suppressed: number;
  held: number;
  heldMarks: number;
  cueLead: number;
  cueDrift: number;
  deferred: number;
  phaseOff: Array<number>;
  shotOff: number;
  seedOff: number;
  setHidden: number;
  withheld: number;
  knots: Array<number>;
  past: Array<number>;
  lag: number;
  lead: number;
  bias: number;
  zoom: number;
  offShare: number;
  absences: number;
  maxAbsence: number;
  offHits: number;
  blind: number;
  minCue: number;
  hits: Array<CueHit>;
}

export interface C3Metrics {
  cam: C3CamLog;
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
  morsels: { thrown: number; eaten: number; reabsorbed: number; contested: number };
  lungeFood: number;
  sets: Array<C3SetLog>;
  hunt: C3HuntLog | null;
  phaseHits: Array<number>;
  feedGate: { checked: number; rotated: number; sealed: number; rebanked: number };
  scarHits: Array<C3ScarHit>;
  scarSpeeds: Array<number>;
  scarInCatch: number;
}

export interface C3SetLog {
  phase: number;
  n: number;
  origin: string;
  thrown: number;
  eaten: number;
  reabsorbed: number;
  firstCatch: number;
}

export interface C3HuntReach {
  firstOpen: number;
  rescued: number;
  insideFirst: number;
  insideOpen: number;
  trailSkipped: number;
  pollenShifted: number;
  sprayShifted: number;
  spraySkipped: number;
  pressed: number;
  admitted: number;
  lost: number;
}

export interface C3HuntLog {
  reach: C3HuntReach;
  start: number;
  end: number;
  hits: number;
  bursts: number;
  lunges: number;
  byLunge: boolean;
  faced: number;
  tumbles: number;
  reachable: number;
  firstReach: number;
  unsolved: number;
  thinned: number;
  holds: number;
  burstCut: number;
  hitsCarried: number;
  hitsNew: number;
  broadsides: number;
  insideCuts: number;
  caught: string;
  time: number;
  liveSum: number;
  liveMax: number;
}

export interface C3Set {
  id: number;
  phase: number;
  n: number;
  tellAt: number;
  releaseAt: number;
  snapX: number;
  snapY: number;
  log: C3SetLog;
}

export interface C3Tumble {
  id: number;
  runAt: number;
  at: number;
  end: number;
  kind: number;
  inside: boolean;
  turnIn: number;
  x: number;
  y: number;
  shown: boolean;
  noted: boolean;
  counted: boolean;
}

export interface SwimState {
  t: number;
  x: number;
  y: number;
  h: number;
  v: number;
  phase: number;
}

export interface SwimPath {
  t0: number;
  dt: number;
  xs: Float64Array;
  ys: Float64Array;
  hs: Float64Array;
  vs: Float64Array;
  us: Float64Array;
}

export interface C3Span {
  t0: number;
  t1: number;
}

export interface C3SwimPose {
  h: number;
  v: number;
  u: number;
  mode: "run" | "tell" | "tumble";
  k: number;
  turn: number;
}

interface SwimOpts {
  run: number;
  tumble: number;
  stroke: number;
  turn: number;
  sign: number;
  wander: number;
  bias: number;
  inside: boolean;
  hold: number;
  startle: boolean;
  pivot: number;
  slow: number;
  press: number;
}

interface RailKeys {
  path: Set<number>;
  held: Set<number>;
}

interface TurnPick {
  sign: number;
  turn: number;
}

interface SwimSeg {
  t0: number;
  runAt: number;
  at: number;
  end: number;
  x: number;
  y: number;
  inside: boolean;
  turn: number;
  strokes: Array<number>;
  path: SwimPath;
  move: Move;
}

interface PieceSpec {
  dLo: number;
  dHi: number;
  tLo: number;
  tHi: number;
  side: number;
  bank: boolean;
  socket?: boolean;
}

interface PiecePick {
  a: number;
  ox: number;
  oy: number;
  off: number;
  segs: Array<SeedSeg>;
  route: number;
  qx: number;
  qy: number;
  tq: number;
  ex: number;
  ey: number;
  pen: number;
  bank?: boolean;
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

function strokeEase(v: number, n: number): number {
  return v - (C3.glideStroke * Math.sin(TAU * n * v)) / (TAU * n);
}

function strokeU(ph: number): number {
  const f = ph - Math.floor(ph);
  return f < 0.25 ? smooth(f / 0.25) : 1 - smooth((f - 0.25) / 0.75);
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
  return {
    id: 0,
    fam,
    x0,
    y0,
    a,
    v,
    turn,
    t0,
    life,
    r,
    x: x0,
    y: y0,
    alive: false,
    carried: false,
  };
}

function spec(q: ReadonlyArray<number>, side: number, bank: boolean, shift = 0): PieceSpec {
  return { dLo: q[0], dHi: q[1], tLo: q[2] + shift, tHi: q[3] + shift, side, bank };
}

function emptyCand(): C3Cand {
  return { shots: [], bodies: [], bands: [], moves: [] };
}

export class Colony3 {
  readonly cfg: C3Config;
  readonly kit: C3Kit;
  readonly seed: number;
  readonly entry: C3Entry;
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
  seeds: Array<C3Seed> = [];
  set: C3Set | null = null;
  hunt: C3HuntLog | null = null;
  tumbles: Array<C3Tumble> = [];
  devoured = false;
  private swimEnd: SwimState = { t: 0, x: 0, y: 0, h: 0, v: 0, phase: 0 };
  private puffKind = 0;
  private huntNear = false;
  private huntMisses = 0;
  private broadsideNext = false;
  private insideNext = false;
  private insideMissed = 0;
  private tumblesMissed = 0;
  private sprayAt = -1;
  private swimPrev: SwimPath | null = null;
  readonly flight: SeedFlight = {
    v0: C3.seedSpeed * C3.P,
    v1: C3.seedRebound * C3.P,
    life: C3.setLife,
    steep: C3.seedSteep,
  };
  private setNext: number = C3.setFirst;
  private lastRelease = -1;
  private setCount = 0;
  private budSets = 0;
  private lastCatches: Array<Vec> = [];
  private easySide = 1;
  private hist: Array<{ t: number; x: number; y: number }> = [];
  private lungeFed = false;
  private lungeEndT = Number.NEGATIVE_INFINITY;
  private prevX = 0;
  private prevY = 0;
  readonly cam: FollowCamera;
  private readonly cues = new CueClock();
  private readonly hidden = new Set<number>();
  private absentAt = -1;
  rail: Array<C3RailCue> = [];

  constructor(cfg: C3Config, seed: number, carry: C3Carry | null = null) {
    this.cfg = cfg;
    this.kit = c3Kit(cfg.kit);
    this.seed = seed;
    this.entry = c3Entry(this.kit, carry, cfg.lungeRecharge);
    this.rng = new Rng(seed);
    this.cam = new FollowCamera(cfg.camera);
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
      capsid: this.entry.capsid,
      maxCapsid: this.kit.capsid,
      charges: this.entry.charges,
      rechargeT: this.entry.rechargeT,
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
      dormantUsed: this.entry.dormantUsed,
      lastMoveX: 0,
      lastMoveY: -1,
    };
    this.metrics = {
      cam: {
        suppressed: 0,
        held: 0,
        heldMarks: 0,
        deferred: 0,
        pre: 0,
        off: 0,
        phasePre: [0, 0, 0, 0],
        phaseOff: [0, 0, 0, 0],
        shotN: 0,
        shotOff: 0,
        seedN: 0,
        seedOff: 0,
        setHidden: 0,
        absences: 0,
        maxAbsence: 0,
        offHits: 0,
        blind: 0,
        hits: [],
      },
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
      veto: {
        checked: 0,
        pinned: 0,
        rotate: 0,
        drop: 0,
        postpone: 0,
        unsolved: 0,
        capTrim: 0,
        hidden: 0,
      },
      morsels: { thrown: 0, eaten: 0, reabsorbed: 0, contested: 0 },
      lungeFood: 0,
      sets: [],
      hunt: null,
      phaseHits: [0, 0, 0],
      feedGate: { checked: 0, rotated: 0, sealed: 0, rebanked: 0 },
      scarHits: [],
      scarSpeeds: [],
      scarInCatch: 0,
    };
    if (cfg.feed) {
      this.easySide = this.rng.chance(0.5) ? 1 : -1;
    }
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
    this.cam.reset(this.camTarget(), this);
  }
  setViewFloor(zoom: number): void {
    this.cam.floor = zoom;
    this.cam.reset(this.camTarget(), this);
  }

  private camTarget(): CameraTarget {
    const p = this.player;
    return {
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      body: p.d,
      dash: p.lungeT >= 0 || p.kickT >= 0,
    };
  }

  private stepCamera(dt: number): void {
    const m = this.mother;
    const opts: CameraStepOptions = {};
    if (this.hunt) {
      if (!this.devoured) {
        const framed = this.cam.inside(m.x, m.y, m.r);
        opts.focus = [{ x: m.x, y: m.y, margin: m.r }];
        if (!framed) {
          opts.zoom = 1;
          opts.noLead = true;
        }
      }
    } else if (!m.edible) {
      const focus: Array<CameraFocus> = [{ x: m.x, y: m.y, margin: 4 }];
      if (this.setCount <= 1) {
        const p = this.player;
        let best: C3Seed | null = null;
        for (const sd of this.seeds) {
          if (
            sd.state === "fly" &&
            (!best || len(sd.x - p.x, sd.y - p.y) < len(best.x - p.x, best.y - p.y))
          ) {
            best = sd;
          }
        }
        if (best) {
          focus.push({ x: best.x, y: best.y, margin: 6 });
        }
      }
      opts.focus = focus;
    }
    this.cam.step(dt, this.camTarget(), this, opts);
  }

  private railKey(s: C3Shot): number {
    return s.vol ?? -Math.round(s.t0 * 1000) - 1;
  }

  private buildRail(): RailKeys {
    const cam = this.cam;
    const t = this.t;
    const rect = cam.rect();
    const rail: Array<C3RailCue> = [];
    const keys = new Set<number>();
    const held = new Set<number>();
    const best = new Map<number, { x: number; y: number; time: number }>();
    const consider = (s: C3Shot, x: number, y: number, a: number): void => {
      if (cam.inside(x, y, -s.r)) {
        return;
      }
      const e = entryPoint(rect, x, y, Math.cos(a), Math.sin(a));
      if (!e) {
        return;
      }
      const time = Math.max(0, s.t0 - t) + e.u / Math.max(1, s.v);
      if (time > s.t0 + s.life - t) {
        return;
      }
      const key = this.railKey(s);
      const cur = best.get(key);
      if (!cur || time < cur.time) {
        best.set(key, { x: e.x, y: e.y, time });
      }
    };
    for (const s of this.queued) {
      if (s.shownAt !== undefined && s.shownAt <= t) {
        consider(s, s.x0, s.y0, s.a);
      }
    }
    for (const s of this.shots) {
      if (s.alive) {
        consider(s, s.x, s.y, s.a + s.turn * (t - s.t0));
      }
    }
    for (const [key, e] of best) {
      rail.push({ kind: "volley", x: e.x, y: e.y, key, edible: false });
      keys.add(key);
    }
    const lead = this.cfg.camera.cueLead ?? C3.cueLead;
    const drift = this.cfg.camera.cueDrift ?? C3.cueDrift;
    if (this.cfg.camera.follow && lead > 0) {
      const look = reactionBudget(this.reverseTime()) + lead;
      for (const s of this.shots) {
        const key = this.railKey(s);
        if (!s.alive || keys.has(key) || cam.inside(s.x, s.y, -s.r)) {
          s.watch = false;
          continue;
        }
        if (held.has(key)) {
          continue;
        }
        s.watch = this.riskTau(s, s.watch ? look + lead : look, drift) >= 0;
        if (s.watch) {
          held.add(key);
          const x = clamp(s.x, rect.x0, rect.x1);
          const y = clamp(s.y, rect.y0, rect.y1);
          rail.push({ kind: "volley", x, y, key, edible: false });
        }
      }
    }
    for (const b of this.bodies) {
      if (!b.alive || b.edible || !this.armed(b, t) || cam.inside(b.x, b.y, -b.d / 2)) {
        continue;
      }
      const gx = Math.max(0, rect.x0 - b.x, b.x - rect.x1);
      const gy = Math.max(0, rect.y0 - b.y, b.y - rect.y1);
      if (b.state === "out" || len(gx, gy) <= C3.lungeDist + b.d) {
        rail.push({ kind: "volley", x: b.x, y: b.y, key: b.id, edible: false });
        keys.add(b.id);
      }
    }
    for (const b of this.bands) {
      if (b.alive && t >= b.blushAt && t < b.endAt && !cam.inside(b.px, b.py, -C3.scarWidth)) {
        const sweep = this.bandAngle(b, t) + (b.dir * Math.PI) / 2;
        rail.push({ kind: "sweep", x: b.px, y: b.py, key: b.id, edible: false, sweep });
        keys.add(b.id);
      }
    }
    const m = this.mother;
    if (!this.devoured && !cam.inside(m.x, m.y, -m.r * 0.4)) {
      rail.push({ kind: "mother", x: m.x, y: m.y, key: 0, edible: m.edible });
    }
    const p = this.player;
    let near: C3Seed | null = null;
    let all = true;
    for (const sd of this.seeds) {
      if (sd.state !== "fly") {
        continue;
      }
      if (cam.inside(sd.x, sd.y)) {
        all = false;
        break;
      }
      if (!near || len(sd.x - p.x, sd.y - p.y) < len(near.x - p.x, near.y - p.y)) {
        near = sd;
      }
    }
    if (all && near) {
      rail.push({ kind: "food", x: near.x, y: near.y, key: near.id, edible: true });
    }
    this.rail = rail;
    return { path: keys, held };
  }

  private trackCues(dt: number): void {
    const cam = this.cam;
    const t = this.t;
    const railed = this.buildRail();
    const note = (id: number, seen: boolean): void => {
      this.cues.update(id, t, seen);
      if (!seen) {
        this.hidden.add(id);
      }
    };
    const shot = (s: C3Shot, seen: boolean): void => {
      if (!seen) {
        s.cueAt = undefined;
        s.hid = true;
      } else if (s.cueAt === undefined) {
        s.cueAt = t;
      }
    };
    for (const s of this.queued) {
      if (s.shownAt !== undefined && s.shownAt <= t) {
        shot(s, cam.inside(s.x0, s.y0, -s.r - 4) || railed.path.has(this.railKey(s)));
      }
    }
    const need = reactionBudget(this.reverseTime());
    for (const s of this.shots) {
      if (!s.alive) {
        continue;
      }
      const seen = cam.inside(s.x, s.y, -s.r);
      const key = this.railKey(s);
      const cued = railed.path.has(key);
      const held = railed.held.has(key);
      if (!seen && !cued && this.cfg.camera.follow) {
        const tau = this.riskTau(s, need);
        if (tau >= 0) {
          const age = held && s.cueAt !== undefined ? t - s.cueAt : 0;
          if (age + tau < need) {
            this.dropHidden(s);
            continue;
          }
          if (!s.held) {
            s.held = true;
            this.metrics.cam.held++;
          }
        }
      }
      shot(s, seen || cued || held);
    }
    for (const b of this.bodies) {
      if (b.alive && !b.edible) {
        note(b.id, cam.inside(b.x, b.y, -b.d / 2) || railed.path.has(b.id));
      }
    }
    for (const b of this.bands) {
      if (b.alive && t >= b.blushAt) {
        note(b.id, cam.inside(b.px, b.py, -C3.scarWidth) || railed.path.has(b.id));
      }
    }
    const m = this.mother;
    const mc = this.metrics.cam;
    const ph = this.hunt ? 3 : this.phase;
    const counted = t >= this.measureFrom();
    if (counted) {
      mc.heldMarks += railed.held.size * dt;
      mc.phasePre[ph] = (mc.phasePre[ph] ?? 0) + dt;
      if (!this.devoured && !cam.inside(m.x, m.y)) {
        mc.phaseOff[ph] = (mc.phaseOff[ph] ?? 0) + dt;
      }
      for (const s of this.shots) {
        if (s.alive) {
          mc.shotN++;
          mc.shotOff += cam.inside(s.x, s.y, -s.r) ? 0 : 1;
        }
      }
      let flying = 0;
      let hiddenSeeds = 0;
      for (const sd of this.seeds) {
        if (sd.state === "fly") {
          flying++;
          hiddenSeeds += cam.inside(sd.x, sd.y) ? 0 : 1;
        }
      }
      mc.seedN += flying;
      mc.seedOff += hiddenSeeds;
      if (flying > 0 && hiddenSeeds === flying) {
        mc.setHidden += dt;
      }
    }
    if (!this.hunt && !m.edible && counted) {
      mc.pre += dt;
    }
    if (!this.hunt && !m.edible) {
      const seen = cam.inside(m.x, m.y);
      if (!seen && counted) {
        mc.off += dt;
      }
      if (!seen && this.absentAt < 0) {
        this.absentAt = t;
        mc.absences++;
      } else if (seen && this.absentAt >= 0) {
        mc.maxAbsence = Math.max(mc.maxAbsence, r2(t - this.absentAt));
        this.absentAt = -1;
      }
    } else if (this.absentAt >= 0) {
      mc.maxAbsence = Math.max(mc.maxAbsence, r2(t - this.absentAt));
      this.absentAt = -1;
    }
  }

  private noteCue(id: number, src: string, aimed: boolean): void {
    if (this.hidden.has(id)) {
      this.noteCueAge(this.cues.age(id, this.t), src, aimed);
    }
  }

  private noteShotCue(s: C3Shot, src: string): void {
    if (s.hid) {
      this.noteCueAge(s.cueAt === undefined ? 0 : this.t - s.cueAt, src, false);
    }
  }

  private noteCueAge(cue: number, src: string, aimed: boolean): void {
    const mc = this.metrics.cam;
    const rev = this.reverseTime();
    const need = aimed ? hiddenBudget(rev) : reactionBudget(rev);
    mc.offHits++;
    if (cue < need) {
      mc.blind++;
    }
    if (mc.hits.length < 40) {
      mc.hits.push({ t: r2(this.t), src, cue: r2(cue), need: r2(need) });
    }
  }

  private skipTo(phase: number): void {
    const mass = C3.breaks[phase - 1];
    this.mother.mass = mass;
    this.mother.r = this.motherR();
    this.released = growthBudget(1 - mass);
    this.player.food = this.cfg.feed ? this.released : this.released * 0.85;
    this.setNext = C3.entrance + 1.6;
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
    if (m.path) {
      const w = m.path;
      const f = clamp((t - w.t0) / w.dt, 0, w.xs.length - 1);
      const k = Math.min(w.xs.length - 2, Math.floor(f));
      const u = f - k;
      out.x = w.xs[k] + (w.xs[k + 1] - w.xs[k]) * u;
      out.y = w.ys[k] + (w.ys[k + 1] - w.ys[k]) * u;
      return;
    }
    const v = clamp((t - m.t0) / (m.t1 - m.t0), 0, 1);
    const u =
      m.ease === "lin"
        ? v
        : m.ease === "out"
          ? 1 - (1 - v) * (1 - v)
          : m.ease === "stroke"
            ? smooth(strokeEase(v, m.strokes ?? 1))
            : smooth(v);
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
    return b.a0 + b.dir * b.sweep * u;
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
    const seam = this.cfg.feed ? null : this.seamTarget(x, y, dx, dy);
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
    this.stepCamera(dt);
    this.schedule();
    this.stepVolleys();
    this.stepBands();
    this.stepBodies();
    this.stepSets();
    this.spawnQueued();
    this.moveShots();
    this.stepFood(dt);
    this.checkGrowth();
    this.feed();
    if (this.result !== "none") {
      return;
    }
    this.trackCues(dt);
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
    if (this.hunt && this.hunt.end < 0) {
      this.hunt.end = this.t;
    }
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
    this.prevX = p.x;
    this.prevY = p.y;
    p.recovery = Math.max(0, p.recovery - dt);
    p.grace = Math.max(0, p.grace - dt);
    const h = this.hands();
    if (rechargeStep(p, h, dt)) {
      this.emit({ type: "ready" });
    }
    if (input.lunge && p.lungeT < 0 && p.charges > 0 && this.t >= C3.entrance) {
      this.startLunge(input);
    }
    if (p.lungeT >= 0) {
      const T = C3.lungeTime;
      lungeStep(p, h, dt);
      if (dishClamp(p, this.hw, this.hh, this.rc, this.bodyR)) {
        p.lungeT = T;
      }
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      const dd = len(dx, dy) || 1;
      if (dd <= m.r + this.bodyR && !m.edible) {
        if (this.cfg.feed) {
          this.touchMother(dx / dd, dy / dd);
        } else {
          this.contact(dx / dd, dy / dd, input);
          return;
        }
      }
      if (p.lungeT >= T) {
        this.endLunge();
      }
    } else {
      const tgt = stickTarget(input, h);
      steerHands(p, tgt.x, tgt.y, h, dt);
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
        if (this.cfg.feed && dd < minD - 0.25) {
          this.touchMother(nx, ny);
        }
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
    this.hist.push({ t: this.t, x: p.x, y: p.y });
    while (this.hist.length > 0 && this.t - this.hist[0].t > C3.contestWindow + 0.05) {
      this.hist.shift();
    }
  }

  private touchMother(nx: number, ny: number): void {
    const p = this.player;
    const m = this.mother;
    if (p.lungeT >= 0) {
      this.endLunge();
    }
    p.x = m.x + nx * (m.r + this.bodyR + 0.5);
    p.y = m.y + ny * (m.r + this.bodyR + 0.5);
    p.vx = 0;
    p.vy = 0;
    p.kickX = nx * C3.kick;
    p.kickY = ny * C3.kick;
    p.kickT = 0;
    p.kickSteer = false;
    this.metrics.bumps++;
    this.emit({ type: "bump", x: m.x + nx * m.r, y: m.y + ny * m.r, nx, ny });
    if (p.recovery <= 0 && p.grace <= 0) {
      this.hurt("mother");
    }
  }

  private startLunge(input: C3Input): void {
    const p = this.player;
    const dir = lungeDir(p, input);
    let dx = dir.x;
    let dy = dir.y;
    if (this.cfg.feed) {
      p.lungeT = 0;
      p.lungeX = dx;
      p.lungeY = dy;
      p.lungeSeam = false;
      p.kickT = -1;
      p.charges--;
      this.metrics.lunges++;
      this.lungeFed = false;
      if (this.hunt) {
        this.hunt.lunges++;
      }
      this.emit({ type: "lunge", x: p.x, y: p.y, dx, dy, seam: false });
      return;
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
    this.lungeEndT = this.t;
    if (this.cfg.feed) {
      const sp = len(p.vx, p.vy);
      if (sp > C3.P) {
        p.vx *= C3.P / sp;
        p.vy *= C3.P / sp;
      }
      return;
    }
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
    this.massChanged();
  }

  private massChanged(): void {
    const m = this.mother;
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

  private crossed(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    window: number,
    from: number = this.t,
  ): boolean {
    const t0 = from;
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
    if (this.hunt) {
      this.scheduleHunt(t);
      this.scheduleHuntFire(t);
      return;
    }
    if (this.mother.edible) {
      return;
    }
    if (this.cfg.feed && !this.set && t >= this.setNext) {
      this.planSet(t);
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
        const blush = this.planScar(t);
        this.splitNext = blush + C3.scarLock + this.scarLead() + C3.scarRest;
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

  private scheduleHuntFire(t: number): void {
    if (t >= this.nextPollen - C3.pollenWind) {
      this.planPollen(this.puffClear(this.nextPollen), C3.pollenWind);
      this.nextPollen += C3.pollenEvery[2];
    }
    if (this.crossNext >= 0 && t >= this.crossNext - C3.crossWind) {
      this.planCross(this.crossNext, true);
      this.crossNext += C3.huntCrossEvery;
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

  private puffClear(fire: number): number {
    const h = this.hunt;
    if (!h) {
      return fire;
    }
    const puffs: Array<number> = this.sprayAt >= 0 ? [this.sprayAt] : [];
    for (const tb of this.tumbles) {
      const p0 = tb.at + C3.swimPuffDelay;
      puffs.push(p0);
      if (tb.kind === 2) {
        puffs.push(p0 + C3.offsetGap);
      }
    }
    let at = fire;
    for (let k = 0; k < 4; k++) {
      const hit = puffs.find((pf) => Math.abs(at - pf) < C3.pollenPuffGap);
      if (hit === undefined) {
        break;
      }
      at = hit + C3.pollenPuffGap;
    }
    if (at !== fire) {
      h.reach.pollenShifted++;
    }
    return at;
  }

  private planPollen(fire: number, wind: number): void {
    const n = this.pollenCount === 0 ? 9 : this.rng.int(10, 11);
    this.pollenCount++;
    const slots = C3.pollenSlots;
    const gap = slots - n;
    let start = this.rng.int(0, slots - 1);
    if (this.hunt) {
      this.motherAt(fire, this.tmp);
      const b = Math.atan2(this.player.y - this.tmp.y, this.player.x - this.tmp.x);
      const k = Math.round((wrapPi(b - this.ringA) / TAU) * slots - (gap - 1) / 2);
      start = (((k + this.rng.int(-1, 1)) % slots) + slots) % slots;
    }
    const angles: Array<number> = [];
    for (let i = 0; i < slots; i++) {
      if ((i - start + slots) % slots < gap) {
        continue;
      }
      angles.push(this.ringA + (i / slots) * TAU);
    }
    this.ringA = wrapPi(this.ringA + C3.pollenTurn);
    if (this.cfg.feed) {
      const rot = this.pollenOffset(fire, angles);
      for (const [i, a] of angles.entries()) {
        angles[i] = a + rot;
      }
    }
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

  private planCross(fire: number, hunt = false): void {
    const s = this.crossSide;
    this.crossSide = 1 - s;
    const p = this.player;
    if (!hunt) {
      this.snapX = p.x;
      this.snapY = p.y;
      this.snapNext = fire + C3.crossGap + C3.snapAfter;
      this.glideNext = fire + C3.glideAfter;
    }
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
      {
        t0: fire,
        t1,
        drift: null,
        ax,
        ay,
        bx,
        by,
        ease: "stroke",
        strokes: Math.max(1, Math.round(dur / C3.glideStrokeT)),
      },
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

  hands(): HandsTuning {
    const c = this.cfg;
    return {
      speed: C3.P,
      curve: C3.stickCurve,
      accelT: c.accelT,
      brakeT: c.brakeT,
      gripT: c.gripT,
      lungeTime: C3.lungeTime,
      lungeDist: c.lungeDist,
      recharge: c.lungeRecharge,
      charges: this.kit.lungeCharges,
    };
  }

  reverseTime(): number {
    return reversalTime(this.hands());
  }

  scarLead(): number {
    return Math.max(C3.scarWarnMin, C3.vetoReact + this.reverseTime() + C3.scarWarnPad);
  }

  private scarClearAt(live: number, end: number): number {
    const quiet = (rel: number): boolean => end < rel || live >= rel + C3.scarAfterSet;
    let at = live;
    if (this.lastRelease >= 0 && !quiet(this.lastRelease)) {
      at = Math.max(at, this.lastRelease + C3.scarAfterSet);
    }
    const next = this.set ? -1 : Math.max(this.t, this.setNext) + C3.setWind;
    if (Number.isFinite(next) && next >= 0 && !quiet(next)) {
      at = Math.max(at, next + C3.scarAfterSet);
    }
    return at;
  }

  private planScar(t: number): number {
    if (this.bands.some((b) => b.alive)) {
      return t;
    }
    const slot = this.rng.chance(0.5) ? 0 : 1;
    const hh = C3.dishH[this.phase] / 2;
    const lead = C3.scarLock + this.scarLead();
    const live = this.scarClearAt(t + lead, t + lead + C3.scarDur);
    const blush = live - lead;
    this.bands.push({
      id: this.nextId++,
      slot,
      px: (slot === 0 ? -1 : 1) * this.hw,
      py: clamp(this.player.y + this.rng.range(-60, 60), -hh + 60, hh - 60),
      a0: 0,
      dir: this.rng.chance(0.5) ? 1 : -1,
      blushAt: blush,
      lockAt: blush + C3.scarLock,
      liveAt: live,
      endAt: live + C3.scarDur,
      locked: false,
      postponed: false,
      alive: true,
      sweep: C3.scarSweep,
      spent: false,
      measured: false,
    });
    return blush;
  }

  private holdScarsFor(rel: number): void {
    const t = this.t;
    const until = rel + C3.scarAfterSet;
    for (const b of this.bands) {
      if (!b.alive || t >= b.liveAt || b.liveAt >= until || b.endAt < rel) {
        continue;
      }
      const d = until - b.liveAt;
      if (t < b.blushAt) {
        b.blushAt += d;
        b.lockAt += d;
      }
      b.liveAt += d;
      b.endAt += d;
    }
  }

  private stepVolleys(): void {
    const t = this.t;
    const keep: Array<C3Volley> = [];
    for (const v of this.volleys) {
      if (v.state === "planned" && t >= v.show) {
        this.showVolley(v);
      }
      if (v.state === "dropped") {
        continue;
      }
      if (v.state === "shown" && t >= v.fire) {
        this.anchorAt(v.anchor, v.slot, t, this.tmp);
        if (v.fam === "hunt" && this.hunt) {
          this.hunt.bursts++;
          const p = this.player;
          if (len(p.x - this.tmp.x, p.y - this.tmp.y) <= C3.huntFaced) {
            this.hunt.faced++;
          }
        }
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
    if (v.fam === "hunt" && this.cfg.camera.follow && !this.devoured) {
      const m = this.mother;
      if (!this.cam.inside(m.x, m.y, m.r * 0.5)) {
        this.metrics.cam.deferred++;
        if (!v.postponed) {
          v.postponed = true;
          v.show += C3.vetoPostpone;
          v.fire += C3.vetoPostpone;
        } else {
          v.state = "dropped";
          if (this.hunt) {
            this.hunt.burstCut++;
          }
        }
        return;
      }
    }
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
    let watch: Array<C3Span> | null = null;
    if (
      this.hunt &&
      (v.fam === "pollen" || v.fam === "cross" || v.fam === "hunt" || v.fam === "trail")
    ) {
      const wins = this.tumbleWindows(this.t + 0.1);
      watch = wins.length > 0 && this.touchIn(wins) ? wins : null;
      const kept = watch ? this.huntGuard(v, pick, horizon, watch) : pick;
      if (kept === "delay") {
        v.postponed = true;
        v.show += C3.vetoPostpone;
        v.fire += C3.vetoPostpone;
        return;
      }
      if (!kept) {
        v.state = "dropped";
        if (v.fam === "hunt") {
          this.hunt.burstCut++;
        } else {
          this.hunt.thinned++;
        }
        return;
      }
      pick = kept;
    }
    v.state = "shown";
    pick = this.withholdHidden(pick);
    for (const sh of pick.shots) {
      sh.shownAt = this.t;
      sh.vol = v.id;
    }
    if (v.rot !== 0) {
      v.angles = v.angles.map((a) => a + v.rot);
      const ga = Math.atan2(v.gy, v.gx) + v.rot;
      v.gx = Math.cos(ga);
      v.gy = Math.sin(ga);
    }
    this.accept(pick);
    if (watch && this.hunt) {
      this.hunt.reach.admitted++;
      if (!this.touchIn(watch)) {
        this.hunt.reach.lost++;
      }
    }
  }

  private huntGuard(
    v: C3Volley,
    pick: C3Cand,
    horizon: number,
    wins: ReadonlyArray<C3Span>,
  ): C3Cand | "delay" | null {
    if (this.touchIn(wins, pick)) {
      return pick;
    }
    const turns =
      v.fam === "pollen" ? C3.huntGuardRing : v.fam === "trail" ? v.turns : C3.huntGuardTurns;
    for (const d of turns) {
      const rot = v.rot + d * DEG;
      const c = v.make(rot, -1);
      if (this.routeOk(horizon, c) && this.touchIn(wins, c)) {
        v.rot = rot;
        return c;
      }
    }
    if (v.fam !== "cross") {
      for (const i of this.dropOrder(pick)) {
        const c = v.make(v.rot, i);
        if (this.routeOk(horizon, c) && this.touchIn(wins, c)) {
          return c;
        }
      }
    }
    if (v.fam === "pollen") {
      return v.postponed ? pick : "delay";
    }
    return null;
  }

  private withholdHidden(c: C3Cand): C3Cand {
    if (!this.cfg.camera.follow || c.shots.length === 0) {
      return c;
    }
    const keep = c.shots.filter((s) => !this.blindRisk(s));
    if (keep.length === c.shots.length) {
      return c;
    }
    this.metrics.veto.hidden += c.shots.length - keep.length;
    return { ...c, shots: keep };
  }

  private dropHidden(s: C3Shot): void {
    s.alive = false;
    this.metrics.cam.suppressed++;
  }

  private riskTau(s: C3Shot, horizon: number, drift = 0): number {
    const p = this.player;
    const reach = this.coreR + s.r + C3.lungeDist;
    const free = drift * C3.P;
    const close = (Math.abs(s.v) + len(p.vx, p.vy) + free) * horizon + reach;
    if (len(s.x - p.x, s.y - p.y) > close) {
      return -1;
    }
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let tau = 0; tau < horizon; tau += 0.04) {
      if (
        shotAt(s, this.t + tau, w) &&
        len(w.x - (p.x + p.vx * tau), w.y - (p.y + p.vy * tau)) <= reach + free * tau
      ) {
        return tau;
      }
    }
    return -1;
  }

  private blindRisk(s: C3Shot): boolean {
    if (this.cam.inside(s.x0, s.y0, -s.r - 4)) {
      return false;
    }
    const need = reactionBudget(this.reverseTime());
    const p = this.player;
    const reach = this.coreR + s.r;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let tau = Math.max(0, s.t0 - this.t); tau < need; tau += 0.02) {
      if (shotAt(s, this.t + tau, w) && len(w.x - p.x, w.y - p.y) - reach <= C3.P * tau) {
        return true;
      }
    }
    return false;
  }

  private accept(c: C3Cand): void {
    this.moves.push(...c.moves);
    for (const s of [...c.shots].sort((a, b) => a.t0 - b.t0)) {
      if (!this.capRoom(s)) {
        this.metrics.veto.capTrim++;
        continue;
      }
      this.queued.push(s);
    }
    this.queued.sort((a, b) => a.t0 - b.t0);
    this.bodies.push(...c.bodies);
    this.bands.push(...c.bands);
  }

  private capRoom(s: C3Shot): boolean {
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    const checks = [s.t0];
    for (const q of this.queued) {
      if (q.t0 > s.t0 && q.t0 <= s.t0 + s.life) {
        checks.push(q.t0);
      }
    }
    for (const t of checks) {
      const alive =
        shotAt(s, t, w) && (t - s.t0 <= 0.3 || dishSd(w.x, w.y, this.hw, this.hh, this.rc) <= s.r);
      if (alive && this.projectedLive(t) >= C3.cap) {
        return false;
      }
    }
    return true;
  }

  private projectedLive(t: number): number {
    let n = 0;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const s of [...this.shots, ...this.queued]) {
      if (s.t0 > t + 1e-9 || (s.id !== 0 && !s.alive)) {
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
      if (b.alive && b.locked && !b.measured && t >= b.liveAt) {
        b.measured = true;
        const p = this.player;
        const r = Math.max(1, len(p.x - b.px, p.y - b.py));
        b.sweep = Math.min(b.sweep, (C3.scarSpeedCap * C3.P * C3.scarDur) / r);
        this.metrics.scarSpeeds.push(r2(((b.sweep / C3.scarDur) * r) / C3.P));
        if (
          this.lastRelease >= 0 &&
          t >= this.lastRelease &&
          t < this.lastRelease + C3.scarAfterSet
        ) {
          this.metrics.scarInCatch++;
        }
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
    const reach = Math.max(1, len(p.x - b.px, p.y - b.py));
    b.sweep = Math.min(C3.scarSweep, (C3.scarSpeedCap * C3.P * C3.scarDur) / reach);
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
          for (const s of this.fanShots(b)) {
            if (!this.capRoom(s)) {
              this.metrics.veto.capTrim++;
              continue;
            }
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
    const p = this.player;
    while (i < this.queued.length && this.queued[i].t0 <= t) {
      const s = this.queued[i];
      i++;
      if (
        (s.fam === "hunt" || s.fam === "trail") &&
        len(s.x0 - p.x, s.y0 - p.y) < this.coreR + s.r + 8
      ) {
        continue;
      }
      s.id = this.nextId++;
      s.alive = true;
      this.shots.push(s);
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
    if (!m.edible && d >= m.r * 2 && this.cfg.feed) {
      m.edible = true;
      this.startHunt();
    } else if (!m.edible && d >= m.r * 2) {
      m.edible = true;
      m.tiredAt = this.t;
      this.volleys = this.volleys.filter((v) => v.state === "shown");
      this.bands = this.bands.filter((b) => b.locked);
      this.emit({ type: "tired", x: m.x, y: m.y });
    }
  }

  private feed(): void {
    if (this.cfg.feed) {
      this.feedBody();
      return;
    }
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

  private feedBody(): void {
    const p = this.player;
    const ax = this.prevX;
    const ay = this.prevY;
    const r = this.bodyR;
    const order: Array<{ u: number; seed: C3Seed | null; body: C3Body | null }> = [];
    for (const s of this.seeds) {
      if (s.state === "fly") {
        const h = segPointDist(ax, ay, p.x, p.y, s.x, s.y);
        if (h.d <= r + s.r) {
          order.push({ u: h.u, seed: s, body: null });
        }
      }
    }
    for (const b of this.bodies) {
      if (b.alive && b.edible) {
        const h = segPointDist(ax, ay, p.x, p.y, b.x, b.y);
        if (h.d <= r + b.d / 2) {
          order.push({ u: h.u, seed: null, body: b });
        }
      }
    }
    order.sort((a, b) => a.u - b.u);
    for (const o of order) {
      if (this.result !== "none") {
        return;
      }
      if (o.seed && o.seed.state === "fly" && !this.mother.edible) {
        this.eatSeed(o.seed);
      } else if (o.body && o.body.alive) {
        this.eatBody(o.body);
      }
    }
    const m = this.mother;
    if (m.edible && segPointDist(ax, ay, p.x, p.y, m.x, m.y).d <= m.r + r) {
      if (this.hunt) {
        this.hunt.byLunge = this.lungeRecent();
      }
      this.devour();
    }
  }

  private eatSeed(s: C3Seed): void {
    s.state = "eaten";
    s.doneAt = this.t;
    const set = this.set;
    if (set && set.id === s.set) {
      set.log.eaten++;
      if (set.log.firstCatch < 0) {
        set.log.firstCatch = r2(this.t - set.releaseAt);
      }
    }
    this.metrics.morsels.eaten++;
    if (this.contestedCatch()) {
      this.metrics.morsels.contested++;
    }
    this.eatMass(this.bite, "morsel", s.x, s.y);
  }

  oracleCatch(s: C3Seed): void {
    if (s.state === "fly" && !this.mother.edible && this.result === "none") {
      this.eatSeed(s);
    }
  }

  private eatBody(b: C3Body): void {
    b.alive = false;
    if (b.kind === "pod") {
      this.metrics.podsEaten++;
      this.emit({ type: "eat", kind: "pod", x: b.x, y: b.y });
      return;
    }
    this.metrics.daughtersEaten++;
    this.eatMass(this.bite, "daughter", b.x, b.y);
    if (this.phase === 0 && this.daughtersDocked() && !Number.isFinite(this.slingNext)) {
      this.slingNext = this.t + C3.slingRest;
    }
  }

  private lungeRecent(): boolean {
    return this.player.lungeT >= 0 || this.t - this.lungeEndT <= C3.lungeFoodAfter;
  }

  private eatMass(amount: number, kind: "morsel" | "daughter", x: number, y: number): void {
    const m = this.mother;
    const p = this.player;
    m.mass = Math.max(0, m.mass - amount);
    m.r = this.motherR();
    p.food = Math.max(p.food, growthBudget(1 - m.mass));
    this.metrics.bites++;
    if (this.metrics.firstBite < 0) {
      this.metrics.firstBite = this.t;
    }
    if (!this.lungeFed && this.lungeRecent()) {
      this.lungeFed = true;
      this.metrics.lungeFood++;
    }
    this.emit({ type: "eat", kind, x, y });
    this.massChanged();
    this.checkGrowth();
  }

  private contestedCatch(): boolean {
    const p = this.player;
    const w = C3.contestWindow;
    const h = this.hist[0];
    if (h && this.crossed(h.x, h.y, p.x, p.y, this.t - h.t, h.t)) {
      return true;
    }
    return this.crossed(p.x, p.y, p.x + p.vx * w, p.y + p.vy * w, w);
  }

  private planSet(t: number): void {
    const n = C3.setSizes[this.phase];
    const k = this.setCount++;
    const side = k % 2 === 0 ? this.easySide : -this.easySide;
    const p = this.player;
    const tr = t + C3.setWind;
    const set: C3Set = {
      id: this.nextId++,
      phase: this.phase,
      n,
      tellAt: t,
      releaseAt: tr,
      snapX: p.x,
      snapY: p.y,
      log: {
        phase: this.phase + 1,
        n,
        origin: n > 3 ? "mother+site" : "mother",
        thrown: 0,
        eaten: 0,
        reabsorbed: 0,
        firstCatch: -1,
      },
    };
    let picks = this.pickPieces(set, side);
    if (this.phase === 0) {
      if (this.budSets === 1) {
        picks = this.rebank(set, side, picks);
      }
      this.budSets++;
      picks = this.gateBud(set, picks);
    }
    this.lastCatches = [];
    for (const pk of picks) {
      if (!pk.bank) {
        this.lastCatches.push({ x: pk.qx, y: pk.qy });
      }
    }
    this.set = set;
    this.metrics.sets.push(set.log);
    for (const [i, pk] of picks.entries()) {
      this.seeds.push({
        id: this.nextId++,
        set: set.id,
        route: pk.route,
        idx: i,
        r: C3.seedD / 2,
        t0: tr + pk.off,
        life: C3.setLife,
        ox: pk.ox,
        oy: pk.oy,
        a: pk.a,
        segs: pk.segs,
        state: "wait",
        doneAt: -1,
        fromX: pk.ox,
        fromY: pk.oy,
        x: pk.ox,
        y: pk.oy,
      });
    }
    let rel = Number.POSITIVE_INFINITY;
    for (const pk of picks) {
      rel = Math.min(rel, tr + pk.off);
    }
    if (Number.isFinite(rel)) {
      this.lastRelease = rel;
      this.holdScarsFor(rel);
    }
    this.motherAt(t, this.tmp);
    this.emit({ type: "set", x: this.tmp.x, y: this.tmp.y });
  }

  private pickPieces(set: C3Set, side: number): Array<PiecePick> {
    this.motherAt(set.releaseAt, this.tmp);
    const al = len(set.snapX - this.tmp.x, set.snapY - this.tmp.y) || 1;
    const ax = (set.snapX - this.tmp.x) / al;
    const ay = (set.snapY - this.tmp.y) / al;
    const out: Array<PiecePick> = [];
    const near = this.bestPiece(spec(C3.pieceNear, side, false), set, ax, ay, -1, [0], out);
    if (near) {
      out.push(near);
    }
    const cut = this.bestPiece(
      spec(C3.pieceCut, side, false, near ? near.tq : 1.3),
      set,
      ax,
      ay,
      -1,
      C3.setOffsets,
      out,
    );
    if (cut) {
      out.push(cut);
    }
    const far = this.bestPiece(spec(C3.pieceFar, -side, true), set, ax, ay, -1, C3.setOffsets, out);
    if (far) {
      far.bank = true;
      out.push(far);
    }
    const extra = set.n - 3;
    if (extra > 0) {
      let best: PiecePick | null = null;
      for (const slot of [0, 1]) {
        const c = this.bestPiece(spec(C3.pieceRoute, 0, false), set, ax, ay, slot, [0], out);
        if (c && (!best || c.pen < best.pen)) {
          best = c;
        }
      }
      if (best) {
        for (let i = 0; i < extra; i++) {
          out.push({ ...best, off: best.off + i * C3.routeTwoGap });
        }
      }
    }
    return out;
  }

  private rebank(set: C3Set, side: number, picks: Array<PiecePick>): Array<PiecePick> {
    const i = picks.findIndex((pk) => pk.bank);
    const last = picks[i];
    if (!last || !this.easyBank(set, last)) {
      return picks;
    }
    this.motherAt(set.releaseAt, this.tmp);
    const al = len(set.snapX - this.tmp.x, set.snapY - this.tmp.y) || 1;
    const ax = (set.snapX - this.tmp.x) / al;
    const ay = (set.snapY - this.tmp.y) / al;
    const rest = picks.filter((_, k) => k !== i);
    const alt = this.bestPiece(
      { ...spec(C3.pieceFar, side, true), socket: true },
      set,
      ax,
      ay,
      -1,
      C3.setOffsets,
      rest,
    );
    if (!alt || this.easyBank(set, alt)) {
      return picks;
    }
    this.metrics.feedGate.rebanked++;
    alt.bank = true;
    const out = [...picks];
    out[i] = alt;
    return out;
  }

  private easyBank(set: C3Set, pk: PiecePick): boolean {
    const t = set.releaseAt + pk.tq;
    for (const b of this.bodies) {
      if (!b.alive || !b.edible || b.kind !== "daughter") {
        continue;
      }
      this.bodyAt(b, t, this.tmp);
      if (len(this.tmp.x - pk.qx, this.tmp.y - pk.qy) < C3.rebankNear) {
        return true;
      }
    }
    return this.lastCatches.some((q) => len(q.x - pk.qx, q.y - pk.qy) < C3.rebankNear);
  }

  private seedOrigin(slot: number, a: number, t0: number, out: Walker): void {
    const sr = C3.seedD / 2;
    if (slot >= 0) {
      this.siteAt(slot, out);
      out.x += (slot === 0 ? 1 : -1) * (sr + 4);
      return;
    }
    this.motherAt(t0, out);
    const rr = this.mother.r + sr + 1;
    out.x += Math.cos(a) * rr;
    out.y += Math.sin(a) * rr;
  }

  private bestPiece(
    spec: PieceSpec,
    set: C3Set,
    ax: number,
    ay: number,
    slot: number,
    offsets: ReadonlyArray<number>,
    chosen: ReadonlyArray<PiecePick>,
  ): PiecePick | null {
    const sr = C3.seedD / 2;
    const pick = this.bodyR + sr;
    const route = slot >= 0 ? 1 : 0;
    const inward = slot === 1 ? Math.PI : 0;
    const dish = { hw: this.hw, hh: this.hh, rc: this.rc };
    const o: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    let best: PiecePick | null = null;
    for (let i = 0; i < 90; i++) {
      const a = wrapPi(i * 4 * DEG);
      if (slot >= 0 && Math.abs(wrapPi(a - inward)) > 75 * DEG) {
        continue;
      }
      if (chosen.some((c) => c.route === route && Math.abs(wrapPi(a - c.a)) < C3.seedApart)) {
        continue;
      }
      for (const off of offsets) {
        const t0 = set.releaseAt + off;
        if (slot < 0 && this.pollenNear(a, t0)) {
          continue;
        }
        this.seedOrigin(slot, a, t0, o);
        const segs = seedPath(o.x, o.y, Math.cos(a), Math.sin(a), this.flight, dish, sr);
        const c = this.scorePiece(spec, segs, t0, set, ax, ay, pick, chosen);
        if (c && (!best || c.pen < best.pen)) {
          c.a = a;
          c.ox = o.x;
          c.oy = o.y;
          c.off = off;
          c.route = route;
          best = c;
        }
      }
    }
    return best;
  }

  private scorePiece(
    spec: PieceSpec,
    segs: Array<SeedSeg>,
    t0: number,
    set: C3Set,
    ax: number,
    ay: number,
    pick: number,
    chosen: ReadonlyArray<PiecePick>,
  ): PiecePick | null {
    const sx = set.snapX;
    const sy = set.snapY;
    const life = C3.setLife;
    const off = t0 - set.releaseAt;
    const tb = segs.length > 1 ? segs[1].t : Number.POSITIVE_INFINITY;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    let dmin = Number.POSITIVE_INFINITY;
    let tmin = 0;
    let qx = 0;
    let qy = 0;
    let bmin = Number.POSITIVE_INFINITY;
    let btmin = 0;
    let bqx = 0;
    let bqy = 0;
    for (let tau = 0; tau <= life + 1e-9; tau += 1 / 30) {
      seedAt(segs, tau, w);
      const d = len(w.x - sx, w.y - sy);
      if (d < dmin) {
        dmin = d;
        tmin = tau;
        qx = w.x;
        qy = w.y;
      }
      if (tau >= tb && d < bmin) {
        bmin = d;
        btmin = tau;
        bqx = w.x;
        bqy = w.y;
      }
    }
    if (dmin < pick + 3) {
      return null;
    }
    const sr = C3.seedD / 2;
    for (let tau = 0.4; tau <= life; tau += 0.2) {
      seedAt(segs, tau, w);
      this.motherAt(t0 + tau, this.tmp);
      if (len(w.x - this.tmp.x, w.y - this.tmp.y) < this.mother.r + sr) {
        return null;
      }
    }
    const judge = (
      d: number,
      tq: number,
      x: number,
      y: number,
      q: ReadonlyArray<number>,
      side: number,
    ): number => {
      let pen = Math.max(0, q[0] - d, d - q[1]) + Math.max(0, q[2] - tq, tq - q[3]) * 40;
      const cross = ax * (y - sy) - ay * (x - sx);
      if (side !== 0 && (cross >= 0 ? 1 : -1) !== side) {
        pen += 60;
      }
      const lat = Math.acos(clamp(((x - sx) * ax + (y - sy) * ay) / (d || 1), -1, 1)) / DEG;
      return pen + Math.max(0, 60 - lat, lat - 110) * 0.3;
    };
    let pen = judge(dmin, tmin + off, qx, qy, [spec.dLo, spec.dHi, spec.tLo, spec.tHi], spec.side);
    let px = qx;
    let py = qy;
    let pt = tmin + off;
    if (spec.bank && Number.isFinite(bmin) && bmin >= pick + 3) {
      const pb = judge(bmin, btmin + off, bqx, bqy, C3.pieceBank, 0);
      if (pb < pen) {
        pen = pb;
        px = bqx;
        py = bqy;
        pt = btmin + off;
      }
    }
    if (dishSd(px, py, this.hw, this.hh, this.rc) > -28) {
      pen += 20;
    }
    if (spec.socket && !this.acrossSocket(px, py, set.releaseAt + pt, sx, sy)) {
      pen += C3.rebankSocketPen;
    }
    seedAt(segs, life, w);
    const ex = w.x;
    const ey = w.y;
    if (Math.abs(ex) > this.hw - this.rc && Math.abs(ey) > this.hh - this.rc) {
      pen += 25;
    }
    for (const c of chosen) {
      if (len(c.ex - ex, c.ey - ey) < 60) {
        pen += 40;
      }
      if (len(c.qx - px, c.qy - py) < 45) {
        pen += 30;
      }
    }
    pen += this.ridePenalty(segs, t0) + this.rng.range(0, 6);
    return { a: 0, ox: 0, oy: 0, off, segs, route: 0, qx: px, qy: py, tq: pt, ex, ey, pen };
  }

  private acrossSocket(x: number, y: number, t: number, sx: number, sy: number): boolean {
    for (const slot of [0, 1]) {
      this.socketAt(slot, t, C3.daughterD, this.tmp);
      const lane = Math.atan2(sy - this.tmp.y, sx - this.tmp.x);
      const to = Math.atan2(y - this.tmp.y, x - this.tmp.x);
      if (Math.abs(wrapPi(to - lane)) < C3.rebankLane) {
        return true;
      }
    }
    return false;
  }

  private ridePenalty(segs: Array<SeedSeg>, t0: number): number {
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    let worst = 0;
    for (const b of this.bodies) {
      if (!b.alive || b.edible || b.kind !== "daughter") {
        continue;
      }
      let n = 0;
      for (let tau = 0; tau <= 2.5; tau += 0.1) {
        if (!this.armed(b, t0 + tau)) {
          continue;
        }
        seedAt(segs, tau, w);
        this.bodyAt(b, t0 + tau, this.tmp);
        if (len(w.x - this.tmp.x, w.y - this.tmp.y) < b.d / 2 + C3.seedD / 2 + 6) {
          n++;
        }
      }
      worst = Math.max(worst, n);
    }
    return worst >= 3 ? 40 : 0;
  }

  private pollenNear(a: number, t0: number): boolean {
    const lo = t0 - C3.seedPollenBefore;
    const hi = t0 + C3.seedPollenAfter;
    for (const list of [this.shots, this.queued]) {
      for (const s of list) {
        if (
          s.fam === "pollen" &&
          s.t0 >= lo &&
          s.t0 <= hi &&
          Math.abs(wrapPi(s.a - a)) < C3.seedPollenApart
        ) {
          return true;
        }
      }
    }
    for (const v of this.volleys) {
      if (v.fam !== "pollen" || v.state !== "planned" || v.fire < lo || v.fire > hi) {
        continue;
      }
      for (const pa of v.angles) {
        if (Math.abs(wrapPi(pa - a)) < C3.seedPollenApart) {
          return true;
        }
      }
    }
    return false;
  }

  private pollenOffset(fire: number, angles: Array<number>): number {
    const lo = fire - C3.seedPollenAfter;
    const hi = fire + C3.seedPollenBefore;
    const near: Array<number> = [];
    for (const s of this.seeds) {
      if (s.route === 0 && (s.state === "wait" || s.state === "fly") && s.t0 >= lo && s.t0 <= hi) {
        near.push(s.a);
      }
    }
    if (near.length === 0) {
      return 0;
    }
    let bestRot = 0;
    let bestGap = -1;
    for (let d = 0; d <= 14; d += 2) {
      for (const sgn of d === 0 ? [1] : [1, -1]) {
        const rot = sgn * d * DEG;
        let gap = Number.POSITIVE_INFINITY;
        for (const pa of angles) {
          for (const sa of near) {
            gap = Math.min(gap, Math.abs(wrapPi(pa + rot - sa)));
          }
        }
        if (gap > bestGap + 1e-9) {
          bestGap = gap;
          bestRot = rot;
        }
      }
    }
    return bestRot;
  }

  private rotatePicks(set: C3Set, picks: ReadonlyArray<PiecePick>, d: number): Array<PiecePick> {
    const dish = { hw: this.hw, hh: this.hh, rc: this.rc };
    const o: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    const out: Array<PiecePick> = [];
    for (const pk of picks) {
      const a = wrapPi(pk.a + d);
      this.seedOrigin(pk.route === 1 ? (pk.ox < 0 ? 0 : 1) : -1, a, set.releaseAt + pk.off, o);
      const segs = seedPath(o.x, o.y, Math.cos(a), Math.sin(a), this.flight, dish, C3.seedD / 2);
      out.push({ ...pk, a, ox: o.x, oy: o.y, segs });
    }
    return out;
  }

  private gateBud(set: C3Set, picks: Array<PiecePick>): Array<PiecePick> {
    const g = this.metrics.feedGate;
    g.checked++;
    const f = this.field(this.t, C3.gateSpan);
    if (this.gateOk(f, set, picks)) {
      return picks;
    }
    for (const d of C3.gateTurns) {
      const alt = this.rotatePicks(set, picks, d * DEG);
      if (this.gateOk(f, set, alt)) {
        g.rotated++;
        return alt;
      }
    }
    g.sealed++;
    return picks;
  }

  private gateOk(f: C3Field, set: C3Set, picks: ReadonlyArray<PiecePick>): boolean {
    const o: RouteOpts = { ...this.routeOpts(), speed: C3.P };
    const p = this.player;
    const start: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    const reach = this.bodyR + C3.seedD / 2;
    const exit = Math.round(C3.gateExit / f.dt);
    for (const pk of picks) {
      const t0 = set.releaseAt + pk.off;
      const target = (k: number, out: Walker): boolean => {
        const tau = f.t0 + k * f.dt - t0;
        if (tau < 0 || tau > C3.setLife) {
          return false;
        }
        seedAt(pk.segs, tau, out);
        return true;
      };
      if (interceptStep(f, start, o, target, reach, exit) >= 0) {
        return true;
      }
    }
    return false;
  }

  private stepSets(): void {
    const t = this.t;
    const set = this.set;
    for (const s of this.seeds) {
      if (s.state === "wait" && t >= s.t0) {
        s.state = "fly";
        this.metrics.morsels.thrown++;
        if (set && set.id === s.set) {
          set.log.thrown++;
        }
        this.emit({ type: "throw", x: s.ox, y: s.oy });
      }
      if (s.state === "fly") {
        if (t >= s.t0 + s.life) {
          this.dissolveSeed(s);
        } else {
          seedAt(s.segs, t - s.t0, this.tmp);
          s.x = this.tmp.x;
          s.y = this.tmp.y;
        }
      }
      if (s.state === "dissolve") {
        const u = Math.min(1, (t - s.doneAt) / C3.setDissolve);
        const e = u * u;
        s.x = s.fromX + (this.mother.x - s.fromX) * e;
        s.y = s.fromY + (this.mother.y - s.fromY) * e;
        if (u >= 1) {
          s.state = "gone";
        }
      }
    }
    this.seeds = this.seeds.filter((s) => s.state !== "gone" && s.state !== "eaten");
    if (
      set &&
      !this.seeds.some((s) => s.set === set.id && (s.state === "wait" || s.state === "fly"))
    ) {
      this.set = null;
      this.setNext = t + C3.setBeat - C3.setWind;
    }
  }

  private dissolveSeed(s: C3Seed): void {
    s.state = "dissolve";
    s.doneAt = this.t;
    s.fromX = s.x;
    s.fromY = s.y;
    this.metrics.morsels.reabsorbed++;
    const set = this.set;
    if (set && set.id === s.set) {
      set.log.reabsorbed++;
    }
    this.emit({ type: "reabsorb", x: s.x, y: s.y });
  }

  seedFade(s: C3Seed, t: number): number {
    if (s.state !== "fly") {
      return 0;
    }
    return clamp((t - (s.t0 + s.life - C3.setFade)) / C3.setFade, 0, 1);
  }

  private startHunt(): void {
    const t = this.t;
    const m = this.mother;
    this.hunt = {
      reach: {
        firstOpen: 0,
        rescued: 0,
        insideFirst: -1,
        insideOpen: 0,
        trailSkipped: 0,
        pollenShifted: 0,
        sprayShifted: 0,
        spraySkipped: 0,
        pressed: 0,
        admitted: 0,
        lost: 0,
      },
      start: t,
      end: -1,
      hits: 0,
      bursts: 0,
      faced: 0,
      lunges: 0,
      byLunge: false,
      tumbles: 0,
      reachable: 0,
      firstReach: -1,
      unsolved: 0,
      thinned: 0,
      holds: 0,
      burstCut: 0,
      hitsCarried: 0,
      hitsNew: 0,
      broadsides: 0,
      insideCuts: 0,
      caught: "",
      time: 0,
      liveSum: 0,
      liveMax: 0,
    };
    this.metrics.hunt = this.hunt;
    this.huntNear = false;
    this.huntMisses = 0;
    this.broadsideNext = false;
    this.insideNext = false;
    this.insideMissed = 0;
    this.tumblesMissed = 0;
    this.puffKind = 0;
    this.volleys = this.volleys.filter((v) => v.state === "shown");
    for (const s of [...this.shots, ...this.queued]) {
      s.carried = true;
    }
    this.bands = this.bands.filter((b) => b.locked);
    for (const s of this.seeds) {
      if (s.state === "wait") {
        s.state = "gone";
      } else if (s.state === "fly") {
        this.dissolveSeed(s);
      }
    }
    this.set = null;
    this.setNext = Number.POSITIVE_INFINITY;
    for (const b of this.bodies) {
      if (b.alive) {
        b.alive = false;
        this.emit({ type: "reabsorb", x: b.x, y: b.y });
      }
    }
    this.snapNext = -1;
    this.glideNext = -1;
    this.nurseNext = -1;
    this.crossNext = t + C3.huntCrossFirst;
    if (this.nextPollen < t + C3.pollenWind) {
      this.nextPollen = t + C3.pollenWind;
    }
    this.motherAt(t, this.tmp);
    const x0 = this.tmp.x;
    const y0 = this.tmp.y;
    this.moves = this.moves.filter((mv) => mv.t0 <= t);
    this.tumbles = [];
    this.swimPrev = null;
    const p = this.player;
    this.swimEnd = {
      t,
      x: x0,
      y: y0,
      h: this.openHeading(x0, y0),
      v: C3.swimTumbleV * C3.P,
      phase: 0,
    };
    this.planSwim();
    const fire = this.openingFire(t);
    this.sprayAt = fire;
    if (fire >= 0) {
      this.motherAt(fire, this.tmp);
      const bearing = Math.atan2(p.y - this.tmp.y, p.x - this.tmp.x);
      const angles: Array<number> = [];
      for (const s of C3.huntSpray) {
        angles.push(bearing + s, bearing - s);
      }
      this.huntFan(t, fire, angles, C3.huntShotSpeed, C3.huntLife);
    }
    this.emit({ type: "hunt", x: m.x, y: m.y });
  }

  private openingFire(t: number): number {
    const busy: Array<number> = [];
    for (const v of this.volleys) {
      if (v.fam === "pollen" && v.fire > t) {
        busy.push(v.fire);
      }
    }
    for (const s of this.queued) {
      if (s.fam === "pollen" && s.t0 > t) {
        busy.push(s.t0);
      }
    }
    const tb = this.tumbles[0];
    if (tb) {
      const p0 = tb.at + C3.swimPuffDelay;
      busy.push(p0);
      if (tb.kind === 2) {
        busy.push(p0 + C3.offsetGap);
      }
    }
    const gap = C3.pollenPuffGap + C3.huntSprayPad;
    const lo = t + C3.huntTell;
    const hi = lo + C3.huntSprayShift;
    const at = [lo, ...busy.map((b) => b + gap)]
      .filter((x) => x >= lo && x <= hi)
      .sort((a, b) => a - b)
      .find((x) => busy.every((b) => Math.abs(x - b) >= gap - 1e-6));
    const h = this.hunt;
    if (at === undefined) {
      if (h) {
        h.reach.spraySkipped++;
      }
      return -1;
    }
    if (at > lo && h) {
      h.reach.sprayShifted++;
    }
    return at;
  }

  private trackMisses(): void {
    const p = this.player;
    const m = this.mother;
    const gap = len(p.x - m.x, p.y - m.y) - m.r - this.bodyR;
    if (gap < C3.huntMissNear) {
      this.huntNear = true;
    } else if (this.huntNear && gap > C3.huntMissFar) {
      this.huntNear = false;
      this.huntMisses++;
      if (this.huntMisses >= 2) {
        this.huntMisses = 0;
        this.broadsideNext = true;
      }
    }
  }

  private devour(): void {
    const m = this.mother;
    const h = this.hunt;
    const motes: Array<Vec> = [];
    for (const s of this.shots) {
      if (s.alive && motes.length < C3.devourMotes) {
        motes.push({ x: s.x, y: s.y });
      }
    }
    this.shots = [];
    this.queued = [];
    this.volleys = [];
    this.bands = [];
    if (h) {
      h.caught = this.swimMode(this.t);
    }
    this.devoured = true;
    this.emit({ type: "devour", x: m.x, y: m.y, motes });
    this.finish("won");
  }

  nextTumble(t: number): C3Tumble | null {
    for (const tb of this.tumbles) {
      if (tb.end > t) {
        return tb;
      }
    }
    return null;
  }

  swimMode(t: number): "run" | "tell" | "tumble" {
    for (const tb of this.tumbles) {
      if (t >= tb.runAt && t < tb.end) {
        return t >= tb.at ? "tumble" : t >= tb.at - C3.swimTell ? "tell" : "run";
      }
    }
    return "run";
  }

  private swimMove(t: number): SwimPath | null {
    let mv: Move | null = null;
    for (const m of this.moves) {
      if (m.t0 <= t && (!mv || m.t0 >= mv.t0)) {
        mv = m;
      }
    }
    return mv?.path ?? null;
  }

  swimPose(t: number): C3SwimPose | null {
    const w = this.swimMove(t);
    if (!this.hunt || !w) {
      return null;
    }
    const k = clamp(Math.round((t - w.t0) / w.dt), 0, w.xs.length - 1);
    const h = w.hs[k];
    const v = w.vs[k] / C3.P;
    let tb: C3Tumble | null = null;
    for (const b of this.tumbles) {
      if (b.runAt <= t + 1e-9) {
        tb = b;
      }
    }
    if (!tb || t < tb.at - C3.swimTell) {
      return { h, v, u: w.us[k], mode: "run", k: 0, turn: 0 };
    }
    const turn = t < tb.at ? 0 : (this.tumbles[tb.id + 1]?.turnIn ?? 0);
    if (t < tb.at) {
      return { h, v, u: w.us[k], mode: "tell", k: 1 - (tb.at - t) / C3.swimTell, turn };
    }
    const span = Math.max(1e-3, tb.end - tb.at);
    const q = clamp((t - tb.at) / span, 0, 1);
    return { h, v, u: 0, mode: "tumble", k: q, turn };
  }

  private tumbleWindows(from: number): Array<C3Span> {
    const out: Array<C3Span> = [];
    for (const tb of this.tumbles) {
      if (tb.end > from && out.length < 2) {
        out.push({ t0: Math.max(from, tb.at), t1: tb.end });
      }
    }
    return out;
  }

  private scheduleHunt(t: number): void {
    const h = this.hunt;
    if (!h) {
      return;
    }
    this.trackMisses();
    for (const tb of this.tumbles) {
      if (!tb.shown && t >= tb.at - C3.swimTell) {
        tb.shown = true;
        this.planPuff(tb);
      }
      if (!tb.noted && t >= tb.at - C3.swimTell) {
        tb.noted = true;
        h.tumbles++;
        if (this.touchIn([{ t0: tb.at, t1: tb.end }])) {
          h.reachable++;
          if (h.firstReach < 0) {
            h.firstReach = t - h.start;
          }
        }
      }
      if (!tb.counted && t >= tb.end) {
        tb.counted = true;
        if (tb.inside) {
          this.insideMissed++;
        }
        this.tumblesMissed++;
        if (this.tumblesMissed >= C3.huntStopsMissed) {
          this.tumblesMissed = 0;
          this.insideNext = true;
        }
      }
    }
    const last = this.tumbles.at(-1);
    if (last && t >= last.at) {
      this.planSwim();
    }
  }

  private touchIn(wins: ReadonlyArray<C3Span>, cand: C3Cand = emptyCand()): boolean {
    const t = this.t;
    let end = t;
    for (const w of wins) {
      end = Math.max(end, w.t1);
    }
    if (end <= t) {
      return false;
    }
    const p = this.player;
    const start: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    let t0 = t;
    if (p.lungeT >= 0 && p.lungeT < C3.lungeTime) {
      const T = C3.lungeTime;
      const v0 = (2 * this.cfg.lungeDist) / T;
      const left = v0 * (T - p.lungeT - (T * T - p.lungeT * p.lungeT) / (2 * T));
      start.x += p.lungeX * left;
      start.y += p.lungeY * left;
      start.vx = 0;
      start.vy = 0;
      t0 = Math.min(end - 1e-3, t + T - p.lungeT);
    }
    const f = this.field(t0, end - t0, cand);
    const o: RouteOpts = { ...this.routeOpts(), speed: C3.P };
    const target = (k: number, out: Walker): boolean => {
      const tk = f.t0 + k * f.dt;
      if (!wins.some((w) => tk >= w.t0 - 1e-9 && tk <= w.t1 + 1e-9)) {
        return false;
      }
      out.x = f.mx[k];
      out.y = f.my[k];
      return true;
    };
    return interceptStep(f, start, o, target, this.mother.r + this.bodyR, 0) >= 0;
  }

  private planSwim(): void {
    const h = this.hunt;
    if (!h) {
      return;
    }
    const cur = this.tumbles.at(-1) ?? null;
    const missed = this.tumblesMissed + (cur && !cur.counted ? 1 : 0);
    const due = cur !== null && (this.insideNext || missed >= C3.huntStopsMissed);
    const broad = cur !== null && (due || this.broadsideNext);
    const inside = broad && due;
    const press = inside ? Math.min(this.insideMissed, C3.huntInsideGap.length - 1) : 0;
    const s0 = this.swimEnd;
    const run = !cur
      ? C3.swimFirstRun
      : inside
        ? C3.swimInsideRun
        : this.rng.range(C3.swimEvery[0], C3.swimEvery[1]) - (cur.end - cur.at);
    const base: SwimOpts = {
      run,
      tumble: broad
        ? C3.huntBroadside + C3.huntInsideLinger[press]
        : this.rng.range(C3.swimTumble[0], C3.swimTumble[1]),
      stroke: this.rng.range(C3.swimStroke[0], C3.swimStroke[1]),
      turn: cur ? this.rng.range(C3.swimTurnLo, C3.swimTurnHi) : 0,
      sign: 1,
      wander: this.rng.range(0, TAU),
      bias: 0,
      inside,
      hold: 0,
      startle: !cur,
      pivot: cur ? C3.swimPivot : 0,
      slow: 1,
      press,
    };
    const b1 = C3.swimBend[0];
    const b2 = C3.swimBend[1];
    const [l1, l2] = C3.swimLong;
    const alt: Array<Partial<SwimOpts>> = [];
    if (cur) {
      const tp = this.turnPick(s0, base.turn);
      base.sign = tp.sign;
      base.turn = tp.turn;
      const flip = this.turnPick(s0, base.turn, -base.sign);
      const open = this.ray(s0.x, s0.y, s0.h + flip.sign * flip.turn) >= C3.swimClear;
      alt.push(open ? { sign: flip.sign, turn: flip.turn } : {});
    }
    alt.push(
      { bias: b1 },
      { bias: -b1 },
      { run: run * C3.swimShort },
      { bias: b2 },
      { bias: -b2 },
      { run: run * C3.swimShort, bias: b1 },
      { run: run * C3.swimShort, bias: -b1 },
      { tumble: Math.max(base.tumble, l1) },
      { tumble: Math.max(base.tumble, l2), bias: b1 },
      { tumble: Math.max(base.tumble, l2), bias: -b1 },
    );
    if (cur) {
      for (const hold of C3.swimHolds) {
        alt.push({ hold }, { hold, tumble: Math.max(base.tumble, l2) });
      }
    }
    const tries: Array<SwimOpts> = [base, ...alt.map((a) => ({ ...base, ...a }))];
    let pick: SwimSeg | null = null;
    for (const o of tries) {
      const start = o.hold > 0 && this.swimPrev ? this.pathState(this.swimPrev, s0.t + o.hold) : s0;
      const seg = this.swimPath(start, o);
      if (this.legReaches(cur, seg, o.hold)) {
        pick = seg;
        if (o.hold > 0) {
          h.holds++;
        }
        break;
      }
    }
    const passed = pick !== null;
    if (!pick) {
      const rescue = this.swimPath(s0, {
        ...base,
        inside: true,
        run: Math.min(run, C3.swimInsideRun) * C3.swimShort,
        slow: C3.huntRescueSlow,
        startle: false,
      });
      const open = this.legReaches(cur, rescue, 0);
      if (open) {
        h.reach.rescued++;
      } else if (cur) {
        h.unsolved++;
      }
      pick = open || cur ? rescue : this.swimPath(s0, base);
      if (!cur) {
        h.reach.firstOpen = open ? 1 : 0;
      }
    } else if (!cur) {
      h.reach.firstOpen = 1;
    }
    if (cur && pick.runAt > cur.end) {
      cur.end = pick.runAt;
    }
    if (broad) {
      h.broadsides++;
      this.broadsideNext = false;
      this.huntMisses = 0;
      if (inside) {
        h.insideCuts++;
        if (h.reach.insideFirst < 0) {
          h.reach.insideFirst = this.tumbles.length + 1;
        }
        if (passed) {
          h.reach.insideOpen++;
        }
        if (press > 0) {
          h.reach.pressed++;
        }
        this.insideNext = false;
        this.tumblesMissed = 0;
        if (cur) {
          cur.counted = true;
        }
      }
    }
    this.commitSwim(pick, broad);
  }

  private legReaches(cur: C3Tumble | null, seg: SwimSeg, hold: number): boolean {
    const wins: Array<C3Span> = [];
    if (cur && cur.end + hold > this.t) {
      wins.push({ t0: Math.max(this.t, cur.at), t1: cur.end + hold });
    }
    wins.push({ t0: seg.at, t1: seg.end });
    const cand = emptyCand();
    cand.moves = [seg.move];
    cand.shots = this.trailShots(seg);
    return this.touchIn(wins, cand);
  }

  private turnPick(s0: SwimState, turn: number, only = 0): TurnPick {
    const q = this.pursuerAt(s0);
    const away = Math.atan2(s0.y - q.y, s0.x - q.x);
    let best: TurnPick = { sign: 1, turn };
    let bestS = Number.NEGATIVE_INFINITY;
    const mid = (C3.swimTurnLo + C3.swimTurnHi) / 2;
    for (const mag of [turn, C3.swimTurnLo, mid, C3.swimTurnHi]) {
      for (const sign of only === 0 ? [1, -1] : [only]) {
        const h = s0.h + sign * mag;
        const room = this.ray(s0.x, s0.y, h);
        const s =
          Math.cos(wrapPi(h - away)) * C3.swimAwayW +
          room -
          (room < C3.swimClear ? C3.swimBlocked : 0) -
          (mag === turn ? 0 : C3.swimOffTurn) +
          this.rng.range(0, C3.swimJitter);
        if (s > bestS) {
          bestS = s;
          best = { sign, turn: mag };
        }
      }
    }
    return best;
  }

  private openHeading(x: number, y: number): number {
    const p = this.player;
    const away = Math.atan2(y - p.y, x - p.x);
    let best = away;
    let bestS = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 16; i++) {
      const h = away + (i * TAU) / 16;
      const s = Math.cos(wrapPi(h - away)) * C3.swimAwayW + this.ray(x, y, h);
      if (s > bestS) {
        bestS = s;
        best = h;
      }
    }
    return best;
  }

  private ray(x: number, y: number, a: number): number {
    const r = this.mother.r + C3.swimEdge;
    for (let d = 10; d <= C3.swimRay; d += 10) {
      if (dishSd(x + Math.cos(a) * d, y + Math.sin(a) * d, this.hw, this.hh, this.rc) > -r) {
        return d - 10;
      }
    }
    return C3.swimRay;
  }

  private pursuerAt(s0: SwimState): Vec {
    const p = this.player;
    const dx = s0.x - p.x;
    const dy = s0.y - p.y;
    const d = len(dx, dy) || 1;
    const step = Math.min(
      Math.max(0, d - this.mother.r - this.bodyR),
      C3.swimChase * C3.P * Math.max(0, s0.t - this.t),
    );
    return { x: p.x + (dx / d) * step, y: p.y + (dy / d) * step };
  }

  private commitSwim(seg: SwimSeg, broad: boolean): void {
    const kind = broad ? 3 : this.puffKind;
    if (!broad) {
      this.puffKind = (this.puffKind + 1) % 3;
    }
    const tb: C3Tumble = {
      id: this.tumbles.length,
      runAt: seg.runAt,
      at: seg.at,
      end: seg.end,
      kind,
      inside: seg.inside,
      turnIn: seg.turn,
      x: seg.x,
      y: seg.y,
      shown: false,
      noted: false,
      counted: false,
    };
    this.tumbles.push(tb);
    this.moves.push(seg.move);
    this.swimPrev = seg.path;
    this.swimEnd = this.pathState(seg.path, seg.end - C3.swimPivot);
    for (const [n, ts] of seg.strokes.entries()) {
      if (ts - C3.trailWarn < this.t) {
        if (this.hunt) {
          this.hunt.reach.trailSkipped++;
        }
        continue;
      }
      this.planTrail(ts, n);
    }
  }

  private pathState(w: SwimPath, t: number): SwimState {
    const k = clamp(Math.round((t - w.t0) / w.dt), 0, w.xs.length - 1);
    const at: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    this.moveAt({ t0: w.t0, t1: w.t0, drift: null, ax: 0, ay: 0, bx: 0, by: 0, path: w }, t, at);
    return { t, x: at.x, y: at.y, h: w.hs[k], v: w.vs[k], phase: 0 };
  }

  private swimPath(s0: SwimState, o: SwimOpts): SwimSeg {
    const dt = C3.swimDt;
    const P = C3.P;
    const r = this.mother.r;
    const p = this.player;
    const n = Math.ceil((o.pivot + o.run + o.tumble + C3.swimTail) / dt) + 1;
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    const hs = new Float64Array(n);
    const vs = new Float64Array(n);
    const us = new Float64Array(n);
    const w: Walker = { x: s0.x, y: s0.y, vx: 0, vy: 0 };
    const q = this.pursuerAt(s0);
    const contact = r + this.bodyR;
    const h0 = s0.h;
    const turnTo = o.sign * o.turn;
    let h = o.pivot > 0 ? h0 : h0 + turnTo;
    let v = s0.v;
    let ph = C3.swimPush;
    let u = 0;
    const runAt = s0.t + o.pivot;
    let at = runAt + o.run;
    let travelled = 0;
    const strokes: Array<number> = [];
    let side = 0;
    const lead = C3.huntInsideLead[o.press];
    const px = p.x + p.vx * lead;
    const py = p.y + p.vy * lead;
    if (o.inside) {
      const hn = h0 + turnTo;
      side = (s0.x - px) * Math.sin(hn) - (s0.y - py) * Math.cos(hn) >= 0 ? 1 : -1;
    }
    const pass = contact + C3.huntInsideGap[o.press];
    const reach = C3.huntInsideMax[o.press];
    for (let i = 0; i < n; i++) {
      const tt = s0.t + i * dt;
      xs[i] = w.x;
      ys[i] = w.y;
      hs[i] = h;
      vs[i] = v;
      us[i] = u;
      const qx = w.x - q.x;
      const qy = w.y - q.y;
      const qd = len(qx, qy) || 1;
      const qs = Math.min(C3.swimChase * P * dt, Math.max(0, qd - contact));
      q.x += (qx / qd) * qs;
      q.y += (qy / qd) * qs;
      if (tt < runAt) {
        u = 0;
        v += (C3.swimTumbleV * P - v) * Math.min(1, dt / C3.swimSlow);
        h = h0 + turnTo * smooth(Math.min(1, (tt + dt - s0.t) / o.pivot));
      } else if (tt < at) {
        const tell = tt >= at - C3.swimTell;
        const before = ph;
        ph += (dt / o.stroke) * (tell ? C3.swimTellRate : 1);
        if (!tell && Math.floor(before - 0.25) < Math.floor(ph - 0.25)) {
          strokes.push(tt);
        }
        u = strokeU(ph);
        const mid = tell ? C3.swimTellMid : C3.swimMid;
        const amp = C3.swimAmp * (tell ? C3.swimTellAmp : 1);
        const startle = o.startle
          ? 1 + C3.swimStartle * Math.exp(-(tt - runAt) / C3.swimStartleT)
          : 1;
        const target = P * (mid - amp + 2 * amp * u) * startle * o.slow;
        v += (target - v) * Math.min(1, dt / C3.swimEase);
        let turn =
          C3.swimWander * Math.sin(TAU * C3.swimWanderHz * (tt - s0.t) + o.wander) + o.bias;
        if (o.inside) {
          const dx = w.x - px;
          const dy = w.y - py;
          const d = len(dx, dy) || 1;
          const gx = px - (dy / d) * pass * side - w.x;
          const gy = py + (dx / d) * pass * side - w.y;
          turn += C3.swimSeek * Math.sin(wrapPi(Math.atan2(gy, gx) - h));
          if (
            at > tt + C3.swimTell + dt &&
            (len(gx, gy) < C3.swimTell * C3.swimTellMid * P || travelled >= reach)
          ) {
            at = tt + C3.swimTell;
          }
        } else if (qd < C3.swimFleeR) {
          turn += C3.swimFlee * (1 - qd / C3.swimFleeR) * Math.sin(wrapPi(Math.atan2(qy, qx) - h));
        }
        const wall = this.wallTurn(w.x, w.y, h, r, v);
        const urg = Math.min(1, Math.abs(wall) / C3.swimWall);
        turn = turn * (1 - urg) + wall;
        const cap = C3.swimTurnMax * Math.max(1, v / (C3.swimMid * P)) * (1 + C3.swimWallCap * urg);
        h += clamp(turn, -cap, cap) * dt;
      } else {
        u = 0;
        v += (C3.swimTumbleV * P - v) * Math.min(1, dt / C3.swimSlow);
        h += clamp(this.wallTurn(w.x, w.y, h, r, v), -C3.swimTurnMax, C3.swimTurnMax) * dt;
      }
      w.x += Math.cos(h) * v * dt;
      w.y += Math.sin(h) * v * dt;
      travelled += v * dt;
      this.keepIn(w, r);
    }
    const end = at + o.tumble;
    const mid = clamp(Math.round(((at + end) / 2 - s0.t) / dt), 0, n - 1);
    const path: SwimPath = { t0: s0.t, dt, xs, ys, hs, vs, us };
    return {
      t0: s0.t,
      runAt,
      at,
      end,
      x: xs[mid],
      y: ys[mid],
      inside: o.inside,
      turn: o.pivot > 0 ? turnTo : 0,
      strokes,
      path,
      move: {
        t0: s0.t,
        t1: s0.t + (n - 1) * dt,
        drift: null,
        ax: s0.x,
        ay: s0.y,
        bx: xs[n - 1],
        by: ys[n - 1],
        path,
      },
    };
  }

  private keepIn(w: Walker, r: number): void {
    const sd = (x: number, y: number): number => dishSd(x, y, this.hw, this.hh, this.rc);
    const lim = -(r + C3.swimEdge);
    const d = sd(w.x, w.y);
    if (d <= lim) {
      return;
    }
    const gx = sd(w.x + 1, w.y) - sd(w.x - 1, w.y);
    const gy = sd(w.x, w.y + 1) - sd(w.x, w.y - 1);
    const gl = len(gx, gy) || 1;
    w.x -= (gx / gl) * (d - lim);
    w.y -= (gy / gl) * (d - lim);
  }

  private wallTurn(x: number, y: number, h: number, r: number, v: number): number {
    const look = Math.max(C3.swimLook, v * C3.swimLookT);
    const room = (a: number): number =>
      -dishSd(x + Math.cos(a) * look, y + Math.sin(a) * look, this.hw, this.hh, this.rc) - r;
    const ahead = room(h);
    if (ahead >= C3.swimHug) {
      return 0;
    }
    const urg = Math.min(2, (C3.swimHug - ahead) / C3.swimHug + 0.25);
    const lx = x + Math.cos(h) * look;
    const ly = y + Math.sin(h) * look;
    const sd = (ax: number, ay: number): number => dishSd(ax, ay, this.hw, this.hh, this.rc);
    const gx = sd(lx + 1, ly) - sd(lx - 1, ly);
    const gy = sd(lx, ly + 1) - sd(lx, ly - 1);
    const diff = wrapPi(Math.atan2(-gy, -gx) - h);
    const side = this.ray(x, y, h + Math.PI / 2) - this.ray(x, y, h - Math.PI / 2);
    const sign = Math.sign(Math.abs(diff) < C3.swimHeadOn ? diff : side) || 1;
    return C3.swimWall * urg * sign;
  }

  private trailShots(seg: SwimSeg): Array<C3Shot> {
    const out: Array<C3Shot> = [];
    const w = seg.path;
    for (const [n, ts] of seg.strokes.entries()) {
      if (ts - C3.trailWarn < this.t) {
        continue;
      }
      const k = clamp(Math.round((ts - w.t0) / w.dt), 0, w.xs.length - 1);
      for (const a of this.trailAngles(w.hs[k], n)) {
        const lead = this.mother.r + 2;
        out.push(
          shot(
            "trail",
            w.xs[k] + Math.cos(a) * lead,
            w.ys[k] + Math.sin(a) * lead,
            a,
            C3.trailSpeed * C3.P,
            ts,
            C3.trailLife,
            C3.needleD / 2,
          ),
        );
      }
    }
    return out;
  }

  private trailAngles(h: number, n: number): Array<number> {
    const back = h + Math.PI;
    const s = C3.trailSpread;
    return n % 2 === 0 ? [back - s, back, back + s] : [back - s / 2, back + s / 2];
  }

  private planTrail(ts: number, n: number): void {
    const w = this.swimPrev;
    if (!w) {
      return;
    }
    const k = clamp(Math.round((ts - w.t0) / w.dt), 0, w.xs.length - 1);
    this.planFan("trail", "mother", 0, ts - C3.trailWarn, ts, this.trailAngles(w.hs[k], n), {
      speed: C3.trailSpeed * C3.P,
      life: C3.trailLife,
      r: C3.needleD / 2,
      lead: this.mother.r + 2,
      turns: [8, -8],
    });
  }

  private planPuff(tb: C3Tumble): void {
    const fire = tb.at + C3.swimPuffDelay;
    this.motherAt(fire, this.tmp);
    const bx = this.tmp.x;
    const by = this.tmp.y;
    if (tb.kind === 2) {
      const step = C3.offsetStep;
      const offs = [-1.5 * step, -0.5 * step, 0.5 * step, 1.5 * step];
      const a = this.puffAngles(
        bx,
        by,
        fire,
        C3.offsetSpeed,
        offs.map((o) => o + C3.offsetOff),
      );
      const b = this.puffAngles(
        bx,
        by,
        fire + C3.offsetGap,
        C3.offsetSpeed,
        offs.map((o) => o - C3.offsetOff),
      );
      if (a.length > 0) {
        this.huntFan(this.t, fire, a, C3.offsetSpeed, C3.offsetLife);
      }
      if (b.length > 0) {
        this.huntFan(this.t, fire + C3.offsetGap, b, C3.offsetSpeed, C3.offsetLife);
      }
      return;
    }
    const spray: Array<number> = [];
    for (const sp of C3.huntSpray) {
      spray.push(sp, -sp);
    }
    let angles = this.puffAngles(
      bx,
      by,
      fire,
      C3.huntShotSpeed,
      tb.kind === 0 ? C3.huntFan : spray,
    );
    if (tb.kind === 0 && angles.length < C3.huntFan.length - 1) {
      angles = this.puffAngles(bx, by, fire, C3.huntShotSpeed, spray);
    }
    if (angles.length > 0) {
      this.huntFan(this.t, fire, angles, C3.huntShotSpeed, C3.huntLife);
    }
  }

  private puffAngles(
    bx: number,
    by: number,
    fire: number,
    speedP: number,
    offs: ReadonlyArray<number>,
  ): Array<number> {
    const p = this.player;
    const bearing = Math.atan2(p.y - by, p.x - bx);
    const rx = p.x - bx;
    const ry = p.y - by;
    const rl = len(rx, ry) || 1;
    const vt = Math.max(0, -(p.vx * rx + p.vy * ry) / rl);
    const need = C3.huntCueMin + this.reverseTime();
    const lead = this.mother.r + 2;
    const hit = this.coreR + C3.needleD / 2 + C3.vetoMargin;
    const speed = speedP * C3.P;
    const cue = fire - this.t;
    const out: Array<number> = [];
    for (const o of offs) {
      const a = bearing + o;
      const sx = bx + Math.cos(a) * lead;
      const sy = by + Math.sin(a) * lead;
      const u = Math.max(0, (p.x - sx) * Math.cos(a) + (p.y - sy) * Math.sin(a));
      const d = len(p.x - sx - Math.cos(a) * u, p.y - sy - Math.sin(a) * u);
      if (d < hit && cue + u / (speed + vt) < need) {
        continue;
      }
      out.push(a);
    }
    return out;
  }

  private huntFan(
    show: number,
    fire: number,
    angles: Array<number>,
    speed: number,
    life: number,
  ): void {
    this.planFan("hunt", "mother", 0, show, fire, angles, {
      speed: speed * C3.P,
      life,
      r: C3.needleD / 2,
      lead: this.mother.r + 2,
      turns: [10, -10, 20, -20],
    });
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
          this.noteShotCue(s, this.hitSource(s.fam));
          this.hurt(this.hitSource(s.fam), s.carried === true);
          return;
        }
      }
      for (const b of this.bands) {
        if (
          !b.spent &&
          this.bandLive(b, this.t) &&
          this.bandSegDist(b, p.x, p.y) < cr + C3.scarWidth / 2
        ) {
          b.spent = true;
          this.noteCue(b.id, "scar band", true);
          this.metrics.scarHits.push({
            t: r2(this.t),
            warn: r2(b.liveAt - b.lockAt),
            after: r2(this.t - b.liveAt),
            dist: Math.round(len(p.x - b.px, p.y - b.py)),
          });
          this.hurt("scar band", true);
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
        this.noteCue(b.id, b.kind, false);
        this.hurt(b.kind);
        return;
      }
    }
  }

  private hurt(src: string, carried = false): void {
    const p = this.player;
    p.capsid--;
    p.recovery = C3.recovery;
    this.metrics.hits[src] = (this.metrics.hits[src] ?? 0) + 1;
    if (this.hunt) {
      this.hunt.hits++;
      if (carried) {
        this.hunt.hitsCarried++;
      } else {
        this.hunt.hitsNew++;
      }
    } else {
      this.metrics.phaseHits[this.phase]++;
    }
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
    if (this.hunt) {
      this.measureHunt(this.hunt, dt);
      return;
    }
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

  private measureHunt(h: C3HuntLog, dt: number): void {
    let live = 0;
    for (const s of this.shots) {
      if (s.alive) {
        live++;
      }
    }
    for (const b of this.bodies) {
      if (b.alive && !b.edible && this.armed(b, this.t)) {
        live++;
      }
    }
    for (const b of this.bands) {
      if (this.bandLive(b, this.t)) {
        live++;
      }
    }
    h.time += dt;
    h.liveSum += live * dt;
    h.liveMax = Math.max(h.liveMax, live);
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
      accel: Math.LN10 / this.cfg.accelT,
      brake: Math.LN10 / this.cfg.brakeT,
      grip: this.cfg.gripT > 0 ? Math.LN10 / this.cfg.gripT : undefined,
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
    const bands = [...this.bands.filter((b) => b.alive && b.locked && !b.spent), ...cand.bands];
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

export interface C3DashTry {
  k: string;
  t: number;
  gap: number;
  tip: number;
  throw: number;
  why: string;
  acc: boolean;
}

export interface C3DragLog {
  gain: number;
  grabs: number;
  activeT: number;
  leashT: number;
  offset: number;
}

export interface C3ControlVariant {
  drag?: boolean;
  fixed?: boolean;
  gain?: number;
  throw: number;
  dead: number;
  curve: number;
  follow: number;
  touchHandling: number;
  pad: boolean;
  finger: boolean;
  retap: boolean;
  hand: string;
}

export interface C3DashLog {
  accepted: number;
  dry: number;
  pad: number;
  finger: number;
  retap: number;
  keys: number;
  mouse: number;
  late: number;
  far: number;
  short: number;
  accidental: number;
  haptic: string;
  tries: Array<C3DashTry>;
  drag?: C3DragLog;
}

export interface C3HuntRecord {
  reach: C3HuntReach;
  duration: number;
  hits: number;
  hitsPerSec: number;
  bursts: number;
  lunges: number;
  byLunge: boolean;
  faced: number;
  tumbles: number;
  reachable: number;
  firstReach: number;
  unsolved: number;
  thinned: number;
  holds: number;
  burstCut: number;
  hitsCarried: number;
  hitsNew: number;
  broadsides: number;
  insideCuts: number;
  caught: string;
  liveMean: number;
  liveMax: number;
}

export interface C3HandlingRecord {
  accel: number;
  brake: number;
  grip: number;
  arm: "kit" | "off" | "custom";
}

export function gripArm(cfg: C3Config): "kit" | "off" | "custom" {
  if (cfg.gripT <= 0) {
    return "off";
  }
  return cfg.gripT === c3Kit(cfg.kit).gripT ? "kit" : "custom";
}

export interface C3RunRecord {
  v: 6;
  proto: "colony3";
  build: string;
  kit: C3KitId;
  seed: number;
  model: "feed" | "seams";
  handling: C3HandlingRecord;
  yield: number;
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
  entry: C3Entry;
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
  morsels: {
    thrown: number;
    eaten: number;
    reabsorbed: number;
    catchRate: number;
    contestedShare: number;
  };
  lungeFoodShare: number;
  phaseHits: Array<number>;
  bloomHitsPerSec: number;
  sets: Array<C3SetLog>;
  hunt: C3HuntRecord | null;
  feedGate: { checked: number; rotated: number; sealed: number; rebanked: number };
  orient: string;
  input: string;
  dash: C3DashLog | null;
  controls: C3ControlVariant | null;
  camera: C3CamRecord;
  at: string;
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

function camRecord(sim: Colony3): C3CamRecord {
  const c = sim.metrics.cam;
  return {
    mode: sim.cfg.camera.follow ? "follow" : "fixed",
    suppressed: c.suppressed,
    held: c.held,
    heldMarks: r2(
      c.heldMarks /
        Math.max(
          1e-6,
          c.phasePre.reduce((a, b) => a + b, 0),
        ),
    ),
    cueLead: sim.cfg.camera.cueLead ?? C3.cueLead,
    cueDrift: sim.cfg.camera.cueDrift ?? C3.cueDrift,
    deferred: c.deferred,
    phaseOff: c.phasePre.map((pre, i) => (pre > 0 ? r2((c.phaseOff[i] ?? 0) / pre) : -1)),
    shotOff: c.shotN > 0 ? r2(c.shotOff / c.shotN) : 0,
    seedOff: c.seedN > 0 ? r2(c.seedOff / c.seedN) : 0,
    setHidden: r2(c.setHidden),
    withheld: sim.metrics.veto.hidden,
    knots: sim.cfg.camera.knots.map((k) => k.zoom),
    past: sim.cfg.camera.knots.map((k) => k.past),
    lag: sim.cfg.camera.lag,
    lead: sim.cfg.camera.lead,
    bias: sim.cfg.camera.bias,
    zoom: r2(sim.cam.zoom),
    offShare: c.pre > 0 ? r2(c.off / c.pre) : 0,
    absences: c.absences,
    maxAbsence: c.maxAbsence,
    offHits: c.offHits,
    blind: c.blind,
    minCue: c.hits.length > 0 ? Math.min(...c.hits.map((h) => h.cue)) : -1,
    hits: c.hits.map((h) => ({ ...h })),
  };
}

export function c3Record(
  sim: Colony3,
  orient: string,
  at: string,
  input = "sim",
  dash: C3DashLog | null = null,
  controls: C3ControlVariant | null = null,
): C3RunRecord {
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
  const mo = m.morsels;
  const h = m.hunt;
  const bloom = m.phases[2].time;
  let hunt: C3HuntRecord | null = null;
  if (h) {
    const dur = (h.end >= 0 ? h.end : sim.t) - h.start;
    hunt = {
      reach: { ...h.reach },
      duration: r2(dur),
      hits: h.hits,
      hitsPerSec: dur > 0 ? r2(h.hits / dur) : 0,
      bursts: h.bursts,
      lunges: h.lunges,
      byLunge: h.byLunge,
      faced: h.faced,
      tumbles: h.tumbles,
      reachable: h.reachable,
      firstReach: r2(h.firstReach),
      unsolved: h.unsolved,
      thinned: h.thinned,
      holds: h.holds,
      burstCut: h.burstCut,
      hitsCarried: h.hitsCarried,
      hitsNew: h.hitsNew,
      broadsides: h.broadsides,
      insideCuts: h.insideCuts,
      caught: h.caught,
      liveMean: h.time > 0 ? r2(h.liveSum / h.time) : 0,
      liveMax: h.liveMax,
    };
  }
  return {
    v: 6,
    proto: "colony3",
    build: PROTO3_BUILD,
    kit: sim.kit.id,
    seed: sim.seed,
    model: sim.cfg.feed ? "feed" : "seams",
    handling: {
      accel: r2(sim.cfg.accelT),
      brake: r2(sim.cfg.brakeT),
      grip: r2(sim.cfg.gripT),
      arm: gripArm(sim.cfg),
    },
    yield: sim.kit.bite,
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
    entry: { ...sim.entry, rechargeT: r2(sim.entry.rechargeT) },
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
    morsels: {
      thrown: mo.thrown,
      eaten: mo.eaten,
      reabsorbed: mo.reabsorbed,
      catchRate: mo.thrown > 0 ? r2(mo.eaten / mo.thrown) : -1,
      contestedShare: mo.eaten > 0 ? r2(mo.contested / mo.eaten) : -1,
    },
    lungeFoodShare: m.lunges > 0 ? r2(m.lungeFood / m.lunges) : -1,
    phaseHits: [...m.phaseHits],
    bloomHitsPerSec: bloom > 0 ? r2(m.phaseHits[2] / bloom) : -1,
    sets: m.sets.map((s) => ({ ...s })),
    hunt,
    feedGate: { ...m.feedGate },
    orient,
    input,
    dash: dash ? { ...dash, tries: dash.tries.map((x) => ({ ...x })) } : null,
    controls: controls ? { ...controls } : null,
    camera: camRecord(sim),
    at,
  };
}
