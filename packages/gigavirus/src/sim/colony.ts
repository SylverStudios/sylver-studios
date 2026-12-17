import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { placeRail, railRect, railScreen } from "./camera/rail.ts";
import type { RailMark } from "./camera/rail.ts";
import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { clamp, clamp01, len, lerp, wrapAngle } from "./math.ts";
import { SPECIES, bodyRadius } from "./species.ts";
import { TUNING } from "./tuning.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, SpeciesDef, ViewRect, ViewZone } from "./types.ts";

export type { BossHost } from "./boss.ts";

const DEG = Math.PI / 180;

export const POSE_KIND = 4;
export const TELL_KIND = 5;

export const COLONY = {
  radius: 210,
  seedSets: [3, 4, 5] as const,
  seedLoss: 0.026,
  seedGain: 0.014,
  seedRatio: 0.3,
  seedFlight: 0.55,
  seedStagger: 0.12,
  seedLife: 6.5,
  landGap: [0.4, 0.95] as const,
  firstReach: [0.5, 0.75] as const,
  playerClear: 0.3,
  seedChord: [0.45, 0.65] as const,
  seedArc: 110 * DEG,
  seedSpacing: 0.4,
  seedRoute: 0.75,
  seedLead: 0.55,
  owedMax: 2,
  throwTries: 4,
  seedEnvelope: 1.08,
  seedHop: 0.3,
  seedHops: 2,
  hopStep: 0.2,
  setPause: 1.5,
  setEvery: 9.25,
  firstSet: 1.2,
  phaseCuts: [1 / 3, 2 / 3] as const,
  pursueSpeed: 48,
  advanceSpeed: 110,
  seedKeep: 1.25,
  farReach: 1,
  stallGap: 0.5,
  stallAfter: 1.5,
  backGap: 0.6,
  backTurn: 35 * DEG,
  backSpeed: 140,
  backMax: 3,
  backDone: 20,
  arriveSpeed: 170,
  arriveMax: 5,
  surgeInterval: [6.4, 5.4, 4.6] as const,
  surgeTelegraph: 0.85,
  surgeDuration: 0.6,
  surgeSpeed: 300,
  surgeRange: 3.2,
  surgeGapCap: 384,
  surgeBrake: 900,
  fleeSpeedFactor: 0.5,
  fleeAccel: 520,
  fleeLook: 0.45,
  scatterKick: 220,
  finalReach: 0.75,
  pollenSlots: 12,
  pollenFirstShots: 9,
  pollenShots: [10, 11] as const,
  pollenTurn: 21 * DEG,
  pollenSpeed: 0.55,
  pollenWallPad: 0.05,
  pollenEcho: [0.9, 1.2] as const,
  pollenPitch: 4.3,
  pollenSector: 8.6,
  pollenOff: 0.15,
  pollenReact: 0.4,
  pollenHorizon: 7,
  pollenPass: 0.3,
  pollenRecheck: 0.25,
  pollenRecheckSpan: 2.5,
  railSoon: 1.5,
  railThreat: 0.5,
  pollenEvery: [2.2, 2.7, 2.5] as const,
  pollenWind: 0.75,
  pollenFirstWind: 1,
  pollenFirst: 1.6,
  pollenNudge: [0, 5 * DEG, -5 * DEG, 10 * DEG, -10 * DEG] as const,
  seedClear: 12 * DEG,
  pollenAfterSet: 0.9,
  pollenBeforeSet: 0.3,
  shotRatio: 0.25,
  daughterRatio: 1.08,
  daughterSpread: 75 * DEG,
  daughterTurn: 0.9,
  nurseRatio: 1.08,
  fanWind: 0.5,
  fanDefer: 0.5,
  fanCheekAt: 0.895,
  fanTipAt: 1.35,
  shoulderRatio: 0.25,
  viewInset: 0.25,
  slingFirst: 2.5,
  slingStagger: [1, 0.85] as const,
  slingSwell: 0.65,
  slingSpeed: 0.75,
  slingPast: 0.36,
  slingReach: [0.82, 1.64] as const,
  slingFanAt: 0.45,
  slingFanSpread: 20 * DEG,
  slingFanSpeed: 0.58,
  slingFanLife: 2.6,
  slingBack: 0.6,
  slingRest: 1,
  podEvery: [0, 2.4, 3.2] as const,
  podFirst: 1.2,
  podSwell: 0.6,
  podSpeed: 0.34,
  podReach: 1.7,
  podBearing: 60 * DEG,
  podAcross: 55 * DEG,
  podFanAt: [1.1, 2.5] as const,
  podFanSpread: 25 * DEG,
  podFanSpeed: 0.5,
  podFanLife: 3,
  podHold: 0.4,
  podMax: 4,
  scatterTime: 0.9,
  scarFirst: 2.5,
  scarEvery: [6, 7] as const,
  scarBlush: 0.7,
  scarRead: 0.45,
  scarInset: 0.2,
  scarLock: 0.15,
  scarWarnMin: 0.8,
  scarWarnPad: 0.25,
  scarReact: 0.3,
  scarLen: 2.4,
  scarWidth: 0.35,
  scarSweep: 65 * DEG,
  scarSpeedCap: 0.55,
  scarDur: 1.35,
  scarAfterSet: 1.7,
  scarStart: [0.35, 0.6] as const,
  vetoReact: 0.3,
  vetoSpeed: 0.8,
  vetoDt: 1 / 30,
  vetoLegs: [0.35, 0.7] as const,
  vetoMargin: 5,
  vetoPostpone: 0.22,
  vetoTries: 3,
  vetoTurns: [0, 10 * DEG, -10 * DEG, 20 * DEG, -20 * DEG] as const,
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  railScreens: 0.9,
  heldGap: 0.5,
  zoneSlack: 0.5,
  zoneStep: 0.05,
  viewEntry: 720,
  viewFight: 1050,
  viewBloom: 875,
  viewRate: 1.2,
  viewExp: 0.75,
  meterFloor: 2.2,
  meterPad: 1.08,
} as const;

const enum ColonyState {
  Arrive,
  Pursue,
  SurgeTelegraph,
  Surge,
  Flee,
}

interface SeedEnd {
  x: number;
  y: number;
  r: number;
  a: number;
  route: number;
  dir: number;
}

interface Seed {
  id: number;
  set: number;
  at: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
  t: number;
  flight: number;
  life: number;
  hops: number;
}

type EscortKind = "daughter" | "pod";
type EscortState = "rest" | "swell" | "out" | "hold" | "back" | "scatter";

interface Escort {
  id: number;
  kind: EscortKind;
  state: EscortState;
  side: number;
  bearing: number;
  since: number;
  next: number;
  tries: number;
  launchAt: number;
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  dur: number;
  speed: number;
  fans: Array<number>;
  aim: number;
  r: number;
  retire: boolean;
  prime: number;
  primeAim: number;
  primeDrop: number;
  primeSince: number;
  primeWait: number;
  broken: boolean;
}

interface FanShape {
  offs: ReadonlyArray<number>;
  spread: number;
  speed: number;
  life: number;
}

interface Volley {
  tellAt: number;
  at: number;
  angles: Array<number>;
  first: boolean;
  charged: boolean;
  ports: Array<number>;
  fired: boolean;
  echo: Array<number>;
  echoAt: number;
  echoCharged: boolean;
  echoPorts: Array<number>;
}

interface Band {
  id: number;
  t0: number;
  liveAt: number;
  endAt: number;
  a0: number;
  sweep: number;
  len: number;
  width: number;
  hit: boolean;
  fired: boolean;
}

export interface ColonyVolleyView {
  x: number;
  y: number;
  r: number;
  angles: ReadonlyArray<number>;
  u: number;
  first: boolean;
}

export interface ColonySurgeView {
  phase: "tell" | "drive" | "after";
  el: number;
  aim: number;
}

export interface ColonyLean {
  aim: number;
  u: number;
  after: number;
}

export interface ColonyFanView {
  id: number;
  x: number;
  y: number;
  r: number;
  aim: number;
  angles: ReadonlyArray<number>;
  el: number;
}

export interface ColonyBandView {
  phase: "blush" | "lock" | "lead" | "live";
  u: number;
  x: number;
  y: number;
  inner: number;
  outer: number;
  width: number;
  angle: number;
  a0: number;
  sweep: number;
  since: number;
}

export interface ColonyRailSource {
  id: number;
  x: number;
  y: number;
  kind: "mother" | "volley" | "sweep";
  heading: number;
  eta?: number;
}

interface Incoming {
  id: number;
  x: number;
  y: number;
  heading: number;
  eta: number;
}

interface Front {
  id: number;
  x: number;
  y: number;
  r: number;
  at: number;
}

interface Disc {
  x: number;
  y: number;
  r: number;
}

interface Seg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  hw: number;
}

type DiscTrack = (t: number, out: Disc) => boolean;
type BandTrack = (t: number, out: Seg) => boolean;

interface Field {
  steps: number;
  n: number;
  x: Float64Array;
  y: Float64Array;
  r: Float64Array;
  band: Float64Array;
}

const HEADS: ReadonlyArray<readonly [number, number]> = (() => {
  const out: Array<readonly [number, number]> = [[0, 0]];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    out.push([Math.cos(a), Math.sin(a)]);
  }
  return out;
})();

const DISC: Disc = { x: 0, y: 0, r: 0 };
const SEG: Seg = { x0: 0, y0: 0, x1: 0, y1: 0, hw: 0 };
const POD_FAN: ReadonlyArray<number> = [-1, -1 / 3, 1 / 3, 1];
const SLING_FAN: ReadonlyArray<number> = [-1, 0, 1];

export function colonyRailMarks(
  sources: ReadonlyArray<ColonyRailSource>,
  v: ViewRect,
): Array<RailMark> {
  const s = railScreen(v);
  const kx = s.w / v.w;
  const ky = s.h / v.h;
  return sources.map((q) => ({
    kind: q.kind,
    sx: (q.x - v.x) * kx,
    sy: (q.y - v.y) * ky,
    edible: false,
    key: q.id,
    sweep: q.kind === "sweep" ? q.heading : undefined,
    soon: q.eta === undefined ? undefined : clamp01(1 - q.eta / COLONY.railSoon),
  }));
}

function ms(s: number): number {
  return Math.round(s * 1000);
}

function ease(u: number): number {
  const k = 1 - clamp(u, 0, 1);
  return 1 - k * k * k;
}

function wallReach(x: number, y: number, a: number, lim: number): number {
  const b = x * Math.cos(a) + y * Math.sin(a);
  const disc = b * b - (x * x + y * y - lim * lim);
  return disc > 0 ? Math.max(0, -b + Math.sqrt(disc)) : 0;
}

function rayIntoRect(
  x: number,
  y: number,
  vx: number,
  vy: number,
  l: number,
  t: number,
  r: number,
  b: number,
): number {
  let lo = 0;
  let hi = Number.POSITIVE_INFINITY;
  for (const [p, d, a0, a1] of [
    [x, vx, l, r],
    [y, vy, t, b],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < a0 || p > a1) {
        return -1;
      }
      continue;
    }
    const u0 = (a0 - p) / d;
    const u1 = (a1 - p) / d;
    lo = Math.max(lo, Math.min(u0, u1));
    hi = Math.min(hi, Math.max(u0, u1));
  }
  return lo <= hi ? lo : -1;
}

function touchesView(v: ViewRect, x: number, y: number, r: number): boolean {
  return x + r > v.x && x - r < v.x + v.w && y + r > v.y && y - r < v.y + v.h;
}

function underControl(v: ViewRect, zones: ReadonlyArray<ViewZone>, x: number, y: number): boolean {
  return zones.some((z) => len(x - v.x - z.x * v.w, y - v.y - z.y * v.h) < z.r * v.w);
}

function insideView(v: ViewRect, x: number, y: number, m: number): boolean {
  return x - m >= v.x && x + m <= v.x + v.w && y - m >= v.y && y + m <= v.y + v.h;
}

function readable(
  v: ViewRect,
  zones: ReadonlyArray<ViewZone>,
  x: number,
  y: number,
  m: number,
): boolean {
  return insideView(v, x, y, m) && !underControl(v, zones, x, y);
}

function segDist2(px: number, py: number, s: Seg): number {
  const dx = s.x1 - s.x0;
  const dy = s.y1 - s.y0;
  const l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? clamp01(((px - s.x0) * dx + (py - s.y0) * dy) / l2) : 0;
  const qx = s.x0 + dx * u - px;
  const qy = s.y0 + dy * u - py;
  return qx * qx + qy * qy;
}

function blocked(f: Field, k: number, x: number, y: number, pr: number): boolean {
  const base = k * f.n;
  for (let i = 0; i < f.n; i++) {
    const r = f.r[base + i];
    if (r < 0) {
      continue;
    }
    const dx = x - f.x[base + i];
    const dy = y - f.y[base + i];
    const rr = r + pr;
    if (dx * dx + dy * dy < rr * rr) {
      return true;
    }
  }
  const b = k * 5;
  const hw = f.band[b + 4];
  if (hw >= 0) {
    SEG.x0 = f.band[b];
    SEG.y0 = f.band[b + 1];
    SEG.x1 = f.band[b + 2];
    SEG.y1 = f.band[b + 3];
    const rr = hw + pr;
    if (segDist2(x, y, SEG) < rr * rr) {
      return true;
    }
  }
  return false;
}

interface Walker {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Stride {
  speed: number;
  acc: number;
  pr: number;
  lim: number;
}

function walk(
  f: Field,
  w: Walker,
  k0: number,
  k1: number,
  hx: number,
  hy: number,
  s: Stride,
): boolean {
  const dt = COLONY.vetoDt;
  const step = s.acc * dt;
  for (let k = k0 + 1; k <= k1; k++) {
    const dx = hx * s.speed - w.vx;
    const dy = hy * s.speed - w.vy;
    const dl = len(dx, dy);
    if (dl <= step) {
      w.vx = hx * s.speed;
      w.vy = hy * s.speed;
    } else {
      w.vx += (dx / dl) * step;
      w.vy += (dy / dl) * step;
    }
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    const d = len(w.x, w.y);
    if (d > s.lim) {
      w.x *= s.lim / d;
      w.y *= s.lim / d;
    }
    if (blocked(f, k, w.x, w.y, s.pr)) {
      return false;
    }
  }
  return true;
}

function coast(f: Field, w: Walker, k1: number, s: Stride): boolean {
  const dt = COLONY.vetoDt;
  for (let k = 1; k <= k1; k++) {
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    const d = len(w.x, w.y);
    if (d > s.lim) {
      w.x *= s.lim / d;
      w.y *= s.lim / d;
    }
    if (blocked(f, k, w.x, w.y, s.pr)) {
      return false;
    }
  }
  return true;
}

function escapes(f: Field, from: Walker, s: Stride, react: number): boolean {
  const start: Walker = { ...from };
  const kr = Math.min(f.steps, Math.round(react / COLONY.vetoDt));
  if (!coast(f, start, kr, s)) {
    return false;
  }
  if (kr >= f.steps) {
    return true;
  }
  const a: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
  const b: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
  for (const [hx, hy] of HEADS) {
    for (const leg of COLONY.vetoLegs) {
      a.x = start.x;
      a.y = start.y;
      a.vx = start.vx;
      a.vy = start.vy;
      const k1 = Math.min(f.steps, kr + Math.round(leg / COLONY.vetoDt));
      if (!walk(f, a, kr, k1, hx, hy, s)) {
        continue;
      }
      if (k1 >= f.steps) {
        return true;
      }
      for (const [gx, gy] of HEADS) {
        b.x = a.x;
        b.y = a.y;
        b.vx = a.vx;
        b.vy = a.vy;
        if (walk(f, b, k1, f.steps, gx, gy, s)) {
          return true;
        }
      }
    }
  }
  return false;
}

export class ColonyBoss implements ApexBoss {
  readonly id: number;
  readonly kind = "colony";
  readonly feeds = true;
  private state = ColonyState.Arrive;
  private stateTimer = 0;
  private surgeTimer: number = COLONY.surgeInterval[0] * 0.7;
  private surgeX = 0;
  private surgeY = 0;
  private surgeCue = 0;
  private surgeUntil = Number.NEGATIVE_INFINITY;
  private surgeAim = 0;
  private surgeEndAt = Number.NEGATIVE_INFINITY;
  private surgeBroken = false;
  private wasEdible = false;
  private seeds: Array<Seed> = [];
  private setTimer: number = COLONY.firstSet;
  private side = 1;
  private owed = 0;
  private throwFails = 0;
  private stallT = 0;
  private backTo: Vec2 | null = null;
  private backUntil = 0;
  private mass0 = 0;
  private r0 = 0;
  private gap0 = 1;
  private entryR = 1;
  private entryArea = 1;
  private swim = 1;
  private plain = 1;
  private shotR = 1;
  private seedR = 1;
  private caught = 0;
  private fed = 0;
  private phaseIdx = 0;
  private closing = false;
  private fightT = -1;
  private readonly bornAt: number;
  private lastSet = Number.NEGATIVE_INFINITY;
  private setSeq = 0;
  private volley: Volley | null = null;
  private nextVolley = Number.POSITIVE_INFINITY;
  private volleyTries = 0;
  private volleys = 0;
  private ringRot = 0;
  private shots: Array<number> = [];
  private escorts: Array<Escort> = [];
  private nextPod = Number.POSITIVE_INFINITY;
  private podTries = 0;
  private nurseR = 0;
  private podSide = 1;
  private band: Band | null = null;
  private nextScar = Number.POSITIVE_INFINITY;
  private scarTries = 0;
  private serial = 0;
  private viewNow: number = COLONY.viewEntry;
  private readonly cue = new CueClock();
  private readonly vis = new CueClock();
  private readonly fronts = new Map<number, number>();
  private waves: Array<Front> = [];
  private frontSeq = 0;
  private nextRecheck = 0;
  private incoming: Array<Incoming> = [];
  private readonly seen = new Set<number>();
  private readonly heldAt = new Map<number, number>();
  private resumedAt = Number.NEGATIVE_INFINITY;
  private budget: number = COLONY.visibleBudget;
  private hidden: number = COLONY.edgeBudget;
  private readonly metrics = {
    volleys: 0,
    slings: 0,
    pods: 0,
    scars: 0,
    fans: 0,
    vetoed: 0,
    held: 0,
    repositions: 0,
    shortSets: 0,
    hops: 0,
    withdrawn: 0,
    echoes: 0,
    suppressed: 0,
  };
  defeated = false;

  constructor(host: BossHost, x: number, y: number) {
    const c = host.spawnCreature(SPECIES.colony, x, y, COLONY.radius, 0);
    c.noCull = true;
    this.id = c.id;
    this.bornAt = host.time;
    this.entryR = host.playerR;
    this.entryArea = host.playerR * host.playerR;
    this.swim = Math.max(1, host.playerSwimSpeed);
    const t = TUNING.player;
    this.plain =
      t.baseTopSpeed * Math.pow(Math.max(1, host.playerR) / TUNING.startRadius, t.topSpeedSizeExp);
    this.shotR = Math.max(4, host.playerR * COLONY.shotRatio);
    this.seedR = Math.max(bodyRadius(SPECIES.nodule) * 0.8, host.playerR * COLONY.seedRatio);
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  get body(): number {
    return this.id;
  }

  partsLeft(): number {
    return 0;
  }

  totalParts(): number {
    return 0;
  }

  seedsCaught(): number {
    return this.caught;
  }

  phase(): number {
    return this.phaseIdx;
  }

  stats(): Readonly<typeof this.metrics> {
    return this.metrics;
  }

  partGain(): number {
    return this.entryArea * COLONY.seedGain;
  }

  meterSpan(): number {
    return Math.max(COLONY.meterFloor, (COLONY.meterPad * this.r0) / Math.max(1, this.entryR));
  }

  viewShort(): number {
    const r0 = this.r0 > 0 ? this.r0 : COLONY.radius;
    return this.viewNow * Math.pow(r0 / COLONY.radius, COLONY.viewExp);
  }

  onPartEaten(host: BossHost, part: Creature): void {
    const escort = this.escorts.findIndex((e) => e.id === part.id);
    if (escort >= 0) {
      this.escorts.splice(escort, 1);
      this.forget(part.id);
      return;
    }
    const seed = this.seeds.find((s) => s.id === part.id);
    if (seed) {
      host.emit({
        type: "partEnd",
        id: seed.id,
        set: seed.set,
        how: seed.t >= seed.flight ? "caught" : "early",
        atMs: ms(host.time - seed.at),
      });
    }
    this.seeds = this.seeds.filter((s) => s.id !== part.id);
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.caught++;
    const mass = Math.max(1, this.mass0 * (1 - COLONY.seedLoss * this.caught) + this.fed);
    c.r = Math.sqrt(mass);
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
    this.settle(host, c);
  }

  /** A leftover she won at the feast: it stays hers through every later catch. */
  feed(host: BossHost, area: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.fed += area;
    c.r = Math.sqrt(c.r * c.r + area);
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.settle(host, c);
    this.budget = Math.max(COLONY.visibleBudget, reactionBudget(host.reversal));
    this.hidden = Math.max(COLONY.edgeBudget, hiddenBudget(host.reversal));
    this.stepSeeds(host, c, dt);
    this.trackShots(host);
    this.stepEscorts(host, c, dt);
    this.stepBand(host, c);
    if (this.attacking(host)) {
      this.planAttacks(host, c);
    }
    this.updateCues(host, c);
    this.updateView(dt);
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    let tvx = 0;
    let tvy = 0;
    let accel = 220;
    const haste = bossHaste(host);
    this.stateTimer -= dt;
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      return;
    }
    switch (this.state) {
      case ColonyState.Arrive: {
        tvx = (dx / d) * COLONY.arriveSpeed * haste;
        tvy = (dy / d) * COLONY.arriveSpeed * haste;
        if (gap < 220 || host.time - this.bornAt >= COLONY.arriveMax) {
          this.state = ColonyState.Pursue;
          this.beginFight(host, c);
        }
        break;
      }
      case ColonyState.Pursue: {
        const far = d - c.r > COLONY.landGap[1] * this.plain + COLONY.farReach * this.swim;
        const speed =
          (far
            ? COLONY.advanceSpeed
            : this.seedAhead(host, c, dx / d, dy / d)
              ? 0
              : COLONY.pursueSpeed) * haste;
        tvx = (dx / d) * speed;
        tvy = (dy / d) * speed;
        accel = len(c.vx, c.vy) > speed * 1.5 ? COLONY.surgeBrake : 90;
        this.surgeTimer -= dt;
        if (!host.playerAlive) {
          break;
        }
        this.trackStall(host, c, gap, dt);
        const back = this.backTo;
        if (back) {
          const bx = back.x - c.x;
          const by = back.y - c.y;
          const bd = len(bx, by) || 1;
          tvx = (bx / bd) * COLONY.backSpeed * haste;
          tvy = (by / bd) * COLONY.backSpeed * haste;
          accel = 220;
          break;
        }
        const reach = Math.min(c.r * COLONY.surgeRange, COLONY.surgeGapCap);
        if (
          this.surgeTimer <= 0 &&
          gap < reach &&
          this.band === null &&
          !this.commitSurge(host, c)
        ) {
          this.surgeTimer = COLONY.vetoPostpone;
        }
        break;
      }
      case ColonyState.SurgeTelegraph: {
        c.telegraph = Math.max(0, this.stateTimer);
        accel = 400;
        if (this.stateTimer <= 0) {
          c.telegraph = 0;
          if (this.surgeBroken) {
            this.cancelSurge(host, c);
            break;
          }
          this.state = ColonyState.Surge;
          this.stateTimer = COLONY.surgeDuration;
          const sx = this.surgeX - c.x;
          const sy = this.surgeY - c.y;
          const sd = len(sx, sy) || 1;
          c.vx = (sx / sd) * COLONY.surgeSpeed * haste;
          c.vy = (sy / sd) * COLONY.surgeSpeed * haste;
          this.surgeAim = Math.atan2(sy, sx);
          host.emit({ type: "bossSurge", id: c.id });
        }
        break;
      }
      case ColonyState.Surge: {
        const sp = len(c.vx, c.vy) || 1;
        tvx = (c.vx / sp) * COLONY.surgeSpeed * haste;
        tvy = (c.vy / sp) * COLONY.surgeSpeed * haste;
        accel = 2000;
        if (this.stateTimer <= 0) {
          this.state = ColonyState.Pursue;
          this.surgeEndAt = host.time;
          this.surgeUntil = host.time + len(c.vx, c.vy) / COLONY.surgeBrake;
          this.surgeTimer = COLONY.surgeInterval[this.phaseIdx] * host.rng.range(0.85, 1.2);
        }
        break;
      }
      case ColonyState.Flee: {
        const speed = host.playerSwimSpeed * COLONY.fleeSpeedFactor;
        const away = this.fleeDir(host, c, -dx / d, -dy / d, speed);
        tvx = away.x * speed;
        tvy = away.y * speed;
        accel = COLONY.fleeAccel;
        break;
      }
    }
    const ddx = tvx - c.vx;
    const ddy = tvy - c.vy;
    const dl = len(ddx, ddy);
    const step = accel * dt;
    if (dl <= step) {
      c.vx = tvx;
      c.vy = tvy;
    } else {
      c.vx += (ddx / dl) * step;
      c.vy += (ddy / dl) * step;
    }
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (!this.owns(c.id)) {
      return true;
    }
    if (c.id !== this.id && this.disarmed(host)) {
      return false;
    }
    if (c.id === this.id && this.surgeCue !== 0) {
      return this.allowId(this.surgeCue, c.x, c.y, host);
    }
    return this.allowId(c.id, c.x, c.y, host);
  }

  intangible(c: Creature): boolean {
    if (c.parentId !== this.id || c.species.id !== SPECIES.pod.id) {
      return false;
    }
    return this.escorts.some((e) => e.id === c.id && e.state === "swell");
  }

  private seedAhead(host: BossHost, c: Creature, ux: number, uy: number): boolean {
    const keep = c.r + this.seedR + host.playerR * COLONY.seedKeep;
    for (const s of this.seeds) {
      const sx = s.x - c.x;
      const sy = s.y - c.y;
      if (sx * ux + sy * uy > 0 && len(sx, sy) < keep) {
        return true;
      }
    }
    return false;
  }

  private trackStall(host: BossHost, c: Creature, gap: number, dt: number): void {
    if (this.backTo) {
      if (
        len(this.backTo.x - c.x, this.backTo.y - c.y) < COLONY.backDone ||
        host.time >= this.backUntil
      ) {
        this.backTo = null;
      }
      return;
    }
    const need = this.seen.has(this.id) ? this.budget : this.hidden;
    const stuck = gap < host.playerR * COLONY.stallGap && this.cue.age(this.id, host.time) < need;
    this.stallT = stuck ? this.stallT + dt : 0;
    if (this.stallT < COLONY.stallAfter) {
      return;
    }
    this.stallT = 0;
    this.backOff(host, c);
  }

  private backOff(host: BossHost, c: Creature): void {
    this.backTo = this.backPoint(host, c);
    this.backUntil = host.time + COLONY.backMax;
    this.metrics.repositions++;
  }

  private backPoint(host: BossHost, c: Creature): Vec2 {
    const px = host.playerX;
    const py = host.playerY;
    const from = Math.atan2(c.y - py, c.x - px);
    const reach = c.r + host.playerR + COLONY.backGap * this.plain;
    let fallback: Vec2 | null = null;
    for (const k of [0, 1, -1, 2, -2, 3, -3]) {
      const a = from + k * this.side * COLONY.backTurn;
      const x = px + Math.cos(a) * reach;
      const y = py + Math.sin(a) * reach;
      if (len(x, y) > host.arenaR - c.r) {
        continue;
      }
      if (readable(host.view, host.zones, x - Math.cos(a) * c.r, y - Math.sin(a) * c.r, 0)) {
        return { x, y };
      }
      fallback ??= { x, y };
    }
    return fallback ?? { x: px + Math.cos(from) * reach, y: py + Math.sin(from) * reach };
  }

  private commitSurge(host: BossHost, c: Creature): boolean {
    const tx = host.playerX + host.playerVX * 0.2;
    const ty = host.playerY + host.playerVY * 0.2;
    const a = Math.atan2(ty - c.y, tx - c.x);
    const sx = c.x + Math.cos(a) * c.r;
    const sy = c.y + Math.sin(a) * c.r;
    if (!this.tellClear(host, sx, sy, c.r * COLONY.shoulderRatio, COLONY.surgeTelegraph)) {
      this.metrics.vetoed++;
      return false;
    }
    const prev = this.state;
    const timer = this.stateTimer;
    const px = this.surgeX;
    const py = this.surgeY;
    this.state = ColonyState.SurgeTelegraph;
    this.stateTimer = COLONY.surgeTelegraph;
    this.surgeX = tx;
    this.surgeY = ty;
    if (!this.vetoOk(host, c, COLONY.surgeTelegraph, [], null, -1)) {
      this.state = prev;
      this.stateTimer = timer;
      this.surgeX = px;
      this.surgeY = py;
      this.metrics.vetoed++;
      return false;
    }
    c.telegraphKind = 2;
    this.surgeBroken = false;
    if (this.surgeCue !== 0) {
      this.forget(this.surgeCue);
    }
    this.serial++;
    this.surgeCue = -1000 - this.serial;
    this.cue.start(this.surgeCue, Math.max(host.time, this.resumedAt));
    this.seen.add(this.surgeCue);
    host.emit({
      type: "bossTelegraph",
      id: c.id,
      kind: "surge",
      x: c.x,
      y: c.y,
      tx,
      ty,
    });
    return true;
  }

  private cancelSurge(host: BossHost, c: Creature): void {
    this.state = ColonyState.Pursue;
    this.surgeTimer = COLONY.vetoPostpone;
    this.surgeBroken = false;
    c.telegraph = 0;
    c.telegraphKind = 0;
    if (this.surgeCue !== 0) {
      this.forget(this.surgeCue);
      this.surgeCue = 0;
    }
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: "surge",
      phase: "cancel",
      x: c.x,
      y: c.y,
      lead: 0,
    });
  }

  private surging(t: number): boolean {
    return (
      this.state === ColonyState.SurgeTelegraph ||
      this.state === ColonyState.Surge ||
      t < this.surgeUntil
    );
  }

  private shoulderReadable(host: BossHost, c: Creature): boolean {
    const a =
      this.state === ColonyState.SurgeTelegraph
        ? Math.atan2(this.surgeY - c.y, this.surgeX - c.x)
        : Math.atan2(c.vy, c.vx);
    return readable(host.view, host.zones, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, 0);
  }

  private escortRead(host: BossHost, n: Creature, aim: number): boolean {
    const v = host.view;
    const z = host.zones;
    return (
      readable(v, z, n.x, n.y, n.r * COLONY.viewInset) &&
      readable(v, z, n.x + Math.cos(aim) * n.r, n.y + Math.sin(aim) * n.r, 0)
    );
  }

  private scarClear(host: BossHost, c: Creature, a: number, width: number, tell: number): boolean {
    const x = c.x + Math.cos(a) * c.r;
    const y = c.y + Math.sin(a) * c.r;
    const m = Math.max(width, c.r * COLONY.scarInset);
    if (!insideView(host.view, x, y, m) || !this.tellClear(host, x, y, width, tell)) {
      return false;
    }
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const rvx = c.vx - host.playerVX * k;
    const rvy = c.vy - host.playerVY * k;
    const n = Math.ceil(tell / COLONY.zoneStep);
    for (let i = 1; i <= n; i++) {
      const tau = (tell * i) / n;
      if (!readable(host.view, host.zones, x + rvx * tau, y + rvy * tau, m)) {
        return false;
      }
    }
    return true;
  }

  private scarRead(host: BossHost, c: Creature, b: Band): boolean {
    const v = host.view;
    const z = host.zones;
    const m = Math.max(b.width, c.r * COLONY.scarInset);
    const a1 = b.a0 + b.sweep;
    return (
      readable(v, z, c.x + Math.cos(b.a0) * c.r, c.y + Math.sin(b.a0) * c.r, m) &&
      readable(v, z, c.x + Math.cos(a1) * c.r, c.y + Math.sin(a1) * c.r, m)
    );
  }

  private disarmed(host: BossHost): boolean {
    if (this.state === ColonyState.Flee) {
      return true;
    }
    const m = host.creatureById(this.id);
    return m !== undefined && m.alive && m.r < host.playerR;
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.vis.clear();
    this.heldAt.clear();
  }

  volleyView(time: number): ColonyVolleyView | null {
    const v = this.volley;
    if (!v) {
      return null;
    }
    if (v.fired) {
      return {
        x: 0,
        y: 0,
        r: this.shotR,
        angles: v.echo,
        u: clamp01((time - v.at) / Math.max(0.01, v.echoAt - v.at)),
        first: false,
      };
    }
    return {
      x: 0,
      y: 0,
      r: this.shotR,
      angles: v.angles,
      u: clamp01((time - v.tellAt) / Math.max(0.01, v.at - v.tellAt)),
      first: v.first,
    };
  }

  surgeView(time: number, c: Creature): ColonySurgeView | null {
    if (this.state === ColonyState.SurgeTelegraph) {
      return {
        phase: "tell",
        el: COLONY.surgeTelegraph - Math.max(0, this.stateTimer),
        aim: Math.atan2(this.surgeY - c.y, this.surgeX - c.x),
      };
    }
    if (this.state === ColonyState.Surge) {
      return {
        phase: "drive",
        el: COLONY.surgeDuration - Math.max(0, this.stateTimer),
        aim: this.surgeAim,
      };
    }
    if (this.state === ColonyState.Pursue && time >= this.surgeEndAt) {
      return { phase: "after", el: time - this.surgeEndAt, aim: this.surgeAim };
    }
    return null;
  }

  leanOf(id: number, time: number): ColonyLean | null {
    const e = this.escorts.find((x) => x.id === id);
    if (!e) {
      return null;
    }
    if (e.state === "swell") {
      return {
        aim: e.aim,
        u: clamp01((time - e.since) / Math.max(0.01, e.launchAt - e.since)),
        after: -1,
      };
    }
    return e.state === "out" ? { aim: e.aim, u: 1, after: time - e.since } : null;
  }

  fanViews(
    host: { creatureById(id: number): Creature | undefined },
    time: number,
  ): Array<ColonyFanView> {
    const out: Array<ColonyFanView> = [];
    for (const e of this.escorts) {
      if (e.prime < 0) {
        continue;
      }
      const n = host.creatureById(e.id);
      if (!n || !n.alive) {
        continue;
      }
      const { offs, spread } = this.fanShape(e);
      const angles: Array<number> = [];
      for (let i = 0; i < offs.length; i++) {
        if (i !== e.primeDrop) {
          angles.push(e.primeAim + offs[i] * spread);
        }
      }
      out.push({ id: n.id, x: n.x, y: n.y, r: n.r, aim: e.primeAim, angles, el: time - e.prime });
    }
    return out;
  }

  bandView(time: number, c: Creature): ColonyBandView | null {
    const b = this.band;
    if (!b) {
      return null;
    }
    const live = time >= b.liveAt;
    const lockAt = b.t0 + COLONY.scarBlush;
    const leadAt = lockAt + COLONY.scarLock;
    const phase = live ? "live" : time >= leadAt ? "lead" : time >= lockAt ? "lock" : "blush";
    const u = live
      ? clamp01((time - b.liveAt) / COLONY.scarDur)
      : phase === "lead"
        ? clamp01((time - leadAt) / Math.max(0.01, b.liveAt - leadAt))
        : phase === "lock"
          ? clamp01((time - lockAt) / COLONY.scarLock)
          : clamp01((time - b.t0) / COLONY.scarBlush);
    return {
      phase,
      u,
      x: c.x,
      y: c.y,
      inner: c.r,
      outer: c.r + b.len,
      width: b.width,
      angle: this.bandAngle(b, time),
      a0: b.a0,
      sweep: b.sweep,
      since: time - b.t0,
    };
  }

  railSources(host: {
    view: ViewRect;
    time: number;
    creatureById(id: number): Creature | undefined;
  }): Array<ColonyRailSource> {
    const v = host.view;
    const out: Array<ColonyRailSource> = [];
    const reach = Math.max(v.w, v.h) * COLONY.railScreens;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const add = (n: Creature, kind: ColonyRailSource["kind"]): void => {
      if (touchesView(v, n.x, n.y, n.r) || !this.railFlag(v, n, reach, cx, cy)) {
        return;
      }
      out.push({ id: n.id, x: n.x, y: n.y, kind, heading: Math.atan2(n.vy, n.vx) });
    };
    for (const m of this.incoming) {
      const n = host.creatureById(m.id);
      if (n && n.alive) {
        out.push({ id: m.id, x: m.x, y: m.y, kind: "volley", heading: m.heading, eta: m.eta });
      }
    }
    for (const e of this.escorts) {
      const n = host.creatureById(e.id);
      if (n && n.alive && e.state !== "rest" && e.state !== "swell") {
        add(n, "mother");
      }
    }
    const b = this.band;
    const m = host.creatureById(this.id);
    if (b && m && host.time >= b.t0) {
      const a = this.bandAngle(b, host.time);
      const x = m.x + Math.cos(a) * m.r;
      const y = m.y + Math.sin(a) * m.r;
      if (!touchesView(v, x, y, b.width)) {
        out.push({ id: b.id, x, y, kind: "sweep", heading: a });
      }
    }
    return out;
  }

  owns(id: number): boolean {
    return id === this.id || this.shots.includes(id) || this.escorts.some((e) => e.id === id);
  }

  private allowId(id: number, x: number, y: number, host: BossHost): boolean {
    const t = host.time;
    if (this.shots.includes(id)) {
      if (this.vis.age(id, t) >= this.budget || this.cue.age(id, t) >= this.hidden) {
        return true;
      }
    } else if (this.cue.age(id, t) >= (this.seen.has(id) ? this.budget : this.hidden)) {
      return true;
    }
    const last = this.heldAt.get(id);
    if (last === undefined || t - last > COLONY.heldGap) {
      this.metrics.held++;
      host.emit({ type: "heldBack", id, x, y, species: "colony" });
    }
    this.heldAt.set(id, t);
    return false;
  }

  private forget(id: number): void {
    this.cue.forget(id);
    this.vis.forget(id);
    this.fronts.delete(id);
    this.seen.delete(id);
    this.heldAt.delete(id);
  }

  private railFlag(v: ViewRect, n: Creature, reach: number, cx: number, cy: number): boolean {
    const ex = Math.max(v.x - n.x, 0, n.x - (v.x + v.w));
    const ey = Math.max(v.y - n.y, 0, n.y - (v.y + v.h));
    if (len(ex, ey) - n.r > reach) {
      return false;
    }
    return n.vx * (cx - n.x) + n.vy * (cy - n.y) > 0;
  }

  private updateCues(host: BossHost, c: Creature): void {
    const v = host.view;
    const z = host.zones;
    const t = host.time;
    const reach = Math.max(v.w, v.h) * COLONY.railScreens;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const mark = (n: Creature, x: number, y: number, m: number, railed: boolean): void => {
      if (readable(v, z, x, y, m)) {
        this.seen.add(n.id);
        this.cue.update(n.id, t, true);
        return;
      }
      const off = !touchesView(v, n.x, n.y, n.r);
      this.cue.update(n.id, t, railed && off && this.railFlag(v, n, reach, cx, cy));
    };
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    mark(c, c.x + Math.cos(toP) * c.r, c.y + Math.sin(toP) * c.r, 0, false);
    this.markShots(host);
    const drawn = this.drawnRail(host);
    for (const q of this.incoming) {
      this.cue.update(q.id, t, drawn.has(q.id));
    }
    for (const e of this.escorts) {
      const n = host.creatureById(e.id);
      if (!n || !n.alive) {
        continue;
      }
      const m = n.r * COLONY.viewInset;
      mark(n, n.x, n.y, m, drawn.has(n.id));
      if (e.prime >= 0) {
        if (!this.fanSeen(host, e, n, e.primeAim, e.primeDrop, 0)) {
          e.primeSince = -1;
        } else if (e.primeSince < 0) {
          e.primeSince = t;
        }
      }
      if (e.state === "swell" && !this.escortRead(host, n, e.aim)) {
        e.broken = true;
      }
    }
    const vol = this.volley;
    if (vol) {
      const angles = vol.fired ? vol.echo : vol.angles;
      const ports = vol.fired ? vol.echoPorts : vol.ports;
      for (let i = 0; i < angles.length; i++) {
        const a = angles[i];
        if (!readable(v, z, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, 0)) {
          ports[i] = -1;
        } else if (ports[i] < 0) {
          ports[i] = t;
        }
      }
    }
    const b = this.band;
    if (b) {
      const live = t >= b.liveAt;
      const a = this.bandAngle(b, t);
      const ok = live
        ? readable(v, z, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, 0)
        : t - b.t0 >= COLONY.scarRead && this.scarRead(host, c, b);
      if (ok || !live) {
        this.cue.update(b.id, t, ok);
      }
      if (ok) {
        this.seen.add(b.id);
      }
    }
    if (this.surgeCue !== 0 && !this.surging(t)) {
      this.forget(this.surgeCue);
      this.surgeCue = 0;
    }
    if (this.surgeCue !== 0) {
      const ok = this.shoulderReadable(host, c);
      this.cue.update(this.surgeCue, t, ok);
      if (ok) {
        this.seen.add(this.surgeCue);
      } else if (this.state === ColonyState.SurgeTelegraph) {
        this.surgeBroken = true;
      }
    }
  }

  private markShots(host: BossHost): void {
    const v = host.view;
    const z = host.zones;
    const t = host.time;
    const reach = Math.max(v.w, v.h) * COLONY.railScreens;
    const threat = host.playerR * TUNING.capsid.damageHitboxScale + COLONY.railThreat * this.plain;
    const list: Array<Incoming> = [];
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        continue;
      }
      const m = n.r * COLONY.viewInset;
      if (readable(v, z, n.x, n.y, m)) {
        this.seen.add(id);
        this.cue.update(id, t, true);
        this.vis.update(id, t, true);
        continue;
      }
      this.vis.update(id, t, false);
      const inside = insideView(v, n.x, n.y, m);
      const sp = len(n.vx, n.vy);
      const left = Math.max(0, n.lifetime) * sp;
      const tx = host.playerX - n.x;
      const ty = host.playerY - n.y;
      const along = sp > 1 ? (tx * n.vx + ty * n.vy) / sp : -1;
      const miss = along > 0 ? Math.abs(tx * n.vy - ty * n.vx) / sp : Number.POSITIVE_INFINITY;
      const s =
        inside || sp < 1
          ? -1
          : rayIntoRect(
              n.x,
              n.y,
              n.vx / sp,
              n.vy / sp,
              v.x + m,
              v.y + m,
              v.x + v.w - m,
              v.y + v.h - m,
            );
      if (s < 0 || s > Math.min(left, reach) || along > left + threat || miss > threat) {
        this.cue.update(id, t, false);
        continue;
      }
      const x = n.x + (n.vx / sp) * s;
      const y = n.y + (n.vy / sp) * s;
      list.push({ id, x, y, heading: Math.atan2(n.vy, n.vx), eta: s / sp });
    }
    this.incoming = list;
  }

  private drawnRail(host: BossHost): Set<number> {
    const v = host.view;
    const s = railScreen(v);
    const placed = placeRail(railRect(s), colonyRailMarks(this.railSources(host), v), s.dpr);
    const out = new Set<number>();
    for (const q of placed) {
      if (
        q.keys.length === 1 &&
        !host.zones.some((z) => len(q.x - z.x * s.w, q.y - z.y * s.h) < z.r * s.w)
      ) {
        out.add(q.keys[0]);
      }
    }
    return out;
  }

  private updateView(dt: number): void {
    const target =
      this.state === ColonyState.Arrive
        ? COLONY.viewEntry
        : this.phaseIdx >= 2 || this.state === ColonyState.Flee
          ? COLONY.viewBloom
          : COLONY.viewFight;
    const k = 1 - Math.exp(-COLONY.viewRate * dt);
    this.viewNow += (target - this.viewNow) * k;
  }

  private settle(host: BossHost, c: Creature): void {
    const edible = c.r < host.playerR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      if (edible) {
        this.state = ColonyState.Flee;
        c.telegraph = 0;
        c.telegraphKind = 0;
        this.cancelAttacks(host, c);
        this.scatter(host);
      } else if (this.state === ColonyState.Flee) {
        this.state = ColonyState.Pursue;
      }
    }
    if (!edible) {
      this.checkPhase(host, c);
    }
  }

  private cancelAttacks(host: BossHost, c: Creature): void {
    if (this.volley) {
      host.emit({
        type: "colonyAttack",
        id: c.id,
        kind: "pollen",
        phase: "cancel",
        x: c.x,
        y: c.y,
        lead: 0,
      });
      this.volley = null;
    }
    if (this.band) {
      host.emit({
        type: "colonyAttack",
        id: c.id,
        kind: "scar",
        phase: "cancel",
        x: c.x,
        y: c.y,
        lead: 0,
      });
      this.forget(this.band.id);
      this.band = null;
    }
    this.nextVolley = Number.POSITIVE_INFINITY;
    this.nextPod = Number.POSITIVE_INFINITY;
    this.nextScar = Number.POSITIVE_INFINITY;
    for (const e of this.escorts) {
      const n = host.creatureById(e.id);
      if (!n) {
        continue;
      }
      if (e.state === "swell" || e.prime >= 0) {
        host.emit({
          type: "colonyAttack",
          id: n.id,
          kind: e.state === "swell" ? (e.kind === "pod" ? "pod" : "sling") : "fan",
          phase: "cancel",
          x: n.x,
          y: n.y,
          lead: 0,
        });
      }
      e.state = "scatter";
      e.since = host.time;
      e.fans.length = 0;
      e.prime = -1;
      e.primeSince = -1;
      e.primeWait = -1;
      n.telegraph = 0;
      n.telegraphKind = 0;
      const ax = n.x - host.playerX;
      const ay = n.y - host.playerY;
      const d = len(ax, ay) || 1;
      n.vx = (ax / d) * this.plain * 0.5;
      n.vy = (ay / d) * this.plain * 0.5;
    }
    if (host.fadeShots) {
      for (const id of this.shots) {
        const n = host.creatureById(id);
        if (n && n.alive) {
          host.emit({ type: "shrink", id: n.id, x: n.x, y: n.y, amount: 1, source: "expire" });
          host.despawn(n);
        }
      }
      this.shots.length = 0;
    }
  }

  private scatter(host: BossHost): void {
    host.forEachCreature((b) => {
      const escort = b.species.id === SPECIES.bud.id;
      if (
        !b.alive ||
        b.id === this.id ||
        b.species.hazard ||
        b.species.sizeClass === "Part" ||
        (!escort && b.r < host.edibleR)
      ) {
        return;
      }
      const ax = b.x - host.playerX;
      const ay = b.y - host.playerY;
      const d = len(ax, ay) || 1;
      b.vx += (ax / d) * COLONY.scatterKick;
      b.vy += (ay / d) * COLONY.scatterKick;
      b.telegraph = 0;
    });
  }

  private measure(c: Creature, host: BossHost): void {
    if (this.mass0 > 0) {
      return;
    }
    this.mass0 = c.r * c.r;
    this.r0 = c.r;
    this.gap0 = Math.max(1, c.r - host.playerR);
  }

  private fleeDir(host: BossHost, c: Creature, ax: number, ay: number, speed: number): Vec2 {
    const toC = len(c.x, c.y);
    const room = host.arenaR - c.r - toC;
    const look = Math.max(24, speed * COLONY.fleeLook);
    if (toC < 1 || room > look) {
      return { x: ax, y: ay };
    }
    const nx = c.x / toC;
    const ny = c.y / toC;
    const out = ax * nx + ay * ny;
    if (out <= 0) {
      return { x: ax, y: ay };
    }
    const w = clamp(1 - room / look, 0, 1);
    let tx = ax - nx * out * w;
    let ty = ay - ny * out * w;
    if (len(ax - nx * out, ay - ny * out) < 0.2) {
      const side = (host.playerX - c.x) * -ny + (host.playerY - c.y) * nx;
      const s = Math.abs(side) > 1 ? -Math.sign(side) : this.side;
      tx += -ny * s * w;
      ty += nx * s * w;
    }
    const tl = len(tx, ty) || 1;
    return { x: tx / tl, y: ty / tl };
  }

  private checkPhase(host: BossHost, c: Creature): void {
    const closed = clamp(1 - (c.r - host.playerR) / this.gap0, 0, 1);
    let next = 0;
    for (const cut of COLONY.phaseCuts) {
      if (closed >= cut) {
        next++;
      }
    }
    if (next <= this.phaseIdx) {
      return;
    }
    const was = this.phaseIdx;
    this.phaseIdx = next;
    const t = host.time;
    if (was === 0) {
      for (const e of this.escorts) {
        if (e.kind === "daughter") {
          e.retire = true;
        }
      }
      this.retireResting(host);
      this.nurseR = host.playerR * COLONY.nurseRatio;
      this.nextPod = t + COLONY.podFirst;
      this.nextScar = t + COLONY.scarFirst;
    }
    host.emit({
      type: next === 1 ? "bossSplit" : "bossBloom",
      id: c.id,
      x: c.x,
      y: c.y,
    });
    this.surgeTimer = Math.min(this.surgeTimer, COLONY.surgeInterval[next]);
  }

  private retireResting(host: BossHost): void {
    for (let i = this.escorts.length - 1; i >= 0; i--) {
      const e = this.escorts[i];
      if (!e.retire || e.state !== "rest") {
        continue;
      }
      this.reabsorb(host, e);
      this.escorts.splice(i, 1);
    }
  }

  private reabsorb(host: BossHost, e: Escort): void {
    const n = host.creatureById(e.id);
    if (n && n.alive) {
      host.emit({ type: "bossReabsorb", id: n.id, x: n.x, y: n.y });
      host.despawn(n);
    }
    this.forget(e.id);
  }

  private attacking(host: BossHost): boolean {
    return (
      host.playerAlive &&
      this.fightT >= 0 &&
      this.state !== ColonyState.Flee &&
      this.state !== ColonyState.Arrive
    );
  }

  private beginFight(host: BossHost, c: Creature): void {
    if (this.fightT >= 0) {
      return;
    }
    const t = host.time;
    this.fightT = t;
    this.nextVolley = t + COLONY.pollenFirst;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const r = this.entryR * COLONY.daughterRatio;
    for (const side of [-1, 1]) {
      const bearing = toP + side * COLONY.daughterSpread;
      const n = this.spawnEscort(host, SPECIES.daughter, c, bearing, r);
      this.escorts.push({
        id: n.id,
        kind: "daughter",
        state: "rest",
        side,
        bearing,
        since: t,
        next: t + COLONY.slingFirst + (side > 0 ? COLONY.slingStagger[0] : 0),
        tries: 0,
        launchAt: 0,
        ox: 0,
        oy: 0,
        tx: 0,
        ty: 0,
        dur: 0,
        speed: 0,
        fans: [],
        aim: 0,
        r,
        retire: false,
        prime: -1,
        primeAim: 0,
        primeDrop: -1,
        primeSince: -1,
        primeWait: -1,
        broken: false,
      });
    }
  }

  private spawnEscort(
    host: BossHost,
    def: SpeciesDef,
    c: Creature,
    bearing: number,
    r: number,
  ): Creature {
    const off = c.r + r * 0.55;
    const n = host.spawnCreature(
      def,
      c.x + Math.cos(bearing) * off,
      c.y + Math.sin(bearing) * off,
      r,
      0,
    );
    n.noCull = true;
    n.parentId = c.id;
    n.heading = bearing;
    return n;
  }

  private restPoint(c: Creature, e: Escort, r: number, out: Vec2): Vec2 {
    const off = c.r + r * 0.55;
    out.x = c.x + Math.cos(e.bearing) * off;
    out.y = c.y + Math.sin(e.bearing) * off;
    return out;
  }

  private stepEscorts(host: BossHost, c: Creature, dt: number): void {
    const t = host.time;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const pt: Vec2 = { x: 0, y: 0 };
    let keep = 0;
    for (const e of this.escorts) {
      const n = host.creatureById(e.id);
      if (!n || !n.alive) {
        this.forget(e.id);
        continue;
      }
      if (!this.stepEscort(host, c, e, n, t, dt, toP, pt)) {
        this.reabsorb(host, e);
        continue;
      }
      this.escorts[keep++] = e;
    }
    this.escorts.length = keep;
  }

  private stepEscort(
    host: BossHost,
    c: Creature,
    e: Escort,
    n: Creature,
    t: number,
    dt: number,
    toP: number,
    pt: Vec2,
  ): boolean {
    switch (e.state) {
      case "rest": {
        if (e.retire) {
          return false;
        }
        const want = toP + e.side * COLONY.daughterSpread;
        const turn = COLONY.daughterTurn * dt;
        const d = wrapAngle(want - e.bearing);
        e.bearing += clamp(d, -turn, turn);
        this.pin(c, e, n, pt, dt);
        if (this.attacking(host) && this.phaseIdx === 0 && t >= e.next) {
          this.planSling(host, c, e, n);
        }
        return true;
      }
      case "swell": {
        this.pin(c, e, n, pt, dt);
        n.telegraph = Math.max(0, e.launchAt - t);
        n.telegraphKind = e.kind === "pod" ? POSE_KIND : TELL_KIND;
        if (t >= e.launchAt) {
          n.r = e.r;
          n.telegraph = 0;
          n.telegraphKind = 0;
          if (e.broken || !this.escortRead(host, n, e.aim)) {
            host.emit({
              type: "colonyAttack",
              id: n.id,
              kind: e.kind === "pod" ? "pod" : "sling",
              phase: "cancel",
              x: n.x,
              y: n.y,
              lead: 0,
            });
            if (e.kind === "pod") {
              return false;
            }
            e.state = "rest";
            e.since = t;
            e.next = t + COLONY.vetoPostpone;
            e.broken = false;
            return true;
          }
          if (e.kind === "daughter") {
            e.ox = n.x;
            e.oy = n.y;
            this.aimSling(host, e, n);
          } else {
            this.podLaunch(e, n);
          }
          e.state = "out";
          e.since = t;
          host.emit({
            type: "colonyAttack",
            id: n.id,
            kind: e.kind === "pod" ? "pod" : "sling",
            phase: "fire",
            x: n.x,
            y: n.y,
            lead: 0,
          });
        }
        return true;
      }
      case "out": {
        const u = clamp01((t - e.since) / Math.max(0.01, e.dur));
        const x = lerp(e.ox, e.tx, u);
        const y = lerp(e.oy, e.ty, u);
        n.vx = (x - n.x) / Math.max(dt, 1e-4);
        n.vy = (y - n.y) / Math.max(dt, 1e-4);
        n.x = x;
        n.y = y;
        this.stepFans(host, e, n, t);
        if (u >= 1) {
          e.state = e.kind === "pod" ? "hold" : "back";
          e.since = t;
        }
        return true;
      }
      case "hold": {
        n.vx = 0;
        n.vy = 0;
        this.stepFans(host, e, n, t);
        if (t - e.since >= COLONY.podHold && e.fans.length === 0) {
          e.state = "back";
          e.since = t;
        }
        return true;
      }
      case "back": {
        if (e.prime >= 0) {
          this.stepFans(host, e, n, t);
        }
        if (e.kind === "daughter" && !e.retire) {
          this.restPoint(c, e, n.r, pt);
        } else {
          const a = Math.atan2(n.y - c.y, n.x - c.x);
          pt.x = c.x + Math.cos(a) * c.r;
          pt.y = c.y + Math.sin(a) * c.r;
        }
        const dx = pt.x - n.x;
        const dy = pt.y - n.y;
        const d = len(dx, dy);
        const step = this.plain * COLONY.slingBack * dt;
        if (d <= step + 1) {
          if (e.kind === "pod" || e.retire) {
            return false;
          }
          if (e.prime >= 0) {
            e.prime = -1;
            e.primeSince = -1;
            e.fans.length = 0;
            n.telegraph = 0;
            n.telegraphKind = 0;
            host.emit({
              type: "colonyAttack",
              id: n.id,
              kind: "fan",
              phase: "cancel",
              x: n.x,
              y: n.y,
              lead: 0,
            });
          }
          e.state = "rest";
          e.since = t;
          e.next = t + COLONY.slingRest;
          e.fans.length = 0;
          e.primeWait = -1;
          this.stagger(e);
          n.x = pt.x;
          n.y = pt.y;
          return true;
        }
        n.vx = (dx / d) * this.plain * COLONY.slingBack;
        n.vy = (dy / d) * this.plain * COLONY.slingBack;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        return true;
      }
      case "scatter": {
        const k = Math.exp(-2.5 * dt);
        n.vx *= k;
        n.vy *= k;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        const d = len(n.x, n.y);
        const lim = host.arenaR - n.r;
        if (d > lim) {
          n.x *= lim / d;
          n.y *= lim / d;
        }
        return t - e.since < COLONY.scatterTime;
      }
    }
  }

  private pin(c: Creature, e: Escort, n: Creature, pt: Vec2, dt: number): void {
    this.restPoint(c, e, n.r, pt);
    n.vx = (pt.x - n.x) / Math.max(dt, 1e-4);
    n.vy = (pt.y - n.y) / Math.max(dt, 1e-4);
    n.x = pt.x;
    n.y = pt.y;
    n.heading = e.bearing;
  }

  private stagger(e: Escort): void {
    for (const o of this.escorts) {
      if (o === e || o.kind !== "daughter") {
        continue;
      }
      const busy = o.state === "swell" ? o.launchAt : o.state === "rest" ? o.next : -Infinity;
      if (Math.abs(busy - e.next) < COLONY.slingStagger[1]) {
        e.next = busy + COLONY.slingStagger[1];
      }
    }
  }

  private slingTarget(host: BossHost, x: number, y: number, r: number, aim: number): Vec2 {
    const P = this.plain;
    const dl = len(host.playerX - x, host.playerY - y);
    let dist = clamp(dl + COLONY.slingPast * P, COLONY.slingReach[0] * P, COLONY.slingReach[1] * P);
    const lim = host.arenaR - r - 4;
    let tx = x + Math.cos(aim) * dist;
    let ty = y + Math.sin(aim) * dist;
    while (len(tx, ty) > lim && dist > P * 0.3) {
      dist -= 8;
      tx = x + Math.cos(aim) * dist;
      ty = y + Math.sin(aim) * dist;
    }
    return { x: tx, y: ty };
  }

  private planSling(host: BossHost, c: Creature, e: Escort, n: Creature): void {
    const t = host.time;
    if (!this.tellClear(host, n.x, n.y, n.r, COLONY.slingSwell)) {
      e.next = t + COLONY.vetoPostpone;
      return;
    }
    const base = Math.atan2(host.playerY - n.y, host.playerX - n.x);
    const speed = this.plain * COLONY.slingSpeed;
    let pick = Number.NaN;
    for (const turn of COLONY.vetoTurns) {
      const aim = base + turn;
      const tgt = this.slingTarget(host, n.x, n.y, n.r, aim);
      const dur = len(tgt.x - n.x, tgt.y - n.y) / speed;
      const ox = n.x;
      const oy = n.y;
      const launch = COLONY.slingSwell;
      const r = n.r;
      const track: DiscTrack = (tau, out) => {
        const u = clamp01((tau - launch) / Math.max(0.01, dur));
        out.x = lerp(ox, tgt.x, u) + c.vx * Math.min(tau, launch);
        out.y = lerp(oy, tgt.y, u) + c.vy * Math.min(tau, launch);
        out.r = r;
        return true;
      };
      if (this.vetoOk(host, c, launch, [track], null, e.id)) {
        pick = aim;
        break;
      }
    }
    if (Number.isNaN(pick)) {
      this.metrics.vetoed++;
      e.next = t + COLONY.vetoPostpone;
      if (e.tries < COLONY.vetoTries) {
        e.tries++;
      } else {
        e.tries = 0;
        e.next = t + COLONY.slingRest;
      }
      return;
    }
    const shoulder = n.r * COLONY.shoulderRatio;
    const sx = n.x + Math.cos(pick) * n.r;
    const sy = n.y + Math.sin(pick) * n.r;
    if (!this.tellClear(host, sx, sy, shoulder, COLONY.slingSwell)) {
      e.next = t + COLONY.vetoPostpone;
      return;
    }
    e.tries = 0;
    e.aim = pick;
    e.broken = false;
    const tgt = this.slingTarget(host, n.x, n.y, n.r, pick);
    e.tx = tgt.x;
    e.ty = tgt.y;
    e.speed = speed;
    e.state = "swell";
    e.since = t;
    e.launchAt = t + COLONY.slingSwell;
    this.metrics.slings++;
    host.emit({
      type: "colonyAttack",
      id: n.id,
      kind: "sling",
      phase: "tell",
      x: n.x,
      y: n.y,
      lead: COLONY.slingSwell,
    });
    for (const o of this.escorts) {
      if (o !== e && o.kind === "daughter" && o.state === "rest") {
        o.next = Math.max(o.next, e.launchAt + COLONY.slingStagger[1]);
      }
    }
  }

  private aimSling(host: BossHost, e: Escort, n: Creature): void {
    const dx = e.tx - n.x;
    const dy = e.ty - n.y;
    const tgt = this.slingTarget(host, n.x, n.y, n.r, e.aim);
    const dist = len(tgt.x - n.x, tgt.y - n.y) || len(dx, dy);
    e.tx = n.x + Math.cos(e.aim) * dist;
    e.ty = n.y + Math.sin(e.aim) * dist;
    e.dur = dist / Math.max(1, e.speed);
    e.fans = [host.time + e.dur * COLONY.slingFanAt];
    e.primeWait = -1;
  }

  private fanShape(e: Escort): FanShape {
    const pod = e.kind === "pod";
    return {
      offs: pod ? POD_FAN : SLING_FAN,
      spread: pod ? COLONY.podFanSpread : COLONY.slingFanSpread,
      speed: this.plain * (pod ? COLONY.podFanSpeed : COLONY.slingFanSpeed),
      life: pod ? COLONY.podFanLife : COLONY.slingFanLife,
    };
  }

  private stepFans(host: BossHost, e: Escort, n: Creature, t: number): void {
    if (e.prime >= 0) {
      n.telegraph = Math.max(0, e.fans[0] - t);
      n.telegraphKind = TELL_KIND;
      if (t >= e.fans[0]) {
        this.releaseFan(host, e, n);
      }
      return;
    }
    if (e.fans.length > 0 && t >= e.fans[0] - COLONY.fanWind) {
      if (e.primeWait < 0) {
        e.primeWait = t;
      }
      e.fans[0] = Math.max(e.fans[0], t + COLONY.fanWind);
      this.primeFan(host, e, n);
    }
  }

  private fanSeen(
    host: BossHost,
    e: Escort,
    n: Creature,
    aim: number,
    drop: number,
    tell: number,
  ): boolean {
    const v = host.view;
    const z = host.zones;
    const at = (a: number, k: number, r: number): boolean => {
      const x = n.x + Math.cos(a) * n.r * k;
      const y = n.y + Math.sin(a) * n.r * k;
      return tell > 0
        ? this.tellClear(host, x, y, r, tell)
        : readable(v, z, x, y, r * COLONY.viewInset);
    };
    if (!at(aim, 0, n.r) || !at(aim, COLONY.fanCheekAt, n.r * COLONY.shoulderRatio)) {
      return false;
    }
    const { offs, spread } = this.fanShape(e);
    for (let i = 0; i < offs.length; i++) {
      if (i !== drop && !at(aim + offs[i] * spread, COLONY.fanTipAt, this.shotR)) {
        return false;
      }
    }
    return true;
  }

  private deferFan(host: BossHost, e: Escort): void {
    if (host.time - e.primeWait >= COLONY.fanDefer) {
      e.fans.shift();
      e.primeWait = -1;
      this.metrics.vetoed++;
    }
  }

  private primeFan(host: BossHost, e: Escort, n: Creature): void {
    const c = host.creatureById(this.id);
    if (!c || n.r < host.edibleR) {
      e.fans.shift();
      e.primeWait = -1;
      return;
    }
    const { offs, spread, speed, life } = this.fanShape(e);
    const lead = Math.max(0, e.fans[0] - host.time);
    const rx = n.x + n.vx * lead;
    const ry = n.y + n.vy * lead;
    const base = Math.atan2(host.playerY - ry, host.playerX - rx);
    if (!this.fanSeen(host, e, n, base, -1, lead)) {
      this.deferFan(host, e);
      return;
    }
    const from = n.r + this.shotR;
    const shotsFor = (aim: number, drop: number): Array<DiscTrack> => {
      const out: Array<DiscTrack> = [];
      for (let i = 0; i < offs.length; i++) {
        if (i === drop) {
          continue;
        }
        const a = aim + offs[i] * spread;
        const x0 = rx + Math.cos(a) * from;
        const y0 = ry + Math.sin(a) * from;
        out.push(this.lineTrack(x0, y0, Math.cos(a) * speed, Math.sin(a) * speed, lead, life));
      }
      return out;
    };
    let aim = base;
    let drop = -1;
    let ok = false;
    for (const turn of COLONY.vetoTurns) {
      if (this.vetoOk(host, c, lead, shotsFor(base + turn, -1), null, -1)) {
        aim = base + turn;
        ok = true;
        break;
      }
    }
    if (!ok) {
      const order = offs.map((_, i) => i).sort((a, b) => Math.abs(offs[a]) - Math.abs(offs[b]));
      for (const i of order) {
        if (this.vetoOk(host, c, lead, shotsFor(base, i), null, -1)) {
          drop = i;
          ok = true;
          break;
        }
      }
    }
    if (!ok) {
      this.metrics.vetoed++;
      e.fans.shift();
      e.primeWait = -1;
      return;
    }
    if (!this.fanSeen(host, e, n, aim, drop, lead)) {
      this.deferFan(host, e);
      return;
    }
    const t = host.time;
    e.prime = t;
    e.primeWait = -1;
    e.primeAim = aim;
    e.primeDrop = drop;
    e.primeSince = t;
    n.telegraph = lead;
    n.telegraphKind = TELL_KIND;
    host.emit({
      type: "colonyAttack",
      id: n.id,
      kind: "fan",
      phase: "tell",
      x: n.x,
      y: n.y,
      lead,
    });
  }

  private releaseFan(host: BossHost, e: Escort, n: Creature): void {
    e.fans.shift();
    const since = e.primeSince;
    e.prime = -1;
    e.primeSince = -1;
    n.telegraph = 0;
    n.telegraphKind = 0;
    const v = host.view;
    const c = host.creatureById(this.id);
    if (
      !c ||
      n.r < host.edibleR ||
      since < 0 ||
      !this.fanSeen(host, e, n, e.primeAim, e.primeDrop, 0)
    ) {
      host.emit({
        type: "colonyAttack",
        id: n.id,
        kind: "fan",
        phase: "cancel",
        x: n.x,
        y: n.y,
        lead: 0,
      });
      return;
    }
    const { offs, spread, speed, life } = this.fanShape(e);
    const from = n.r + this.shotR;
    for (let i = 0; i < offs.length; i++) {
      if (i === e.primeDrop) {
        continue;
      }
      const a = e.primeAim + offs[i] * spread;
      const s = this.spawnShot(
        host,
        n.x + Math.cos(a) * from,
        n.y + Math.sin(a) * from,
        a,
        speed,
        life,
      );
      if (since >= 0 && readable(v, host.zones, s.x, s.y, s.r * COLONY.viewInset)) {
        this.cue.start(s.id, Math.max(since, this.resumedAt));
        this.vis.start(s.id, Math.max(since, this.resumedAt));
        this.seen.add(s.id);
      }
    }
    this.metrics.fans++;
    host.emit({
      type: "colonyAttack",
      id: n.id,
      kind: "fan",
      phase: "fire",
      x: n.x,
      y: n.y,
      lead: 0,
    });
  }

  private spawnShot(
    host: BossHost,
    x: number,
    y: number,
    angle: number,
    speed: number,
    life: number,
  ): Creature {
    const s = host.spawnCreature(SPECIES.pollen, x, y, this.shotR, 0);
    s.heading = angle;
    s.vx = Math.cos(angle) * speed;
    s.vy = Math.sin(angle) * speed;
    s.timer2 = speed;
    s.turn = 0;
    s.lifetime = life;
    s.noCull = true;
    this.shots.push(s.id);
    return s;
  }

  private trackShots(host: BossHost): void {
    let keep = 0;
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (n && n.alive && len(n.x, n.y) >= host.arenaR - n.r - 1) {
        host.emit({ type: "shrink", id: n.id, x: n.x, y: n.y, amount: 1, source: "expire" });
        host.despawn(n);
      }
      if (!n || !n.alive) {
        this.forget(id);
        continue;
      }
      this.shots[keep++] = id;
    }
    this.shots.length = keep;
    if (this.waves.length > 0) {
      const live = new Set(this.fronts.values());
      this.waves = this.waves.filter((f) => live.has(f.id));
    }
  }

  private shotLife(host: BossHost, x: number, y: number, a: number, speed: number): number {
    return wallReach(x, y, a, host.arenaR - this.shotR) / speed + COLONY.pollenWallPad;
  }

  private addFront(c: Creature, t: number): number {
    const id = ++this.frontSeq;
    this.waves.push({ id, x: c.x, y: c.y, r: c.r, at: t });
    return id;
  }

  private recheck(host: BossHost, c: Creature): void {
    const t = host.time;
    if (t < this.nextRecheck || this.waves.length < 2 || !host.playerAlive) {
      return;
    }
    this.nextRecheck = t + COLONY.pollenRecheck;
    const span = COLONY.pollenRecheckSpan;
    const px = host.playerX;
    const py = host.playerY;
    const reach = (host.playerR + this.shotR) * 2 + (host.playerSwimSpeed + this.plain) * span;
    const near = new Map<number, Array<Creature>>();
    for (const id of this.shots) {
      const n = host.creatureById(id);
      const front = this.fronts.get(id);
      if (!n || !n.alive || front === undefined) {
        continue;
      }
      const dx = px - n.x;
      const dy = py - n.y;
      if (dx * n.vx + dy * n.vy > 0 && len(dx, dy) < reach) {
        const list = near.get(front) ?? [];
        list.push(n);
        near.set(front, list);
      }
    }
    if (near.size < 2 || this.vetoOk(host, c, 0, [], null, -1, COLONY.pollenReact, span)) {
      return;
    }
    const newest = Math.max(...near.keys());
    const list = near.get(newest)!;
    list.sort((a, b) => len(px - a.x, py - a.y) - len(px - b.x, py - b.y));
    const skip = new Set<number>();
    for (const n of list) {
      skip.add(n.id);
      if (this.vetoOk(host, c, 0, [], null, -1, COLONY.pollenReact, span, skip)) {
        for (const id of skip) {
          const q = host.creatureById(id);
          if (q && q.alive) {
            host.emit({ type: "shrink", id: q.id, x: q.x, y: q.y, amount: 1, source: "expire" });
            host.despawn(q);
          }
        }
        this.metrics.suppressed += skip.size;
        return;
      }
    }
  }

  private planAttacks(host: BossHost, c: Creature): void {
    const t = host.time;
    this.recheck(host, c);
    if (this.volley?.fired) {
      const v = this.volley;
      if (!v.echoCharged && t >= v.echoAt - COLONY.pollenWind) {
        v.echoCharged = true;
        host.emit({
          type: "colonyAttack",
          id: c.id,
          kind: "pollen",
          phase: "charge",
          x: c.x,
          y: c.y,
          lead: v.echoAt - t,
        });
      }
      if (t >= v.echoAt) {
        this.fireEcho(host, c, v);
      }
    } else if (this.volley) {
      const v = this.volley;
      if (!v.charged && t >= v.at - COLONY.pollenWind) {
        v.charged = true;
        host.emit({
          type: "colonyAttack",
          id: c.id,
          kind: "pollen",
          phase: "charge",
          x: c.x,
          y: c.y,
          lead: v.at - t,
        });
      }
      if (t >= v.at) {
        this.fireVolley(host, c, v);
      }
    } else if (t >= this.nextVolley) {
      this.planVolley(host, c);
    }
    if (this.phaseIdx >= 1 && t >= this.nextPod) {
      this.planPod(host, c);
    }
    if (
      this.phaseIdx >= 1 &&
      this.band === null &&
      t >= this.nextScar &&
      this.state === ColonyState.Pursue
    ) {
      this.planScar(host, c);
    }
  }

  private seedBearings(c: Creature): Array<number> {
    const out: Array<number> = [];
    for (const s of this.seeds) {
      out.push(Math.atan2(s.y - c.y, s.x - c.x));
    }
    return out;
  }

  private ringAngles(
    rot: number,
    count: number,
    seeds: ReadonlyArray<number>,
    rngPick: Array<number>,
  ): Array<number> {
    const slots: Array<{ a: number; clear: number; k: number }> = [];
    const n = COLONY.pollenSlots;
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      let clear = Math.PI;
      for (const b of seeds) {
        clear = Math.min(clear, Math.abs(wrapAngle(a - b)));
      }
      slots.push({ a, clear, k: rngPick[i] });
    }
    slots.sort((p, q) => {
      const pc = p.clear < COLONY.seedClear ? 0 : 1;
      const qc = q.clear < COLONY.seedClear ? 0 : 1;
      return pc !== qc ? qc - pc : p.k - q.k;
    });
    const out: Array<number> = [];
    for (let i = 0; i < Math.min(count, slots.length); i++) {
      out.push(slots[i].a);
    }
    return out;
  }

  private planVolley(host: BossHost, c: Creature): void {
    const t = host.time;
    const first = this.volleys === 0;
    const wind = first ? COLONY.pollenFirstWind : COLONY.pollenWind;
    if (t + wind < this.lastSet + COLONY.pollenAfterSet) {
      this.nextVolley = this.lastSet + COLONY.pollenAfterSet - wind;
      return;
    }
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const sx = c.x + Math.cos(toP) * c.r;
    const sy = c.y + Math.sin(toP) * c.r;
    const off = COLONY.pollenOff * Math.min(host.view.w, host.view.h);
    const near = insideView(host.view, sx, sy, -off);
    if (near && !this.tellClear(host, sx, sy, this.shotR * 2, wind)) {
      this.nextVolley = t + COLONY.vetoPostpone;
      return;
    }
    const count = first
      ? COLONY.pollenFirstShots
      : host.rng.int(COLONY.pollenShots[0], COLONY.pollenShots[1]);
    const seeds = this.seedBearings(c);
    const keys: Array<number> = [];
    for (let i = 0; i < COLONY.pollenSlots; i++) {
      keys.push(host.rng.next());
    }
    const base = wrapAngle(this.ringRot + COLONY.pollenTurn);
    let rot = base;
    let best = -1;
    for (const nudge of COLONY.pollenNudge) {
      let clear = Math.PI;
      for (let i = 0; i < COLONY.pollenSlots; i++) {
        const a = base + nudge + (i / COLONY.pollenSlots) * Math.PI * 2;
        for (const b of seeds) {
          clear = Math.min(clear, Math.abs(wrapAngle(a - b)));
        }
      }
      if (clear > best + 1e-6) {
        best = clear;
        rot = base + nudge;
      }
    }
    let angles = this.ringAngles(rot, count, seeds, keys);
    let echo = first ? [] : this.echoAngles(host, c, rot, wind + COLONY.pollenEcho[1]);
    const gap = echo.length > 0 ? host.rng.range(COLONY.pollenEcho[0], COLONY.pollenEcho[1]) : 0;
    const routeOk = (ring: Array<number>, wave: Array<number>): boolean => {
      const tracks = this.ringTracks(host, c, ring, wind);
      if (wave.length > 0) {
        tracks.push(...this.ringTracks(host, c, wave, wind + gap));
      }
      const lead = wind + (wave.length > 0 ? gap : 0);
      return this.vetoOk(
        host,
        c,
        wind,
        tracks,
        null,
        -1,
        COLONY.pollenReact,
        this.reachSpan(host, c, lead),
      );
    };
    let ok = false;
    for (const wave of echo.length > 0 ? [echo, []] : [echo]) {
      for (const turn of COLONY.vetoTurns) {
        const cand = angles.map((a) => a + turn);
        const ech = wave.map((a) => a + turn);
        if (routeOk(cand, ech)) {
          angles = cand;
          echo = ech;
          ok = true;
          break;
        }
      }
      if (ok) {
        break;
      }
    }
    if (!ok) {
      echo = [];
      const order = angles
        .map((_, i) => i)
        .sort(
          (p, q) => Math.abs(wrapAngle(angles[p] - toP)) - Math.abs(wrapAngle(angles[q] - toP)),
        );
      for (const i of order.slice(0, 4)) {
        const cand = angles.filter((_, j) => j !== i);
        if (routeOk(cand, [])) {
          angles = cand;
          ok = true;
          break;
        }
      }
    }
    if (!ok) {
      this.metrics.vetoed++;
      this.nextVolley = t + COLONY.vetoPostpone;
      if (this.volleyTries < COLONY.vetoTries) {
        this.volleyTries++;
      } else {
        this.volleyTries = 0;
        this.ringRot = rot;
        this.nextVolley = t + COLONY.pollenEvery[this.phaseIdx] - COLONY.pollenWind;
      }
      return;
    }
    this.volleyTries = 0;
    this.ringRot = rot;
    this.volleys++;
    this.volley = {
      tellAt: t,
      at: t + wind,
      angles,
      first,
      charged: false,
      ports: angles.map((a) =>
        readable(host.view, host.zones, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, 0)
          ? t
          : -1,
      ),
      fired: false,
      echo,
      echoAt: t + wind + gap,
      echoCharged: false,
      echoPorts: echo.map(() => -1),
    };
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: "pollen",
      phase: "tell",
      x: c.x,
      y: c.y,
      lead: wind,
    });
  }

  private ringTracks(
    host: BossHost,
    c: Creature,
    angles: ReadonlyArray<number>,
    lead: number,
  ): Array<DiscTrack> {
    const speed = this.plain * COLONY.pollenSpeed;
    const out: Array<DiscTrack> = [];
    const fx = c.x + c.vx * lead;
    const fy = c.y + c.vy * lead;
    const from = c.r + this.shotR * 0.5;
    for (const a of angles) {
      const x = fx + Math.cos(a) * from;
      const y = fy + Math.sin(a) * from;
      out.push(
        this.lineTrack(
          x,
          y,
          Math.cos(a) * speed,
          Math.sin(a) * speed,
          lead,
          this.shotLife(host, x, y, a, speed),
        ),
      );
    }
    return out;
  }

  private reachSpan(host: BossHost, c: Creature, lead: number): number {
    const speed = this.plain * COLONY.pollenSpeed;
    const d = len(host.playerX - c.x, host.playerY - c.y);
    const pass = (2 * (host.playerR + this.shotR)) / speed + COLONY.pollenPass;
    return clamp(lead + Math.max(0, d - c.r) / speed + pass, 2, COLONY.pollenHorizon);
  }

  private echoAngles(host: BossHost, c: Creature, rot: number, lead: number): Array<number> {
    const d = len(host.playerX - c.x, host.playerY - c.y);
    const n = COLONY.pollenSlots;
    const slot = (Math.PI * 2) / n;
    const pitch = COLONY.pollenPitch * this.entryR;
    const fill = Math.round(slot / (2 * Math.asin(Math.min(1, pitch / 2 / Math.max(d, 1))))) - 1;
    if (fill < 1 || this.crowded(host, c, lead, d)) {
      return [];
    }
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const half = (COLONY.pollenSector * this.entryR) / 2 / d;
    const out: Array<number> = [];
    for (let i = 0; i < n; i++) {
      for (let j = 1; j <= fill; j++) {
        const a = rot + (i + j / (fill + 1)) * slot;
        if (Math.abs(wrapAngle(a - toP)) <= half) {
          out.push(a);
        }
      }
    }
    return out;
  }

  private crowded(host: BossHost, c: Creature, lead: number, d: number): boolean {
    const speed = this.plain * COLONY.pollenSpeed;
    const arrive = host.time + lead + Math.max(0, d - c.r) / speed;
    const band = (COLONY.pollenEcho[1] + COLONY.pollenPass) * speed;
    for (const f of this.waves) {
      const r = f.r + speed * (arrive - f.at);
      if (Math.abs(r - len(host.playerX - f.x, host.playerY - f.y)) < band) {
        return true;
      }
    }
    return false;
  }

  private lineTrack(
    x0: number,
    y0: number,
    vx: number,
    vy: number,
    from: number,
    life: number,
  ): DiscTrack {
    const r = this.shotR;
    return (tau, out) => {
      const s = tau - from;
      if (s < 0 || s > life) {
        return false;
      }
      out.x = x0 + vx * s;
      out.y = y0 + vy * s;
      out.r = r;
      return true;
    };
  }

  private fireRing(
    host: BossHost,
    c: Creature,
    angles: ReadonlyArray<number>,
    ports: ReadonlyArray<number>,
  ): void {
    const speed = this.plain * COLONY.pollenSpeed;
    const from = c.r + this.shotR * 0.5;
    const front = this.addFront(c, host.time);
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const x = c.x + Math.cos(a) * from;
      const y = c.y + Math.sin(a) * from;
      const s = this.spawnShot(host, x, y, a, speed, this.shotLife(host, x, y, a, speed));
      this.fronts.set(s.id, front);
      const since = ports[i];
      if (since >= 0 && readable(host.view, host.zones, s.x, s.y, s.r * COLONY.viewInset)) {
        const at = Math.max(since, this.resumedAt);
        this.cue.start(s.id, at);
        this.vis.start(s.id, at);
        this.seen.add(s.id);
      }
    }
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: "pollen",
      phase: "fire",
      x: c.x,
      y: c.y,
      lead: 0,
    });
  }

  private fireVolley(host: BossHost, c: Creature, v: Volley): void {
    this.fireRing(host, c, v.angles, v.ports);
    this.metrics.volleys++;
    this.nextVolley = v.at + COLONY.pollenEvery[this.phaseIdx] - COLONY.pollenWind;
    if (v.echo.length === 0) {
      this.volley = null;
      return;
    }
    v.fired = true;
    const t = host.time;
    v.echoPorts = v.echo.map((a) =>
      readable(host.view, host.zones, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, 0) ? t : -1,
    );
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: "pollen",
      phase: "tell",
      x: c.x,
      y: c.y,
      lead: v.echoAt - t,
    });
  }

  private fireEcho(host: BossHost, c: Creature, v: Volley): void {
    this.volley = null;
    const d = len(host.playerX - c.x, host.playerY - c.y);
    const slot = (Math.PI * 2) / COLONY.pollenSlots;
    const pitch = COLONY.pollenPitch * this.entryR;
    const far = Math.round(slot / (2 * Math.asin(Math.min(1, pitch / 2 / Math.max(d, 1))))) >= 2;
    const tracks = this.ringTracks(host, c, v.echo, 0);
    const route =
      far &&
      this.vetoOk(host, c, 0, tracks, null, -1, COLONY.pollenReact, this.reachSpan(host, c, 0));
    if (!route) {
      if (far) {
        this.metrics.vetoed++;
      }
      host.emit({
        type: "colonyAttack",
        id: c.id,
        kind: "pollen",
        phase: "cancel",
        x: c.x,
        y: c.y,
        lead: 0,
      });
      return;
    }
    this.metrics.echoes++;
    this.fireRing(host, c, v.echo, v.echoPorts);
  }

  private planPod(host: BossHost, c: Creature): void {
    const t = host.time;
    const pods = this.escorts.filter((e) => e.kind === "pod").length;
    if (pods >= COLONY.podMax) {
      this.nextPod = t + COLONY.vetoPostpone;
      return;
    }
    const P = this.plain;
    const side = this.podSide;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const bearing = toP + side * COLONY.podBearing + host.rng.range(-12, 12) * DEG;
    if (this.nurseR <= 0) {
      this.nurseR = host.playerR * COLONY.nurseRatio;
    }
    const r = this.nurseR;
    const off = c.r + r * 0.55;
    const ox = c.x + Math.cos(bearing) * off;
    const oy = c.y + Math.sin(bearing) * off;
    if (!this.tellClear(host, ox, oy, r, COLONY.podSwell)) {
      this.nextPod = t + COLONY.vetoPostpone;
      return;
    }
    const speed = P * COLONY.podSpeed;
    const reachFor = (dir: number): number => {
      let reach = COLONY.podReach * P;
      const lim = host.arenaR - r - 4;
      while (reach > P * 0.3 && len(ox + Math.cos(dir) * reach, oy + Math.sin(dir) * reach) > lim) {
        reach -= 8;
      }
      return reach;
    };
    const baseDir = bearing - side * COLONY.podAcross;
    let pick = Number.NaN;
    for (const turn of COLONY.vetoTurns) {
      const dir = baseDir + turn;
      const reach = reachFor(dir);
      const dur = reach / speed;
      const launch = COLONY.podSwell;
      const track: DiscTrack = (tau, out) => {
        const u = clamp01((tau - launch) / Math.max(0.01, dur));
        out.x = ox + Math.cos(dir) * reach * u + c.vx * Math.min(tau, launch);
        out.y = oy + Math.sin(dir) * reach * u + c.vy * Math.min(tau, launch);
        out.r = r;
        return true;
      };
      if (this.vetoOk(host, c, launch, [track], null, -1)) {
        pick = dir;
        break;
      }
    }
    if (Number.isNaN(pick)) {
      this.metrics.vetoed++;
      this.nextPod = t + COLONY.vetoPostpone;
      if (this.podTries < COLONY.vetoTries) {
        this.podTries++;
      } else {
        this.podTries = 0;
        this.podSide = -side;
        this.nextPod = t + COLONY.podEvery[this.phaseIdx];
      }
      return;
    }
    const px = ox + Math.cos(pick) * r;
    const py = oy + Math.sin(pick) * r;
    if (!this.tellClear(host, px, py, r * COLONY.shoulderRatio, COLONY.podSwell)) {
      this.nextPod = t + COLONY.vetoPostpone;
      return;
    }
    this.podTries = 0;
    this.podSide = -side;
    const reach = reachFor(pick);
    const n = this.spawnEscort(host, SPECIES.pod, c, bearing, r);
    n.telegraph = COLONY.podSwell;
    n.telegraphKind = POSE_KIND;
    const edible = r < host.edibleR;
    const launchAt = t + COLONY.podSwell;
    const e: Escort = {
      id: n.id,
      kind: "pod",
      state: "swell",
      side,
      bearing,
      since: t,
      next: 0,
      tries: 0,
      launchAt,
      ox,
      oy,
      tx: 0,
      ty: 0,
      dur: reach / speed,
      speed,
      fans: this.phaseIdx === 1 && !edible ? COLONY.podFanAt.map((k) => launchAt + k) : [],
      aim: pick,
      r,
      retire: false,
      prime: -1,
      primeAim: 0,
      primeDrop: -1,
      primeSince: -1,
      primeWait: -1,
      broken: false,
    };
    e.tx = ox + Math.cos(pick) * reach;
    e.ty = oy + Math.sin(pick) * reach;
    this.escorts.push(e);
    this.metrics.pods++;
    this.nextPod = t + COLONY.podEvery[this.phaseIdx];
    host.emit({
      type: "colonyAttack",
      id: n.id,
      kind: "pod",
      phase: "tell",
      x: ox,
      y: oy,
      lead: COLONY.podSwell,
    });
  }

  private podLaunch(e: Escort, n: Creature): void {
    const reach = len(e.tx - e.ox, e.ty - e.oy);
    e.ox = n.x;
    e.oy = n.y;
    e.tx = n.x + Math.cos(e.aim) * reach;
    e.ty = n.y + Math.sin(e.aim) * reach;
  }

  private bandAngle(b: Band, time: number): number {
    const u = clamp01((time - b.liveAt) / COLONY.scarDur);
    return b.a0 + b.sweep * u;
  }

  private planScar(host: BossHost, c: Creature): void {
    const t = host.time;
    const lead = Math.max(
      COLONY.scarWarnMin,
      COLONY.scarReact + host.reversal + COLONY.scarWarnPad,
    );
    const tell = COLONY.scarBlush + COLONY.scarLock + lead;
    if (t + tell < this.lastSet + COLONY.scarAfterSet || this.seeds.some((s) => s.t < s.flight)) {
      this.nextScar = Math.max(t + COLONY.vetoPostpone, this.lastSet + COLONY.scarAfterSet - tell);
      return;
    }
    const P = this.plain;
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const dist = Math.max(c.r + host.playerR, len(dx, dy));
    const phi = Math.atan2(dy, dx);
    const sweepMag = Math.min(COLONY.scarSweep, (COLONY.scarSpeedCap * P * COLONY.scarDur) / dist);
    const dir = host.rng.chance(0.5) ? 1 : -1;
    const sweep = dir * sweepMag;
    const startK = host.rng.range(COLONY.scarStart[0], COLONY.scarStart[1]);
    const baseA = phi - sweep * startK;
    const length = COLONY.scarLen * P;
    const width = COLONY.scarWidth * this.entryR;
    if (!this.scarClear(host, c, baseA, width, tell)) {
      this.nextScar = t + COLONY.vetoPostpone;
      return;
    }
    const vx = c.vx;
    const vy = c.vy;
    const cx = c.x;
    const cy = c.y;
    const r = c.r;
    let pick = Number.NaN;
    for (const turn of COLONY.vetoTurns) {
      const a0 = baseA + turn;
      const track: BandTrack = (tau, out) => {
        if (tau < tell || tau > tell + COLONY.scarDur) {
          return false;
        }
        const a = a0 + sweep * clamp01((tau - tell) / COLONY.scarDur);
        const px = cx + vx * tau;
        const py = cy + vy * tau;
        out.x0 = px + Math.cos(a) * r;
        out.y0 = py + Math.sin(a) * r;
        out.x1 = px + Math.cos(a) * (r + length);
        out.y1 = py + Math.sin(a) * (r + length);
        out.hw = width / 2;
        return true;
      };
      if (this.vetoOk(host, c, tell + COLONY.scarDur, [], track, -1)) {
        pick = a0;
        break;
      }
    }
    if (Number.isNaN(pick)) {
      this.metrics.vetoed++;
      this.nextScar = t + COLONY.vetoPostpone;
      if (this.scarTries < COLONY.vetoTries) {
        this.scarTries++;
      } else {
        this.scarTries = 0;
        this.nextScar = t + COLONY.scarEvery[0] / 2;
      }
      return;
    }
    const pickX = c.x + Math.cos(pick) * c.r;
    const pickY = c.y + Math.sin(pick) * c.r;
    if (
      (pick !== baseA && !this.scarClear(host, c, pick, width, tell)) ||
      !this.scarClear(host, c, pick + sweep, width, tell)
    ) {
      this.metrics.vetoed++;
      this.nextScar = t + COLONY.vetoPostpone;
      return;
    }
    this.scarTries = 0;
    this.serial++;
    const b: Band = {
      id: -1000 - this.serial,
      t0: t,
      liveAt: t + tell,
      endAt: t + tell + COLONY.scarDur,
      a0: pick,
      sweep,
      len: length,
      width,
      hit: false,
      fired: false,
    };
    this.band = b;
    this.metrics.scars++;
    this.nextScar = t + host.rng.range(COLONY.scarEvery[0], COLONY.scarEvery[1]);
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: "scar",
      phase: "charge",
      x: pickX,
      y: pickY,
      lead: tell,
    });
  }

  private stepBand(host: BossHost, c: Creature): void {
    const b = this.band;
    if (!b) {
      return;
    }
    const t = host.time;
    if (t >= b.endAt) {
      this.forget(b.id);
      this.band = null;
      return;
    }
    if (t < b.liveAt) {
      return;
    }
    const a = this.bandAngle(b, t);
    if (!b.fired) {
      const rx = c.x + Math.cos(a) * c.r;
      const ry = c.y + Math.sin(a) * c.r;
      if (this.cue.age(b.id, t) < this.budget || !readable(host.view, host.zones, rx, ry, 0)) {
        host.emit({
          type: "colonyAttack",
          id: c.id,
          kind: "scar",
          phase: "cancel",
          x: rx,
          y: ry,
          lead: 0,
        });
        this.forget(b.id);
        this.band = null;
        this.nextScar = t + COLONY.vetoPostpone;
        return;
      }
      b.fired = true;
      host.emit({
        type: "colonyAttack",
        id: c.id,
        kind: "scar",
        phase: "fire",
        x: c.x + Math.cos(a) * c.r,
        y: c.y + Math.sin(a) * c.r,
        lead: 0,
      });
    }
    if (b.hit || !host.playerAlive || this.disarmed(host)) {
      return;
    }
    SEG.x0 = c.x + Math.cos(a) * c.r;
    SEG.y0 = c.y + Math.sin(a) * c.r;
    SEG.x1 = c.x + Math.cos(a) * (c.r + b.len);
    SEG.y1 = c.y + Math.sin(a) * (c.r + b.len);
    const reach = b.width / 2 + host.playerR * TUNING.capsid.damageHitboxScale;
    if (segDist2(host.playerX, host.playerY, SEG) >= reach * reach) {
      return;
    }
    if (!this.allowId(b.id, host.playerX, host.playerY, host)) {
      return;
    }
    const dx = SEG.x1 - SEG.x0;
    const dy = SEG.y1 - SEG.y0;
    const l2 = dx * dx + dy * dy || 1;
    const u = clamp01(((host.playerX - SEG.x0) * dx + (host.playerY - SEG.y0) * dy) / l2);
    if (host.hurt(SEG.x0 + dx * u, SEG.y0 + dy * u, "scar")) {
      b.hit = true;
    }
  }

  private tellClear(host: BossHost, x: number, y: number, r: number, tell: number): boolean {
    const v = host.view;
    if (!insideView(v, x, y, r * COLONY.viewInset)) {
      return false;
    }
    if (host.zones.length === 0) {
      return true;
    }
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const n = Math.ceil(tell / COLONY.zoneStep);
    for (let i = 0; i <= n; i++) {
      const tau = (tell * i) / n;
      const px = x - host.playerVX * k * tau;
      const py = y - host.playerVY * k * tau;
      const keep = r + COLONY.zoneSlack * top * tau;
      for (const z of host.zones) {
        if (len(px - v.x - z.x * v.w, py - v.y - z.y * v.h) < z.r * v.w + keep) {
          return false;
        }
      }
    }
    return true;
  }

  private escortTrack(host: BossHost, c: Creature, e: Escort, n: Creature): DiscTrack {
    const t = host.time;
    const r = e.r;
    const mvx = c.vx;
    const mvy = c.vy;
    const nx = n.x;
    const ny = n.y;
    const back = this.plain * COLONY.slingBack;
    switch (e.state) {
      case "rest":
      case "scatter":
        return (tau, out) => {
          out.x = nx + mvx * tau;
          out.y = ny + mvy * tau;
          out.r = r;
          return true;
        };
      case "swell": {
        const launch = Math.max(0, e.launchAt - t);
        const dx = e.tx - e.ox;
        const dy = e.ty - e.oy;
        const dur = Math.max(0.01, e.kind === "pod" ? e.dur : len(dx, dy) / Math.max(1, e.speed));
        const ux = Math.cos(e.aim);
        const uy = Math.sin(e.aim);
        const reach = len(dx, dy);
        return (tau, out) => {
          const u = clamp01((tau - launch) / dur);
          out.x = nx + mvx * Math.min(tau, launch) + ux * reach * u;
          out.y = ny + mvy * Math.min(tau, launch) + uy * reach * u;
          out.r = r;
          return true;
        };
      }
      case "out": {
        const left = Math.max(0, e.dur - (t - e.since));
        const tx = e.tx;
        const ty = e.ty;
        return (tau, out) => {
          const u = left > 0 ? clamp01(tau / left) : 1;
          out.x = lerp(nx, tx, u);
          out.y = lerp(ny, ty, u);
          out.r = r;
          return true;
        };
      }
      case "hold":
      case "back": {
        const hold = e.state === "hold" ? Math.max(0, COLONY.podHold - (t - e.since)) : 0;
        return (tau, out) => {
          const s = Math.max(0, tau - hold);
          const mx = c.x + mvx * tau;
          const my = c.y + mvy * tau;
          const dx = mx - nx;
          const dy = my - ny;
          const d = len(dx, dy) || 1;
          const go = Math.min(s * back, Math.max(0, d - c.r));
          out.x = nx + (dx / d) * go;
          out.y = ny + (dy / d) * go;
          out.r = r;
          return true;
        };
      }
    }
  }

  private motherTrack(c: Creature): DiscTrack {
    const x = c.x;
    const y = c.y;
    const r = c.r;
    let vx = c.vx;
    let vy = c.vy;
    let wait = Number.POSITIVE_INFINITY;
    let dur = 0;
    let sx = 0;
    let sy = 0;
    if (this.state === ColonyState.SurgeTelegraph) {
      wait = Math.max(0, this.stateTimer);
      dur = COLONY.surgeDuration;
      const dx = this.surgeX - x;
      const dy = this.surgeY - y;
      const d = len(dx, dy) || 1;
      sx = (dx / d) * COLONY.surgeSpeed;
      sy = (dy / d) * COLONY.surgeSpeed;
    } else if (this.state === ColonyState.Surge) {
      wait = 0;
      dur = Math.max(0, this.stateTimer);
      sx = vx;
      sy = vy;
      vx = 0;
      vy = 0;
    }
    const sp = len(sx, sy);
    const stop = sp / COLONY.surgeBrake;
    return (tau, out) => {
      const a = Math.min(tau, wait);
      const b = clamp(tau - wait, 0, dur);
      const q = clamp(tau - wait - dur, 0, stop);
      const tail = sp > 0 ? q - (0.5 * COLONY.surgeBrake * q * q) / sp : 0;
      out.x = x + vx * a + sx * (b + tail);
      out.y = y + vy * a + sy * (b + tail);
      out.r = r;
      return true;
    };
  }

  private vetoOk(
    host: BossHost,
    c: Creature,
    lead: number,
    extra: ReadonlyArray<DiscTrack>,
    extraBand: BandTrack | null,
    skip: number,
    react: number = COLONY.vetoReact,
    span = 0,
    skipShots: ReadonlySet<number> | null = null,
  ): boolean {
    const horizon = span > 0 ? span : extraBand ? lead : clamp(lead + 1.4, 1.6, 2);
    const top = Math.max(1, host.playerSwimSpeed);
    const stride: Stride = {
      speed: COLONY.vetoSpeed * top,
      acc: (1.9 * top) / Math.max(0.1, host.reversal),
      pr: host.playerR * TUNING.capsid.damageHitboxScale + COLONY.vetoMargin,
      lim: host.arenaR - host.playerR,
    };
    const from: Walker = { x: host.playerX, y: host.playerY, vx: host.playerVX, vy: host.playerVY };
    const f = this.buildField(host, c, horizon, extra, extraBand, skip, skipShots, from, stride);
    return escapes(f, from, stride, react);
  }

  private buildField(
    host: BossHost,
    c: Creature,
    horizon: number,
    extra: ReadonlyArray<DiscTrack>,
    extraBand: BandTrack | null,
    skip: number,
    skipShots: ReadonlySet<number> | null,
    from: Walker,
    stride: Stride,
  ): Field {
    const t = host.time;
    const steps = Math.ceil(horizon / COLONY.vetoDt);
    const tracks: Array<DiscTrack> = [this.motherTrack(c)];
    const drift = len(from.vx, from.vy) + stride.speed;
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (!n || !n.alive || skipShots?.has(id)) {
        continue;
      }
      const vx = n.vx;
      const vy = n.vy;
      const life = n.lifetime;
      const dx = n.x - from.x;
      const dy = n.y - from.y;
      const vv = vx * vx + vy * vy;
      const u = clamp(vv > 0 ? -(dx * vx + dy * vy) / vv : 0, 0, Math.min(horizon, life));
      if (len(dx + vx * u, dy + vy * u) - drift * horizon - n.r - stride.pr > 0) {
        continue;
      }
      tracks.push(this.lineTrack(n.x, n.y, vx, vy, 0, life));
    }
    for (const e of this.escorts) {
      const n = host.creatureById(e.id);
      if (n && n.alive && e.id !== skip && e.state !== "scatter") {
        tracks.push(this.escortTrack(host, c, e, n));
      }
    }
    const vol = this.volley;
    if (vol) {
      tracks.push(
        ...(vol.fired
          ? this.ringTracks(host, c, vol.echo, Math.max(0, vol.echoAt - t))
          : this.ringTracks(host, c, vol.angles, Math.max(0, vol.at - t))),
      );
    }
    tracks.push(...extra);
    let band: BandTrack | null = extraBand;
    const live = this.band;
    if (!band && live) {
      const a0 = live.a0;
      const sweep = live.sweep;
      const liveIn = live.liveAt - t;
      const length = live.len;
      const hw = live.width / 2;
      const vx = c.vx;
      const vy = c.vy;
      band = (tau, out) => {
        if (tau < liveIn || tau > liveIn + COLONY.scarDur) {
          return false;
        }
        const a = a0 + sweep * clamp01((tau - liveIn) / COLONY.scarDur);
        const px = c.x + vx * tau;
        const py = c.y + vy * tau;
        out.x0 = px + Math.cos(a) * c.r;
        out.y0 = py + Math.sin(a) * c.r;
        out.x1 = px + Math.cos(a) * (c.r + length);
        out.y1 = py + Math.sin(a) * (c.r + length);
        out.hw = hw;
        return true;
      };
    }
    const n = tracks.length;
    const f: Field = {
      steps,
      n,
      x: new Float64Array((steps + 1) * n),
      y: new Float64Array((steps + 1) * n),
      r: new Float64Array((steps + 1) * n),
      band: new Float64Array((steps + 1) * 5),
    };
    const hit = TUNING.capsid.damageHitboxScale;
    for (let k = 0; k <= steps; k++) {
      const tau = k * COLONY.vetoDt;
      for (let i = 0; i < n; i++) {
        const j = k * n + i;
        if (tracks[i](tau, DISC)) {
          f.x[j] = DISC.x;
          f.y[j] = DISC.y;
          f.r[j] = DISC.r * hit;
        } else {
          f.r[j] = -1;
        }
      }
      const b = k * 5;
      if (band && band(tau, SEG)) {
        f.band[b] = SEG.x0;
        f.band[b + 1] = SEG.y0;
        f.band[b + 2] = SEG.x1;
        f.band[b + 3] = SEG.y1;
        f.band[b + 4] = SEG.hw;
      } else {
        f.band[b + 4] = -1;
      }
    }
    return f;
  }

  private stepSeeds(host: BossHost, c: Creature, dt: number): void {
    let keep = 0;
    for (const s of this.seeds) {
      const n = host.creatureById(s.id);
      if (!n || !n.alive) {
        continue;
      }
      const flying = s.t < s.flight;
      s.t += dt;
      const u = s.t / s.flight;
      if (flying && u >= 1 && this.coveredAt(host, s.x, s.y, n.r * COLONY.seedEnvelope, 0)) {
        if (s.hops < COLONY.seedHops && this.reaim(host, c, s, n)) {
          n.x = s.ox;
          n.y = s.oy;
          n.vx = 0;
          n.vy = 0;
          this.seeds[keep++] = s;
          continue;
        }
        host.emit({
          type: "partEnd",
          id: s.id,
          set: s.set,
          how: "withdrawn",
          atMs: ms(host.time - s.at),
        });
        host.emit({ type: "bossReabsorb", id: n.id, x: n.x, y: n.y });
        host.despawn(n);
        this.owed++;
        this.metrics.withdrawn++;
        continue;
      }
      if (flying && u >= 1) {
        host.emit({
          type: "partLand",
          id: s.id,
          set: s.set,
          landMs: ms(host.time - s.at),
          skinGap: Math.round(len(s.x - c.x, s.y - c.y) - c.r),
          x: s.x,
          y: s.y,
        });
      }
      if (u < 1) {
        const k = ease(u);
        n.x = s.ox + (s.x - s.ox) * k;
        n.y = s.oy + (s.y - s.oy) * k;
      } else {
        n.x = s.x;
        n.y = s.y + Math.sin(host.time * 2.1 + s.id) * n.r * 0.06;
        if (s.t - s.flight > s.life) {
          host.emit({
            type: "partEnd",
            id: s.id,
            set: s.set,
            how: "expired",
            atMs: ms(host.time - s.at),
          });
          host.emit({ type: "bossReabsorb", id: n.id, x: n.x, y: n.y });
          host.despawn(n);
          continue;
        }
      }
      n.vx = 0;
      n.vy = 0;
      this.seeds[keep++] = s;
    }
    this.seeds.length = keep;
    if (
      this.seeds.length > 0 ||
      this.state === ColonyState.Flee ||
      this.state === ColonyState.Arrive
    ) {
      return;
    }
    this.setTimer -= dt;
    if (
      this.setTimer > 0 ||
      host.time < this.lastSet + COLONY.setEvery ||
      !host.playerAlive ||
      this.band !== null ||
      this.state !== ColonyState.Pursue
    ) {
      return;
    }
    const vol = this.volley;
    if (vol && !vol.fired && vol.at - host.time < COLONY.pollenBeforeSet) {
      return;
    }
    if (this.throwSet(host, c, COLONY.seedSets[this.phaseIdx])) {
      this.setTimer = COLONY.setPause;
      this.throwFails = 0;
      return;
    }
    this.setTimer = COLONY.vetoPostpone;
    if (++this.throwFails >= COLONY.throwTries && !this.backTo) {
      this.throwFails = 0;
      this.backOff(host, c);
    }
  }

  private catchesToFlip(host: BossHost): number {
    const g = this.partGain();
    const pa = host.playerR * host.playerR;
    for (let n = 1; n < 60; n++) {
      const mother = this.mass0 * (1 - COLONY.seedLoss * (this.caught + n)) + this.fed;
      if (mother < pa + n * g) {
        return n;
      }
    }
    return 60;
  }

  private coveredAt(host: BossHost, x: number, y: number, r: number, tau: number): boolean {
    const v = host.view;
    const sx = host.playerVX * tau;
    const sy = host.playerVY * tau;
    for (const z of host.zones) {
      const zx = v.x + z.x * v.w;
      const zy = v.y + z.y * v.h;
      const reach = z.r * v.w + r;
      if (len(x - zx, y - zy) < reach || len(x - zx - sx, y - zy - sy) < reach) {
        return true;
      }
    }
    return false;
  }

  private reaim(host: BossHost, c: Creature, s: Seed, n: Creature): boolean {
    const [lo, hi] = this.landRange(host);
    const a0 = Math.atan2(s.y - c.y, s.x - c.x);
    const g0 = clamp(len(s.x - c.x, s.y - c.y) - c.r, lo, hi);
    const step = COLONY.hopStep * this.swim;
    const wall = host.arenaR - n.r - host.playerR;
    const clear = host.playerR + n.r + COLONY.playerClear * this.swim;
    for (const k of [1, -1, 2, -2, 3, -3, 4, -4]) {
      for (const dg of [0, step, -step]) {
        const r = c.r + clamp(g0 + dg, lo, hi);
        const a = a0 + (k * step) / r;
        const x = c.x + Math.cos(a) * r;
        const y = c.y + Math.sin(a) * r;
        if (
          len(x, y) > wall ||
          len(x - host.playerX, y - host.playerY) < clear ||
          this.coveredAt(host, x, y, n.r * COLONY.seedEnvelope, COLONY.seedHop) ||
          this.seeds.some((o) => o !== s && len(x - o.x, y - o.y) < COLONY.seedSpacing * this.swim)
        ) {
          continue;
        }
        s.ox = s.x;
        s.oy = s.y;
        s.x = x;
        s.y = y;
        s.t = 0;
        s.flight = COLONY.seedHop;
        s.hops++;
        this.metrics.hops++;
        return true;
      }
    }
    return false;
  }

  private landRange(host: BossHost): [number, number] {
    const lo = Math.max(this.seedR + host.playerR * 1.5 + 40, COLONY.landGap[0] * this.plain);
    let hi = COLONY.landGap[1] * this.plain;
    if (this.closing) {
      hi = Math.min(hi, host.playerR + COLONY.finalReach * this.plain);
    }
    return [lo, Math.max(lo, hi)];
  }

  private landOk(
    host: BossHost,
    c: Creature,
    hx: number,
    hy: number,
    face: number,
    x: number,
    y: number,
    from: Vec2,
    route: number,
    chosen: ReadonlyArray<Vec2>,
    tau: number,
  ): boolean {
    const sr = this.seedR;
    if (len(x, y) > host.arenaR - sr - host.playerR) {
      return false;
    }
    if (Math.abs(wrapAngle(Math.atan2(y - hy, x - hx) - face)) > COLONY.seedArc) {
      return false;
    }
    if (this.coveredAt(host, x, y, sr * COLONY.seedEnvelope, tau)) {
      return false;
    }
    const px = host.playerX;
    const py = host.playerY;
    if (len(x - px, y - py) < host.playerR + sr + COLONY.playerClear * this.swim) {
      return false;
    }
    const out = Math.atan2(y - c.y, x - c.x);
    const ox = c.x + Math.cos(out) * (c.r + sr * 0.6);
    const oy = c.y + Math.sin(out) * (c.r + sr * 0.6);
    const flight = segDist2(px, py, { x0: ox, y0: oy, x1: x, y1: y, hw: 0 });
    if (flight < (host.playerR + sr) * (host.playerR + sr)) {
      return false;
    }
    for (const s of chosen) {
      if (len(x - s.x, y - s.y) < COLONY.seedSpacing * this.swim) {
        return false;
      }
    }
    if (route + len(x - from.x, y - from.y) > COLONY.seedRoute * COLONY.seedLife * this.swim) {
      return false;
    }
    const body = c.r + host.playerR;
    return segDist2(hx, hy, { x0: from.x, y0: from.y, x1: x, y1: y, hw: 0 }) >= body * body;
  }

  private planSet(host: BossHost, c: Creature, count: number, side: number): Array<Vec2> {
    const rng = host.rng;
    const lead = Math.min(1, (COLONY.advanceSpeed * bossHaste(host)) / (len(c.vx, c.vy) || 1));
    const hx = c.x + c.vx * lead * COLONY.seedLead;
    const hy = c.y + c.vy * lead * COLONY.seedLead;
    const [lo, hi] = this.landRange(host);
    const px = host.playerX;
    const py = host.playerY;
    const face = Math.atan2(py - hy, px - hx);
    const ri = c.r + clamp(len(px - hx, py - hy) - c.r, lo, hi);
    const out: Array<Vec2> = [];
    const ends: Array<SeedEnd> = [];
    const mid = (lo + hi) / 2;
    for (let i = 0; i < count; i++) {
      const g = rng.range(lo, hi);
      const span = i === 0 ? COLONY.firstReach : COLONY.seedChord;
      const reaches = [rng.range(span[0], span[1]), span[0], span[1]];
      const bases: Array<SeedEnd> =
        i === 0 ? [{ x: px, y: py, r: ri, a: face, route: 0, dir: -side }] : ends;
      let found: SeedEnd | null = null;
      let at = -1;
      for (let e = 0; e < bases.length && !found; e++) {
        const b = bases[e];
        for (let q = 0; q < 12 && !found; q++) {
          const r = c.r + [g, mid, lo, hi][q % 4];
          const reach = reaches[Math.floor(q / 4)] * this.swim;
          const turn = Math.acos(clamp((b.r * b.r + r * r - reach * reach) / (2 * b.r * r), -1, 1));
          for (const dir of i === 0 ? [b.dir, -b.dir] : [b.dir]) {
            const a = b.a + dir * turn;
            const x = hx + Math.cos(a) * r;
            const y = hy + Math.sin(a) * r;
            const tau = COLONY.seedFlight + i * COLONY.seedStagger;
            if (this.landOk(host, c, hx, hy, face, x, y, b, b.route, out, tau)) {
              found = { x, y, r, a, route: b.route + len(x - b.x, y - b.y), dir: b.dir };
              at = e;
              break;
            }
          }
        }
      }
      if (!found) {
        break;
      }
      out.push({ x: found.x, y: found.y });
      if (i === 0) {
        ends.push({ ...found, dir: side }, { ...found, dir: -side });
      } else {
        ends[at] = found;
      }
    }
    return out;
  }

  private throwSet(host: BossHost, c: Creature, base: number): boolean {
    const rng = host.rng;
    const count = base + Math.min(this.owed, COLONY.owedMax);
    this.closing = this.catchesToFlip(host) <= count + 1;
    let side = -this.side;
    let plan = this.planSet(host, c, count, side);
    if (plan.length < count) {
      const other = this.planSet(host, c, count, -side);
      if (other.length > plan.length) {
        plan = other;
        side = -side;
      }
    }
    if (plan.length === 0) {
      return false;
    }
    this.side = side;
    if (plan.length < count) {
      this.metrics.shortSets++;
    }
    this.owed = count - plan.length;
    const chosen: Array<Seed> = [];
    const set = ++this.setSeq;
    for (let i = 0; i < plan.length; i++) {
      const { x: px, y: py } = plan[i];
      const toward = Math.atan2(py - c.y, px - c.x);
      const ox = c.x + Math.cos(toward) * (c.r + this.seedR * 0.6);
      const oy = c.y + Math.sin(toward) * (c.r + this.seedR * 0.6);
      const n = host.spawnCreature(SPECIES.nodule, ox, oy, this.seedR * rng.range(0.95, 1.08), 0);
      n.noCull = true;
      n.parentId = c.id;
      n.slot = i;
      chosen.push({
        id: n.id,
        set,
        at: host.time,
        ox,
        oy,
        x: px,
        y: py,
        t: -i * COLONY.seedStagger,
        flight: COLONY.seedFlight,
        life: COLONY.seedLife,
        hops: 0,
      });
    }
    for (const s of chosen) {
      const n = host.creatureById(s.id);
      if (n && s.t < 0) {
        n.x = s.ox;
        n.y = s.oy;
      }
    }
    this.seeds.push(...chosen);
    this.lastSet = host.time;

    host.emit({ type: "bossSeeds", id: c.id, count: chosen.length, x: c.x, y: c.y });
    host.emit({
      type: "partSet",
      boss: c.id,
      set,
      size: chosen.length,
      parts: chosen.map((s) => ({ id: s.id })),
    });
    return true;
  }

  isSurging(): boolean {
    return this.state === ColonyState.Surge;
  }

  stateName(): string {
    return ["arrive", "pursue", "surge-telegraph", "surge", "flee"][this.state];
  }
}

export function colonyFocus(
  px: number,
  py: number,
  bx: number,
  by: number,
  br: number,
  short: number,
): number {
  const d = len(bx - px, by - py);
  return 0.3 * clamp01((d + 0.4 * br - 0.45 * short) / (0.5 * short));
}

function isColony(boss: ApexBoss): boss is ColonyBoss {
  return boss.kind === "colony";
}

export function colonyOf(boss: ApexBoss | null | undefined): ColonyBoss | null {
  return boss && isColony(boss) ? boss : null;
}

export const COLONY_BOSS: BossDef = {
  species: "colony",
  title: "THE COLONY",
  subtitle: "mother biofilm",
  radius: COLONY.radius,
  barColor: 0xb6_d6_3c,
  labelColor: 0xd3_ef_6a,
  partColor: 0xf3_f5_6a,
  partEmptyColor: 0x3a_44_20,
  cue: "CATCH SEEDS",
  devourCue: "TOUCH TO DEVOUR",
  feast: true,
  create: (host, x, y) => new ColonyBoss(host, x, y),
};
