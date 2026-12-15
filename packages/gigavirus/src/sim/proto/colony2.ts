import type { ApexBoss, BossHost } from "../boss.ts";
import { clamp, clamp01, len, lerp, smoothstep, TAU, wrapAngle } from "../math.ts";
import type { Rng } from "../rng.ts";
import type { PlayerState } from "../sim.ts";
import type { PlayerBody } from "../player.ts";
import type { Vec2 } from "../twists.ts";
import type { Creature, SpeciesDef } from "../types.ts";
import { dotExit, emptyHazards, guideRoute, horizon, ROUTE, solveRoute } from "./route.ts";
import type { Goal, RouteHazards, RouteResult, RouteWorld } from "./route.ts";

export type ProtoKitId = "fresh" | "adapted" | "evolved";

export interface ProtoKit {
  id: ProtoKitId;
  label: string;
  bite: number;
  capsid: number;
  lungeCharges: number;
  dormancy: boolean;
}

export const FRESH_KIT: ProtoKit = {
  id: "fresh",
  label: "FRESH",
  bite: 0.04,
  capsid: 3,
  lungeCharges: 1,
  dormancy: false,
};

export const EVOLVED_KIT: ProtoKit = {
  id: "evolved",
  label: "EVOLVED",
  bite: 0.09,
  capsid: 5,
  lungeCharges: 2,
  dormancy: true,
};

export const ADAPTED_KIT: ProtoKit = {
  id: "adapted",
  label: "ADAPTED",
  bite: 0.06,
  capsid: 3,
  lungeCharges: 1,
  dormancy: true,
};

export const PROTO_KITS: ReadonlyArray<ProtoKit> = [FRESH_KIT, ADAPTED_KIT, EVOLVED_KIT];

export function protoKit(id: string | null | undefined): ProtoKit {
  return PROTO_KITS.find((k) => k.id === id) ?? FRESH_KIT;
}

export function protoSheetLabel(cfg: Pick<ProtoConfig, "kit" | "capsid">): string {
  const k = protoKit(cfg.kit);
  return cfg.capsid === k.capsid ? k.label : `${k.label} ${cfg.capsid} PIPS`;
}

export type C2IntensityId = "gentle" | "standard" | "harsh";

export type C2LaneSide = "follow" | "alternate" | "reverse";

export interface C2Intensity {
  id: C2IntensityId;
  label: string;
  laneMin: number;
  laneMax: number;
  side: C2LaneSide;
  maxRun: number;
  pairEvery: number;
  bloomSeq: boolean;
}

export const C2_INTENSITIES: ReadonlyArray<C2Intensity> = [
  {
    id: "gentle",
    label: "GENTLE",
    laneMin: 12,
    laneMax: 28,
    side: "follow",
    maxRun: 2,
    pairEvery: 0,
    bloomSeq: true,
  },
  {
    id: "standard",
    label: "STANDARD",
    laneMin: 25,
    laneMax: 40,
    side: "alternate",
    maxRun: 1,
    pairEvery: 0,
    bloomSeq: false,
  },
  {
    id: "harsh",
    label: "HARSH",
    laneMin: 40,
    laneMax: 55,
    side: "reverse",
    maxRun: 1,
    pairEvery: 3,
    bloomSeq: false,
  },
];

export function c2Intensity(id: string | null | undefined): C2Intensity {
  return C2_INTENSITIES.find((i) => i.id === (id ?? "harsh")) ?? C2_INTENSITIES[2];
}

export interface ProtoConfig {
  kit: ProtoKitId;
  capsid: number;
  bite: number;
  phase: number;
  hold: boolean;
  intensity: C2IntensityId;
}

export function protoConfig(
  kit: string | null | undefined,
  bite?: number,
  phase?: number,
  hold?: boolean,
  intensity?: string | null,
  capsid?: number | null,
): ProtoConfig {
  const k = protoKit(kit);
  const pips = k.id === "fresh" && (capsid === 2 || capsid === 3) ? capsid : k.capsid;
  const b = bite !== undefined && Number.isFinite(bite) && bite > 0 ? bite : k.bite;
  const ph = phase !== undefined && Number.isFinite(phase) ? Math.round(phase) : 0;
  return {
    kit: k.id,
    capsid: pips,
    bite: Math.min(0.5, Math.max(0.01, b)),
    phase: clamp(ph, 0, 2),
    hold: hold ?? false,
    intensity: c2Intensity(intensity).id,
  };
}

export const PROTO_BUILD: ReadonlyArray<string> = ["cilia", "metabolism", "chemotaxis"];

export type C2Pattern = "none" | "ring" | "twins" | "pinwheel" | "sweep" | "bloom";

export interface C2PhaseDef {
  name: string;
  until: number;
  arenaR: number;
  drift: number;
  sporeR: number;
  sporeSpeed: number;
  targetR: number;
  twinSpeed: number;
  twinGap: number;
  gateSlots: number;
  tell: number;
  ripe: number;
  deck: ReadonlyArray<C2Pattern>;
  alt: ReadonlyArray<C2Pattern>;
  armCut: number;
  bloomCut: number;
}

export interface C2Def {
  title: string;
  motherR: number;
  twinR: number;
  fitCss: number;
  solveCss: number;
  portraitCss: number;
  refCss: number;
  opener: ReadonlyArray<C2Pattern>;
  phases: ReadonlyArray<C2PhaseDef>;
}

export const COLONY2: C2Def = {
  title: "THE COLONY",
  motherR: 150,
  twinR: 58,
  fitCss: 352,
  solveCss: 337.6,
  portraitCss: 362,
  refCss: 390,
  opener: ["ring", "twins", "ring", "twins"],
  phases: [
    {
      name: "THE COLONY",
      until: 0.66,
      arenaR: 420,
      drift: 12,
      sporeR: 16,
      sporeSpeed: 196,
      targetR: 28,
      twinSpeed: 124,
      twinGap: 266,
      gateSlots: 3,
      tell: 1.1,
      ripe: 1,
      deck: ["ring", "twins"],
      alt: ["pinwheel"],
      armCut: 2,
      bloomCut: 0,
    },
    {
      name: "WEAVE",
      until: 0.33,
      arenaR: 560,
      drift: 30,
      sporeR: 16,
      sporeSpeed: 255,
      targetR: 36,
      twinSpeed: 165,
      twinGap: 310,
      gateSlots: 3,
      tell: 1.1,
      ripe: 2,
      deck: ["pinwheel", "ring", "sweep", "ring"],
      alt: ["sweep", "pinwheel"],
      armCut: 0,
      bloomCut: 0,
    },
    {
      name: "BLOOM",
      until: 0,
      arenaR: 720,
      drift: 30,
      sporeR: 21,
      sporeSpeed: 266,
      targetR: 41,
      twinSpeed: 200,
      twinGap: 300,
      gateSlots: 5,
      tell: 1.1,
      ripe: 2,
      deck: ["bloom", "ring", "bloom", "ring", "pinwheel"],
      alt: ["pinwheel", "bloom"],
      armCut: 0,
      bloomCut: 0,
    },
  ],
};

export function c2Phase(i: number): C2PhaseDef {
  const list = COLONY2.phases;
  return list[Math.max(0, Math.min(list.length - 1, i))];
}

export function pxPerUnit(arenaR: number, solveCss: number = COLONY2.solveCss): number {
  return solveCss / (2 * arenaR);
}

export const C2 = {
  startArena: 990,
  playerStartY: 300,
  arriveTime: 2.6,
  introTime: 1.6,
  burstTime: 0.65,
  settleTime: 0.4,
  recoverTime: 0.45,
  windowTime: 3,
  dangerCap: 3.4,
  dangerMin: 0.45,
  coreFrac: 0.45,
  coreCap: 32,
  sockets: 6,
  castR: 182,
  ringSlots: 18,
  sweepHalf: Math.PI / 8,
  sweepTell: 1.4,
  sweepSnap: 0.25,
  sweepSlam: 0.2,
  armShots: 6,
  armInterval: 0.32,
  armRate: (32 * Math.PI) / 180,
  armTell: 1.2,
  armSpeed: 0.93,
  peelTime: 0.5,
  giftTell: 0.6,
  giftSpeed: 1.25,
  giftHold: 0.6,
  returnTime: 0.9,
  returnSpeed: 420,
  laneGraceCss: 4,
  catchScale: 1.15,
  aimAssist: (18 * Math.PI) / 180,
  ejectCss: 40,
  ejectTime: 0.28,
  biteGuard: 0.12,
  richBites: 3,
  richPods: 3,
  richMass: 40,
  richR: 17,
  scrapReturn: 0.04,
  scrapR: 12,
  preyReturn: 0.12,
  minMass: 625,
  fleeFactor: 0.55,
  tiredFlee: 0.35,
  tireAfter: 1.5,
  tireTime: 1,
  tiredTurn: 0.65,
  reaction: 0.25,
  laneFrac: 0.75,
  releaseDrag: 1,
  maxPlayerR: 1.6,
  sporeLife: 12,
  maxSpores: 90,
  inflateCss: 4,
  delayTime: 0.3,
  maxDelays: 2,
  slamTell: 1.15,
  pairGap: 0.9,
  pairGapMax: 1.8,
  pairGapStep: 0.15,
  passageCss: 60,
  aimOnBearing: (4 * Math.PI) / 180,
  bloomShots: 5,
  bloomSpacing: (13 * Math.PI) / 180,
  bloomLaneCss: 64,
  bloomClear: 0.2,
  bloomLaunchGap: 0.65,
  bloomCross: 0.85,
  bloomSeqGap: 0.3,
  bloomRupture: 1.3,
} as const;

export const C2_FOOD = "c2bud";
export const C2_SPORE = "c2spore";
export const C2_TWIN = "c2daughter";
export const C2_SOCKET = "c2socket";

function protoSpecies(
  def: Omit<SpeciesDef, "hazard" | "aware" | "faces" | "wobble"> & Partial<SpeciesDef>,
): SpeciesDef {
  return { hazard: false, aware: false, faces: false, wobble: 0.04, ...def };
}

export const C2_SPECIES = {
  mother: protoSpecies({
    id: "c2mother",
    name: "The Colony",
    artKey: "boss.colony",
    sizeClass: "Apex",
    bodyDiameter: 240,
    canvas: 256,
    behavior: "projectile",
    params: { speed: 30, accel: 60 },
    aware: true,
    spawnWeight: 0,
    maxAlive: 1,
    colors: [0x9c_cf_3e, 0x5d_8f_2a, 0xe9_f7_74, 0x3b_6b_26],
    wobble: 0.03,
    shrinkResist: 0,
    scripted: true,
  }),
  socket: protoSpecies({
    id: C2_SOCKET,
    name: "Gold Bud",
    artKey: "boss.colony.nodule",
    sizeClass: "Part",
    bodyDiameter: 24,
    canvas: 32,
    behavior: "projectile",
    params: { speed: 0, accel: 0 },
    spawnWeight: 0,
    maxAlive: 6,
    colors: [0xf3_d3_4a, 0xb9_8c_2c, 0xff_f4_b0],
    wobble: 0.04,
    shrinkResist: 0,
    scripted: true,
  }),
  twin: protoSpecies({
    id: C2_TWIN,
    name: "Daughter Cell",
    artKey: "mob.dish.coccus",
    sizeClass: "Part",
    bodyDiameter: 16,
    canvas: 24,
    behavior: "projectile",
    params: { speed: 0, accel: 0 },
    spawnWeight: 0,
    maxAlive: 2,
    colors: [0xc6_e8_5a, 0x86_b8_3a, 0xf0_ff_b0],
    wobble: 0.05,
    scripted: true,
  }),
  spore: protoSpecies({
    id: C2_SPORE,
    name: "Spore",
    artKey: "mob.cortex.spark",
    sizeClass: "Hazard",
    bodyDiameter: 12,
    canvas: 16,
    behavior: "projectile",
    params: { speed: 0, accel: 0 },
    hazard: true,
    spawnWeight: 0,
    maxAlive: 200,
    colors: [0xf5_f0_4a, 0xff_ff_c0, 0xc8_e0_2a],
    wobble: 0.02,
  }),
  food: protoSpecies({
    id: C2_FOOD,
    name: "Colony Bud",
    artKey: "mob.dish.mote",
    sizeClass: "XS",
    bodyDiameter: 10,
    canvas: 16,
    behavior: "inert",
    params: { speed: 14, accel: 14, jitter: 18 },
    spawnWeight: 0,
    maxAlive: 120,
    colors: [0x7d_ff_e0, 0x3d_f5_c8, 0xe0_ff_f6],
    wobble: 0.04,
  }),
};

export type C2State =
  | "arrive"
  | "intro"
  | "telegraph"
  | "cast"
  | "window"
  | "recover"
  | "beat"
  | "finished";

export type C2TwinState = "docked" | "peel" | "flying" | "returning" | "gone";

export interface C2Twin {
  id: number;
  side: number;
  state: C2TwinState;
  t: number;
  fromX: number;
  fromY: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  speed: number;
  gift: boolean;
  pop: number;
  back: number;
}

export interface C2Sector {
  angle: number;
  half: number;
}

export interface C2Arm {
  a0: number;
  dir: number;
  fired: number;
}

export interface C2Polar {
  rho: number;
  theta: number;
}

export interface C2Framing {
  x: number;
  y: number;
  arenaR: number;
}

export type C2Admit = "clear" | "rotated" | "widened" | "omitted" | "fallback";

export interface C2CastLog {
  pattern: C2Pattern;
  phase: number;
  admit: C2Admit;
  delays: number;
  gapCss: number;
  passageCss: number;
  clearCss: number;
  safe: number;
  tried: number;
  still: boolean;
  moveCss: number;
  pair: boolean;
}

export interface C2Stats {
  hitsBy: Map<string, number>;
  castsBy: Map<string, number>;
  casts: Array<C2CastLog>;
  order: Array<C2Pattern>;
  pairs: number;
  opened: number;
  attempted: number;
  landed: number;
  firstBite: number;
  firstFlip: number;
  firstTwinEat: number;
  finishAt: number;
  phaseReached: number;
  strikes: number;
  strikesUsed: number;
  strikesLanded: number;
  openings: Array<C2Opening>;
  twinsEaten: number;
  entryPips: number;
}

export type C2OpeningOutcome = "taken" | "missed" | "empty";

export interface C2Opening {
  t: number;
  outcome: C2OpeningOutcome;
}

export interface Colony2Host extends BossHost {
  player: PlayerState;
  coreR: number;
  biteFrac: number;
  hurt(c: Creature): boolean;
  knock(nx: number, ny: number, dist: number, dur: number): void;
  steer(b: PlayerBody, moveX: number, moveY: number, dt: number): void;
}

export interface C2RingPlan {
  gates: Array<number>;
  blocked: Array<number>;
  gateHalf: number;
}

export interface C2TwinSend {
  id: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  speed: number;
  r: number;
}

export interface C2BloomWave {
  sx: number;
  sy: number;
  side: number;
  angles: Array<number>;
  t: number;
  fired: boolean;
}

export interface C2Bloom {
  ex: number;
  ey: number;
  waves: Array<C2BloomWave>;
}

function nearestAngle(angles: ReadonlyArray<number>, to: number): number {
  let best = angles[0] ?? to;
  for (const a of angles) {
    if (Math.abs(wrapAngle(a - to)) < Math.abs(wrapAngle(best - to))) {
      best = a;
    }
  }
  return best;
}

interface C2Candidate {
  admit: C2Admit;
  move?: number;
  commit(): void;
  hazards(): RouteHazards;
  gap(): number;
  guide?(w: RouteWorld, base: RouteHazards): boolean;
}

export const PATTERN_NAMES: ReadonlyMap<C2Pattern, string> = new Map<C2Pattern, string>([
  ["ring", "SPORE RING"],
  ["twins", "TWINS"],
  ["pinwheel", "PINWHEEL"],
  ["sweep", "ROOT SWEEP"],
  ["bloom", "BLOOM"],
]);

const SOURCE_BY_SLOT: ReadonlyArray<string> = ["spore", "ring", "pinwheel", "bloom"];

export function gateLaneHalf(
  gateHalf: number,
  r: number,
  sporeR: number,
  coreR: number,
  grace: number,
): number {
  return gateHalf - 2 * Math.asin(Math.min(1, (sporeR + coreR + grace) / (2 * Math.max(r, 1))));
}

export function socketAngle(i: number): number {
  return (i / C2.sockets) * TAU + TAU / 12;
}

function angleGap(a: number, b: number): number {
  return Math.abs(wrapAngle(a - b));
}

export class Colony2Boss implements ApexBoss {
  readonly id: number;
  solveCss = COLONY2.solveCss;
  readonly centerX: number;
  readonly centerY: number;
  readonly massStart: number;
  state: C2State = "arrive";
  pattern: C2Pattern = "none";
  phase: number;
  mass = 1;
  stateT = 0;
  stateDur: number = C2.arriveTime;
  memR: number = C2.startArena;
  memT = 1;
  private memFrom: number = C2.startArena;
  private memTo: number = C2.startArena;
  gates: Array<number> = [];
  gateHalf = 0;
  litSlots: Array<number> = [];
  sites: Array<Vec2> = [];
  scars: Array<number> = [];
  blocked: Array<number> = [];
  arm: C2Arm | null = null;
  armDir = 1;
  sectors: Array<C2Sector> = [];
  slamT = -1;
  readonly twins: Array<C2Twin> = [];
  readonly socketIds: Array<number> = [];
  ripeIds: Array<number> = [];
  strikeReady = false;
  defeated = false;
  bites = 0;
  readonly stats: C2Stats = {
    hitsBy: new Map<string, number>(),
    castsBy: new Map<string, number>(),
    casts: [],
    order: [],
    pairs: 0,
    opened: 0,
    attempted: 0,
    landed: 0,
    firstBite: -1,
    firstFlip: -1,
    firstTwinEat: -1,
    finishAt: -1,
    phaseReached: 0,
    strikes: 0,
    strikesUsed: 0,
    strikesLanded: 0,
    openings: [],
    twinsEaten: 0,
    entryPips: -1,
  };
  private openingLive = false;
  private openingTried = false;
  private readonly deckRng: Rng;
  private deck: Array<C2Pattern> = [];
  private readonly opener: Array<C2Pattern>;
  private last: C2Pattern = "none";
  private runCount = 0;
  private ringsCast = 0;
  private ringSide = 0;
  private lastLit = -1;
  private readonly spores: Array<number> = [];
  private castHold = 0;
  private giftPending = false;
  private richLeft: number = C2.richBites;
  private hurtSource = "";
  private dangerT = 0;
  private readonly hold: boolean;
  private time = 0;
  readonly intensity: C2Intensity;
  bloom: C2Bloom | null = null;
  rupture = false;
  waves = 1;
  wavesFired = 0;
  waveGap = 0;
  gates2: Array<number> = [];
  blocked2: Array<number> = [];
  private handoffAt = Number.NEGATIVE_INFINITY;
  paired = false;
  private pairNow = false;
  private castsSincePair = 0;
  private armShots: number = C2.armShots;
  private armInterval: number = C2.armInterval;
  private slamsLeft = 0;
  private slamWait = -1;
  private snapped = false;
  private retry: C2Pattern | null = null;
  private delays = 0;
  private dangerCapNow: number = C2.dangerCap;
  private bloomSide = -1;
  private bloomsCast = 0;
  private giftCast = false;
  private giftShift = 1;
  private strikeLive = false;
  private wakeAngle: number | null = null;
  private readonly startR: number;
  routeEnough: number = ROUTE.enough;

  constructor(
    host: BossHost,
    deckRng: Rng,
    startPhase: number,
    hold: boolean,
    intensity: C2Intensity = c2Intensity("harsh"),
  ) {
    this.centerX = 0;
    this.centerY = 0;
    this.deckRng = deckRng;
    this.hold = hold;
    this.intensity = intensity;
    this.startR = host.playerR;
    this.phase = startPhase;
    this.stats.phaseReached = startPhase;
    this.massStart = COLONY2.motherR * COLONY2.motherR;
    this.mass = startPhase > 0 ? c2Phase(startPhase - 1).until - 0.001 : 1;
    this.opener = startPhase === 0 ? [...COLONY2.opener] : [];
    const r0 = Math.sqrt(this.mass * this.massStart);
    const c = host.spawnCreature(C2_SPECIES.mother, 0, 0, r0, 0);
    c.noCull = true;
    this.id = c.id;
    for (let i = 0; i < C2.sockets; i++) {
      const n = host.spawnCreature(C2_SPECIES.socket, 0, 0, 10, 0);
      n.noCull = true;
      n.parentId = c.id;
      n.slot = i;
      n.mode = 0;
      n.timer2 = 0;
      this.socketIds.push(n.id);
    }
    for (const side of [-1, 1]) {
      const t = host.spawnCreature(C2_SPECIES.twin, side * r0, 0, 8, 0);
      t.noCull = true;
      t.parentId = c.id;
      t.slot = side;
      this.twins.push({
        id: t.id,
        side,
        state: "docked",
        t: 0,
        fromX: 0,
        fromY: 0,
        x0: 0,
        y0: 0,
        dx: 0,
        dy: 1,
        speed: 0,
        gift: false,
        pop: 0,
        back: C2.returnTime,
      });
    }
    if (startPhase > 0) {
      for (let p = 1; p <= startPhase; p++) {
        this.seedSites(c2Phase(p - 1).arenaR, c2Phase(p).arenaR, Math.PI / 2, p);
      }
    }
    this.placeSockets(host, c, 1);
    this.placeTwins(host, c, 1);
    host.emit({ type: "bossSpawn", id: c.id, x: 0, y: 0 });
  }

  private seedSites(oldR: number, newR: number, bearing: number, phase: number): void {
    const rs = (oldR + newR) / 2;
    const a = bearing + Math.PI / 2;
    this.scars.push(oldR);
    if (!c2Phase(phase).deck.includes("bloom")) {
      this.sites = [];
      return;
    }
    this.sites = [-1, 1].map((s) => ({
      x: this.centerX + Math.cos(a) * rs * s,
      y: this.centerY + Math.sin(a) * rs * s,
    }));
  }

  partsLeft(): number {
    return this.defeated ? 0 : 3 - this.phase;
  }

  totalParts(): number {
    return 3;
  }

  update(): void {}

  stateName(): string {
    return this.state;
  }

  def(): C2PhaseDef {
    return c2Phase(this.phase);
  }

  dangerous(): boolean {
    return (
      this.state === "telegraph" ||
      this.state === "cast" ||
      this.state === "window" ||
      this.state === "recover"
    );
  }

  pxPerUnit(): number {
    return pxPerUnit(this.memR, this.solveCss);
  }

  handoffAge(): number {
    return this.time - this.handoffAt;
  }

  beatProgress(): number {
    return this.waveGap > 0 ? clamp01(this.dangerT / this.waveGap) : 1;
  }

  telegraphLeft(): number {
    return this.state === "telegraph" ? Math.max(0, this.stateDur - this.stateT) : 0;
  }

  framing(): C2Framing {
    return { x: this.centerX, y: this.centerY, arenaR: this.memR };
  }

  motherRadius(): number {
    return Math.sqrt(Math.max(0, this.mass) * this.massStart);
  }

  ripeTargets(host: BossHost): Array<Creature> {
    const out: Array<Creature> = [];
    for (const id of this.ripeIds) {
      const n = host.creatureById(id);
      if (n?.alive && n.mode === 1) {
        out.push(n);
      }
    }
    return out;
  }

  twinById(id: number): C2Twin | undefined {
    return this.twins.find((t) => t.id === id);
  }

  onPartEaten(host: BossHost, part: Creature): void {
    const t = this.twinById(part.id);
    if (t && t.state !== "gone") {
      t.state = "gone";
      const m = host.creatureById(this.id);
      if (m) {
        this.wakeAngle = Math.atan2(part.y - m.y, part.x - m.x);
      }
      if (this.stats.firstTwinEat < 0) {
        this.stats.firstTwinEat = this.time;
      }
      this.stats.twinsEaten++;
      host.emit({ type: "protoTwinEaten", x: part.x, y: part.y });
    }
  }

  noteHit(c: Creature | null): void {
    let source = this.hurtSource;
    if (!source) {
      source = c && c.species.id === C2_SPORE ? (SOURCE_BY_SLOT[c.slot] ?? "spore") : "other";
    }
    this.stats.hitsBy.set(source, (this.stats.hitsBy.get(source) ?? 0) + 1);
  }

  noteLunge(free: boolean): void {
    if (this.state === "window") {
      this.stats.attempted++;
      this.openingTried = true;
    }
    if (free) {
      this.stats.strikesUsed++;
      this.strikeLive = true;
    }
  }

  assistAim(
    host: BossHost,
    px: number,
    py: number,
    pr: number,
    ax: number,
    ay: number,
    reach: number,
  ): Vec2 | null {
    if (this.state !== "window") {
      return null;
    }
    let best: Creature | null = null;
    let bestScore = Infinity;
    const aim = Math.atan2(ay, ax);
    for (const n of this.ripeTargets(host)) {
      const dx = n.x - px;
      const dy = n.y - py;
      const d = len(dx, dy);
      if (d > reach + pr + n.r * C2.catchScale) {
        continue;
      }
      const off = angleGap(Math.atan2(dy, dx), aim);
      if (off > C2.aimAssist) {
        continue;
      }
      if (off < bestScore) {
        bestScore = off;
        best = n;
      }
    }
    if (!best) {
      return null;
    }
    const dx = best.x - px;
    const dy = best.y - py;
    const d = len(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  step(h: Colony2Host, dt: number): void {
    const c = h.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.time = h.time;
    if (this.stats.entryPips < 0) {
      this.stats.entryPips = h.player.capsid;
    }
    this.stateT += dt;
    this.castHold = Math.max(0, this.castHold - dt);
    const arriving = this.state === "arrive";
    if (arriving) {
      this.stepArrive(h, c);
    } else if (this.memT < 1) {
      this.memT = Math.min(1, this.memT + dt / C2.burstTime);
      this.memR = lerp(this.memFrom, this.memTo, 1 - Math.pow(1 - this.memT, 3));
    }
    const target = this.motherRadius();
    c.r += (target - c.r) * (1 - Math.exp(-14 * dt));
    this.move(h, c);
    this.placeSockets(h, c, dt);
    this.stepTwins(h, c, dt, arriving);
    this.stepSpores(h);
    if (this.state !== "arrive" && this.state !== "finished" && target < h.edibleR) {
      this.finish(h, c);
    }
    if (h.playerAlive) {
      this.contact(h, c);
    }
    switch (this.state) {
      case "intro":
      case "recover":
      case "beat": {
        if (this.stateT >= this.stateDur) {
          this.nextAttack(h, c);
        }
        break;
      }
      case "telegraph": {
        this.stepTelegraph(h, c);
        break;
      }
      case "cast": {
        this.stepCast(h, c, dt);
        break;
      }
      case "window": {
        this.stepWindow(h);
        break;
      }
      case "finished":
      case "arrive": {
        break;
      }
    }
  }

  private enter(state: C2State, dur: number): void {
    this.state = state;
    this.stateT = 0;
    this.stateDur = dur;
  }

  private dock(c: Creature, side: number, pop = 0): Vec2 {
    return { x: c.x + side * (c.r + COLONY2.twinR * lerp(0.35, 1.1, pop)), y: c.y };
  }

  private stepArrive(h: Colony2Host, c: Creature): void {
    const k = clamp01(this.stateT / C2.arriveTime);
    const sealR = this.def().arenaR;
    this.memR = lerp(C2.startArena, sealR, smoothstep(k));
    const done = this.stateT >= C2.arriveTime;
    const docks = [this.dock(c, -1), this.dock(c, 1)];
    h.forEachCreature((o) => {
      if (o.parentId === this.id || o.id === this.id) {
        return;
      }
      const near =
        len(o.x - docks[0].x, o.y - docks[0].y) < len(o.x - docks[1].x, o.y - docks[1].y);
      const d0 = near ? docks[0] : docks[1];
      const dx = d0.x - o.x;
      const dy = d0.y - o.y;
      const d = len(dx, dy) || 1;
      if (d < 40 || done) {
        h.emit({ type: "protoAbsorb", x: o.x, y: o.y, r: o.r, id: o.id });
        h.despawn(o);
        return;
      }
      const speed = 140 + 900 * k * k;
      const step = Math.min(d, speed / 60);
      o.x += (dx / d) * step;
      o.y += (dy / d) * step;
      o.vx *= 0.85;
      o.vy *= 0.85;
    });
    for (const t of this.twins) {
      const tc = h.creatureById(t.id);
      if (tc) {
        tc.r = lerp(8, COLONY2.twinR, smoothstep(k));
      }
    }
    if (done) {
      const p = h.player;
      p.r = this.startR;
      p.mass = this.startR * this.startR;
      this.memR = sealR;
      this.memFrom = sealR;
      this.memTo = sealR;
      this.enter("intro", C2.introTime);
      h.emit({ type: "protoSeal", x: this.centerX, y: this.centerY, r: sealR });
    }
  }

  private move(h: Colony2Host, c: Creature): void {
    let tvx = 0;
    let tvy = 0;
    let accel = 40;
    if (this.state === "finished") {
      const dx = h.playerX - c.x;
      const dy = h.playerY - c.y;
      const d = len(dx, dy) || 1;
      const tire = smoothstep(clamp01((this.stateT - C2.tireAfter) / C2.tireTime));
      const speed = h.playerTopSpeed * lerp(C2.fleeFactor, C2.tiredFlee, tire);
      const ox = c.x - this.centerX;
      const oy = c.y - this.centerY;
      const od = len(ox, oy) || 1;
      const turn = tire * C2.tiredTurn;
      let ax = (-dx / d) * (1 - turn) + (-ox / od) * turn;
      let ay = (-dy / d) * (1 - turn) + (-oy / od) * turn;
      const room = this.memR - c.r - 90;
      if (od > room) {
        const w = Math.min(1, (od - room) / 90);
        ax = ax * (1 - w) + (-ox / od) * w + (-dy / d) * w * 0.8;
        ay = ay * (1 - w) + (-oy / od) * w + (dx / d) * w * 0.8;
      }
      const a = Math.atan2(ay, ax) + Math.sin(h.time * 2.3) * 0.6;
      tvx = Math.cos(a) * speed;
      tvy = Math.sin(a) * speed;
      accel = 500;
    } else if (this.state !== "arrive" && this.state !== "telegraph" && this.state !== "cast") {
      const drift = this.def().drift;
      const tx = this.centerX + Math.cos(h.time * 0.23) * drift;
      const ty = this.centerY + Math.sin(h.time * 0.31) * drift * 0.8;
      const dx = tx - c.x;
      const dy = ty - c.y;
      const d = len(dx, dy);
      const speed = Math.min(8, d * 0.8);
      if (d > 0.5) {
        tvx = (dx / d) * speed;
        tvy = (dy / d) * speed;
      }
    }
    const ox = c.x - this.centerX;
    const oy = c.y - this.centerY;
    const od = len(ox, oy);
    const lim = this.memR - c.r - 6;
    if (od > lim && od > 0) {
      c.x = this.centerX + (ox / od) * lim;
      c.y = this.centerY + (oy / od) * lim;
      const radial = (tvx * ox + tvy * oy) / od;
      if (radial > 0) {
        tvx -= (ox / od) * radial;
        tvy -= (oy / od) * radial;
      }
    }
    const ddx = tvx - c.vx;
    const ddy = tvy - c.vy;
    const dl = len(ddx, ddy);
    const step = accel / 60;
    if (dl <= step) {
      c.vx = tvx;
      c.vy = tvy;
    } else {
      c.vx += (ddx / dl) * step;
      c.vy += (ddy / dl) * step;
    }
  }

  private placeSockets(host: BossHost, c: Creature, dt: number): void {
    const tr = this.def().targetR;
    for (const id of this.socketIds) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        continue;
      }
      const want = n.mode === 1 ? 1 : 0;
      n.timer2 += (want - n.timer2) * (1 - Math.exp(-12 * dt));
      const k = n.timer2;
      const big = this.rupture && n.mode === 1 ? C2.bloomRupture : 1;
      n.r = lerp(tr * 0.55, tr * big, k);
      const a = socketAngle(n.slot);
      const out = c.r + lerp(-n.r * 0.3, tr, k);
      n.x = c.x + Math.cos(a) * out;
      n.y = c.y + Math.sin(a) * out;
      n.vx = c.vx;
      n.vy = c.vy;
      n.heading = a;
    }
  }

  private placeTwins(host: BossHost, c: Creature, dt: number): void {
    for (const t of this.twins) {
      const tc = host.creatureById(t.id);
      if (!tc || !tc.alive || t.state === "gone") {
        continue;
      }
      t.pop += ((tc.edible ? 1 : 0) - t.pop) * (1 - Math.exp(-6 * dt));
      if (t.state === "docked") {
        const d = this.dock(c, t.side, t.pop);
        tc.x = d.x;
        tc.y = d.y;
      } else if (t.state === "returning") {
        const d = this.dock(c, t.side, t.pop);
        const k = smoothstep(clamp01(t.t / t.back));
        tc.x = lerp(t.fromX, d.x, k);
        tc.y = lerp(t.fromY, d.y, k);
      } else if (t.state === "peel") {
        const k = smoothstep(clamp01(t.t / C2.peelTime));
        tc.x = lerp(t.fromX, t.x0, k);
        tc.y = lerp(t.fromY, t.y0, k);
      } else if (t.state === "flying") {
        tc.x += t.dx * t.speed * dt;
        tc.y += t.dy * t.speed * dt;
      }
      tc.vx = 0;
      tc.vy = 0;
    }
  }

  private stepTwins(h: Colony2Host, c: Creature, dt: number, arriving: boolean): void {
    for (const t of this.twins) {
      const tc = h.creatureById(t.id);
      if (!tc || !tc.alive) {
        if (t.state !== "gone") {
          t.state = "gone";
        }
        continue;
      }
      t.t += dt;
      if (t.state === "flying") {
        const od = len(tc.x - this.centerX, tc.y - this.centerY);
        const home = len(tc.x - c.x, tc.y - c.y) < c.r + tc.r * 0.6;
        const out = (tc.x - c.x) * t.dx + (tc.y - c.y) * t.dy > 0;
        if (od > this.memR - tc.r * 0.8 || (home && !out)) {
          this.sendHome(c, t, tc);
        }
      } else if (t.state === "returning" && t.t >= t.back) {
        t.state = "docked";
        t.t = 0;
      }
      if (arriving) {
        continue;
      }
      const edible = tc.r < h.edibleR;
      if (edible !== tc.edible) {
        tc.edible = edible;
        h.emit({ type: "flip", id: tc.id, edible });
        if (edible) {
          if (this.stats.firstFlip < 0) {
            this.stats.firstFlip = this.time;
          }
          this.castHold = Math.max(this.castHold, C2.giftHold);
          h.emit({ type: "protoTwinFlip", id: tc.id, x: tc.x, y: tc.y });
          if (t.state === "flying") {
            const passed = (tc.x - h.playerX) * t.dx + (tc.y - h.playerY) * t.dy > 0;
            if (passed) {
              t.dx = -t.dx;
              t.dy = -t.dy;
            }
            t.speed = this.def().twinSpeed * C2.giftSpeed;
            t.gift = true;
          } else {
            this.giftPending = true;
          }
        } else if (t.state === "flying" || t.state === "peel") {
          this.sendHome(c, t, tc);
        }
      }
    }
    this.placeTwins(h, c, dt);
  }

  private sendHome(c: Creature, t: C2Twin, tc: Creature): void {
    t.state = "returning";
    t.t = 0;
    t.gift = false;
    t.fromX = tc.x;
    t.fromY = tc.y;
    const d = this.dock(c, t.side, t.pop);
    t.back = Math.max(C2.returnTime, len(d.x - tc.x, d.y - tc.y) / C2.returnSpeed);
  }

  private stepSpores(h: Colony2Host): void {
    for (let i = this.spores.length - 1; i >= 0; i--) {
      const s = h.creatureById(this.spores[i]);
      if (!s || !s.alive) {
        this.spores.splice(i, 1);
        continue;
      }
      if (len(s.x - this.centerX, s.y - this.centerY) > this.memR - s.r * 0.5) {
        h.emit({ type: "shrink", id: s.id, x: s.x, y: s.y, amount: 1, source: "expire" });
        h.despawn(s);
        this.spores.splice(i, 1);
      }
    }
  }

  private playerPolar(h: BossHost, c: Creature): C2Polar {
    const dx = h.playerX - c.x;
    const dy = h.playerY - c.y;
    return { rho: len(dx, dy), theta: Math.atan2(dy, dx) };
  }

  private reachIn(h: Colony2Host, seconds: number): number {
    return Math.max(0, seconds - C2.reaction) * C2.laneFrac * h.playerTopSpeed;
  }

  sporeSpeed(): number {
    return this.def().sporeSpeed;
  }

  armSweep(): number {
    return C2.armRate * this.armInterval * (this.armShots - 1);
  }

  private twinsReady(h: BossHost): boolean {
    return this.twins.some((t) => t.state === "docked" && !this.twinEdible(h, t));
  }

  private drawDeck(): C2Pattern {
    if (this.deck.length === 0) {
      const src = this.def().deck;
      const rings = src.filter((p) => p === "ring").length;
      const lessons = src.filter((p) => p !== "ring");
      for (let i = lessons.length - 1; i > 0; i--) {
        const j = this.deckRng.int(0, i);
        const tmp = lessons[i];
        lessons[i] = lessons[j];
        lessons[j] = tmp;
      }
      const out: Array<C2Pattern> = [];
      let ringFirst = this.last !== "ring";
      let r = rings;
      let l = 0;
      while (r > 0 || l < lessons.length) {
        if ((ringFirst && r > 0) || l >= lessons.length) {
          out.push("ring");
          r--;
        } else {
          out.push(lessons[l]);
          l++;
        }
        ringFirst = !ringFirst;
      }
      this.deck = out;
    }
    return this.deck.shift() ?? "ring";
  }

  private altPattern(h: Colony2Host, avoid: C2Pattern): C2Pattern | null {
    const def = this.def();
    const ok = (p: C2Pattern): boolean =>
      p !== avoid && p !== "none" && (p !== "twins" || this.twinsReady(h));
    const pool = def.deck.filter(ok);
    const list = pool.length > 0 ? pool : def.alt.filter(ok);
    if (list.length === 0) {
      return null;
    }
    return list[this.deckRng.int(0, list.length - 1)];
  }

  private resetCast(): void {
    this.dangerT = 0;
    this.gates = [];
    this.litSlots = [];
    this.blocked = [];
    this.sectors = [];
    this.arm = null;
    this.slamT = -1;
    this.slamWait = -1;
    this.slamsLeft = 0;
    this.snapped = false;
    this.bloom = null;
    this.waves = 1;
    this.wavesFired = 0;
    this.waveGap = 0;
    this.gates2 = [];
    this.blocked2 = [];
    this.handoffAt = Number.NEGATIVE_INFINITY;
    this.paired = false;
    this.giftCast = false;
    this.dangerCapNow = C2.dangerCap;
    this.wakeAngle = null;
  }

  private tellFor(p: C2Pattern): number {
    switch (p) {
      case "pinwheel": {
        return C2.armTell;
      }
      case "sweep": {
        return C2.sweepTell;
      }
      case "ring":
      case "twins":
      case "bloom":
      case "none": {
        return this.def().tell;
      }
    }
  }

  private nextAttack(h: Colony2Host, c: Creature): void {
    if (this.castHold > 0) {
      this.enter("recover", this.castHold);
      return;
    }
    let next: C2Pattern = "ring";
    let gift = false;
    const edibleDocked = this.twins.some((t) => t.state === "docked" && this.twinEdible(h, t));
    const edibleAway = this.twins.some(
      (t) => t.state !== "docked" && t.state !== "gone" && this.twinEdible(h, t),
    );
    if (this.giftPending && edibleAway && !edibleDocked) {
      this.enter("recover", 0.15);
      return;
    }
    if (this.giftPending && edibleDocked) {
      next = "twins";
      gift = true;
    } else if (this.retry) {
      next = this.retry === "twins" && !this.twinsReady(h) ? "ring" : this.retry;
    } else {
      for (let i = 0; i < 8; i++) {
        next = this.opener.shift() ?? this.drawDeck();
        if (next === "twins" && edibleDocked) {
          gift = true;
          break;
        }
        if (next !== "twins" || this.twinsReady(h)) {
          break;
        }
        next = "ring";
      }
      if (next === this.last && this.runCount >= this.intensity.maxRun) {
        next = this.altPattern(h, next) ?? next;
      }
    }
    this.retry = null;
    if (gift) {
      this.giftPending = false;
    }
    this.resetCast();
    this.pattern = next;
    const every = this.intensity.pairEvery;
    this.pairNow =
      !gift &&
      every > 0 &&
      this.ringsCast > 0 &&
      this.castsSincePair >= every - 1 &&
      (next === "ring" || next === "sweep");
    const tell = gift ? C2.giftTell : this.tellFor(next);
    if (gift) {
      this.giftCast = true;
      this.giftShift = this.deckRng.sign();
      this.commitTwins(h, this.planTwins(h, c, 1, true, null), true);
    } else if (next === "sweep") {
      this.slamsLeft = this.pairNow ? 2 : 1;
      this.paired = this.pairNow;
    } else if (!this.choose(h, c, next, tell)) {
      if (this.delays < C2.maxDelays) {
        this.delays++;
        this.retry = next;
        this.pattern = "none";
        this.enter("recover", C2.delayTime);
        return;
      }
      this.fallback(h, c, tell);
    }
    this.runCount = this.pattern === this.last ? this.runCount + 1 : 1;
    this.last = this.pattern;
    this.stats.order.push(this.pattern);
    if (this.paired) {
      this.castsSincePair = 0;
      this.stats.pairs++;
    } else if (!gift) {
      this.castsSincePair++;
    }
    this.enter("telegraph", tell);
    c.telegraphKind = 3;
    h.emit({ type: "protoTelegraph", pattern: this.pattern, x: c.x, y: c.y });
  }

  private routeWorld(h: Colony2Host, c: Creature): RouteWorld {
    const p = h.player;
    return {
      cx: this.centerX,
      cy: this.centerY,
      memR: this.memR,
      mx: c.x,
      my: c.y,
      mr: c.r,
      coreR: h.coreR,
      inflate: C2.inflateCss / this.pxPerUnit(),
      invuln: Math.max(p.invuln, p.lungeInvuln),
      body: { x: p.x, y: p.y, vx: p.vx, vy: p.vy, r: p.r },
      steer: (b, mx, my, dt) => h.steer(b, mx, my, dt),
    };
  }

  private ambient(h: Colony2Host, skipTwins: boolean): RouteHazards {
    const hz = emptyHazards();
    for (const id of this.spores) {
      const s = h.creatureById(id);
      if (!s?.alive) {
        continue;
      }
      const exit = dotExit(this.centerX, this.centerY, this.memR, s.x, s.y, s.vx, s.vy, s.r);
      hz.dots.push({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.r, t0: 0, t1: exit });
    }
    if (!skipTwins) {
      for (const t of this.twins) {
        const tc = h.creatureById(t.id);
        if (tc?.alive && !tc.edible && t.state !== "gone") {
          hz.dots.push({
            x: tc.x,
            y: tc.y,
            vx: 0,
            vy: 0,
            r: tc.r,
            t0: 0,
            t1: Infinity,
            soft: true,
          });
        }
      }
    }
    return hz;
  }

  private choose(h: Colony2Host, c: Creature, pattern: C2Pattern, tell: number): boolean {
    const world = this.routeWorld(h, c);
    const base = this.ambient(h, pattern === "twins");
    const k = this.pxPerUnit();
    const steer =
      (pattern === "ring" && this.ringsCast > 0) || (pattern === "bloom" && this.bloomsCast > 0);
    const refuge = pattern === "bloom" && this.bloomsCast === 0;
    let idle: { cand: C2Candidate; res: RouteResult; own: RouteHazards } | null = null;
    const take = (cand: C2Candidate, res: RouteResult, own: RouteHazards): boolean => {
      cand.commit();
      this.logCast(pattern, cand.admit, cand.gap(), res, cand.move ?? -1);
      this.dangerCapNow = Math.max(C2.dangerCap, horizon(own) - tell + 0.6);
      return true;
    };
    for (const cand of this.candidates(h, c, pattern, tell)) {
      if (cand.guide && !cand.guide(world, base)) {
        continue;
      }
      const own = cand.hazards();
      const res = solveRoute(
        world,
        { dots: [...own.dots, ...base.dots], sectors: [...own.sectors, ...base.sectors] },
        this.routeEnough,
      );
      if (!res.ok || (refuge && !res.still)) {
        continue;
      }
      if (res.passage * k >= C2.passageCss) {
        if (!steer || !res.still) {
          return take(cand, res, own);
        }
        idle ??= { cand, res, own };
      }
    }
    if (idle) {
      return take(idle.cand, idle.res, idle.own);
    }
    return false;
  }

  private logCast(
    pattern: C2Pattern,
    admit: C2Admit,
    gap: number,
    res: RouteResult | null,
    move = -1,
  ): void {
    const k = this.pxPerUnit();
    const scaled = (v: number): number => (v >= ROUTE.far || v < 0 ? -1 : v * k);
    this.stats.casts.push({
      pattern,
      phase: this.phase,
      admit,
      delays: this.delays,
      gapCss: gap >= 0 ? gap * k : -1,
      passageCss: res ? scaled(res.passage) : -1,
      clearCss: res ? scaled(res.clear) : -1,
      safe: res?.safe ?? 0,
      tried: res?.tried ?? 0,
      still: res?.still ?? false,
      moveCss: move,
      pair: this.paired,
    });
    this.delays = 0;
  }

  private fallback(h: Colony2Host, c: Creature, tell: number): void {
    const { rho, theta } = this.playerPolar(h, c);
    const step = this.slotStep();
    this.pattern = "ring";
    this.gates = [wrapAngle(theta)];
    this.litSlots = [this.nearestSocket(theta)];
    this.lastLit = this.litSlots[0];
    this.ringsCast++;
    this.gateHalf = Math.PI / 2;
    this.blocked = [];
    for (let k = -4; k <= 4; k++) {
      this.blocked.push(wrapAngle(theta + Math.PI + k * step));
    }
    this.waves = 1;
    const open = Math.min(Math.PI / 2, Math.PI - 4 * step);
    const own = this.ringHazards(c, this.blocked, tell);
    const amb = this.ambient(h, false);
    const res = solveRoute(
      this.routeWorld(h, c),
      { dots: [...own.dots, ...amb.dots], sectors: [...own.sectors, ...amb.sectors] },
      this.routeEnough,
    );
    if (!res.ok || res.passage * this.pxPerUnit() < C2.passageCss) {
      this.blocked = [];
      const calm = solveRoute(this.routeWorld(h, c), amb, this.routeEnough);
      this.logCast("ring", "fallback", 2 * this.memR, calm.ok ? calm : null);
      return;
    }
    const width = 2 * rho * Math.sin(open) - 2 * this.def().sporeR;
    this.logCast("ring", "fallback", width, res);
  }

  private candidates(
    h: Colony2Host,
    c: Creature,
    pattern: C2Pattern,
    tell: number,
  ): Array<C2Candidate> {
    const { rho, theta } = this.playerPolar(h, c);
    const def = this.def();
    switch (pattern) {
      case "ring": {
        const step = this.slotStep();
        const sock = socketAngle(this.nearestSocket(theta));
        const tail: Array<C2Candidate> = [];
        for (const o of [0, step, -step, 2 * step, -2 * step]) {
          tail.push(this.ringCandidate(h, c, "rotated", theta + o, def.gateSlots, false, tell));
        }
        tail.push(
          this.ringCandidate(h, c, "widened", sock, def.gateSlots + 2, false, tell),
          this.ringCandidate(h, c, "widened", theta, def.gateSlots + 2, false, tell),
          this.ringCandidate(h, c, "omitted", theta, def.gateSlots + 2, true, tell),
        );
        if (this.ringsCast === 0) {
          return [this.ringCandidate(h, c, "clear", sock, def.gateSlots, false, tell), ...tail];
        }
        return [
          ...(this.pairNow ? this.pairRings(h, c, tell) : []),
          ...this.placedRings(h, c, tell),
          this.ringCandidate(h, c, "rotated", sock, def.gateSlots, false, tell),
          ...tail,
        ];
      }
      case "twins": {
        const docked = this.twins.filter((t) => t.state === "docked").map((t) => t.id);
        const out: Array<C2Candidate> = [
          this.twinCandidate(h, c, "clear", 1, null, tell),
          this.twinCandidate(h, c, "widened", 1.25, null, tell),
        ];
        if (docked.length > 1) {
          for (const id of docked) {
            out.push(this.twinCandidate(h, c, "omitted", 1, id, tell));
          }
        }
        return out;
      }
      case "pinwheel": {
        const dir = -this.armDir;
        const travel = Math.max(0, rho - c.r) / (this.sporeSpeed() * C2.armSpeed);
        const reachAng = this.reachIn(h, C2.armTell + travel) / Math.max(rho, 1);
        const margin = (h.coreR + def.sporeR + 8) / Math.max(rho, 1);
        const off = clamp(reachAng - margin, 0.14, 0.52);
        const shots = Math.max(3, C2.armShots - def.armCut);
        return [
          this.armCandidate(c, "clear", theta, dir, off, shots, tell),
          this.armCandidate(c, "rotated", theta, dir, off + 0.2, shots, tell),
          this.armCandidate(c, "rotated", theta, dir, off + 0.4, shots, tell),
          this.armCandidate(c, "rotated", theta, -dir, off, shots, tell),
          this.armCandidate(c, "rotated", theta, -dir, off + 0.3, shots, tell),
          this.armCandidate(c, "omitted", theta, dir, off + 0.2, Math.max(3, shots - 3), tell),
        ];
      }
      case "bloom": {
        const shots = Math.max(3, C2.bloomShots - def.bloomCut);
        const side = this.preferredSide(h, c);
        const offsets: Array<[number, number]> = [
          [0.45, 40],
          [0.7, 0],
          [0.3, 60],
          [0.2, 0],
          [0.3, 0],
          [0.45, 0],
          [0.6, 40],
          [0.2, 40],
        ];
        const moved = [
          ...offsets.map(([da, dr]): [number, number] => [side * da, dr]),
          ...offsets.map(([da, dr]): [number, number] => [-side * da, dr]),
        ];
        const center = (admit: C2Admit): C2Candidate =>
          this.bloomCandidate(h, c, admit, 0, 0, 1, shots, tell);
        const first = this.bloomsCast === 0;
        const out: Array<C2Candidate> = first ? [center("clear")] : [];
        if (!first) {
          for (const [da, dr] of this.bloomOnPlayer(h, c, side)) {
            out.push(this.bloomCandidate(h, c, "clear", da, dr, 1, shots, tell));
          }
        }
        for (const [da, dr] of moved) {
          out.push(this.bloomCandidate(h, c, first ? "rotated" : "clear", da, dr, 1, shots, tell));
        }
        if (!first) {
          out.push(center("rotated"));
        }
        out.push(
          this.bloomCandidate(h, c, "rotated", 0, 60, 1, shots, tell),
          this.bloomCandidate(h, c, "rotated", 0, -60, 1, shots, tell),
          this.bloomCandidate(h, c, "widened", 0, 0, 1.35, shots, tell),
          this.bloomCandidate(h, c, "omitted", 0, 0, 1.35, Math.max(3, shots - 2), tell),
        );
        return out;
      }
      case "sweep":
      case "none": {
        return [];
      }
    }
  }

  private nearestSocket(theta: number): number {
    let best = 0;
    let bestGap = Infinity;
    for (let i = 0; i < C2.sockets; i++) {
      const g = angleGap(socketAngle(i), theta);
      if (g < bestGap) {
        bestGap = g;
        best = i;
      }
    }
    return best;
  }

  private leadPolar(h: Colony2Host, c: Creature): C2Polar {
    const p = h.player;
    const dx = p.x + p.vx * C2.reaction - c.x;
    const dy = p.y + p.vy * C2.reaction - c.y;
    return { rho: Math.max(len(dx, dy), c.r + h.coreR), theta: Math.atan2(dy, dx) };
  }

  private laneMoveCss(
    h: Colony2Host,
    c: Creature,
    gates: ReadonlyArray<number>,
    half: number,
  ): number {
    return this.laneMoveAt(h, this.leadPolar(h, c), gates, half);
  }

  private laneMoveAt(
    h: Colony2Host,
    from: C2Polar,
    gates: ReadonlyArray<number>,
    half: number,
  ): number {
    const def = this.def();
    const k = this.pxPerUnit();
    const { rho, theta } = from;
    const lane = gateLaneHalf(half, rho, def.sporeR, h.coreR, C2.laneGraceCss / k);
    let best = Infinity;
    for (const g of gates) {
      best = Math.min(best, rho * Math.max(0, angleGap(g, theta) - lane) * k);
    }
    return best;
  }

  private preferredSide(h: Colony2Host, c: Creature): number {
    const p = h.player;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const tang = (-dy * p.vx + dx * p.vy) / Math.max(len(dx, dy), 1);
    const moving = Math.abs(tang) > 20;
    const turn = this.ringSide !== 0 ? -this.ringSide : this.deckRng.sign();
    switch (this.intensity.side) {
      case "follow": {
        return moving ? Math.sign(tang) : turn;
      }
      case "alternate": {
        return turn;
      }
      case "reverse": {
        return moving ? -Math.sign(tang) : turn;
      }
    }
  }

  private placedRings(h: Colony2Host, c: Creature, tell: number): Array<C2Candidate> {
    const def = this.def();
    return this.lanePicks(h, this.leadPolar(h, c), this.preferredSide(h, c), this.lastLit)
      .slice(0, 6)
      .map((p) => this.ringCandidate(h, c, "clear", p.g, def.gateSlots, false, tell));
  }

  private pairRings(h: Colony2Host, c: Creature, tell: number): Array<C2Candidate> {
    const def = this.def();
    const from = this.leadPolar(h, c);
    const out: Array<C2Candidate> = [];
    for (const a of this.lanePicks(h, from, this.preferredSide(h, c), this.lastLit).slice(0, 3)) {
      const back = -Math.sign(wrapAngle(a.g - from.theta)) || 1;
      const at = { rho: from.rho, theta: a.g };
      const slotA = this.nearestSocket(a.g);
      const half = ((def.gateSlots + 1) / 2) * this.slotStep();
      const away = this.lanePicks(h, at, back, slotA).filter(
        (b) => this.laneMoveAt(h, from, [b.g, b.g + Math.PI], half) >= this.intensity.laneMin / 2,
      );
      for (const b of away.slice(0, 2)) {
        out.push(this.ringPairCandidate(h, c, a.g, b.g, def.gateSlots, tell));
      }
    }
    return out;
  }

  private lanePicks(
    h: Colony2Host,
    from: C2Polar,
    want: number,
    skip: number,
  ): Array<{ g: number; rank: number; rot: number; move: number }> {
    const def = this.def();
    const { theta } = from;
    const half = ((def.gateSlots + 1) / 2) * this.slotStep();
    const lo = this.intensity.laneMin;
    const hi = this.intensity.laneMax;
    const mid = (lo + hi) / 2;
    const picks: Array<{ g: number; rank: number; rot: number; move: number }> = [];
    for (let s = 0; s < C2.sockets; s++) {
      if (s === skip) {
        continue;
      }
      for (let deg = -25; deg <= 25; deg += 5) {
        const g = wrapAngle(socketAngle(s) + (deg * Math.PI) / 180);
        const off = wrapAngle(g - theta);
        if (Math.abs(off) > Math.PI / 2) {
          continue;
        }
        const move = this.laneMoveAt(h, from, [g, g + Math.PI], half);
        if (move < lo / 2 || move > hi + 12) {
          continue;
        }
        let aim = Math.PI;
        for (const a of this.ringPlan(g, def.gateSlots, null).blocked) {
          aim = Math.min(aim, angleGap(a, theta));
        }
        const rank =
          (move >= lo && move <= hi ? 0 : 8) +
          (Math.sign(off) === want ? 0 : 4) +
          (aim < C2.aimOnBearing ? 0 : 2) +
          (Math.abs(deg) > 15 ? 1 : 0);
        picks.push({ g, rank, rot: Math.abs(deg), move });
      }
    }
    picks.sort(
      (a, b) => a.rank - b.rank || a.rot - b.rot || Math.abs(a.move - mid) - Math.abs(b.move - mid),
    );
    return picks;
  }

  private twinEdible(h: BossHost, t: C2Twin): boolean {
    const tc = h.creatureById(t.id);
    return tc !== undefined && tc.alive && tc.r < h.edibleR;
  }

  private slotStep(): number {
    return TAU / C2.ringSlots;
  }

  ringPlan(g1: number, slots: number, omitNear: number | null): C2RingPlan {
    const step = this.slotStep();
    const half = (slots - 1) / 2;
    const n = C2.ringSlots;
    let blocked: Array<number> = [];
    for (let k = 0; k < n; k++) {
      const off = k <= n / 2 ? k : k - n;
      const fromGate2 = Math.min(Math.abs(off - n / 2), Math.abs(off + n / 2));
      if (Math.abs(off) <= half || fromGate2 <= half) {
        continue;
      }
      blocked.push(wrapAngle(g1 + k * step));
    }
    if (omitNear !== null) {
      const near = [...blocked].sort((a, b) => angleGap(a, omitNear) - angleGap(b, omitNear));
      const drop = new Set(near.slice(0, 2));
      blocked = blocked.filter((a) => !drop.has(a));
    }
    return {
      gates: [wrapAngle(g1), wrapAngle(g1 + Math.PI)],
      blocked,
      gateHalf: ((slots + 1) / 2) * step,
    };
  }

  private ringGap(plan: C2RingPlan): number {
    let worst = Infinity;
    for (const g of plan.gates) {
      let pos = Math.PI;
      let neg = Math.PI;
      for (const a of plan.blocked) {
        const off = wrapAngle(a - g);
        if (off >= 0) {
          pos = Math.min(pos, off);
        } else {
          neg = Math.min(neg, -off);
        }
      }
      const span = Math.min(Math.PI, pos + neg);
      worst = Math.min(worst, 2 * C2.castR * Math.sin(span / 2) - 2 * this.def().sporeR);
    }
    return worst;
  }

  private ringCandidate(
    h: Colony2Host,
    c: Creature,
    admit: C2Admit,
    g1: number,
    slots: number,
    omit: boolean,
    tell: number,
  ): C2Candidate {
    const plan = this.ringPlan(g1, slots, omit ? g1 : null);
    const def = this.def();
    const { theta } = this.playerPolar(h, c);
    return {
      admit,
      move: this.laneMoveCss(h, c, plan.gates, plan.gateHalf),
      commit: () => {
        this.gates = plan.gates;
        this.blocked = plan.blocked;
        this.gateHalf = plan.gateHalf;
        this.waves = 1;
        const lit = def.ripe > 1 ? plan.gates : [plan.gates[0]];
        this.litSlots = lit.map((g) => this.nearestSocket(g));
        this.lastLit = this.litSlots[0];
        this.ringSide = Math.sign(wrapAngle(plan.gates[0] - theta)) || this.ringSide;
        this.ringsCast++;
      },
      hazards: () => this.ringHazards(c, plan.blocked, tell),
      gap: () => this.ringGap(plan),
    };
  }

  private ringHazards(c: Creature, blocked: ReadonlyArray<number>, t0: number): RouteHazards {
    const hz = emptyHazards();
    const speed = this.sporeSpeed();
    const r = this.def().sporeR;
    for (const a of blocked) {
      const x = c.x + Math.cos(a) * C2.castR;
      const y = c.y + Math.sin(a) * C2.castR;
      const vx = Math.cos(a) * speed;
      const vy = Math.sin(a) * speed;
      const t1 = t0 + dotExit(this.centerX, this.centerY, this.memR, x, y, vx, vy, r);
      hz.dots.push({ x, y, vx, vy, r, t0, t1 });
    }
    return hz;
  }

  private ringPairCandidate(
    h: Colony2Host,
    c: Creature,
    gA: number,
    gB: number,
    slots: number,
    tell: number,
  ): C2Candidate {
    const a = this.ringPlan(gA, slots, null);
    const b = this.ringPlan(gB, slots, null);
    const def = this.def();
    let gap = C2.pairGap;
    const waves = (wait: number): RouteHazards => {
      const one = this.ringHazards(c, a.blocked, tell);
      const two = this.ringHazards(c, b.blocked, tell + wait);
      return { dots: [...one.dots, ...two.dots], sectors: [] };
    };
    return {
      admit: "clear",
      move: this.laneMoveCss(h, c, a.gates, a.gateHalf),
      commit: () => {
        this.gates = a.gates;
        this.blocked = a.blocked;
        this.gateHalf = a.gateHalf;
        this.gates2 = b.gates;
        this.blocked2 = b.blocked;
        this.waves = 2;
        this.waveGap = gap;
        this.paired = true;
        const lit = def.ripe > 1 ? b.gates : [b.gates[0]];
        this.litSlots = lit.map((g) => this.nearestSocket(g));
        this.lastLit = this.litSlots[0];
        this.ringSide = Math.sign(wrapAngle(b.gates[0] - a.gates[0])) || this.ringSide;
        this.ringsCast++;
      },
      hazards: () => waves(gap),
      gap: () => Math.min(this.ringGap(a), this.ringGap(b)),
      guide: (w, base) => {
        const { rho, theta } = this.playerPolar(h, c);
        const lo = c.r + h.coreR + 10;
        const hi = this.memR - h.player.r - 2 - len(c.x - this.centerX, c.y - this.centerY);
        const r = clamp(rho, lo, Math.max(lo, hi));
        const ga = nearestAngle(a.gates, theta);
        const gb = nearestAngle(b.gates, ga);
        const at = (g: number): Goal => ({ x: c.x + Math.cos(g) * r, y: c.y + Math.sin(g) * r });
        for (let wait = C2.pairGap; wait <= C2.pairGapMax + 1e-6; wait += C2.pairGapStep) {
          const own = waves(wait);
          const hz = { dots: [...own.dots, ...base.dots], sectors: base.sectors };
          if (guideRoute(w, hz, at(ga), { goal: at(gb), split: a.blocked.length })) {
            gap = wait;
            return true;
          }
        }
        return false;
      },
    };
  }

  private planTwins(
    h: Colony2Host,
    c: Creature,
    gapScale: number,
    gift: boolean,
    only: number | null,
  ): Array<C2TwinSend> {
    const def = this.def();
    let ux = h.playerX - c.x;
    let uy = h.playerY - c.y;
    const ul = len(ux, uy);
    if (ul < 1) {
      ux = 0;
      uy = 1;
    } else {
      ux /= ul;
      uy /= ul;
    }
    const vx = -uy;
    const vy = ux;
    const half = (def.twinGap * gapScale) / 2;
    const along = Math.sqrt(Math.max(0, (c.r + COLONY2.twinR * 0.6) ** 2 - half * half));
    const out: Array<C2TwinSend> = [];
    for (const t of this.twins) {
      if (t.state !== "docked" || (only !== null && t.id !== only)) {
        continue;
      }
      const tc = h.creatureById(t.id);
      if (!tc || (!gift && this.twinEdible(h, t))) {
        continue;
      }
      const s = (tc.x - c.x) * vx + (tc.y - c.y) * vy >= 0 ? 1 : -1;
      if (gift) {
        if (!this.twinEdible(h, t)) {
          continue;
        }
        const shift = this.giftShift * 2 * h.playerR;
        out.push({
          id: t.id,
          x0: c.x + vx * (s * half + shift) + ux * along,
          y0: c.y + vy * (s * half + shift) + uy * along,
          dx: ux,
          dy: uy,
          speed: def.twinSpeed * C2.giftSpeed,
          r: tc.r,
        });
        continue;
      }
      out.push({
        id: t.id,
        x0: c.x + vx * s * half + ux * along,
        y0: c.y + vy * s * half + uy * along,
        dx: ux,
        dy: uy,
        speed: def.twinSpeed,
        r: tc.r,
      });
    }
    return out;
  }

  private commitTwins(h: BossHost, sends: ReadonlyArray<C2TwinSend>, gift: boolean): void {
    for (const send of sends) {
      const t = this.twinById(send.id);
      const tc = h.creatureById(send.id);
      if (!t || !tc) {
        continue;
      }
      t.fromX = tc.x;
      t.fromY = tc.y;
      t.gift = gift;
      t.x0 = send.x0;
      t.y0 = send.y0;
      t.dx = send.dx;
      t.dy = send.dy;
      t.speed = send.speed;
      t.state = "peel";
      t.t = 0;
    }
  }

  private twinCandidate(
    h: Colony2Host,
    c: Creature,
    admit: C2Admit,
    gapScale: number,
    only: number | null,
    tell: number,
  ): C2Candidate {
    const sends = this.planTwins(h, c, gapScale, false, only);
    return {
      admit,
      commit: () => this.commitTwins(h, sends, false),
      hazards: () => {
        const hz = emptyHazards();
        for (const s of sends) {
          const vx = s.dx * s.speed;
          const vy = s.dy * s.speed;
          const exit = dotExit(
            this.centerX,
            this.centerY,
            this.memR,
            s.x0,
            s.y0,
            vx,
            vy,
            s.r * 1.6,
          );
          hz.dots.push({ x: s.x0, y: s.y0, vx, vy, r: s.r, t0: tell, t1: tell + exit });
        }
        for (const t of this.twins) {
          const tc = h.creatureById(t.id);
          if (tc?.alive && !tc.edible && t.state !== "gone" && !sends.some((s) => s.id === t.id)) {
            hz.dots.push({
              x: tc.x,
              y: tc.y,
              vx: 0,
              vy: 0,
              r: tc.r,
              t0: 0,
              t1: Infinity,
              soft: true,
            });
          }
        }
        return hz;
      },
      gap: () =>
        sends.length === 2
          ? len(sends[0].x0 - sends[1].x0, sends[0].y0 - sends[1].y0) - sends[0].r - sends[1].r
          : -1,
    };
  }

  private armCandidate(
    c: Creature,
    admit: C2Admit,
    theta: number,
    dir: number,
    off: number,
    shots: number,
    tell: number,
  ): C2Candidate {
    const a0 = theta - dir * off;
    const interval = C2.armInterval;
    const speed = this.sporeSpeed() * C2.armSpeed;
    const r = this.def().sporeR;
    return {
      admit,
      commit: () => {
        this.armDir = dir;
        this.arm = { a0, dir, fired: 0 };
        this.armShots = shots;
        this.armInterval = interval;
      },
      hazards: () => {
        const hz = emptyHazards();
        const from = c.r + r + 6;
        for (let i = 0; i < shots; i++) {
          const a = a0 + dir * C2.armRate * i * interval;
          const x = c.x + Math.cos(a) * from;
          const y = c.y + Math.sin(a) * from;
          const vx = Math.cos(a) * speed;
          const vy = Math.sin(a) * speed;
          const t0 = tell + i * interval;
          const t1 = t0 + dotExit(this.centerX, this.centerY, this.memR, x, y, vx, vy, r);
          hz.dots.push({ x, y, vx, vy, r, t0, t1 });
        }
        return hz;
      },
      gap: () => -1,
    };
  }

  private bloomOnPlayer(h: Colony2Host, c: Creature, side: number): Array<[number, number]> {
    const { rho, theta } = this.playerPolar(h, c);
    const p = h.player;
    const lane = C2.bloomLaneCss / this.pxPerUnit();
    const out: Array<[number, number]> = [];
    const sac = this.sacPoint(c, this.bloomSide);
    const d = Math.max(1, len(p.x - sac.x, p.y - sac.y));
    const gh = Math.asin(Math.min(0.95, (lane / 2 + this.def().sporeR) / d));
    const phi = Math.atan2(p.y - sac.y, p.x - sac.x);
    for (const sg of [side, -side]) {
      for (const k of [0, 1]) {
        const aim = phi - sg * (gh + k * C2.bloomSpacing);
        const ex = sac.x + Math.cos(aim) * d;
        const ey = sac.y + Math.sin(aim) * d;
        out.push([
          wrapAngle(Math.atan2(ey - c.y, ex - c.x) - theta),
          len(ex - c.x, ey - c.y) - rho,
        ]);
      }
    }
    return out;
  }

  sacPoint(c: Creature, side: number): Vec2 {
    if (this.sites.length === 2) {
      return this.sites[side < 0 ? 0 : 1];
    }
    return { x: c.x + side * (c.r + COLONY2.twinR * 0.35), y: c.y };
  }

  private bloomCandidate(
    h: Colony2Host,
    c: Creature,
    admit: C2Admit,
    dAngle: number,
    dRad: number,
    laneScale: number,
    shots: number,
    tell: number,
  ): C2Candidate {
    const def = this.def();
    const { rho, theta } = this.playerPolar(h, c);
    const lo = c.r + h.coreR + 70;
    const hi = Math.max(lo, this.memR - h.playerR - 40);
    const r = def.sporeR;
    const speed = this.sporeSpeed();
    const lane = (C2.bloomLaneCss / this.pxPerUnit()) * laneScale;
    const minD = Math.max((lane / 2 + r) / 0.9 + 10, COLONY2.twinR * 0.6 + r + h.coreR + 40);
    const ea = theta + dAngle;
    const er0 = clamp(rho + dRad, lo, hi);
    let er = er0;
    for (let i = 0; i < 49; i++) {
      const step = Math.ceil(i / 2) * 15 * (i % 2 === 0 ? -1 : 1);
      const tr = er0 + step;
      if (tr < lo || tr > hi) {
        continue;
      }
      const ex0 = c.x + Math.cos(ea) * tr;
      const ey0 = c.y + Math.sin(ea) * tr;
      const near = Math.min(
        ...[-1, 1].map((sd) => {
          const sp = this.sacPoint(c, sd);
          return len(ex0 - sp.x, ey0 - sp.y);
        }),
      );
      er = tr;
      if (near >= minD) {
        break;
      }
    }
    const ex = c.x + Math.cos(ea) * er;
    const ey = c.y + Math.sin(ea) * er;
    const spawn = COLONY2.twinR * 0.6;
    const first = this.bloomSide;
    const sides: Array<number> = [];
    sides.push(first, -first);
    const waves: Array<C2BloomWave> = [];
    let gapWorst = Infinity;
    let launch = 0;
    let past = -Infinity;
    for (const side of sides) {
      const sac = this.sacPoint(c, side);
      const dx = ex - sac.x;
      const dy = ey - sac.y;
      const d = Math.max(1, len(dx, dy));
      const aim = Math.atan2(dy, dx);
      const gh = Math.asin(Math.min(0.95, (lane / 2 + r) / d));
      gapWorst = Math.min(gapWorst, 2 * d * Math.sin(gh) - 2 * r);
      const angles: Array<number> = [];
      for (let i = 0; i < shots; i++) {
        const k = Math.floor(i / 2);
        const sign = i % 2 === 0 ? 1 : -1;
        angles.push(aim + sign * (gh + k * C2.bloomSpacing));
      }
      const reach = (d - spawn + r + h.coreR + 20) / speed;
      let t = 0;
      if (waves.length > 0) {
        t = this.intensity.bloomSeq
          ? past + C2.bloomSeqGap
          : Math.max(launch + C2.bloomLaunchGap, past + C2.bloomCross - reach);
      }
      waves.push({ sx: sac.x, sy: sac.y, side, angles, t, fired: false });
      launch = t;
      past = t + reach;
    }
    const lead = this.leadPolar(h, c);
    const lx = c.x + Math.cos(lead.theta) * lead.rho;
    const ly = c.y + Math.sin(lead.theta) * lead.rho;
    const k = this.pxPerUnit();
    return {
      admit,
      move: Math.max(0, (len(ex - lx, ey - ly) - lane / 2 + h.coreR) * k),
      commit: () => {
        this.bloom = { ex, ey, waves };
        this.bloomSide = -first;
        this.bloomsCast++;
      },
      hazards: () => {
        const hz = emptyHazards();
        for (const w of waves) {
          for (const a of w.angles) {
            const x = w.sx + Math.cos(a) * spawn;
            const y = w.sy + Math.sin(a) * spawn;
            const vx = Math.cos(a) * speed;
            const vy = Math.sin(a) * speed;
            const t0 = tell + w.t;
            const t1 = t0 + dotExit(this.centerX, this.centerY, this.memR, x, y, vx, vy, r);
            hz.dots.push({ x, y, vx, vy, r, t0, t1 });
          }
        }
        return hz;
      },
      gap: () => gapWorst,
    };
  }

  private snapSweep(h: Colony2Host, c: Creature, remain: number): void {
    const { rho, theta } = this.playerPolar(h, c);
    const margin = Math.asin(Math.min(1, h.coreR / Math.max(rho, h.coreR))) + 0.05;
    const reach = this.reachIn(h, remain) / Math.max(rho, 1);
    const need = C2.sweepHalf + margin;
    const p = h.player;
    const tang = (-(p.y - c.y) * p.vx + (p.x - c.x) * p.vy) / Math.max(rho, 1);
    const sign = Math.abs(tang) > 20 ? -Math.sign(tang) : this.deckRng.sign();
    const base = need > reach ? theta + sign * (need - reach) : theta;
    const tries: Array<[C2Admit, Array<number>]> = [
      ["clear", [base, base + Math.PI]],
      ["rotated", [theta + sign * (need + 0.15), theta + sign * (need + 0.15) + Math.PI]],
      ["rotated", [theta - sign * (need + 0.15), theta - sign * (need + 0.15) + Math.PI]],
      ["rotated", [theta + sign * (need + 0.45), theta + sign * (need + 0.45) + Math.PI]],
      ["omitted", [theta + Math.PI]],
    ];
    const world = this.routeWorld(h, c);
    const amb = this.ambient(h, false);
    const k = this.pxPerUnit();
    let narrow: { admit: C2Admit; angles: Array<number>; res: RouteResult } | null = null;
    const take = (admit: C2Admit, angles: Array<number>, res: RouteResult): void => {
      this.sectors = angles.map((a) => ({ angle: wrapAngle(a), half: C2.sweepHalf }));
      const open = angles.length > 1 ? Math.PI - 2 * C2.sweepHalf : TAU - 2 * C2.sweepHalf;
      this.logCast("sweep", admit, 2 * c.r * Math.sin(Math.min(Math.PI, open) / 2), res);
    };
    for (const [admit, angles] of tries) {
      const sectors = angles.map((a) => ({
        cx: c.x,
        cy: c.y,
        angle: wrapAngle(a),
        half: C2.sweepHalf,
        rIn: c.r,
        rOut: this.memR,
        t0: remain,
        t1: remain + C2.sweepSlam,
      }));
      const res = solveRoute(world, { dots: amb.dots, sectors }, this.routeEnough);
      if (!res.ok) {
        continue;
      }
      if (res.passage * k >= C2.passageCss) {
        take(admit, angles, res);
        return;
      }
      if (!narrow || res.passage > narrow.res.passage) {
        narrow = { admit, angles, res };
      }
    }
    this.sectors = [];
    const calm = solveRoute(world, amb, this.routeEnough);
    this.logCast("sweep", "fallback", 2 * this.memR, narrow?.res ?? (calm.ok ? calm : null));
  }

  private stepTelegraph(h: Colony2Host, c: Creature): void {
    c.telegraph = Math.max(0, this.stateDur - this.stateT);
    if (this.pattern === "sweep" && !this.snapped && this.stateT >= C2.sweepSnap) {
      this.snapped = true;
      this.snapSweep(h, c, C2.sweepTell - C2.sweepSnap);
    }
    if (this.stateT >= this.stateDur) {
      c.telegraph = 0;
      this.cast(h, c);
    }
  }

  private slam(h: Colony2Host, c: Creature): void {
    this.slamT = 0;
    h.emit({
      type: "protoSlam",
      x: c.x,
      y: c.y,
      angle: this.sectors[0]?.angle ?? 0,
      half: C2.sweepHalf,
      from: c.r,
      reach: this.memR,
    });
  }

  private cast(h: Colony2Host, c: Creature): void {
    h.emit({ type: "protoCast", pattern: this.pattern, x: c.x, y: c.y });
    this.enter("cast", 0);
    if (!this.giftCast) {
      this.stats.castsBy.set(this.pattern, (this.stats.castsBy.get(this.pattern) ?? 0) + 1);
    }
    switch (this.pattern) {
      case "ring": {
        this.castRing(h, c);
        break;
      }
      case "twins": {
        for (const t of this.twins) {
          if (t.state === "peel") {
            t.state = "flying";
            t.t = 0;
            const tc = h.creatureById(t.id);
            if (tc) {
              tc.x = t.x0;
              tc.y = t.y0;
            }
          }
        }
        break;
      }
      case "sweep": {
        this.slam(h, c);
        break;
      }
      case "pinwheel":
      case "bloom":
      case "none": {
        break;
      }
    }
  }

  private castRing(h: Colony2Host, c: Creature): void {
    const def = this.def();
    const pad = h.coreR + def.sporeR + 8;
    const speed = this.sporeSpeed();
    this.wavesFired++;
    for (const a of this.blocked) {
      const x = c.x + Math.cos(a) * C2.castR;
      const y = c.y + Math.sin(a) * C2.castR;
      if (len(x - h.playerX, y - h.playerY) < pad) {
        continue;
      }
      this.spawnSpore(h, x, y, Math.cos(a) * speed, Math.sin(a) * speed, 1);
    }
    if (this.blocked2.length > 0) {
      this.blocked = this.blocked2;
      this.blocked2 = [];
    }
  }

  private spawnSpore(
    h: Colony2Host,
    x: number,
    y: number,
    vx: number,
    vy: number,
    slot: number,
  ): void {
    if (this.spores.length >= C2.maxSpores) {
      return;
    }
    const s = h.spawnCreature(C2_SPECIES.spore, x, y, this.def().sporeR, 0);
    s.noCull = true;
    s.vx = vx;
    s.vy = vy;
    s.heading = Math.atan2(vy, vx);
    s.lifetime = C2.sporeLife;
    s.slot = slot;
    this.spores.push(s.id);
  }

  private stepBloom(h: Colony2Host): boolean {
    const b = this.bloom;
    if (!b) {
      return true;
    }
    const r = this.def().sporeR;
    const speed = this.sporeSpeed();
    const spawn = COLONY2.twinR * 0.6;
    for (const w of b.waves) {
      if (w.fired || this.dangerT < w.t) {
        continue;
      }
      w.fired = true;
      for (const a of w.angles) {
        const x = w.sx + Math.cos(a) * spawn;
        const y = w.sy + Math.sin(a) * spawn;
        if (len(x - h.playerX, y - h.playerY) < h.coreR + r + 8) {
          continue;
        }
        this.spawnSpore(h, x, y, Math.cos(a) * speed, Math.sin(a) * speed, 3);
      }
      h.emit({ type: "protoCast", pattern: "bloom", x: w.sx, y: w.sy });
    }
    const last = b.waves.at(-1);
    if (!last?.fired) {
      return false;
    }
    const front = spawn + speed * (this.dangerT - last.t) - r;
    return front > len(h.playerX - last.sx, h.playerY - last.sy) + h.coreR + 4;
  }

  private stepCast(h: Colony2Host, c: Creature, dt: number): void {
    this.dangerT += dt;
    const def = this.def();
    let passed = false;
    switch (this.pattern) {
      case "ring": {
        while (this.wavesFired < this.waves && this.dangerT >= this.wavesFired * this.waveGap) {
          this.castRing(h, c);
        }
        const { rho } = this.playerPolar(h, c);
        const front1 = C2.castR + this.sporeSpeed() * this.dangerT - def.sporeR;
        if (this.gates2.length > 0 && this.wavesFired > 0 && front1 > rho + h.coreR + 4) {
          this.gates = this.gates2;
          this.gates2 = [];
          this.handoffAt = this.time;
          h.emit({ type: "protoTelegraph", pattern: "ring2", x: c.x, y: c.y });
        }
        const lastT = (this.waves - 1) * this.waveGap;
        const front = C2.castR + this.sporeSpeed() * (this.dangerT - lastT);
        passed =
          this.wavesFired >= this.waves &&
          (front - def.sporeR > rho + h.coreR + 4 || this.spores.length === 0);
        break;
      }
      case "twins": {
        passed = this.twins.every((t) => {
          if (t.state === "peel") {
            return false;
          }
          if (t.state !== "flying") {
            return true;
          }
          if (t.gift) {
            return false;
          }
          const tc = h.creatureById(t.id);
          if (!tc) {
            return true;
          }
          const ahead = (tc.x - h.playerX) * t.dx + (tc.y - h.playerY) * t.dy;
          return ahead > tc.r + h.coreR + 4;
        });
        break;
      }
      case "pinwheel": {
        const arm = this.arm;
        if (arm) {
          const due = Math.min(this.armShots, Math.floor(this.dangerT / this.armInterval) + 1);
          while (arm.fired < due) {
            const a = arm.a0 + arm.dir * C2.armRate * arm.fired * this.armInterval;
            const sp = this.sporeSpeed() * C2.armSpeed;
            const from = c.r + def.sporeR + 6;
            const x = c.x + Math.cos(a) * from;
            const y = c.y + Math.sin(a) * from;
            if (len(x - h.playerX, y - h.playerY) >= h.coreR + def.sporeR + 8) {
              this.spawnSpore(h, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 2);
            }
            arm.fired++;
          }
          if (arm.fired >= this.armShots) {
            const { rho } = this.playerPolar(h, c);
            const lastT = (this.armShots - 1) * this.armInterval;
            const front =
              c.r + def.sporeR + this.sporeSpeed() * C2.armSpeed * (this.dangerT - lastT);
            passed = front - def.sporeR > rho + h.coreR + 4 || this.spores.length === 0;
          }
        }
        break;
      }
      case "sweep": {
        if (this.slamT >= 0) {
          this.slamT += dt;
          if (this.slamT <= C2.sweepSlam && h.playerAlive) {
            for (const s of this.sectors) {
              if (this.inSector(h, c, s, h.coreR)) {
                this.hurt(h, c, "sweep");
                break;
              }
            }
          }
          if (this.slamT > C2.sweepSlam) {
            this.slamT = -1;
            this.sectors = [];
            this.slamsLeft--;
            if (this.slamsLeft > 0) {
              this.slamWait = 0;
              this.snapped = false;
            }
          }
        } else if (this.slamWait >= 0) {
          this.slamWait += dt;
          if (!this.snapped && this.slamWait >= C2.sweepSnap) {
            this.snapped = true;
            this.snapSweep(h, c, C2.slamTell - C2.sweepSnap);
            h.emit({ type: "protoTelegraph", pattern: "sweep", x: c.x, y: c.y });
          }
          if (this.slamWait >= C2.slamTell) {
            this.slamWait = -1;
            this.slam(h, c);
          }
        }
        passed = this.slamT < 0 && this.slamWait < 0 && this.slamsLeft <= 0;
        break;
      }
      case "bloom": {
        passed = this.stepBloom(h);
        break;
      }
      case "none": {
        passed = true;
        break;
      }
    }
    if ((passed && this.dangerT >= C2.dangerMin) || this.dangerT >= this.dangerCapNow) {
      if (this.pattern === "sweep") {
        this.sectors = [];
      }
      this.openWindow(h, c);
    }
  }

  inSector(h: BossHost, c: Creature, s: C2Sector, coreR = 0): boolean {
    const dx = h.playerX - c.x;
    const dy = h.playerY - c.y;
    const d = len(dx, dy);
    if (d + coreR < c.r || d - coreR > this.memR) {
      return false;
    }
    const spread = s.half + Math.asin(Math.min(1, coreR / Math.max(d, coreR, 1)));
    return angleGap(Math.atan2(dy, dx), s.angle) < spread;
  }

  private openWindow(h: Colony2Host, c: Creature): void {
    const def = this.def();
    if (this.gates2.length > 0) {
      this.gates = this.gates2;
      this.gates2 = [];
    }
    const { theta } = this.playerPolar(h, c);
    const prefer: Array<number> = [];
    if (this.giftCast && this.wakeAngle !== null) {
      prefer.push(this.wakeAngle);
    } else if (this.pattern === "ring" && this.gates.length > 0) {
      prefer.push(...(def.ripe > 1 ? this.gates : [this.gates[0]]));
    } else {
      prefer.push(theta);
    }
    const taken = new Set<number>();
    const picks: Array<number> = [];
    const bloom = this.pattern === "bloom";
    this.rupture = bloom;
    const want = bloom ? 1 : def.ripe;
    for (let i = 0; picks.length < want && i < want + 1; i++) {
      const aim = prefer[i] ?? prefer[0];
      let best = -1;
      let bestGap = Infinity;
      for (const [slot, id] of this.socketIds.entries()) {
        if (taken.has(slot)) {
          continue;
        }
        const a = socketAngle(slot);
        if (this.sectors.some((s) => angleGap(a, s.angle) < s.half)) {
          continue;
        }
        const g = angleGap(a, aim);
        if (g < bestGap && h.creatureById(id)?.alive) {
          bestGap = g;
          best = slot;
        }
      }
      if (best < 0) {
        break;
      }
      taken.add(best);
      picks.push(this.socketIds[best]);
    }
    this.ripeIds = picks;
    for (const id of picks) {
      const n = h.creatureById(id);
      if (n) {
        n.mode = 1;
        n.timer = C2.windowTime;
        this.clearApproach(h, n);
      }
    }
    this.strikeReady = h.player.lungeCharges <= 0;
    this.strikeLive = false;
    if (this.strikeReady) {
      this.stats.strikes++;
    }
    this.stats.opened++;
    this.stats.openings.push({ t: Math.round(this.time * 10) / 10, outcome: "empty" });
    this.openingLive = true;
    this.openingTried = false;
    this.enter("window", C2.windowTime);
    h.emit({ type: "protoRipe", count: picks.length, exposed: false });
  }

  private clearApproach(h: Colony2Host, n: Creature): void {
    const ax = h.playerX;
    const ay = h.playerY;
    const bx = n.x;
    const by = n.y;
    const lx = bx - ax;
    const ly = by - ay;
    const l2 = lx * lx + ly * ly || 1;
    for (let i = this.spores.length - 1; i >= 0; i--) {
      const s = h.creatureById(this.spores[i]);
      if (!s) {
        continue;
      }
      const t = clamp01(((s.x - ax) * lx + (s.y - ay) * ly) / l2);
      const d = len(s.x - (ax + lx * t), s.y - (ay + ly * t));
      if (d < s.r + h.coreR + 20) {
        h.emit({ type: "shrink", id: s.id, x: s.x, y: s.y, amount: 1, source: "expire" });
        h.despawn(s);
        this.spores.splice(i, 1);
      }
    }
  }

  private stepWindow(h: Colony2Host): void {
    if (this.stateT >= this.stateDur) {
      this.closeWindow(h);
    }
  }

  private closeWindow(h: BossHost): void {
    for (const id of this.socketIds) {
      const n = h.creatureById(id);
      if (n?.alive) {
        n.mode = 0;
      }
    }
    this.ripeIds = [];
    this.strikeReady = false;
    this.strikeLive = false;
    this.rupture = false;
    const open = this.stats.openings.at(-1);
    if (this.openingLive && open) {
      open.outcome = this.openingTried ? "missed" : "empty";
    }
    this.openingLive = false;
    this.enter("recover", C2.recoverTime);
  }

  private hurt(h: Colony2Host, c: Creature, source: string): void {
    this.hurtSource = source;
    h.hurt(c);
    this.hurtSource = "";
  }

  private contact(h: Colony2Host, c: Creature): void {
    if (this.state === "finished" || this.state === "arrive") {
      return;
    }
    const p = h.player;
    const coreR = h.coreR;
    if (p.lungeActive > 0 && this.state === "window") {
      for (const n of this.ripeTargets(h)) {
        if (len(n.x - p.x, n.y - p.y) < p.r + n.r * C2.catchScale) {
          this.bite(h, c, n);
          return;
        }
      }
    }
    for (const t of this.twins) {
      if (t.state === "gone" || t.state === "returning" || t.state === "peel") {
        continue;
      }
      const tc = h.creatureById(t.id);
      if (tc && !tc.edible && len(tc.x - p.x, tc.y - p.y) < tc.r + coreR) {
        this.hurt(h, tc, "twins");
      }
    }
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    if (d < c.r + coreR - 1) {
      this.hurt(h, c, "rind");
    }
    const solid = c.r + coreR;
    if (d < solid) {
      p.x = c.x + (dx / d) * solid;
      p.y = c.y + (dy / d) * solid;
      const radial = (p.vx * dx + p.vy * dy) / d;
      if (radial < 0) {
        p.vx -= (dx / d) * radial;
        p.vy -= (dy / d) * radial;
      }
      if (p.lungeActive > 0) {
        p.lungeActive = 0;
      }
    }
  }

  private bite(h: Colony2Host, c: Creature, n: Creature): void {
    const p = h.player;
    const prevPhase = this.phase;
    const before = this.mass;
    const minMass = C2.minMass / this.massStart;
    const lowest = this.hold ? Math.max(minMass, this.holdFloor()) : minMass;
    this.mass = Math.max(lowest, this.mass - h.biteFrac);
    const removed = (before - this.mass) * this.massStart;
    this.bites++;
    this.stats.landed++;
    const open = this.stats.openings.at(-1);
    if (this.openingLive && open) {
      open.outcome = "taken";
      this.openingLive = false;
    }
    if (this.strikeLive) {
      this.stats.strikesLanded++;
      this.strikeLive = false;
    }
    if (this.stats.firstBite < 0) {
      this.stats.firstBite = this.time;
    }
    const nx0 = n.x - c.x;
    const ny0 = n.y - c.y;
    const nl = len(nx0, ny0) || 1;
    const nx = nx0 / nl;
    const ny = ny0 / nl;
    p.lungeActive = 0;
    p.x = n.x + nx * (n.r + p.r * 0.9);
    p.y = n.y + ny * (n.r + p.r * 0.9);
    const eject = C2.ejectCss / this.pxPerUnit();
    h.knock(nx, ny, eject, C2.ejectTime);
    p.invuln = Math.max(p.invuln, C2.ejectTime + C2.biteGuard);
    this.strikeReady = false;
    if (this.richLeft > 0) {
      this.richLeft--;
      this.burstFood(h, n.x, n.y, nx, ny, C2.richPods, C2.richMass, C2.richR, 2);
    } else {
      const scraps = removed * C2.scrapReturn;
      this.burstFood(h, n.x, n.y, nx, ny, 3, scraps / 3, C2.scrapR, 1);
    }
    h.emit({
      type: "protoBite",
      x: n.x,
      y: n.y,
      mass: this.mass,
      bites: this.bites,
      core: false,
    });
    h.emit({ type: "bossShrink", id: c.id, r: this.motherRadius(), x: c.x, y: c.y });
    this.closeWindow(h);
    if (this.motherRadius() < h.edibleR) {
      this.finish(h, c);
      return;
    }
    const next = this.phaseFor(this.mass);
    if (next > prevPhase) {
      this.beat(h, c, next, n.x, n.y);
    }
  }

  private holdFloor(): number {
    return c2Phase(this.phase).until + 0.001;
  }

  private burstFood(
    h: Colony2Host,
    x: number,
    y: number,
    nx: number,
    ny: number,
    count: number,
    each: number,
    r: number,
    mode: number,
  ): void {
    const base = Math.atan2(ny, nx);
    for (let i = 0; i < count; i++) {
      const spread = count > 1 ? (i / (count - 1) - 0.5) * 1.3 : 0;
      const a = base + spread + h.rng.range(-0.12, 0.12);
      const f = h.spawnCreature(C2_SPECIES.food, x + nx * 10, y + ny * 10, r, 0);
      const v = h.rng.range(420, 620);
      f.vx = Math.cos(a) * v;
      f.vy = Math.sin(a) * v;
      f.shedAcc = each;
      f.lifetime = 18;
      f.mode = mode;
      f.noCull = true;
    }
  }

  private phaseFor(mass: number): number {
    for (const [i, def] of COLONY2.phases.entries()) {
      if (mass > def.until) {
        return i;
      }
    }
    return COLONY2.phases.length - 1;
  }

  private beat(h: Colony2Host, c: Creature, phase: number, x: number, y: number): void {
    this.phase = phase;
    this.stats.phaseReached = Math.max(this.stats.phaseReached, phase);
    this.pattern = "none";
    this.resetCast();
    this.retry = null;
    this.delays = 0;
    this.deck = [];
    this.opener.length = 0;
    const lesson = c2Phase(phase).deck.find((p) => p !== "ring");
    if (lesson) {
      this.opener.push(lesson);
    }
    c.telegraph = 0;
    this.clearSpores(h);
    for (const t of this.twins) {
      if (t.state === "flying" || t.state === "peel") {
        t.state = "returning";
        t.t = 0;
      }
    }
    this.memFrom = this.memR;
    this.memTo = c2Phase(phase).arenaR;
    this.memT = 0;
    this.bloomsCast = 0;
    this.seedSites(
      this.memFrom,
      this.memTo,
      Math.atan2(h.playerY - this.centerY, h.playerX - this.centerX),
      phase,
    );
    this.enter("beat", C2.burstTime + C2.settleTime);
    h.emit({
      type: "protoPhase",
      phase,
      name: c2Phase(phase).name,
      x,
      y,
      r: this.memTo,
    });
  }

  private clearSpores(h: Colony2Host): void {
    for (const id of this.spores) {
      const s = h.creatureById(id);
      if (s?.alive) {
        h.emit({ type: "shrink", id: s.id, x: s.x, y: s.y, amount: 1, source: "expire" });
        h.despawn(s);
      }
    }
    this.spores.length = 0;
  }

  private finish(h: Colony2Host, c: Creature): void {
    this.defeated = true;
    this.stats.finishAt = this.time;
    this.pattern = "none";
    this.resetCast();
    this.ripeIds = [];
    this.rupture = false;
    this.strikeReady = false;
    c.telegraph = 0;
    c.r = this.motherRadius();
    this.clearSpores(h);
    for (const id of this.socketIds) {
      const n = h.creatureById(id);
      if (n?.alive) {
        h.emit({ type: "shrink", id: n.id, x: n.x, y: n.y, amount: 1, source: "expire" });
        h.despawn(n);
      }
    }
    for (const t of this.twins) {
      const tc = h.creatureById(t.id);
      if (tc?.alive && !tc.edible) {
        h.emit({ type: "shrink", id: tc.id, x: tc.x, y: tc.y, amount: 1, source: "expire" });
        h.despawn(tc);
        t.state = "gone";
      }
    }
    this.enter("finished", 0);
    c.edible = true;
    h.emit({ type: "bossEdible", id: c.id, edible: true });
  }

  confine(p: PlayerState): boolean {
    const ox = p.x - this.centerX;
    const oy = p.y - this.centerY;
    const od = len(ox, oy);
    const lim = this.memR - p.r;
    if (od <= lim || od <= 0) {
      return false;
    }
    p.x = this.centerX + (ox / od) * lim;
    p.y = this.centerY + (oy / od) * lim;
    const radial = (p.vx * ox + p.vy * oy) / od;
    if (radial > 0) {
      p.vx -= (ox / od) * radial;
      p.vy -= (oy / od) * radial;
    }
    return true;
  }
}

export interface C2PatternRate {
  pattern: string;
  casts: number;
  hits: number;
  rate: number;
}

export interface C2AdmitCount {
  admit: C2Admit;
  count: number;
}

export interface C2RunRecord {
  v: number;
  seed: number;
  kit: string;
  capsid: number;
  entryPips: number;
  bite: number;
  intensity: string;
  startPhase: number;
  won: boolean;
  result: string;
  time: number;
  phaseReached: number;
  hitsTaken: number;
  patternHits: number;
  rindHits: number;
  reversalSeen: boolean;
  daughtersCaught: number;
  openings: Array<C2Opening>;
  perAttack: Array<C2PatternRate>;
  otherHits: Array<C2PatternRate>;
  opened: number;
  attempted: number;
  landed: number;
  converted: number;
  strikesGiven: number;
  strikesUsed: number;
  strikesLanded: number;
  firstBite: number;
  firstFlip: number;
  twinEaten: number;
  admits: Array<C2AdmitCount>;
  delayed: number;
  stillSafe: number;
  solved: number;
  ringMoveCss: number;
  longestRun: number;
  chase: number;
  pairs: number;
}

const RATE_PATTERNS: ReadonlyArray<C2Pattern> = ["ring", "twins", "pinwheel", "sweep", "bloom"];
const ADMITS: ReadonlyArray<C2Admit> = ["clear", "rotated", "widened", "omitted", "fallback"];

function longestRun(order: ReadonlyArray<C2Pattern>): number {
  let best = 0;
  let run = 0;
  for (const [i, p] of order.entries()) {
    run = i > 0 && order[i - 1] === p ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

export function c2RunRecord(
  boss: Colony2Boss,
  cfg: ProtoConfig,
  seed: number,
  won: boolean,
  time: number,
): C2RunRecord {
  const s = boss.stats;
  const perAttack: Array<C2PatternRate> = [];
  for (const p of RATE_PATTERNS) {
    const casts = s.castsBy.get(p) ?? 0;
    const hits = s.hitsBy.get(p) ?? 0;
    if (casts > 0 || hits > 0) {
      perAttack.push({ pattern: p, casts, hits, rate: casts > 0 ? hits / casts : 0 });
    }
  }
  const otherHits: Array<C2PatternRate> = [];
  for (const [k, v] of s.hitsBy) {
    if (!RATE_PATTERNS.some((p) => p === k)) {
      otherHits.push({ pattern: k, casts: 0, hits: v, rate: 0 });
    }
  }
  const admits = ADMITS.map((a) => ({
    admit: a,
    count: s.casts.filter((c) => c.admit === a).length,
  }));
  let hitsTaken = 0;
  for (const v of s.hitsBy.values()) {
    hitsTaken += v;
  }
  const solved = s.casts.filter((c) => c.safe > 0);
  const moves = s.casts
    .filter((c) => c.pattern === "ring" && c.moveCss >= 0)
    .slice(1)
    .map((c) => c.moveCss)
    .sort((a, b) => a - b);
  const rindHits = s.hitsBy.get("rind") ?? 0;
  return {
    v: 3,
    seed,
    kit: cfg.kit,
    capsid: cfg.capsid,
    entryPips: s.entryPips,
    bite: cfg.bite,
    intensity: cfg.intensity,
    startPhase: cfg.phase + 1,
    won,
    result: won ? "devoured" : "dissolved",
    time: Math.round(time * 10) / 10,
    phaseReached: s.phaseReached + 1,
    hitsTaken,
    patternHits: hitsTaken - rindHits,
    rindHits,
    reversalSeen: s.firstFlip >= 0,
    daughtersCaught: s.twinsEaten,
    openings: s.openings.map((o) => ({ ...o })),
    perAttack,
    otherHits,
    opened: s.opened,
    attempted: s.attempted,
    landed: s.landed,
    converted: s.opened > 0 ? s.landed / s.opened : 0,
    strikesGiven: s.strikes,
    strikesUsed: s.strikesUsed,
    strikesLanded: s.strikesLanded,
    firstBite: s.firstBite,
    firstFlip: s.firstFlip,
    twinEaten: s.firstTwinEat,
    admits,
    delayed: s.casts.filter((c) => c.delays > 0).length,
    stillSafe: solved.filter((c) => c.still).length,
    solved: solved.length,
    ringMoveCss: moves.length > 0 ? Math.round(moves[Math.floor(moves.length / 2)]) : -1,
    longestRun: longestRun(s.order),
    pairs: s.pairs,
    chase: won && s.finishAt >= 0 ? Math.round((time - s.finishAt) * 10) / 10 : -1,
  };
}
