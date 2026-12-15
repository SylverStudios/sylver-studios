import { clamp, len, TAU } from "../math.ts";
import { Rng } from "../rng.ts";
import { C3Field, dishClamp, dishSd, routeExists } from "./c3route.ts";
import type { FieldHazard, RouteOpts, Walker } from "./c3route.ts";

const DEG = Math.PI / 180;

export const PROTO3_BUILD = "c3-bud-1";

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
  lungeRecharge: 2.35,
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
  richCap: 30,
  scrapBits: 5,
  scrapSpread: 70 * DEG,
  scrapLo: 110,
  scrapHi: 190,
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
  pollenEvery: 1.7,
  pollenWind: 0.5,
  pollenSlots: 12,
  pollenSpeed: 0.42,
  pollenLifeLo: 2.5,
  pollenLifeHi: 3.1,
  pollenTurn: 21 * DEG,
  needleD: 8,
  slingFirst: 3.6,
  slingSwell: 0.65,
  slingSpeed: 0.75,
  slingStagger: 0.85,
  slingFirstStagger: 2.8,
  slingFanSpeed: 0.58,
  slingFanSpread: 20 * DEG,
  slingFanAt: 0.45,
  slingBackSpeed: 0.6,
  slingRest: 1,
  daughterD: 27,
  socketEvery: 3.2,
  socketWind: 0.45,
  fanLife: 2.6,
  vetoMargin: 5,
  vetoReact: 0.3,
  vetoSpeed: 0.8,
  vetoDt: 1 / 30,
  vetoPostpone: 0.22,
  contestPad: 16,
  contestWindow: 0.5,
} as const;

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
  budOnly: boolean;
}

export function colony3Config(
  kit: string | null | undefined,
  lunge?: number,
  recharge?: number,
): C3Config {
  return {
    kit: c3Kit(kit).id,
    lungeDist: lunge !== undefined && Number.isFinite(lunge) ? clamp(lunge, 30, 200) : C3.lungeDist,
    lungeRecharge:
      recharge !== undefined && Number.isFinite(recharge)
        ? clamp(recharge, 0.3, 8)
        : C3.lungeRecharge,
    budOnly: true,
  };
}

export type C3Family = "pollen" | "sling" | "socket";
export type C3Result = "none" | "won" | "lost" | "bud";

export interface C3Shot {
  id: number;
  fam: C3Family;
  x0: number;
  y0: number;
  a: number;
  v: number;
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
  out.x = s.x0 + Math.cos(s.a) * s.v * u;
  out.y = s.y0 + Math.sin(s.a) * s.v * u;
  return true;
}

export type C3BodyState = "dock" | "swell" | "out" | "back";

export interface C3Body {
  id: number;
  kind: "daughter";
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
}

export interface C3Food {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  t0: number;
  life: number;
  alive: boolean;
}

export interface C3Volley {
  id: number;
  fam: C3Family;
  anchor: "lobe" | "socket";
  slot: number;
  show: number;
  fire: number;
  state: "planned" | "shown";
  postponed: boolean;
  angles: Array<number>;
  speed: number;
  life: number;
  r: number;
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

export interface C3Mother {
  x: number;
  y: number;
  r: number;
  mass: number;
  seamA: number;
  seamDir: number;
  edible: boolean;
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
  faceX: number;
  faceY: number;
  dormantUsed: boolean;
  lastMoveX: number;
  lastMoveY: number;
}

export type C3Event =
  | { type: "bite"; x: number; y: number; nx: number; ny: number; mass: number }
  | { type: "bump"; x: number; y: number }
  | { type: "lunge"; x: number; y: number; dx: number; dy: number; seam: boolean }
  | { type: "ready" }
  | { type: "hit"; src: string; x: number; y: number; capsid: number }
  | { type: "dormant"; x: number; y: number }
  | { type: "eat"; kind: "scrap" | "daughter" | "fan"; x: number; y: number }
  | { type: "flip"; x: number; y: number; first: boolean }
  | { type: "fire"; fam: C3Family; x: number; y: number }
  | { type: "end"; result: C3Result };

export interface C3PhaseLoad {
  time: number;
  shotSum: number;
  shotMax: number;
  liveSum: number;
  liveMax: number;
}

export interface C3Veto {
  checked: number;
  pinned: number;
  rotate: number;
  drop: number;
  postpone: number;
  unsolved: number;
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
}

interface Approach {
  t: number;
  contested: boolean;
  counted: boolean;
}

const SOCKETS: ReadonlyArray<number> = [Math.PI - 0.6, 0.6];
const LOBES: ReadonlyArray<number> = [Math.PI + 0.35, -0.35];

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
  bodies: Array<C3Body> = [];
  food: Array<C3Food> = [];
  volleys: Array<C3Volley> = [];
  events: Array<C3Event> = [];
  readonly metrics: C3Metrics;
  private nextId = 1;
  private drift: Drift;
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
  private reserve = 0;
  private released = 0;
  private cohortFlipped = false;
  private approaches: Array<Approach> = [];
  private history: Array<{ t: number; gap: number }> = [];
  private readonly tmp: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
  endT = -1;

  constructor(cfg: C3Config, seed: number) {
    this.cfg = cfg;
    this.kit = c3Kit(cfg.kit);
    this.seed = seed;
    this.rng = new Rng(seed);
    const dir = this.rng.chance(0.5) ? 1 : -1;
    this.drift = {
      cx: 0,
      cy: C3.driftCy,
      ax: C3.driftAx,
      ay: C3.driftAy,
      phi0: Math.PI / 2,
      w: (dir * C3.driftSpeed * C3.P) / ((C3.driftAx + C3.driftAy) / 2),
      t0: C3.entrance,
    };
    this.spinPhase = this.rng.range(0, TAU);
    this.ringA = this.rng.range(0, TAU);
    const seamDir = this.rng.chance(0.5) ? 1 : -1;
    this.mother = {
      x: 0,
      y: -this.hh - C3.motherD,
      r: C3.motherD / 2,
      mass: 1,
      seamA: Math.PI / 2 - seamDir * 30 * DEG,
      seamDir,
      edible: false,
    };
    this.motherAt(0, this.tmp);
    this.mother.x = this.tmp.x;
    this.mother.y = this.tmp.y;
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
      phases: [0, 1, 2].map(() => ({ time: 0, shotSum: 0, shotMax: 0, liveSum: 0, liveMax: 0 })),
      approaches: 0,
      contested: 0,
      hits: {},
      bites: 0,
      lunges: 0,
      bumps: 0,
      daughtersEaten: 0,
      podsEaten: 0,
      firstReversal: -1,
      firstBite: -1,
      veto: { checked: 0, pinned: 0, rotate: 0, drop: 0, postpone: 0, unsolved: 0 },
    };
    for (const slot of [0, 1]) {
      this.bodies.push(this.newDaughter(slot));
    }
  }

  private newDaughter(slot: number): C3Body {
    const b: C3Body = {
      id: this.nextId++,
      kind: "daughter",
      fam: "sling",
      d: C3.daughterD,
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
      tx: 0,
      ty: 0,
      fanAt: Number.POSITIVE_INFINITY,
      fanDone: true,
      fanRot: 0,
      fanDrop: -1,
    };
    this.bodyAt(b, 0, this.tmp);
    b.x = this.tmp.x;
    b.y = this.tmp.y;
    return b;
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

  motherR(mass: number = this.mother.mass): number {
    return (C3.motherD / 2) * Math.sqrt(Math.max(0, mass));
  }

  motherAt(t: number, out: Walker): void {
    if (t >= C3.entrance) {
      driftAt(this.drift, t, out);
      return;
    }
    driftAt(this.drift, C3.entrance, out);
    const u = easeOut(Math.max(0, t) / C3.entrance);
    const sy = -this.hh - C3.motherD * 0.6;
    out.x = out.x * u;
    out.y = sy + (out.y - sy) * u;
  }

  socketAt(slot: number, t: number, d: number, out: Walker): void {
    this.motherAt(t, out);
    const a = SOCKETS[slot % SOCKETS.length];
    const rr = this.mother.r + d / 2 - 6;
    out.x += Math.cos(a) * rr;
    out.y += Math.sin(a) * rr;
  }

  lobeAngle(slot: number): number {
    return LOBES[slot % LOBES.length];
  }

  bodyAt(b: C3Body, t: number, out: Walker): void {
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

  seamTarget(x: number, y: number, dx: number, dy: number): Walker | null {
    const m = this.mother;
    const pa = Math.atan2(y - m.y, x - m.x);
    let best: Walker | null = null;
    let bestAng = C3.snap;
    const dl = len(dx, dy);
    if (dl < 1e-6) {
      return null;
    }
    for (const k of [0, 1]) {
      const sa = this.seamAngle(k);
      const diff = clamp(wrapPi(pa - sa), -C3.seamHalf, C3.seamHalf);
      const na = sa + diff;
      const nx = Math.cos(na);
      const ny = Math.sin(na);
      const qx = m.x + nx * m.r;
      const qy = m.y + ny * m.r;
      const ox = x - qx;
      const oy = y - qy;
      if (ox * nx + oy * ny <= 0) {
        continue;
      }
      const reach = len(ox, oy) - this.bodyR;
      if (reach > this.cfg.lungeDist * 1.12) {
        continue;
      }
      const ang = Math.abs(wrapPi(Math.atan2(-oy, -ox) - Math.atan2(dy, dx)));
      if (ang <= bestAng) {
        bestAng = ang;
        best = { x: qx, y: qy, vx: nx, vy: ny };
      }
    }
    return best;
  }

  drainEvents(): Array<C3Event> {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(e: C3Event): void {
    this.events.push(e);
  }

  hostileShots(): number {
    let n = 0;
    for (const s of this.shots) {
      if (s.alive) {
        n++;
      }
    }
    return n;
  }

  step(dt: number, input: C3Input): void {
    if (this.result !== "none") {
      this.t += dt;
      this.moveShots();
      return;
    }
    this.t += dt;
    const t = this.t;
    const m = this.mother;
    this.motherAt(t, this.tmp);
    m.x = this.tmp.x;
    m.y = this.tmp.y;
    m.r = this.motherR();
    m.seamA = wrapPi(m.seamA + m.seamDir * this.spinRate(t) * dt);
    this.stepPlayer(dt, input);
    if (this.result !== "none") {
      return;
    }
    this.schedule();
    this.stepVolleys();
    this.stepBodies();
    this.moveShots();
    this.stepFood(dt);
    this.checkGrowth();
    this.feed();
    this.checkHits();
    this.measure(dt);
    if (this.result === "none" && m.mass <= C3.breaks[0] + 1e-9 && this.cfg.budOnly) {
      this.finish("bud");
    }
  }

  private finish(r: C3Result): void {
    if (this.result !== "none") {
      return;
    }
    this.result = r;
    this.endT = this.t;
    this.emit({ type: "end", result: r });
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
      const dd = len(dx, dy);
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
      const T = C3.kickTime;
      const a = p.kickT;
      const b = Math.min(T, a + dt);
      const v0 = (2 * p.kickX) / T;
      const v1 = (2 * p.kickY) / T;
      const f = b - a - (b * b - a * a) / (2 * T);
      p.x += v0 * f;
      p.y += v1 * f;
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
    const mag = len(input.moveX, input.moveY);
    let dx = mag > 0.02 ? input.moveX / mag : p.lastMoveX;
    let dy = mag > 0.02 ? input.moveY / mag : p.lastMoveY;
    const seam = this.seamTarget(p.x, p.y, dx, dy);
    if (seam) {
      const ox = seam.x - p.x;
      const oy = seam.y - p.y;
      const ol = len(ox, oy) || 1;
      dx = ox / ol;
      dy = oy / ol;
    }
    p.lungeT = 0;
    p.lungeX = dx;
    p.lungeY = dy;
    p.lungeSeam = seam !== null;
    p.kickT = -1;
    p.charges--;
    this.metrics.lunges++;
    this.approaches.push({ t: this.t, contested: this.recentContest(), counted: seam !== null });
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
      this.metrics.bumps++;
      this.emit({ type: "bump", x: cx, y: cy });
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
    const mag = len(input.moveX, input.moveY);
    let ex = nx;
    let ey = ny;
    if (mag > 0.1) {
      const sx = input.moveX / mag;
      const sy = input.moveY / mag;
      const dot = sx * nx + sy * ny;
      if (dot > -0.2) {
        const tx = sx - dot * nx;
        const ty = sy - dot * ny;
        ex = nx + tx * 0.9;
        ey = ny + ty * 0.9;
        const el = len(ex, ey) || 1;
        ex /= el;
        ey /= el;
      }
    }
    p.kickX = ex * C3.kick;
    p.kickY = ey * C3.kick;
    p.kickT = 0;
    p.grace = Math.max(p.grace, C3.grace);
    let fresh = Math.max(0, growthBudget(1 - m.mass) - this.released);
    if (this.metrics.bites <= C3.richBites) {
      fresh = Math.min(fresh, C3.richCap);
    }
    this.released += fresh;
    const value = fresh + this.reserve;
    this.reserve = 0;
    this.spill(
      cx,
      cy,
      Math.atan2(ey, ex),
      value,
      C3.scrapBits,
      C3.scrapSpread,
      C3.scrapLo,
      C3.scrapHi,
      C3.scrapLife,
    );
    this.emit({ type: "bite", x: cx, y: cy, nx, ny, mass: m.mass });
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
    life: number,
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
        value: value / bits,
        t0: this.t,
        life,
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
      this.nextPollen += C3.pollenEvery;
    }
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
      this.planSocket(this.socketNext);
      this.socketNext += C3.socketEvery;
    }
  }

  private planPollen(fire: number, wind: number): void {
    const n = this.pollenCount === 0 ? 9 : this.rng.int(10, 11);
    this.pollenCount++;
    const slots = C3.pollenSlots;
    const gap = slots - n;
    const start = this.rng.int(0, slots - 1);
    const angles: Array<number> = [];
    for (let i = 0; i < slots; i++) {
      const k = (i - start + slots) % slots;
      if (k < gap) {
        continue;
      }
      angles.push(this.ringA + (i / slots) * TAU);
    }
    this.ringA = wrapPi(this.ringA + C3.pollenTurn);
    this.volleys.push({
      id: this.nextId++,
      fam: "pollen",
      anchor: "lobe",
      slot: this.pollenSide,
      show: fire - wind,
      fire,
      state: "planned",
      postponed: false,
      angles,
      speed: C3.pollenSpeed * C3.P,
      life: this.rng.range(C3.pollenLifeLo, C3.pollenLifeHi),
      r: C3.needleD / 2,
    });
    this.pollenSide = 1 - this.pollenSide;
  }

  private planSocket(fire: number): void {
    const slot = this.socketSide;
    this.socketSide = 1 - slot;
    this.socketAt(slot, fire, C3.daughterD, this.tmp);
    const p = this.player;
    const aim = Math.atan2(p.y - this.tmp.y, p.x - this.tmp.x);
    const s = C3.slingFanSpread;
    this.volleys.push({
      id: this.nextId++,
      fam: "socket",
      anchor: "socket",
      slot,
      show: fire - C3.socketWind,
      fire,
      state: "planned",
      postponed: false,
      angles: [aim - s, aim, aim + s],
      speed: C3.slingFanSpeed * C3.P,
      life: C3.fanLife,
      r: C3.needleD / 2,
    });
  }

  volleyOrigin(v: C3Volley, t: number, out: Walker): void {
    if (v.anchor === "socket") {
      this.socketAt(v.slot, t, C3.daughterD, out);
      return;
    }
    this.motherAt(t, out);
    const a = this.lobeAngle(v.slot);
    const r = this.mother.r;
    out.x += Math.cos(a) * r * 0.4;
    out.y += Math.sin(a) * r * 0.4;
  }

  private volleyShots(v: C3Volley, angles: ReadonlyArray<number>): Array<C3Shot> {
    this.volleyOrigin(v, v.fire, this.tmp);
    const ox = this.tmp.x;
    const oy = this.tmp.y;
    const lead = v.anchor === "lobe" ? this.mother.r * 0.65 : 0;
    return angles.map((a) => ({
      id: 0,
      fam: v.fam,
      x0: ox + Math.cos(a) * lead,
      y0: oy + Math.sin(a) * lead,
      a,
      v: v.speed,
      t0: v.fire,
      life: v.life,
      r: v.r,
      x: ox,
      y: oy,
      alive: false,
    }));
  }

  private stepVolleys(): void {
    const t = this.t;
    const keep: Array<C3Volley> = [];
    for (const v of this.volleys) {
      if (v.state === "planned" && t >= v.show) {
        this.vetoVolley(v);
      }
      if (v.state === "shown" && t >= v.fire) {
        for (const s of this.volleyShots(v, v.angles)) {
          s.id = this.nextId++;
          s.alive = true;
          this.shots.push(s);
        }
        this.volleyOrigin(v, t, this.tmp);
        this.emit({ type: "fire", fam: v.fam, x: this.tmp.x, y: this.tmp.y });
        continue;
      }
      keep.push(v);
    }
    this.volleys = keep;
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
    const want = clamp(dl + 70, 160, 320);
    const dist = Math.max(40, Math.min(want, reach));
    const v = C3.slingSpeed * C3.P;
    b.lx = lx;
    b.ly = ly;
    b.fx = lx + dx * dist;
    b.fy = ly + dy * dist;
    b.launchAt = launch;
    b.backAt = launch + dist / v;
    const side = this.slingCurve;
    this.slingCurve = -side;
    const px = -dy * side;
    const py = dx * side;
    b.cx = b.fx + px * dist * 0.55 - dx * dist * 0.3;
    b.cy = b.fy + py * dist * 0.55 - dy * dist * 0.3;
    b.cx = clamp(b.cx, -this.hw + margin, this.hw - margin);
    b.cy = clamp(b.cy, -this.hh + margin, this.hh - margin);
    b.dockAt = b.backAt + (dist * 1.25) / (C3.slingBackSpeed * C3.P);
    b.fanAt = launch + (dist / v) * C3.slingFanAt;
    b.fanDone = b.edible;
    b.fanRot = 0;
    b.fanDrop = -1;
  }

  private fanShots(b: C3Body): Array<C3Shot> {
    this.bodyAt(b, b.fanAt, this.tmp);
    const head = Math.atan2(b.fy - b.ly, b.fx - b.lx) + b.fanRot;
    const s = C3.slingFanSpread;
    const out: Array<C3Shot> = [];
    for (const [i, a] of [head - s, head, head + s].entries()) {
      if (i === b.fanDrop) {
        continue;
      }
      out.push({
        id: 0,
        fam: "sling",
        x0: this.tmp.x,
        y0: this.tmp.y,
        a,
        v: C3.slingFanSpeed * C3.P,
        t0: b.fanAt,
        life: C3.fanLife,
        r: C3.needleD / 2,
        x: this.tmp.x,
        y: this.tmp.y,
        alive: false,
      });
    }
    return out;
  }

  private stepBodies(): void {
    const t = this.t;
    for (const b of this.bodies) {
      if (!b.alive) {
        continue;
      }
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
          if (this.bodies.every((o) => !o.alive || o.state === "dock")) {
            this.slingNext = t + C3.slingRest;
          }
        }
      }
      this.bodyAt(b, t, this.tmp);
      b.x = this.tmp.x;
      b.y = this.tmp.y;
      if (!b.fanDone && t >= b.fanAt) {
        b.fanDone = true;
        if (!b.edible) {
          for (const s of this.fanShots(b)) {
            s.id = this.nextId++;
            s.alive = true;
            this.shots.push(s);
          }
          this.emit({ type: "fire", fam: "sling", x: b.x, y: b.y });
        }
      }
    }
  }

  private moveShots(): void {
    const t = this.t;
    const keep: Array<C3Shot> = [];
    for (const s of this.shots) {
      if (!s.alive) {
        continue;
      }
      if (!shotAt(s, t, this.tmp)) {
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
    const keep: Array<C3Food> = [];
    for (const f of this.food) {
      if (!f.alive) {
        continue;
      }
      if (t - f.t0 > f.life) {
        this.reserve += f.value;
        continue;
      }
      f.vx *= drag;
      f.vy *= drag;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const w: Walker = { x: f.x, y: f.y, vx: f.vx, vy: f.vy };
      if (dishClamp(w, this.hw, this.hh, this.rc, C3.foodR + 2)) {
        f.vx = -f.vx * 0.5;
        f.vy = -f.vy * 0.5;
      }
      f.x = w.x;
      f.y = w.y;
      const m = this.mother;
      const dx = f.x - m.x;
      const dy = f.y - m.y;
      const dd = len(dx, dy) || 1;
      if (dd < m.r + C3.foodR) {
        f.x = m.x + (dx / dd) * (m.r + C3.foodR);
        f.y = m.y + (dy / dd) * (m.r + C3.foodR);
      }
      keep.push(f);
    }
    this.food = keep;
  }

  private checkGrowth(): void {
    const p = this.player;
    const d = Math.min(C3.bodyDMax, Math.sqrt(C3.bodyD * C3.bodyD + p.food));
    p.d = d;
    for (const b of this.bodies) {
      if (b.alive && !b.edible && d > b.d) {
        b.edible = true;
        b.fanDone = true;
        const first = !this.cohortFlipped;
        this.cohortFlipped = true;
        if (this.metrics.firstReversal < 0) {
          this.metrics.firstReversal = this.t;
        }
        this.emit({ type: "flip", x: b.x, y: b.y, first });
      }
    }
    if (!this.mother.edible && d >= this.mother.r * 2) {
      this.mother.edible = true;
    }
  }

  private feed(): void {
    const p = this.player;
    const reach = this.bodyR + C3.feedPad;
    for (const f of this.food) {
      if (f.alive && len(f.x - p.x, f.y - p.y) <= reach + C3.foodR) {
        f.alive = false;
        p.food += f.value;
        this.emit({ type: "eat", kind: "scrap", x: f.x, y: f.y });
      }
    }
    for (const b of this.bodies) {
      if (b.alive && b.edible && len(b.x - p.x, b.y - p.y) <= reach + b.d / 2) {
        b.alive = false;
        this.metrics.daughtersEaten++;
        const v = this.bodyVel(b);
        this.spill(
          b.x,
          b.y,
          Math.atan2(v.y, v.x),
          C3.fanFood,
          C3.fanBits,
          35 * DEG,
          50,
          95,
          C3.scrapLife,
        );
        this.emit({ type: "eat", kind: "daughter", x: b.x, y: b.y });
        if (
          this.bodies.every((o) => !o.alive || o.state === "dock") &&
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

  private checkHits(): void {
    const p = this.player;
    if (p.recovery > 0 || p.grace > 0) {
      return;
    }
    const cr = this.coreR;
    if (!(p.lungeT >= 0 && p.lungeT < C3.lungePass)) {
      for (const s of this.shots) {
        if (s.alive && len(s.x - p.x, s.y - p.y) < cr + s.r) {
          s.alive = false;
          this.hurt(s.fam === "sling" ? "sling fan" : s.fam);
          return;
        }
      }
    }
    for (const b of this.bodies) {
      if (b.alive && !b.edible && len(b.x - p.x, b.y - p.y) < cr + b.d / 2) {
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

  hazardGap(): number {
    const p = this.player;
    let best = Number.POSITIVE_INFINITY;
    const cr = this.coreR;
    for (const s of this.shots) {
      if (s.alive) {
        const g = len(s.x - p.x, s.y - p.y) - s.r - cr;
        if (g < best) {
          best = g;
        }
      }
    }
    for (const b of this.bodies) {
      if (b.alive && !b.edible && b.state !== "dock") {
        const g = len(b.x - p.x, b.y - p.y) - b.d / 2 - cr;
        if (g < best) {
          best = g;
        }
      }
    }
    return best;
  }

  private recentContest(): boolean {
    const t = this.t;
    for (const h of this.history) {
      if (t - h.t <= C3.contestWindow && h.gap <= C3.contestPad) {
        return true;
      }
    }
    return false;
  }

  private measure(dt: number): void {
    const t = this.t;
    const gap = this.hazardGap();
    this.history.push({ t, gap });
    while (this.history.length > 0 && t - this.history[0].t > C3.contestWindow) {
      this.history.shift();
    }
    const keep: Array<Approach> = [];
    for (const a of this.approaches) {
      if (gap <= C3.contestPad) {
        a.contested = true;
      }
      if (t - a.t < C3.contestWindow) {
        keep.push(a);
        continue;
      }
      if (a.counted) {
        this.metrics.approaches++;
        if (a.contested) {
          this.metrics.contested++;
        }
      }
    }
    this.approaches = keep;
    if (t < C3.pollenFirst) {
      return;
    }
    const mt = this.metrics;
    mt.measured += dt;
    const fams = new Set<C3Family>();
    let shots = 0;
    for (const s of this.shots) {
      if (s.alive) {
        shots++;
        fams.add(s.fam);
      }
    }
    let bodies = 0;
    for (const b of this.bodies) {
      if (b.alive && !b.edible) {
        bodies++;
        if (b.state === "out" || b.state === "back") {
          fams.add(b.fam);
        }
      }
    }
    if (fams.size === 0) {
      mt.noThreat += dt;
    }
    if (fams.size >= 2) {
      mt.twoSrc += dt;
    }
    const ph = mt.phases[this.phase];
    ph.time += dt;
    ph.shotSum += shots * dt;
    ph.shotMax = Math.max(ph.shotMax, shots);
    ph.liveSum += (shots + bodies) * dt;
    ph.liveMax = Math.max(ph.liveMax, shots + bodies);
  }

  flushApproaches(): void {
    for (const a of this.approaches) {
      if (a.counted) {
        this.metrics.approaches++;
        if (a.contested) {
          this.metrics.contested++;
        }
      }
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

  field(
    t0: number,
    horizon: number,
    extraShots: ReadonlyArray<C3Shot>,
    extraBodies: ReadonlyArray<C3Body>,
    skip: ReadonlyArray<C3Volley> = [],
    dt: number = C3.vetoDt,
  ): C3Field {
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
    for (const v of this.volleys) {
      if (v.state === "shown" && !skip.includes(v)) {
        for (const s of this.volleyShots(v, v.angles)) {
          addShot(s);
        }
      }
    }
    for (const s of extraShots) {
      addShot(s);
    }
    const bodies = [...this.bodies, ...extraBodies];
    for (const b of bodies) {
      if (!b.alive || b.edible) {
        continue;
      }
      hz.push({
        clear: b.d / 2 + margin,
        at: (t, out) => {
          this.bodyAt(b, t, out);
          return true;
        },
      });
      if (!b.fanDone && Number.isFinite(b.fanAt) && !extraBodies.includes(b)) {
        for (const s of this.fanShots(b)) {
          addShot(s);
        }
      }
    }
    const steps = Math.max(2, Math.round(horizon / dt) + 1);
    return new C3Field(
      t0,
      dt,
      steps,
      hz,
      (t, out) => this.motherAt(t, out),
      this.mother.r + this.bodyR - 3,
    );
  }

  private playerWalker(): Walker {
    const p = this.player;
    return { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
  }

  private routeWith(
    horizon: number,
    shots: ReadonlyArray<C3Shot>,
    bodies: ReadonlyArray<C3Body>,
    skip: ReadonlyArray<C3Volley>,
  ): boolean {
    const f = this.field(this.t, horizon, shots, bodies, skip);
    return routeExists(f, this.playerWalker(), this.routeOpts());
  }

  private vetoHorizon(lead: number): number {
    return clamp(lead + 1.4, 1.6, 2);
  }

  private vetoVolley(v: C3Volley): void {
    const veto = this.metrics.veto;
    const horizon = this.vetoHorizon(v.fire - this.t);
    v.state = "shown";
    if (!v.postponed) {
      veto.checked++;
    }
    if (this.routeWith(horizon, this.volleyShots(v, v.angles), [], [v])) {
      return;
    }
    if (!this.routeWith(horizon, [], [], [v])) {
      veto.pinned++;
      return;
    }
    const turns = v.anchor === "lobe" ? [6, -6, 12, -12] : [8, -8, 16, -16];
    for (const d of turns) {
      const angles = v.angles.map((a) => a + d * DEG);
      if (this.routeWith(horizon, this.volleyShots(v, angles), [], [v])) {
        v.angles = angles;
        veto.rotate++;
        return;
      }
    }
    const p = this.player;
    const shots = this.volleyShots(v, v.angles);
    const order = shots
      .map((s, i) => ({
        i,
        d: len(s.x0 + Math.cos(s.a) * 60 - p.x, s.y0 + Math.sin(s.a) * 60 - p.y),
      }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    for (const o of order) {
      const angles = v.angles.filter((_, i) => i !== o.i);
      if (this.routeWith(horizon, this.volleyShots(v, angles), [], [v])) {
        v.angles = angles;
        veto.drop++;
        return;
      }
    }
    if (!v.postponed) {
      v.postponed = true;
      v.state = "planned";
      v.show += C3.vetoPostpone;
      v.fire += C3.vetoPostpone;
      veto.postpone++;
      return;
    }
    veto.unsolved++;
  }

  private vetoSling(b: C3Body): void {
    const veto = this.metrics.veto;
    veto.checked++;
    const horizon = this.vetoHorizon(b.launchAt - this.t);
    const others = this.bodies.filter((o) => o !== b);
    const withB = (): boolean => {
      const f = this.field(this.t, horizon, this.fanShots(b), [], []);
      return routeExists(f, this.playerWalker(), this.routeOpts());
    };
    if (b.edible || withB()) {
      return;
    }
    const saved = this.bodies;
    this.bodies = others;
    const base = this.routeWith(horizon, [], [], []);
    this.bodies = saved;
    if (!base) {
      veto.pinned++;
      return;
    }
    for (const d of [10, -10, 20, -20]) {
      b.fanRot = d * DEG;
      if (withB()) {
        veto.rotate++;
        return;
      }
    }
    b.fanRot = 0;
    for (const i of [1, 0, 2]) {
      b.fanDrop = i;
      if (withB()) {
        veto.drop++;
        return;
      }
    }
    b.fanDrop = -1;
    if (b.swellAt === this.t) {
      this.planFlight(b, this.t + C3.vetoPostpone);
      if (withB()) {
        veto.postpone++;
        return;
      }
    }
    veto.unsolved++;
  }
}

export interface C3RunRecord {
  v: 4;
  proto: "colony3";
  build: string;
  kit: C3KitId;
  seed: number;
  lunge: number;
  recharge: number;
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
  bumps: number;
  approaches: number;
  contestedShare: number;
  noThreatShare: number;
  twoSourceShare: number;
  load: Array<{
    phase: number;
    time: number;
    mean: number;
    max: number;
    liveMean: number;
    liveMax: number;
  }>;
  daughtersEaten: number;
  podsEaten: number;
  firstReversal: number;
  firstBite: number;
  veto: C3Veto;
  vetoRate: number;
  orient: string;
  at: string;
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function c3Record(sim: Colony3, orient: string, at: string): C3RunRecord {
  sim.flushApproaches();
  const m = sim.metrics;
  const meas = Math.max(1e-6, m.measured);
  const veto = m.veto;
  const fired = veto.rotate + veto.drop + veto.postpone;
  let hitsTotal = 0;
  for (const v of Object.values(m.hits)) {
    hitsTotal += v;
  }
  const load: C3RunRecord["load"] = [];
  for (const [i, ph] of m.phases.entries()) {
    if (ph.time > 0) {
      load.push({
        phase: i + 1,
        time: r2(ph.time),
        mean: r2(ph.shotSum / ph.time),
        max: ph.shotMax,
        liveMean: r2(ph.liveSum / ph.time),
        liveMax: ph.liveMax,
      });
    }
  }
  return {
    v: 4,
    proto: "colony3",
    build: PROTO3_BUILD,
    kit: sim.kit.id,
    seed: sim.seed,
    lunge: sim.cfg.lungeDist,
    recharge: sim.cfg.lungeRecharge,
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
    at,
  };
}
