import { antibodyRadius, fireAntibody } from "./antibody.ts";
import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost, BossWeaveProbe } from "./boss.ts";
import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { FEAST } from "./feast.ts";
import { approachAngle, clamp, len, lerp, smoothstep } from "./math.ts";
import { SPECIES, isApex, isBossPart } from "./species.ts";
import { underControl } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, ViewRect, ViewZone } from "./types.ts";
import type { VeinExitPath } from "./veinExit.ts";
import { VEIN_TELEGRAPH } from "./veinTelegraph.ts";
import type { HitCredit } from "./events.ts";

/** Seconds a hazard spawned with `lifetime` lasts this run: Resistance 5 counts it down slower. */
function lifeSecs(host: BossHost, lifetime: number): number {
  return lifetime * (host.mods?.hazardLifeMult ?? 1);
}

export const MACROPHAGE = {
  radius: 200,
  arriveTime: 2.5,
  turnRate: 1.5,
  farGap: 260,
  farLead: 0.45,
  farSpeed: 1.05,
  farAccel: 640,
  nearGap: 120,
  nearSpeed: [60, 215] as const,
  nearAccel: 650,
  lungeGap: 384,
  lungeInterval: 3.2,
  /** Seconds of pursuit she allows after a harvest (and, scaled, after a clean miss) before her next tell. */
  chainGap: 1.2,
  lungeTelegraph: 1.2,
  lungeTelegraphEnraged: 1.2,
  lungeLock: 0.5,
  lungeSpeed: 500,
  lungeSpeedEnraged: 550,
  lungeTime: 0.62,
  lungeBack: 40,
  connectScale: 0.9,
  overextendTime: 2.4,
  overextendBrake: 0.35,
  overextendDrag: 260,
  /** The dodged shoulder stretches (art only) and breaks into the trail this long after a clean miss. */
  splitAt: 0.28,
  /** Every live edible centre stays this many swimmer radii beyond her skin. */
  trailClear: 3.25,
  /** Extra swimmer radii planned and held past that, so drift and the swimmer's growth never close it. */
  trailMargin: 0.15,
  /** Spacing of the trail along its tangent, in swimmer radii. */
  trailGap: 2.6,
  /** Bearings off her heading, toward a shoulder, where the trail may leave her. */
  trailBearings: [90, 70, 110, 55, 125] as const,
  /** No part lies further round her than this off her heading: the trail never wraps behind her. */
  trailWrap: 150,
  /** Swimmer radii kept between a part and the wall. */
  trailRoom: 2.2,
  /** Share of the local flow the detached parts drift with. */
  trailFlow: 0.25,
  /** The proof swimmer holds her course this long after the miss, then swims at the trail. */
  trailReact: 0.4,
  /** No part opens within this many swimmer radii past reach of where she will be at the split. */
  trailAway: 1,
  trailTail: 0.3,
  /** Top fraction of the view under the boss bar. */
  hudTop: 0.16,
  /** Share of the view's width the split's cover test adds around a part, for the camera's move before the first frame shows it. */
  shownPad: 0.015,
  /** REACH: one broad pseudopod from a shoulder, swelling for the tell and fixed for the last .55 s. */
  reachTell: 1.3,
  reachLock: 0.55,
  /** Seconds it takes to straighten out to full length, then to scoop inward. */
  reachExtend: 0.32,
  reachScoop: 0.6,
  /** Length from the root on her rim, the capsule's half-width and the heavy tip's radius, in swimmer radii. */
  reachLen: 6,
  reachHalf: 0.45,
  reachTip: 0.6,
  /** Degrees the arm scoops inward about its planted root. */
  reachSweep: 45,
  /** Share of the scoop at which the arm would cross the swimmer if she stayed. */
  reachCross: 0.62,
  /** The root sits this far round her rim (share of her radius). */
  reachRoot: 0.79,
  /** Degrees between her heading and the loaded shoulder in the reach pose. */
  reachShoulder: 50,
  /** Where the swimmer may sit along the arm, as a share of its length from the root. */
  reachNear: 0.45,
  reachFar: 0.92,
  /** Swimmer radii the straightening arm keeps clear of her before it scoops. */
  reachClear: 0.35,
  /** Bearings off the arm's last direction, from her centre, where its distal fold may shed a trail. */
  reachTrail: [0, 20, 40, 60, 80] as const,
  /** Seconds the spent arm takes to flow back into her, harmless. */
  reachWithdraw: 0.4,
  /** Exit proofs one Reach attempt may spend over its candidate roots. */
  reachTries: 3,
  /** Radians a second she turns to bring the loaded shoulder onto the root. */
  reachTurn: 5,
  /** A cancelled Reach tell folds its stub back, dull and harmless, inside the retry gap. */
  reachFold: 0.2,
  recoverTime: 0.7,
  missRecover: 0.42,
  sacSets: [2, 3, 4] as const,
  sacFrom: [0, 7, 14] as const,
  /**
   * TWO ACTS: a fight of `actCatches` caught sacs in two acts of seven. Set sizes follow the
   * catches banked (2, 2, 3, then 3, 4), each catch takes an equal share of what is left of
   * her lead over the swimmer so the last one flips her, and she enrages at `actEnrage`.
   * Off, the fight runs on `sacSets`, `sacLoss` and `enrageMass`.
   */
  acts: true as boolean,
  actSets: [2, 2, 3, 3, 4] as const,
  actFrom: [0, 2, 4, 7, 10] as const,
  actCatches: 14,
  actEnrage: 7,
  /**
   * Seconds a teaching step waits for the attack it wants before any other may go: the first
   * two openings prefer an attack not yet released, and the third waits for a first Burst and
   * Call tell.
   */
  teachWait: 6,
  sacRadius: 0.245,
  sacLoss: 0.042,
  sacGain: 0.014,
  flipFloor: 0.8,
  /** BURST: granules swell into rim pockets and six droplets leave outward, missing one bare sector. */
  burstInterval: 7,
  burstTell: 1.25,
  /** The pattern is fixed for the last .60 s (the charge's first accent lands on the lock). */
  burstLock: 0.6,
  burstShots: 6,
  /** Degrees of the bare sector; a droplet's line, the lip's or the next one's, runs through the swimmer, the sector beside her. */
  burstGap: 110,
  burstLines: [0, 1] as const,
  /** Droplet speed as a share of plain swim, and its life in seconds; they fly straight. */
  burstSpeed: 0.75,
  burstLife: 1.6,
  /** Share of a droplet's flight within which the swimmer must sit for her to start one. */
  burstRange: 0.8,
  /** Seconds she stays spent after the release before she swims on. */
  burstHold: 0.4,
  /**
   * Until she has released this many Reaches (or enrages), a run of `engulfRun` released
   * Engulfs blocks the next Engulf until a Reach releases, or for at most `reachOwe`
   * seconds of fight time after the run's last Engulf released.
   */
  reachTaught: 2,
  engulfRun: 2,
  reachOwe: 6,
  /** CALL: a neutrophil in the vessel wall swells and throws one net that curves through where the swimmer was. */
  callInterval: 8.5,
  callTell: 1.25,
  callLock: 0.55,
  /** Nets a fight may throw, and Call tells it may open. */
  callCount: 2,
  callTries: 3,
  /** The net's life, speed as a share of plain swim, turn in radians a second, and radius in swimmer radii. */
  callLife: 1.6,
  callSpeed: 0.9,
  callTurn: 0.65,
  callR: 0.4,
  /** Where the source may sit: wall bearings tried, and its distance to the swimmer as a share of the net's flight. */
  callStep: 10,
  callNear: 0.4,
  callFar: 0.85,
  /** Swimmer radii the source keeps from her skin, so the wall, not she, reads as the thrower. */
  callApart: 3,
  /** Net radii of screen the source needs around it to open a tell, so the camera's drift keeps it in view. */
  callInset: 3,
  recoilSpeed: 65,
  fleeSpeedFactor: 0.5,
  enrageMass: 0.5,
  intervalEnraged: 0.88,
  pathStep: 1 / 60,
  pathSteps: 180,
  meterPad: 1.15,
  meterFloor: 2.2,
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  tellPostpone: 0.22,
  viewInset: 0.25,
  zoneSlack: 0.5,
  zoneStep: 0.05,
} as const;

function segDist(ax: number, ay: number, bx: number, by: number, x: number, y: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? clamp(((x - ax) * vx + (y - ay) * vy) / l2, 0, 1) : 0;
  return len(x - ax - vx * u, y - ay - vy * u);
}

function readable(
  v: ViewRect,
  zones: ReadonlyArray<ViewZone>,
  x: number,
  y: number,
  m: number,
): boolean {
  return (
    x - m >= v.x &&
    x + m <= v.x + v.w &&
    y - m >= v.y &&
    y + m <= v.y + v.h &&
    !underControl(v, zones, x, y)
  );
}

interface Sac {
  id: number;
  x: number;
  y: number;
}

const enum State {
  Arrive,
  Pursue,
  LungeTelegraph,
  Lunge,
  Overextend,
  Recover,
  BurstTelegraph,
  CallTelegraph,
  Flee,
  ReachTelegraph,
  Reach,
}

/** A planned pseudopod: its root bearing on her rim, its first direction, scoop side and size. */
export interface Arm {
  side: number;
  root: number;
  aim: number;
  /** The heading she turns to so her loaded shoulder (50° off it) sits on the root, and whether that shoulder is the mirrored one. */
  face: number;
  mirror: boolean;
  len: number;
  half: number;
  tip: number;
}

/** Where an arm is at one moment: root and tip centres, and whether it can hurt. */
export interface ArmPose {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
  tip: number;
  /** Which way the arm scoops (+1 counter-clockwise). */
  side: number;
  /** The arm's bearing from root to tip, defined even while it has no length. */
  aim: number;
  /** 0..1 through the tell, the reach, the harmless withdrawal, or a cancelled tell folding back. */
  k: number;
  phase: "tell" | "reach" | "withdraw" | "fold";
  /** For a fold: how far through the tell it was cancelled. */
  from?: number;
}

/** Where a clean miss leaves its trail: the shoulder side, the planned parts and how many the proof swimmer took. */
export interface Trail {
  side: number;
  bearing: number;
  points: Array<Vec2>;
  proved: number;
}

export type RushOut = "hit" | "glance" | "whiff";

/** Her braked slide: where she is t seconds ahead, and where she comes to rest. */
interface Slide {
  path: VeinExitPath;
  restX: number;
  restY: number;
}

const STATE_NAMES = [
  "arrive",
  "pursue",
  "lunge-telegraph",
  "lunge",
  "overextend",
  "recover",
  "burst-telegraph",
  "call-telegraph",
  "flee",
  "reach-telegraph",
  "reach",
];

/** Root and tip of an arm on a body at (x, y) of radius r, `t` seconds after it was released. */
export function armAt(arm: Arm, x: number, y: number, r: number, t: number, out: ArmPose): ArmPose {
  const ext = clamp(t / MACROPHAGE.reachExtend, 0, 1);
  const scoop = clamp((t - MACROPHAGE.reachExtend) / MACROPHAGE.reachScoop, 0, 1);
  const a = arm.aim + (arm.side * MACROPHAGE.reachSweep * Math.PI * smoothstep(scoop)) / 180;
  const l = arm.len * smoothstep(ext);
  out.ax = x + Math.cos(arm.root) * r * MACROPHAGE.reachRoot;
  out.ay = y + Math.sin(arm.root) * r * MACROPHAGE.reachRoot;
  out.bx = out.ax + Math.cos(a) * l;
  out.by = out.ay + Math.sin(a) * l;
  out.half = arm.half;
  out.tip = arm.half + (arm.tip - arm.half) * smoothstep(ext);
  out.side = arm.side;
  out.aim = a;
  return out;
}

/** How far a disk at (x, y) of radius `pr` is outside an arm's flesh (negative inside). */
export function armGap(q: ArmPose, x: number, y: number, pr: number): number {
  const span = segDist(q.ax, q.ay, q.bx, q.by, x, y) - q.half;
  const tip = len(x - q.bx, y - q.by) - q.tip;
  return Math.min(span, tip) - pr;
}

export class MacrophageBoss implements ApexBoss {
  readonly id: number;
  readonly kind = "macrophage";
  readonly feeds = true;
  private state = State.Arrive;
  private stateTimer: number = MACROPHAGE.arriveTime;
  private lungeTimer: number = MACROPHAGE.lungeInterval * 0.85;
  private burstTimer: number = MACROPHAGE.burstInterval * 0.8;
  /** The planned salvo: launch bearings, the bare sector's centre, and when it was released. */
  private burst: Array<number> = [];
  private burstGapAt = 0;
  private burstSide = 1;
  private burstAt = -Infinity;
  /** Each live droplet's cast, so a hit is credited to the tell that showed it. */
  private readonly dropCast = new Map<number, number>();
  /** Engulfs released since her last Reach, and how long a Reach has been owed. */
  private engulfs = 0;
  /** When the Engulf run reached its limit (fight time, every state), for the fallback. */
  private runFullAt = 0;
  private callTimer: number = MACROPHAGE.callInterval * 0.55;
  /** The planned call: its wall source, the net's first heading and signed turn, and calls made. */
  private call: { wx: number; wy: number; h0: number; turn: number } | null = null;
  private calls = 0;
  private callTells = 0;
  private connected = false;
  private readonly exposed: Array<Sac> = [];
  private setTotal = 0;
  private exposeAge = 0;
  private trail: Trail | null = null;
  private cast = 0;
  private paid = false;
  private caught = 0;
  private startArea = 0;
  private entryArea = 0;
  private entryR = 1;
  private wasEdible = false;
  private enraged = false;
  private readonly flow: Vec2 = { x: 0, y: 0 };
  private readonly flow2: Vec2 = { x: 0, y: 0 };
  private readonly steer = { x: 0, y: 0, accel: 0 };
  private readonly pathX = new Float64Array(MACROPHAGE.pathSteps);
  private readonly pathY = new Float64Array(MACROPHAGE.pathSteps);
  private locked = false;
  private owed = 0;
  private readonly cue = new CueClock();
  private readonly seen = new Set<number>();
  private readonly heldAt = new Map<number, number>();
  private readonly shots: Array<number> = [];
  private resumedAt = Number.NEGATIVE_INFINITY;
  private budget: number = MACROPHAGE.visibleBudget;
  private hidden: number = MACROPHAGE.edgeBudget;
  private tellCue = 0;
  private tellBroken = false;
  private serial = 0;
  private arm: Arm | null = null;
  /** True only while the arm's own contact is being judged, so body touches stay body touches. */
  private armStrike = false;
  private armAge = 0;
  /** A cancelled tell's arm folding back on its shoulder, how long it has folded, and how far through the tell it was. */
  private fold: Arm | null = null;
  private foldAge = 0;
  private foldFrom = 0;
  /** Paying attacks released, for the Engulf/Reach rotation, and whether a harvest has paid twice. */
  private turns = 0;
  private paired = false;
  /** Sets opened, when the current teaching step began, and whether a Burst and a Call have been told. */
  private openings = 0;
  private teachFrom = 0;
  private toldBurst = false;
  private toldCall = false;
  private readonly pose: ArmPose = {
    ax: 0,
    ay: 0,
    bx: 0,
    by: 0,
    half: 0,
    tip: 0,
    side: 0,
    aim: 0,
    k: 0,
    phase: "tell",
  };
  private readonly weavePose: ArmPose = {
    ax: 0,
    ay: 0,
    bx: 0,
    by: 0,
    half: 0,
    tip: 0,
    side: 0,
    aim: 0,
    k: 0,
    phase: "reach",
  };
  private readonly probe: ArmPose = {
    ax: 0,
    ay: 0,
    bx: 0,
    by: 0,
    half: 0,
    tip: 0,
    side: 0,
    aim: 0,
    k: 0,
    phase: "reach",
  };
  lunges = 0;
  reaches = 0;
  misses = 0;
  held = 0;
  cancelled = 0;
  vetoed = 0;
  refused = 0;
  covered = 0;
  noBank = 0;
  unsplit = 0;

  constructor(host: BossHost, x: number, y: number) {
    const c = host.spawnCreature(SPECIES.macrophage, x, y, MACROPHAGE.radius, 0);
    c.noCull = true;
    c.mode = 0;
    c.heading = Math.atan2(host.playerY - y, host.playerX - x);
    this.id = c.id;
    this.teachFrom = host.time;
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  partsLeft(): number {
    return this.exposed.length;
  }

  totalParts(): number {
    return this.exposed.length > 0 ? this.setTotal : 0;
  }

  sacsCaught(): number {
    return this.caught;
  }

  /** Sets opened so far: overextends whose split showed at least one sac. */
  openingsShown(): number {
    return this.openings;
  }

  setSize(): number {
    const sets = MACROPHAGE.acts ? MACROPHAGE.actSets : MACROPHAGE.sacSets;
    const from = MACROPHAGE.acts ? MACROPHAGE.actFrom : MACROPHAGE.sacFrom;
    let i = 0;
    while (i + 1 < from.length && this.caught >= from[i + 1]) {
      i++;
    }
    return sets[i];
  }

  partGain(): number {
    return this.entryArea * MACROPHAGE.sacGain;
  }

  meterSpan(): number {
    const r0 = this.startArea > 0 ? Math.sqrt(this.startArea) : MACROPHAGE.radius;
    return Math.max(MACROPHAGE.meterFloor, (MACROPHAGE.meterPad * r0) / Math.max(1, this.entryR));
  }

  /** The trail the current miss is about to break into, until its parts exist. */
  pendingTrail(): Trail | null {
    return this.exposed.length === 0 && this.state === State.Overextend ? this.trail : null;
  }

  /** Seconds since the current miss. */
  missAge(): number {
    return this.state === State.Overextend ? this.exposeAge : 0;
  }

  /** Room food she eats grows her now, or is owed until no trail is planned or out. */
  feed(host: BossHost, area: number): void {
    this.owed += area;
    const c = host.creatureById(this.id);
    if (c?.alive) {
      this.grow(host, c);
    }
  }

  /** Grows in what she ate, but never while a trail is planned or out, and never onto the swimmer. */
  private grow(host: BossHost, c: Creature): void {
    if (this.owed <= 0 || this.trail || this.exposed.length > 0) {
      return;
    }
    const r = Math.sqrt(c.r * c.r + this.owed);
    const gap = len(host.playerX - c.x, host.playerY - c.y) - c.r - host.playerR;
    if (gap - (r - c.r) < host.playerR * FEAST.growGap) {
      return;
    }
    c.r = r;
    this.owed = 0;
  }

  vetoes() {
    return {
      exit: this.refused,
      bank: this.noBank,
      lock: this.vetoed,
      cover: this.covered,
      cancel: this.cancelled,
      split: this.unsplit,
    };
  }

  stateName(): string {
    return STATE_NAMES[this.state];
  }

  weaveProbe(host: BossHost): BossWeaveProbe | null {
    const c = host.creatureById(this.id);
    if (!c || !c.alive || !host.playerAlive) {
      return null;
    }
    if (this.state === State.Lunge) {
      const d = len(host.playerX - c.x, host.playerY - c.y);
      return {
        key: `engulf:${this.id}:${this.cast}`,
        kind: "engulf",
        clearance: d - (c.r + host.playerR) * MACROPHAGE.connectScale,
        x: c.x,
        y: c.y,
      };
    }
    if (this.state === State.Reach && this.arm) {
      const q = armAt(this.arm, c.x, c.y, c.r, this.armAge, this.weavePose);
      return {
        key: `reach:${this.id}:${this.cast}`,
        kind: "reach",
        clearance: armGap(q, host.playerX, host.playerY, host.playerR),
        x: q.bx,
        y: q.by,
      };
    }
    return null;
  }

  isEnraged(): boolean {
    return this.enraged;
  }

  exposedCount(): number {
    return this.exposed.length;
  }

  /** Seconds left in the current state, for the pose the renderer picks. */
  stateLeft(): number {
    return this.stateTimer;
  }

  /** The call for the renderer: its wall source, the net's first heading, and how far through the tell. */
  callPose(): { wx: number; wy: number; h0: number; turn: number; k: number } | null {
    if (this.state !== State.CallTelegraph || !this.call) {
      return null;
    }
    return { ...this.call, k: clamp(1 - this.stateTimer / MACROPHAGE.callTell, 0, 1) };
  }

  /** The short pursuit before her next paying attack once a miss has played out. */
  private chained(host: BossHost, scale: number): number {
    return this.interval(MACROPHAGE.chainGap) * scale * host.rng.range(0.85, 1.15);
  }

  private interval(base: number): number {
    return base * (this.enraged ? MACROPHAGE.intervalEnraged : 1);
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.grow(host, c);
    this.budget = Math.max(MACROPHAGE.visibleBudget, reactionBudget(host.reversal));
    this.hidden = Math.max(MACROPHAGE.edgeBudget, hiddenBudget(host.reversal));
    this.trackShots(host);
    this.steerNets(host, dt);
    this.settle(host, c);
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    const toPlayer = Math.atan2(dy, dx);
    let tvx = 0;
    let tvy = 0;
    let accel = 220;
    const haste = bossHaste(host);
    this.stateTimer -= dt;
    if (this.state === State.Overextend) {
      this.exposeAge += dt;
    }
    if (this.fold) {
      this.foldAge += dt;
      if (this.foldAge >= MACROPHAGE.reachFold) {
        this.fold = null;
      }
    }
    if (this.arm && this.state !== State.ReachTelegraph && this.state !== State.Reach) {
      this.armAge += dt;
      if (this.armAge > MACROPHAGE.reachExtend + MACROPHAGE.reachScoop + MACROPHAGE.reachWithdraw) {
        this.arm = null;
      }
    }
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      this.placeSacs(host, c, dt);
      this.updateCues(host, c);
      return;
    }
    switch (this.state) {
      case State.Arrive: {
        this.approach(host, c, gap, haste);
        tvx = this.steer.x;
        tvy = this.steer.y;
        accel = this.steer.accel;
        c.heading = approachAngle(c.heading, toPlayer, 3 * dt);
        if (gap < MACROPHAGE.lungeGap || this.stateTimer <= 0) {
          this.state = State.Pursue;
        }
        break;
      }
      case State.Pursue: {
        this.approach(host, c, gap, haste);
        tvx = this.steer.x;
        tvy = this.steer.y;
        accel = this.steer.accel;
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * dt);
        this.lungeTimer -= dt;
        this.burstTimer -= dt;
        this.callTimer -= dt;
        if (!host.playerAlive) {
          break;
        }
        const paying =
          this.lungeTimer <= 0 &&
          !this.teachHold(host) &&
          (gap < MACROPHAGE.lungeGap || this.reachRange(host, c));
        if (paying && this.tryPaying(host, c, gap, haste)) {
          break;
        }
        if (paying) {
          this.lungeTimer = MACROPHAGE.tellPostpone;
        }
        if (this.burstTimer <= 0 && this.burstRange(host, c)) {
          if (!this.tryBurst(host, c)) {
            this.burstTimer = MACROPHAGE.tellPostpone;
          }
        } else if (
          !paying &&
          this.callTimer <= 0 &&
          this.calls < MACROPHAGE.callCount &&
          this.callTells < MACROPHAGE.callTries
        ) {
          if (!this.tryCall(host, c)) {
            this.callTimer = MACROPHAGE.tellPostpone;
          }
        }
        break;
      }
      case State.LungeTelegraph: {
        const tel = this.enraged ? MACROPHAGE.lungeTelegraphEnraged : MACROPHAGE.lungeTelegraph;
        const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
        c.telegraph = Math.max(0.001, this.stateTimer);
        if (this.stateTimer > Math.min(tel, MACROPHAGE.lungeLock)) {
          const tx = host.playerX + host.playerVX * 0.3;
          const ty = host.playerY + host.playerVY * 0.3;
          c.heading = approachAngle(c.heading, Math.atan2(ty - c.y, tx - c.x), 2.6 * dt);
        } else if (!this.locked) {
          this.locked = true;
          const wait = Math.max(0, this.stateTimer);
          if (!this.lungeExit(host, c, c.heading, wait, 0, sp, haste)) {
            this.vetoed++;
            this.cancelTell(host, c, "blocked");
            this.state = State.Pursue;
            this.lungeTimer = MACROPHAGE.tellPostpone;
            break;
          }
          host.emit({ type: "attackLock", id: c.id });
        }
        tvx = -Math.cos(c.heading) * MACROPHAGE.lungeBack * haste;
        tvy = -Math.sin(c.heading) * MACROPHAGE.lungeBack * haste;
        accel = 400;
        if (this.stateTimer <= 0 && !this.frontHeld(host, c)) {
          this.cancelTell(host, c);
          this.state = State.Pursue;
          this.lungeTimer = MACROPHAGE.tellPostpone;
        } else if (this.stateTimer <= 0 && !this.ready(host, gap, sp)) {
          c.telegraph = 0.001;
        } else if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.state = State.Lunge;
          this.stateTimer = MACROPHAGE.lungeTime;
          this.connected = false;
          c.vx = Math.cos(c.heading) * sp;
          c.vy = Math.sin(c.heading) * sp;
          this.lunges++;
          this.turns++;
          this.engulfs++;
          if (this.engulfs === MACROPHAGE.engulfRun) {
            this.runFullAt = host.time;
          }
          this.paid = false;
          host.emit({ type: "bossSurge", id: c.id, kind: "engulf", cast: this.cast });
        }
        break;
      }
      case State.Lunge: {
        const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
        tvx = Math.cos(c.heading) * sp;
        tvy = Math.sin(c.heading) * sp;
        accel = 3000;
        if (host.playerAlive && d < (c.r + host.playerR) * MACROPHAGE.connectScale) {
          this.connected = true;
        }
        this.engulf(host, c);
        if (this.stateTimer <= 0) {
          this.endTell();
          const out: RushOut = this.paid ? "hit" : this.connected ? "glance" : "whiff";
          const trail =
            out === "whiff" && host.playerAlive
              ? this.planTrail(host, c, c.heading, MACROPHAGE.trailBearings, 0)
              : null;
          host.emit({
            type: "bossRush",
            id: c.id,
            cast: this.cast,
            out,
            bank: out !== "whiff" ? "" : !trail ? "none" : trail.proved >= 2 ? "full" : "degraded",
          });
          if (trail) {
            this.overextend(c, trail);
            tvx = 0;
            tvy = 0;
            accel = MACROPHAGE.overextendDrag;
          } else if (out === "whiff" && host.playerAlive) {
            this.state = State.Recover;
            this.stateTimer = MACROPHAGE.missRecover;
            this.lungeTimer = this.chained(host, 0.7);
          } else {
            this.state = State.Recover;
            this.stateTimer = MACROPHAGE.recoverTime;
            this.lungeTimer = this.interval(MACROPHAGE.lungeInterval) * host.rng.range(0.9, 1.2);
          }
        }
        break;
      }
      case State.Overextend: {
        accel = MACROPHAGE.overextendDrag;
        if (this.stateTimer <= 0) {
          this.retract(host);
          this.state = State.Recover;
          this.stateTimer = MACROPHAGE.missRecover;
          this.lungeTimer = this.chained(host, 1);
        }
        break;
      }
      case State.Recover: {
        accel = 200;
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * 0.6 * dt);
        if (this.stateTimer <= 0) {
          this.state = State.Pursue;
        }
        break;
      }
      case State.BurstTelegraph: {
        c.telegraph = Math.max(0.001, this.stateTimer);
        accel = 400;
        if (this.stateTimer <= MACROPHAGE.burstLock && !this.locked) {
          this.locked = true;
          if (!this.burstExit(host, c, this.burst, Math.max(0, this.stateTimer), 0)) {
            this.vetoed++;
            this.cancelTell(host, c, "blocked");
            this.burst = [];
            this.state = State.Pursue;
            this.burstTimer = MACROPHAGE.tellPostpone;
            break;
          }
          host.emit({ type: "attackLock", id: c.id });
        }
        const shotV = this.dropSpeed(host);
        if (this.stateTimer <= 0 && !this.burstHeld(host, c)) {
          this.cancelTell(host, c);
          this.burst = [];
          this.state = State.Pursue;
          this.burstTimer = MACROPHAGE.tellPostpone;
        } else if (this.stateTimer <= 0 && this.ready(host, gap - this.dropR(c, host) * 2, shotV)) {
          c.telegraph = 0;
          this.fireBurst(host, c);
          this.burstTimer = this.interval(MACROPHAGE.burstInterval) * host.rng.range(0.85, 1.15);
          this.state = State.Recover;
          this.stateTimer = MACROPHAGE.burstHold;
        }
        break;
      }
      case State.CallTelegraph: {
        c.telegraph = Math.max(0.001, this.stateTimer);
        this.approach(host, c, gap, haste);
        tvx = this.steer.x;
        tvy = this.steer.y;
        accel = this.steer.accel;
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * dt);
        this.lungeTimer -= dt;
        this.burstTimer -= dt;
        const call = this.call;
        if (!call) {
          this.state = State.Pursue;
          break;
        }
        if (this.stateTimer <= MACROPHAGE.callLock && !this.locked) {
          this.locked = true;
          if (!this.callExit(host, call, Math.max(0, this.stateTimer), 0)) {
            this.vetoed++;
            this.cancelTell(host, c, "blocked");
            this.call = null;
            this.state = State.Pursue;
            this.callTimer = MACROPHAGE.tellPostpone;
            break;
          }
          host.emit({ type: "attackLock", id: c.id });
        }
        if (this.stateTimer <= 0 && (this.tellBroken || !this.sourceShown(host, call))) {
          this.cancelTell(host, c);
          this.call = null;
          this.state = State.Pursue;
          this.callTimer = MACROPHAGE.tellPostpone;
        } else if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.fireCall(host, c, call);
          this.call = null;
          this.calls++;
          this.callTimer = this.interval(MACROPHAGE.callInterval) * host.rng.range(0.85, 1.15);
          this.state = State.Pursue;
        }
        break;
      }
      case State.ReachTelegraph: {
        const arm = this.arm;
        if (!arm) {
          this.state = State.Pursue;
          break;
        }
        c.telegraph = Math.max(0.001, this.stateTimer);
        accel = 400;
        this.armAge = -this.stateTimer;
        c.heading = approachAngle(c.heading, arm.face, MACROPHAGE.reachTurn * dt);
        if (this.stateTimer > MACROPHAGE.reachLock) {
          const next = this.planArm(host, c, arm.side);
          if (next) {
            this.arm = next;
          }
        } else if (!this.locked) {
          this.locked = true;
          if (!this.reachExit(host, c, arm, Math.max(0, this.stateTimer), 0)) {
            this.vetoed++;
            this.cancelTell(host, c, "blocked");
            this.foldBack();
            this.state = State.Pursue;
            this.lungeTimer = MACROPHAGE.tellPostpone;
            break;
          }
          host.emit({ type: "attackLock", id: c.id });
        }
        if (this.stateTimer <= 0 && !this.armHeld(host, c)) {
          this.cancelTell(host, c);
          this.foldBack();
          this.state = State.Pursue;
          this.lungeTimer = MACROPHAGE.tellPostpone;
        } else if (this.stateTimer <= 0 && !this.ready(host, 0, 1)) {
          c.telegraph = 0.001;
        } else if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.state = State.Reach;
          this.stateTimer = MACROPHAGE.reachExtend + MACROPHAGE.reachScoop;
          this.armAge = 0;
          this.connected = false;
          this.paid = false;
          this.reaches++;
          this.turns++;
          this.engulfs = 0;
          host.emit({ type: "bossSurge", id: c.id, kind: "reach", cast: this.cast });
        }
        break;
      }
      case State.Reach: {
        const arm = this.arm;
        accel = 400;
        if (arm) {
          c.heading = approachAngle(c.heading, arm.face, MACROPHAGE.reachTurn * dt);
        }
        this.armAge += dt;
        if (arm && host.playerAlive && !this.paid) {
          const q = armAt(arm, c.x, c.y, c.r, this.armAge, this.probe);
          if (armGap(q, host.playerX, host.playerY, host.playerR) < 0) {
            this.connected = true;
            const nx = q.bx - host.playerX;
            const ny = q.by - host.playerY;
            this.armStrike = true;
            if (host.strike?.(c, host.playerX + nx * 0.5, host.playerY + ny * 0.5)) {
              this.paid = true;
            }
            this.armStrike = false;
          }
        }
        if (this.stateTimer <= 0) {
          this.endTell();
          const out: RushOut = this.paid ? "hit" : this.connected ? "glance" : "whiff";
          let trail: Trail | null = null;
          if (out === "whiff" && host.playerAlive && arm) {
            const q = armAt(arm, c.x, c.y, c.r, this.armAge, this.probe);
            trail = this.planTrail(
              host,
              c,
              Math.atan2(q.by - c.y, q.bx - c.x),
              MACROPHAGE.reachTrail,
              arm.side,
            );
          }
          host.emit({
            type: "bossRush",
            id: c.id,
            cast: this.cast,
            kind: "reach",
            out,
            bank: out !== "whiff" ? "" : !trail ? "none" : trail.proved >= 2 ? "full" : "degraded",
          });
          if (trail) {
            this.overextend(c, trail);
          } else {
            this.state = State.Recover;
            this.stateTimer = out === "whiff" ? MACROPHAGE.missRecover : MACROPHAGE.recoverTime;
            this.lungeTimer = this.chained(host, 0.7);
          }
        }
        break;
      }
      case State.Flee: {
        const speed = host.playerBaseSpeed * MACROPHAGE.fleeSpeedFactor * haste;
        let ax = -dx / d;
        let ay = -dy / d;
        const toCenter = len(c.x, c.y);
        if (toCenter > host.arenaR - c.r - 160) {
          const w = Math.min(1, (toCenter - (host.arenaR - c.r - 160)) / 160);
          ax = ax * (1 - w) + (-c.x / toCenter) * w + (-dy / d) * w * 0.8;
          ay = ay * (1 - w) + (-c.y / toCenter) * w + (dx / d) * w * 0.8;
        }
        const a = Math.atan2(ay, ax);
        tvx = Math.cos(a) * speed;
        tvy = Math.sin(a) * speed;
        c.heading = approachAngle(c.heading, a, 4 * dt);
        accel = 500;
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
    this.placeSacs(host, c, dt);
    this.updateCues(host, c);
  }

  private measure(c: Creature, host: BossHost): void {
    if (this.startArea > 0) {
      return;
    }
    this.startArea = c.r * c.r;
    this.entryR = Math.max(1, host.playerR);
    this.entryArea = this.entryR * this.entryR;
  }

  private settle(host: BossHost, c: Creature): boolean {
    const edible = c.r < host.playerR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      if (edible) {
        this.arm = null;
        this.burst = [];
        this.retract(host);
        this.cancelTell(host, c);
        this.endTell();
        this.state = State.Flee;
        c.telegraph = 0;
        c.telegraphKind = 0;
        this.fadeShots(host);
      } else if (this.state === State.Flee) {
        this.state = State.Pursue;
      }
    }
    const enrage = MACROPHAGE.acts
      ? this.caught >= MACROPHAGE.actEnrage
      : c.r * c.r < this.startArea * MACROPHAGE.enrageMass;
    if (!this.enraged && !edible && enrage) {
      this.enraged = true;
      c.mode = 1;
      host.emit({ type: "bossEnrage", id: c.id, x: c.x, y: c.y });
    }
    return edible;
  }

  private approach(host: BossHost, c: Creature, gap: number, haste: number): void {
    const out = this.steer;
    if (gap > MACROPHAGE.farGap) {
      const tx = host.playerX + host.playerVX * MACROPHAGE.farLead - c.x;
      const ty = host.playerY + host.playerVY * MACROPHAGE.farLead - c.y;
      const tl = len(tx, ty) || 1;
      const sp = host.playerBaseSpeed * MACROPHAGE.farSpeed * haste;
      const f = host.flowAt ? host.flowAt(c.x, c.y, this.flow) : null;
      const k = c.species.flowFactor ?? 1;
      out.x = (tx / tl) * sp - (f ? f.x * k : 0);
      out.y = (ty / tl) * sp - (f ? f.y * k : 0);
      out.accel = MACROPHAGE.farAccel;
      return;
    }
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const dl = len(dx, dy) || 1;
    const [lo, hi] = MACROPHAGE.nearSpeed;
    const u = clamp((gap - MACROPHAGE.nearGap) / (MACROPHAGE.farGap - MACROPHAGE.nearGap), 0, 1);
    const sp = lerp(lo, hi, u) * haste;
    out.x = (dx / dl) * sp;
    out.y = (dy / dl) * sp;
    out.accel = MACROPHAGE.nearAccel;
  }

  owns(id: number): boolean {
    return id === this.id || this.shots.includes(id);
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (!this.owns(c.id)) {
      return true;
    }
    if (c.id !== this.id) {
      return !this.disarmed(host) && this.allowId(c.id, c.x, c.y, host);
    }
    const lunging = this.striking() && this.tellCue !== 0;
    return this.allowId(lunging ? this.tellCue : c.id, c.x, c.y, host);
  }

  credit(c: Creature, host: BossHost): HitCredit {
    if (c.id === this.id && this.striking()) {
      this.paid = true;
    }
    const lunging = c.id === this.id && this.striking() && this.tellCue !== 0;
    const id = lunging ? this.tellCue : c.id;
    const seen = this.seen.has(id);
    const ms = Math.round(this.cue.age(id, host.time) * 1000);
    return {
      attackId: lunging ? this.tellCue : (this.dropCast.get(c.id) ?? 0),
      cue: seen ? "visible" : "edge",
      creditMs: ms,
      needMs: Math.round((seen ? this.budget : this.hidden) * 1000),
      visibleMs: ms,
      railMs: 0,
      inheritMs: 0,
      reversalS: host.reversal,
    };
  }

  /** Her rush or her arm is out: a contact now is that attack's, credited to its tell. */
  private striking(): boolean {
    return this.state === State.Lunge || (this.state === State.Reach && this.armStrike);
  }

  /** The arm's root stayed in view through the whole tell, and the arm still opens clear at release. */
  private armHeld(host: BossHost, c: Creature): boolean {
    return (
      !this.tellBroken &&
      this.rootShown(host, c) &&
      this.arm !== null &&
      this.armOpen(host, c, this.arm)
    );
  }

  private rootShown(host: BossHost, c: Creature): boolean {
    if (!this.arm) {
      return false;
    }
    const q = armAt(this.arm, c.x, c.y, c.r, 0, this.probe);
    return readable(host.view, host.zones, q.ax, q.ay, 0);
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.heldAt.clear();
  }

  private lungeTell(): number {
    return this.enraged ? MACROPHAGE.lungeTelegraphEnraged : MACROPHAGE.lungeTelegraph;
  }

  /** Engulf if she is close enough, her front reads, the swimmer has a way out and a trail has room. */
  private tryEngulf(host: BossHost, c: Creature, gap: number, haste: number): boolean {
    if (gap >= MACROPHAGE.lungeGap) {
      return false;
    }
    const aim = Math.atan2(
      host.playerY + host.playerVY * 0.3 - c.y,
      host.playerX + host.playerVX * 0.3 - c.x,
    );
    const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
    if (!this.tellOpen(host, c, this.lungeTell())) {
      this.covered++;
    } else if (!this.lungeExit(host, c, aim, this.lungeTell(), 0, sp, haste)) {
      this.refused++;
    } else if (!this.bankRoom(host, c, aim)) {
      this.noBank++;
    } else {
      this.startLunge(host, c);
      return true;
    }
    return false;
  }

  /**
   * Her next paying attack: Reach first after an Engulf; until two Reaches have released
   * (or she enrages), a run of Engulfs waits for a Reach, at most `reachOwe` seconds.
   */
  private tryPaying(host: BossHost, c: Creature, gap: number, haste: number): boolean {
    const engulfOk =
      this.reaches >= MACROPHAGE.reachTaught ||
      this.enraged ||
      this.engulfs < MACROPHAGE.engulfRun ||
      host.time - this.runFullAt >= MACROPHAGE.reachOwe;
    if (MACROPHAGE.acts && this.openings < 2 && (this.lunges === 0 || this.reaches === 0)) {
      const waited = host.time - this.teachFrom >= MACROPHAGE.teachWait;
      return this.lunges === 0
        ? (engulfOk && this.tryEngulf(host, c, gap, haste)) || (waited && this.tryReach(host, c))
        : this.tryReach(host, c) || (waited && engulfOk && this.tryEngulf(host, c, gap, haste));
    }
    const owed = this.engulfs > 0;
    const reachFirst = owed || (this.paired ? this.turns % 3 !== 2 : this.turns % 2 === 1);
    return reachFirst
      ? this.tryReach(host, c) || (engulfOk && this.tryEngulf(host, c, gap, haste))
      : this.tryEngulf(host, c, gap, haste) || this.tryReach(host, c);
  }

  /**
   * Before the third opening, her paying attacks wait, at most `teachWait` after the second,
   * for a first Burst and Call tell in the pursuit gap; a missing wall never stalls it.
   */
  private teachHold(host: BossHost): boolean {
    return (
      MACROPHAGE.acts &&
      this.openings === 2 &&
      (!this.toldBurst || !this.toldCall) &&
      host.time - this.teachFrom < MACROPHAGE.teachWait
    );
  }

  /** Whether the swimmer sits where some shoulder's arm could scoop her. */
  private reachRange(host: BossHost, c: Creature): boolean {
    return this.planArm(host, c, 1) !== null || this.planArm(host, c, -1) !== null;
  }

  /**
   * Plans the arm on one shoulder for where the swimmer will be: the root sits round her
   * rim on that side, chosen so the swimmer lies along the arm, and the arm first
   * straightens beside the swimmer (clear of her) and then scoops inward through her.
   */
  private planArm(host: BossHost, c: Creature, side: number): Arm | null {
    return this.armsFor(host, c, side)[0] ?? null;
  }

  /** Every root on one shoulder that fits, the best-placed first. */
  private armsFor(host: BossHost, c: Creature, side: number): Array<Arm> {
    const p = host.playerR;
    const px = host.playerX + host.playerVX * 0.3;
    const py = host.playerY + host.playerVY * 0.3;
    const l = MACROPHAGE.reachLen * p;
    const toP = Math.atan2(py - c.y, px - c.x);
    const cross = (MACROPHAGE.reachCross * MACROPHAGE.reachSweep * Math.PI) / 180;
    const rr = c.r * MACROPHAGE.reachRoot;
    const want = 0.5 * (MACROPHAGE.reachNear + MACROPHAGE.reachFar) * l;
    const arms: Array<{ arm: Arm; err: number }> = [];
    for (let deg = 10; deg <= 100; deg += 5) {
      const root = toP - (side * deg * Math.PI) / 180;
      const ax = c.x + Math.cos(root) * rr;
      const ay = c.y + Math.sin(root) * rr;
      const d = len(px - ax, py - ay);
      if (d < MACROPHAGE.reachNear * l || d > MACROPHAGE.reachFar * l) {
        continue;
      }
      if (d * Math.sin(cross) - (MACROPHAGE.reachHalf + 1 + MACROPHAGE.reachClear) * p < 0) {
        continue;
      }
      const off = (MACROPHAGE.reachShoulder * Math.PI) / 180;
      const plain = root + off;
      const flipped = root - off;
      const mirror =
        Math.abs(approachAngle(c.heading, flipped, 10) - c.heading) <
        Math.abs(approachAngle(c.heading, plain, 10) - c.heading);
      arms.push({
        err: Math.abs(d - want),
        arm: {
          side,
          root,
          face: mirror ? flipped : plain,
          mirror,
          aim: Math.atan2(py - ay, px - ax) - side * cross,
          len: l,
          half: MACROPHAGE.reachHalf * p,
          tip: MACROPHAGE.reachTip * p,
        },
      });
    }
    return arms.sort((a, b) => a.err - b.err).map((a) => a.arm);
  }

  /** Tries each shoulder, open water first: the arm must read, the swimmer must have a way out and a trail room. */
  private tryReach(host: BossHost, c: Creature): boolean {
    const arms = [...this.armsFor(host, c, 1), ...this.armsFor(host, c, -1)];
    if (arms.length === 0) {
      return false;
    }
    let why: "cover" | "exit" | "bank" = "cover";
    let proofs = 0;
    for (const arm of arms) {
      if (proofs >= MACROPHAGE.reachTries || !this.armOpen(host, c, arm)) {
        continue;
      }
      proofs++;
      if (!this.reachExit(host, c, arm, MACROPHAGE.reachTell, 0)) {
        why = "exit";
        continue;
      }
      if (!this.reachBank(host, c, arm)) {
        why = why === "exit" ? why : "bank";
        continue;
      }
      this.startReach(host, c, arm);
      return true;
    }
    if (why === "cover") {
      this.covered++;
    } else if (why === "exit") {
      this.refused++;
    } else {
      this.noBank++;
    }
    return false;
  }

  private startReach(host: BossHost, c: Creature, arm: Arm): void {
    this.locked = false;
    this.arm = arm;
    this.armAge = -MACROPHAGE.reachTell;
    this.state = State.ReachTelegraph;
    this.stateTimer = MACROPHAGE.reachTell;
    c.telegraphKind = VEIN_TELEGRAPH.reach;
    c.timer2 = this.stateTimer;
    this.beginTell(host);
    this.cast = this.serial;
    host.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "reach", cast: this.cast });
  }

  /**
   * The root, the arm laid out straight and at the end of its scoop all read, and none sits
   * under a thumb or the boss bar. After this the root is watched every frame: losing it
   * breaks the tell, which then cancels rather than releases.
   */
  private armOpen(host: BossHost, c: Creature, arm: Arm): boolean {
    const v = host.view;
    const q = this.probe;
    for (const t of [0, MACROPHAGE.reachExtend, MACROPHAGE.reachExtend + MACROPHAGE.reachScoop]) {
      armAt(arm, c.x, c.y, c.r, t, q);
      const pts =
        t === 0
          ? [[q.ax, q.ay]]
          : [
              [q.bx, q.by],
              [(q.ax + q.bx) / 2, (q.ay + q.by) / 2],
            ];
      for (const [x, y] of pts) {
        if (!readable(v, host.zones, x, y, 0) || this.coveredAt(host, v, x, y, 0, true)) {
          return false;
        }
      }
    }
    return true;
  }

  /** Her root stays planted: she brakes to a stop, drifting only with her share of the flow. */
  private plantedPath(c: Creature): void {
    const dt = MACROPHAGE.pathStep;
    const k = c.species.flowFactor ?? 1;
    const f = this.flow;
    let x = c.x;
    let y = c.y;
    let vx = c.vx;
    let vy = c.vy;
    for (let i = 0; i < this.pathX.length; i++) {
      const v = len(vx, vy);
      const keep = v > 0 ? Math.max(0, v - 400 * dt) / v : 0;
      vx *= keep;
      vy *= keep;
      x += vx * dt;
      y += vy * dt;
      if (this.flowHost?.flowAt) {
        this.flowHost.flowAt(x, y, f);
        x += f.x * k * dt;
        y += f.y * k * dt;
      }
      this.pathX[i] = x;
      this.pathY[i] = y;
    }
  }

  private flowHost: BossHost | null = null;

  /**
   * Whether the swimmer has a way out of this arm released `wait` seconds from now, read
   * for `since`: her planted body and the arm's swept, varying-width flesh go into the
   * shared exit test together with everything else that can hurt, with no DASH.
   */
  private reachExit(host: BossHost, c: Creature, arm: Arm, wait: number, since: number): boolean {
    if (!host.exitClear || !host.playerAlive) {
      return true;
    }
    this.flowHost = host;
    this.plantedPath(c);
    const dt = MACROPHAGE.pathStep;
    const xs = this.pathX;
    const ys = this.pathY;
    const r = c.r;
    const q: ArmPose = {
      ax: 0,
      ay: 0,
      bx: 0,
      by: 0,
      half: 0,
      tip: 0,
      side: 0,
      aim: 0,
      k: 0,
      phase: "reach",
    };
    const out = MACROPHAGE.reachExtend + MACROPHAGE.reachScoop;
    return host.exitClear(
      {
        skip: c.id,
        r,
        horizon: wait + out,
        at: (t, o) => {
          const i = clamp(Math.round(t / dt) - 1, 0, xs.length - 1);
          o.x = xs[i];
          o.y = ys[i];
        },
        struck: (body, t, keep) => {
          const a = t - wait;
          if (a <= 0 || a > out) {
            return false;
          }
          const i = clamp(Math.round(t / dt) - 1, 0, xs.length - 1);
          armAt(arm, xs[i], ys[i], r, a, q);
          return armGap(q, body.x, body.y, body.r) < keep;
        },
      },
      since,
    );
  }

  /** A trail has room off the arm's distal fold, before she commits. */
  private reachBank(host: BossHost, c: Creature, arm: Arm): boolean {
    if (!host.exitClear) {
      return true;
    }
    const q = this.probe;
    armAt(arm, c.x, c.y, c.r, MACROPHAGE.reachExtend + MACROPHAGE.reachScoop, q);
    const heading = Math.atan2(q.by - c.y, q.bx - c.x);
    for (const side of [arm.side, -arm.side]) {
      for (const deg of MACROPHAGE.reachTrail) {
        for (const dir of [1, -1]) {
          if (
            this.trailAt(
              host,
              c.r,
              c.x,
              c.y,
              c.x,
              c.y,
              heading,
              side,
              deg,
              dir,
              this.setSize(),
              null,
            )
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /** Whether the loaded shoulder is the mirrored one, while an arm is planned or out. */
  armMirror(): boolean {
    return (this.arm ?? this.fold)?.mirror ?? false;
  }

  /** The arm's pose for the renderer: swelling at the shoulder, out, or withdrawing harmlessly. */
  armPose(host: { creatureById(id: number): Creature | undefined }): ArmPose | null {
    const arm = this.arm;
    const c = host.creatureById(this.id);
    if (!c?.alive) {
      return null;
    }
    const q = this.pose;
    if (!arm) {
      const f = this.fold;
      if (!f) {
        return null;
      }
      armAt(f, c.x, c.y, c.r, MACROPHAGE.reachExtend, q);
      q.tip = f.half;
      q.k = clamp(this.foldAge / MACROPHAGE.reachFold, 0, 1);
      q.from = this.foldFrom;
      q.phase = "fold";
      return q;
    }
    if (this.state === State.ReachTelegraph) {
      armAt(arm, c.x, c.y, c.r, MACROPHAGE.reachExtend, q);
      q.tip = arm.half;
      q.k = clamp(1 - this.stateTimer / MACROPHAGE.reachTell, 0, 1);
      q.phase = "tell";
      return q;
    }
    const out = MACROPHAGE.reachExtend + MACROPHAGE.reachScoop;
    if (this.state === State.Reach) {
      armAt(arm, c.x, c.y, c.r, this.armAge, q);
      q.k = clamp(this.armAge / out, 0, 1);
      q.phase = "reach";
      return q;
    }
    const back = this.armAge - out;
    if (back < MACROPHAGE.reachWithdraw) {
      armAt(arm, c.x, c.y, c.r, out, q);
      q.k = back / MACROPHAGE.reachWithdraw;
      q.phase = "withdraw";
      return q;
    }
    return null;
  }

  /** A cancelled Reach tell: its stub folds back, harmless, while she waits out the retry gap. */
  private foldBack(): void {
    this.fold = this.arm;
    this.foldAge = 0;
    this.foldFrom = clamp(1 - Math.max(0, this.stateTimer) / MACROPHAGE.reachTell, 0, 1);
    this.arm = null;
  }

  private startLunge(host: BossHost, c: Creature): void {
    this.locked = false;
    this.state = State.LungeTelegraph;
    this.stateTimer = this.lungeTell();
    c.telegraphKind = VEIN_TELEGRAPH.engulf;
    c.timer2 = this.stateTimer;
    this.beginTell(host);
    this.cast = this.serial;
    host.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "lunge", cast: this.cast });
  }

  /**
   * Whether the swimmer has a way out of a lunge on `heading` released `wait` seconds from
   * now, read for `since` seconds already: her path (back-paddle to the release, the rush,
   * then the overextended brake) goes into the shared exit test with everything else that
   * can hurt. Checked before every tell starts and again at every lock, where it proves a
   * fresh reaction: the tell already shown earns no credit, since her aim sweeps through it.
   */
  private lungeExit(
    host: BossHost,
    c: Creature,
    heading: number,
    wait: number,
    since: number,
    sp: number,
    haste: number,
  ): boolean {
    if (!host.exitClear || !host.playerAlive) {
      return true;
    }
    const dt = MACROPHAGE.pathStep;
    const xs = this.pathX;
    const ys = this.pathY;
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    const back = MACROPHAGE.lungeBack * haste;
    const k = c.species.flowFactor ?? 1;
    const f = this.flow;
    let x = c.x;
    let y = c.y;
    let vx = c.vx;
    let vy = c.vy;
    let braked = false;
    for (let i = 0; i < xs.length; i++) {
      const t = (i + 1) * dt;
      if (t <= wait) {
        const ddx = -hx * back - vx;
        const ddy = -hy * back - vy;
        const dl = len(ddx, ddy);
        const step = 400 * dt;
        vx += dl > step ? (ddx / dl) * step : ddx;
        vy += dl > step ? (ddy / dl) * step : ddy;
      } else if (t <= wait + MACROPHAGE.lungeTime) {
        vx = hx * sp;
        vy = hy * sp;
      } else {
        if (!braked) {
          braked = true;
          vx *= MACROPHAGE.overextendBrake;
          vy *= MACROPHAGE.overextendBrake;
        }
        const v = len(vx, vy);
        const keep = v > 0 ? Math.max(0, v - MACROPHAGE.overextendDrag * dt) / v : 0;
        vx *= keep;
        vy *= keep;
      }
      x += vx * dt;
      y += vy * dt;
      if (host.flowAt) {
        host.flowAt(x, y, f);
        x += f.x * k * dt;
        y += f.y * k * dt;
      }
      xs[i] = x;
      ys[i] = y;
    }
    return host.exitClear(
      {
        skip: c.id,
        r: c.r,
        horizon: wait + MACROPHAGE.lungeTime,
        at: (t, out) => {
          const i = clamp(Math.round(t / dt) - 1, 0, xs.length - 1);
          out.x = xs[i];
          out.y = ys[i];
        },
      },
      since,
    );
  }

  private telling(): boolean {
    return (
      this.state === State.LungeTelegraph ||
      this.state === State.BurstTelegraph ||
      this.state === State.CallTelegraph ||
      this.state === State.ReachTelegraph
    );
  }

  private beginTell(host: BossHost): void {
    this.endTell();
    this.serial++;
    this.tellCue = -2000 - this.serial;
    this.tellBroken = false;
    this.cue.start(this.tellCue, Math.max(host.time, this.resumedAt));
    this.seen.add(this.tellCue);
  }

  private endTell(): void {
    if (this.tellCue !== 0) {
      this.forget(this.tellCue);
      this.tellCue = 0;
    }
    this.tellBroken = false;
  }

  private cancelTell(host: BossHost, c: Creature, reason?: "blocked"): void {
    if (!this.telling()) {
      return;
    }
    this.endTell();
    this.cancelled++;
    c.telegraph = 0;
    c.telegraphKind = 0;
    host.emit(reason ? { type: "tellCancel", id: c.id, reason } : { type: "tellCancel", id: c.id });
  }

  private ready(host: BossHost, gap: number, speed: number): boolean {
    const reach = Math.max(0, gap) / Math.max(1, speed);
    return this.cue.age(this.tellCue, host.time) + reach >= this.budget;
  }

  private front(host: BossHost, c: Creature): boolean {
    const x = c.x + Math.cos(c.heading) * c.r;
    const y = c.y + Math.sin(c.heading) * c.r;
    return readable(host.view, host.zones, x, y, 0);
  }

  private frontHeld(host: BossHost, c: Creature): boolean {
    return !this.tellBroken && this.front(host, c);
  }

  private tellOpen(host: BossHost, c: Creature, tell: number): boolean {
    const v = host.view;
    const x = c.x + Math.cos(c.heading) * c.r;
    const y = c.y + Math.sin(c.heading) * c.r;
    if (!readable(v, host.zones, x, y, 0)) {
      return false;
    }
    if (host.zones.length === 0) {
      return true;
    }
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const n = Math.ceil(tell / MACROPHAGE.zoneStep);
    for (let i = 0; i <= n; i++) {
      const tau = (tell * i) / n;
      const px = x - host.playerVX * k * tau;
      const py = y - host.playerVY * k * tau;
      if (underControl(v, host.zones, px, py, MACROPHAGE.zoneSlack * top * tau)) {
        return false;
      }
    }
    return true;
  }

  private updateCues(host: BossHost, c: Creature): void {
    const t = host.time;
    const v = host.view;
    const z = host.zones;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    this.mark(c.id, t, readable(v, z, c.x + Math.cos(toP) * c.r, c.y + Math.sin(toP) * c.r, 0));
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (n && n.alive) {
        this.mark(id, t, readable(v, z, n.x, n.y, n.r * MACROPHAGE.viewInset));
      }
    }
    if (this.tellCue !== 0) {
      const ok =
        this.state === State.ReachTelegraph
          ? this.rootShown(host, c)
          : this.state === State.BurstTelegraph
            ? this.burst.length > 0 && this.lipsOpen(host, c, this.burst)
            : this.state === State.CallTelegraph
              ? this.call !== null && this.sourceShown(host, this.call)
              : this.front(host, c);
      this.mark(this.tellCue, t, ok);
      if (!ok && this.telling()) {
        this.tellBroken = true;
      }
    }
  }

  private mark(id: number, t: number, ok: boolean): void {
    if (ok) {
      this.seen.add(id);
    }
    this.cue.update(id, t, ok);
  }

  private allowId(id: number, x: number, y: number, host: BossHost): boolean {
    const t = host.time;
    const need = this.seen.has(id) ? this.budget : this.hidden;
    if (this.cue.age(id, t) >= need) {
      return true;
    }
    const last = this.heldAt.get(id);
    if (last === undefined || t - last > MACROPHAGE.heldGap) {
      this.held++;
      host.emit({ type: "heldBack", id, x, y, species: "macrophage" });
    }
    this.heldAt.set(id, t);
    return false;
  }

  private forget(id: number): void {
    this.cue.forget(id);
    this.seen.delete(id);
    this.heldAt.delete(id);
  }

  private disarmed(host: BossHost): boolean {
    if (this.state === State.Flee) {
      return true;
    }
    const m = host.creatureById(this.id);
    return m !== undefined && m.alive && m.r < host.edibleR;
  }

  private trackShots(host: BossHost): void {
    let keep = 0;
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        this.forget(id);
        this.dropCast.delete(id);
        continue;
      }
      this.shots[keep++] = id;
    }
    this.shots.length = keep;
  }

  private fadeShots(host: BossHost): void {
    if (!host.fadeShots) {
      return;
    }
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (n && n.alive) {
        host.emit({ type: "shrink", id: n.id, x: n.x, y: n.y, amount: 1, source: "expire" });
        host.despawn(n);
      }
      this.forget(id);
    }
    this.shots.length = 0;
    this.dropCast.clear();
  }

  private engulf(host: BossHost, c: Creature): void {
    host.forEachCreature((o) => {
      if (o === c || isApex(o.species) || isBossPart(o.species) || o.species.hazard) {
        return;
      }
      if (o.r > c.r * 0.45 || o.species.id === "spill" || host.feastPrey?.(o.id)) {
        return;
      }
      if (len(o.x - c.x, o.y - c.y) < c.r * 0.95 + o.r * 0.5) {
        host.emit({ type: "bossEngulf", id: c.id, preyId: o.id, x: o.x, y: o.y });
        host.despawn(o);
      }
    });
  }

  /**
   * Room for a trail before she commits: on her predicted stop (the end of the path the
   * exit test just rolled out), some shoulder has a whole trail inside the wall.
   */
  private bankRoom(host: BossHost, c: Creature, aim: number): boolean {
    if (!host.exitClear) {
      return true;
    }
    const n = this.pathX.length - 1;
    const x = this.pathX[n];
    const y = this.pathY[n];
    for (const side of [1, -1]) {
      for (const deg of MACROPHAGE.trailBearings) {
        for (const dir of [1, -1]) {
          if (this.trailAt(host, c.r, x, y, x, y, aim, side, deg, dir, this.setSize(), null)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * The trail for a clean miss: parts on one straight line tangent to her clearance
   * circle at a shoulder, spaced along it, every centre at least R + 3.25 swimmer radii
   * from anywhere on her remaining slide, inside the wall, never round behind her, and
   * clear of the thumbs and the boss bar. Each candidate is swum by the proof swimmer
   * (reaction, then straight at each part, no DASH, through everything else in the Vein);
   * the dodged shoulder wins ties, and the first part nearest 3 radii ahead of her course.
   */
  private planTrail(
    host: BossHost,
    c: Creature,
    heading: number,
    bearings: ReadonlyArray<number>,
    prefer: number,
  ): Trail | null {
    const p = host.playerR;
    const { path, restX, restY } = this.slidePath(
      c,
      MACROPHAGE.overextendBrake,
      MACROPHAGE.overextendTime,
    );
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    const dodged =
      prefer !== 0 ? prefer : hx * (host.playerY - c.y) - hy * (host.playerX - c.x) >= 0 ? 1 : -1;
    const n = this.setSize();
    const react = MACROPHAGE.splitAt + MACROPHAGE.trailReact;
    const aheadX = host.playerX + host.playerVX * react;
    const aheadY = host.playerY + host.playerVY * react;
    const atX = host.playerX + host.playerVX * MACROPHAGE.splitAt;
    const atY = host.playerY + host.playerVY * MACROPHAGE.splitAt;
    const b = this.entryR * MACROPHAGE.sacRadius;
    const take = p + b * 0.9;
    const away = take + MACROPHAGE.trailAway * p;
    let best: Trail | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const side of [dodged, -dodged]) {
      for (let k = 0; k < bearings.length; k++) {
        for (const dir of [1, -1]) {
          const t = this.trailAt(
            host,
            c.r,
            c.x,
            c.y,
            restX,
            restY,
            heading,
            side,
            bearings[k],
            dir,
            n,
            host.view,
          );
          if (!t || t.points.some((q) => len(q.x - atX, q.y - atY) < away)) {
            continue;
          }
          t.proved = host.routeTaken
            ? host.routeTaken(
                {
                  points: t.points,
                  take,
                  from: MACROPHAGE.splitAt,
                  until: MACROPHAGE.overextendTime,
                  react,
                  tail: MACROPHAGE.trailTail,
                  away: { x: restX, y: restY },
                },
                path,
              )
            : 0;
          const first = t.points[0];
          const lead = Math.abs(len(first.x - aheadX, first.y - aheadY) - 3 * p) / p;
          const score = Math.min(t.proved, 2) * 1000 + (side === dodged ? 100 : 0) - lead;
          if (score > bestScore) {
            bestScore = score;
            best = t;
          }
        }
      }
    }
    return best;
  }

  /** Her braked slide from where she is now, braked by `brake` first, and where it stops. */
  private slidePath(c: Creature, brake: number, horizon: number): Slide {
    const v = len(c.vx, c.vy) * brake;
    const ux = v > 0 ? (c.vx * brake) / v : Math.cos(c.heading);
    const uy = v > 0 ? (c.vy * brake) / v : Math.sin(c.heading);
    const stop = v / MACROPHAGE.overextendDrag;
    const slide = (v * v) / (2 * MACROPHAGE.overextendDrag);
    const x0 = c.x;
    const y0 = c.y;
    return {
      restX: x0 + ux * slide,
      restY: y0 + uy * slide,
      path: {
        skip: c.id,
        r: c.r,
        horizon,
        at: (t, out) => {
          const tt = Math.min(t, stop);
          const s = v * tt - 0.5 * MACROPHAGE.overextendDrag * tt * tt;
          out.x = x0 + ux * s;
          out.y = y0 + uy * s;
        },
      },
    };
  }

  /** One candidate trail, or null when any part breaks the clearance, wall, wrap or cover rules. */
  private trailAt(
    host: BossHost,
    r: number,
    fromX: number,
    fromY: number,
    restX: number,
    restY: number,
    heading: number,
    side: number,
    deg: number,
    dir: number,
    n: number,
    view: ViewRect | null,
  ): Trail | null {
    const p = host.playerR;
    const clear = r + (MACROPHAGE.trailClear + MACROPHAGE.trailMargin) * p;
    const bearing = heading + (side * deg * Math.PI) / 180;
    const bx = Math.cos(bearing);
    const by = Math.sin(bearing);
    const tx = -by * dir;
    const ty = bx * dir;
    const lim = host.arenaR - MACROPHAGE.trailRoom * p;
    const wrap = Math.cos((MACROPHAGE.trailWrap * Math.PI) / 180);
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    const b = this.entryR * MACROPHAGE.sacRadius;
    const points: Array<Vec2> = [];
    for (let i = 0; i < n; i++) {
      const along = i * MACROPHAGE.trailGap * p;
      const x = restX + bx * clear + tx * along;
      const y = restY + by * clear + ty * along;
      const d = len(x - restX, y - restY) || 1;
      if (
        len(x, y) > lim ||
        segDist(fromX, fromY, restX, restY, x, y) < clear - 1e-6 ||
        ((x - restX) * hx + (y - restY) * hy) / d < wrap ||
        (view && this.coveredAt(host, view, x, y, b, i < 2))
      ) {
        return null;
      }
      points.push({ x, y });
    }
    return { side, bearing, points, proved: 0 };
  }

  /** A part under a thumb or the boss bar, or (for the first two) off screen, cannot open there. */
  private coveredAt(
    host: BossHost,
    v: ViewRect,
    x: number,
    y: number,
    b: number,
    shown: boolean,
  ): boolean {
    if (
      underControl(v, host.zones, x, y, b) ||
      (y - b < v.y + v.h * MACROPHAGE.hudTop && x + b > v.x && x - b < v.x + v.w && y + b > v.y)
    ) {
      return true;
    }
    return shown && !readable(v, host.zones, x, y, b);
  }

  private overextend(c: Creature, trail: Trail): void {
    this.misses++;
    this.state = State.Overextend;
    this.stateTimer = MACROPHAGE.overextendTime;
    this.exposeAge = 0;
    this.trail = trail;
    c.vx *= MACROPHAGE.overextendBrake;
    c.vy *= MACROPHAGE.overextendBrake;
  }

  /**
   * The shoulder breaks. Each planned part is checked again against the world as it is
   * now: clear of where this step leaves her (one inside the held margin opens at it),
   * inside the wall and, for the first two shown, on screen and clear of the thumbs and
   * the boss bar. Only those open, already detached, and the proof swimmer takes them
   * again from here, reacting to the split. With none left she recovers and soon tries
   * again.
   */
  private split(host: BossHost, c: Creature, dt: number): void {
    const trail = this.trail;
    if (!trail) {
      return;
    }
    const p = host.playerR;
    const b = this.entryR * MACROPHAGE.sacRadius;
    const clear = c.r + MACROPHAGE.trailClear * p;
    const lim = host.arenaR - b - p;
    const own = host.flowAt ? host.flowAt(c.x, c.y, this.flow) : null;
    const k = c.species.flowFactor ?? 1;
    const atX = c.x + c.vx * dt + (own ? own.x * k * dt : 0);
    const atY = c.y + c.vy * dt + (own ? own.y * k * dt : 0);
    const need = c.r + (MACROPHAGE.trailClear + MACROPHAGE.trailMargin) * p;
    const safe: Array<Vec2> = [];
    for (const q of trail.points) {
      const dx = q.x - atX;
      const dy = q.y - atY;
      const d = len(dx, dy) || 1;
      if (d < clear) {
        continue;
      }
      const at = d < need ? { x: atX + (dx / d) * need, y: atY + (dy / d) * need } : q;
      if (
        len(at.x, at.y) > lim ||
        this.coveredAt(
          host,
          host.view,
          at.x,
          at.y,
          b + MACROPHAGE.shownPad * host.view.w,
          safe.length < 2,
        )
      ) {
        continue;
      }
      safe.push(at);
    }
    if (safe.length === 0) {
      this.unsplit++;
      this.state = State.Recover;
      this.stateTimer = MACROPHAGE.missRecover;
      this.lungeTimer = this.chained(host, 0.7);
      return;
    }
    const left = MACROPHAGE.overextendTime - this.exposeAge;
    const { path, restX, restY } = this.slidePath(c, 1, left);
    const proved = host.routeTaken
      ? host.routeTaken(
          {
            points: safe,
            take: p + b * 0.9,
            from: 0,
            until: left,
            react: MACROPHAGE.trailReact,
            tail: MACROPHAGE.trailTail,
            away: { x: restX, y: restY },
          },
          path,
        )
      : 0;
    const ids: Array<number> = [];
    for (const q of safe) {
      const l = host.spawnCreature(SPECIES.lysosome, q.x, q.y, b, 0);
      l.noCull = true;
      l.parentId = c.id;
      l.heading = trail.bearing;
      this.exposed.push({ id: l.id, x: q.x, y: q.y });
      ids.push(l.id);
    }
    this.setTotal = ids.length;
    if (ids.length > 0) {
      this.openings++;
      this.teachFrom = host.time;
      if (MACROPHAGE.acts && this.openings === 2) {
        if (!this.toldBurst) {
          this.burstTimer = Math.min(this.burstTimer, 0);
        }
        if (!this.toldCall) {
          this.callTimer = Math.min(this.callTimer, 0);
        }
      }
    }
    host.emit({
      type: "bossOverextend",
      id: c.id,
      x: c.x,
      y: c.y,
      exposed: ids.length,
      cast: this.cast,
      side: trail.side,
      bearing: trail.bearing,
      proved,
      ids,
    });
  }

  private retract(host: BossHost): void {
    this.trail = null;
    if (this.exposed.length === 0) {
      return;
    }
    const ids: Array<number> = [];
    for (const s of this.exposed) {
      const l = host.creatureById(s.id);
      if (l?.alive) {
        ids.push(l.id);
        host.despawn(l);
      }
    }
    this.exposed.length = 0;
    host.emit({ type: "bossRetract", id: this.id, ids });
  }

  /**
   * The detached parts drift lightly with the flow, never with her skin, and the planned
   * trail drifts the same way before the split so the flow cannot carry her onto it. She never
   * advances into a live part: measured from where this step's velocity and flow will
   * put her, her velocity toward one inside the clearance is dropped, and a part that
   * drift alone brought too close is set back to the clearance.
   */
  private placeSacs(host: BossHost, c: Creature, dt: number): void {
    if (this.state === State.Overextend && this.trail && this.exposed.length === 0) {
      if (host.flowAt) {
        for (const q of this.trail.points) {
          const f = host.flowAt(q.x, q.y, this.flow);
          q.x += f.x * MACROPHAGE.trailFlow * dt;
          q.y += f.y * MACROPHAGE.trailFlow * dt;
        }
      }
      if (this.exposeAge >= MACROPHAGE.splitAt) {
        this.split(host, c, dt);
        this.trail = null;
      }
      return;
    }
    if (this.exposed.length === 0) {
      return;
    }
    const p = host.playerR;
    const need = c.r + (MACROPHAGE.trailClear + MACROPHAGE.trailMargin) * p;
    const own = host.flowAt ? host.flowAt(c.x, c.y, this.flow) : null;
    const k = c.species.flowFactor ?? 1;
    const driftX = own ? own.x * k * dt : 0;
    const driftY = own ? own.y * k * dt : 0;
    let keep = 0;
    for (const s of this.exposed) {
      const l = host.creatureById(s.id);
      if (!l?.alive) {
        continue;
      }
      const f = host.flowAt ? host.flowAt(s.x, s.y, this.flow) : null;
      if (f) {
        s.x += f.x * MACROPHAGE.trailFlow * dt;
        s.y += f.y * MACROPHAGE.trailFlow * dt;
      }
      let atX = c.x + c.vx * dt + driftX;
      let atY = c.y + c.vy * dt + driftY;
      const dx = s.x - atX;
      const dy = s.y - atY;
      const d = len(dx, dy) || 1;
      if (d < need) {
        const nx = dx / d;
        const ny = dy / d;
        const toward = c.vx * nx + c.vy * ny;
        if (toward > 0) {
          c.vx -= nx * toward;
          c.vy -= ny * toward;
          atX = c.x + c.vx * dt + driftX;
          atY = c.y + c.vy * dt + driftY;
        }
        const ex = s.x - atX;
        const ey = s.y - atY;
        const e = len(ex, ey) || 1;
        if (e < need) {
          s.x = atX + (ex / e) * need;
          s.y = atY + (ey / e) * need;
        }
      }
      l.x = s.x;
      l.y = s.y;
      l.vx = 0;
      l.vy = 0;
      this.exposed[keep++] = s;
    }
    this.exposed.length = keep;
  }

  playerGrew(host: BossHost): void {
    const c = host.creatureById(this.id);
    if (c?.alive && this.exposed.length > 0) {
      this.placeSacs(host, c, 0);
    }
  }

  onPartEaten(host: BossHost, part: Creature): void {
    const idx = this.exposed.findIndex((s) => s.id === part.id);
    if (idx < 0) {
      return;
    }
    this.exposed.splice(idx, 1);
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.caught++;
    const before = c.r * c.r;
    const floor = Math.min(before, (host.playerR * MACROPHAGE.flipFloor) ** 2);
    const area = MACROPHAGE.acts
      ? before - (before - floor) / Math.max(1, MACROPHAGE.actCatches - this.caught + 1)
      : before - MACROPHAGE.sacLoss * this.startArea;
    c.r = Math.sqrt(Math.max(area, floor));
    const dx = c.x - host.playerX;
    const dy = c.y - host.playerY;
    const d = len(dx, dy) || 1;
    c.vx = (dx / d) * MACROPHAGE.recoilSpeed * bossHaste(host);
    c.vy = (dy / d) * MACROPHAGE.recoilSpeed * bossHaste(host);
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y, lost: before - c.r * c.r });
    this.settle(host, c);
  }

  /** Plain-swim droplet speed, and the droplet's radius. */
  private dropSpeed(host: BossHost): number {
    return host.playerBaseSpeed * MACROPHAGE.burstSpeed;
  }

  private dropR(c: Creature, host: BossHost): number {
    return antibodyRadius(c.r, host.playerR) * 1.15;
  }

  /** The swimmer sits within reach of a droplet's flight. */
  private burstRange(host: BossHost, c: Creature): boolean {
    const d = len(host.playerX - c.x, host.playerY - c.y) - c.r;
    return d < this.dropSpeed(host) * MACROPHAGE.burstLife * MACROPHAGE.burstRange;
  }

  /** Launch bearings round a bare sector centred at `gapAt`: the two lips first and last. */
  private burstBearings(gapAt: number): Array<number> {
    const n = MACROPHAGE.burstShots;
    const g = (MACROPHAGE.burstGap * Math.PI) / 180;
    const step = (2 * Math.PI - g) / (n - 1);
    const out: Array<number> = [];
    for (let i = 0; i < n; i++) {
      out.push(gapAt + g / 2 + i * step);
    }
    return out;
  }

  /** Where the pocket for a launch bearing sits on her rim. */
  private socket(c: Creature, a: number, k: number, out: Vec2): Vec2 {
    out.x = c.x + Math.cos(a) * c.r * k;
    out.y = c.y + Math.sin(a) * c.r * k;
    return out;
  }

  /** Both lips of the bare sector read, clear of the thumbs and the boss bar. */
  private lipsOpen(host: BossHost, c: Creature, bearings: ReadonlyArray<number>): boolean {
    const v = host.view;
    const last = bearings.at(-1) ?? bearings[0];
    for (const a of [bearings[0], last]) {
      this.socket(c, a, 0.96, this.flow2);
      if (
        !readable(v, host.zones, this.flow2.x, this.flow2.y, 0) ||
        this.coveredAt(host, v, this.flow2.x, this.flow2.y, 0, true)
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * Starts a Burst with a droplet's line through the swimmer and the bare sector beside
   * her, never on her: either side in turn, the lip's line or the next, the first whose
   * lips read and whose salvo leaves her a way out.
   */
  private tryBurst(host: BossHost, c: Creature): boolean {
    if (!this.tellOpen(host, c, MACROPHAGE.burstTell)) {
      this.covered++;
      return false;
    }
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    let why: "cover" | "exit" = "cover";
    const g = (MACROPHAGE.burstGap * Math.PI) / 180;
    const step = (2 * Math.PI - g) / (MACROPHAGE.burstShots - 1);
    for (const side of [this.burstSide, -this.burstSide]) {
      for (const j of MACROPHAGE.burstLines) {
        const gapAt = toP - side * (g / 2 + j * step);
        const bearings = this.burstBearings(gapAt);
        if (!this.lipsOpen(host, c, bearings)) {
          continue;
        }
        if (!this.burstExit(host, c, bearings, MACROPHAGE.burstTell, 0)) {
          why = "exit";
          continue;
        }
        this.burst = bearings;
        this.burstGapAt = gapAt;
        this.burstSide = -side;
        this.locked = false;
        this.state = State.BurstTelegraph;
        this.stateTimer = MACROPHAGE.burstTell;
        c.telegraphKind = VEIN_TELEGRAPH.volley;
        this.beginTell(host);
        this.cast = this.serial;
        this.toldBurst = true;
        host.emit({
          type: "enemyWindup",
          id: c.id,
          x: c.x,
          y: c.y,
          kind: "burst",
          cast: this.cast,
        });
        return true;
      }
    }
    if (why === "cover") {
      this.covered++;
    } else {
      this.refused++;
    }
    return false;
  }

  /** The bare sector's lips stayed readable through the tell, and still read at release. */
  private burstHeld(host: BossHost, c: Creature): boolean {
    return !this.tellBroken && this.burst.length > 0 && this.lipsOpen(host, c, this.burst);
  }

  /**
   * Whether the swimmer has a way out of a salvo released `wait` seconds from now: her
   * planted body, then her short spent hold and pursuit, and each droplet's straight flight
   * with its share of the current, go into the shared exit test with everything else.
   */
  private burstExit(
    host: BossHost,
    c: Creature,
    bearings: ReadonlyArray<number>,
    wait: number,
    since: number,
  ): boolean {
    if (!host.exitClear || !host.playerAlive) {
      return true;
    }
    this.flowHost = host;
    this.plantedPath(c);
    const dt = MACROPHAGE.pathStep;
    const xs = this.pathX;
    const ys = this.pathY;
    const life = lifeSecs(host, MACROPHAGE.burstLife);
    const horizon = wait + life;
    const n = Math.ceil(life / dt) + 1;
    const dr = this.dropR(c, host);
    const v = this.dropSpeed(host);
    const k = SPECIES.burstDrop.flowFactor ?? 1;
    const at = clamp(Math.round(wait / dt) - 1, 0, xs.length - 1);
    const bx = xs[at];
    const by = ys[at];
    const lim = host.arenaR - dr;
    const tracks = bearings.map((a) => {
      const xy = new Float64Array(n * 2);
      let x = bx + Math.cos(a) * (c.r + dr + 4);
      let y = by + Math.sin(a) * (c.r + dr + 4);
      let gone = n;
      for (let i = 0; i < n; i++) {
        xy[i * 2] = x;
        xy[i * 2 + 1] = y;
        if (len(x, y) > lim && gone === n) {
          gone = i;
        }
        x += Math.cos(a) * v * dt;
        y += Math.sin(a) * v * dt;
        if (host.flowAt) {
          host.flowAt(x, y, this.flow2);
          x += this.flow2.x * k * dt;
          y += this.flow2.y * k * dt;
        }
      }
      return { xy, gone };
    });
    const hold = wait + MACROPHAGE.burstHold;
    const chase = MACROPHAGE.nearSpeed[1] * bossHaste(host);
    const tx = host.playerX;
    const ty = host.playerY;
    return host.exitClear(
      {
        skip: c.id,
        r: c.r,
        horizon,
        at: (t, o) => {
          const i = clamp(Math.round(Math.min(t, hold) / dt) - 1, 0, xs.length - 1);
          o.x = xs[i];
          o.y = ys[i];
          if (t > hold) {
            const ux = tx - o.x;
            const uy = ty - o.y;
            const ul = len(ux, uy) || 1;
            const go = Math.min(ul, chase * (t - hold));
            o.x += (ux / ul) * go;
            o.y += (uy / ul) * go;
          }
        },
        struck: (body, t, keep) => {
          const i = Math.round((t - wait) / dt);
          if (i < 0 || i >= n) {
            return false;
          }
          for (const tr of tracks) {
            if (i >= tr.gone) {
              continue;
            }
            if (len(body.x - tr.xy[i * 2], body.y - tr.xy[i * 2 + 1]) - dr - body.r < keep) {
              return true;
            }
          }
          return false;
        },
      },
      since,
    );
  }

  /** The salvo leaves its pockets: six straight droplets, each credited to the tell that showed it. */
  private fireBurst(host: BossHost, c: Creature): void {
    const r = this.dropR(c, host);
    const speed = this.dropSpeed(host);
    const t = host.time;
    const age = this.cue.age(this.tellCue, t);
    const since = age > 0 ? t - age : -1;
    const cue = this.tellCue;
    this.endTell();
    for (const a of this.burst) {
      const x = c.x + Math.cos(a) * (c.r + r + 4);
      const y = c.y + Math.sin(a) * (c.r + r + 4);
      const n = fireAntibody(
        (def, sx, sy, sr) => host.spawnCreature(def, sx, sy, sr, 0),
        x,
        y,
        a,
        speed,
        r,
        0,
        MACROPHAGE.burstLife,
        SPECIES.burstDrop,
      );
      n.parentId = c.id;
      this.shots.push(n.id);
      this.dropCast.set(n.id, cue);
      if (since >= 0 && readable(host.view, host.zones, n.x, n.y, n.r * MACROPHAGE.viewInset)) {
        this.cue.start(n.id, since);
        this.seen.add(n.id);
      }
    }
    this.burstAt = t;
    host.emit({
      type: "antibodyFire",
      id: c.id,
      x: c.x,
      y: c.y,
      count: this.burst.length,
      boss: true,
      kind: "burst",
      cast: this.cast,
    });
  }

  /** The salvo for the renderer: its launch bearings, how far through the tell, or how long since release. */
  burstPose(host: BossHost | { time: number }): {
    bearings: ReadonlyArray<number>;
    gapAt: number;
    k: number;
    locked: boolean;
    spent: number;
  } | null {
    if (this.burst.length === 0) {
      return null;
    }
    if (this.state === State.BurstTelegraph) {
      return {
        bearings: this.burst,
        gapAt: this.burstGapAt,
        k: clamp(1 - this.stateTimer / MACROPHAGE.burstTell, 0, 1),
        locked: this.stateTimer <= MACROPHAGE.burstLock,
        spent: -1,
      };
    }
    const spent = host.time - this.burstAt;
    return spent >= 0 && spent < MACROPHAGE.burstHold
      ? { bearings: this.burst, gapAt: this.burstGapAt, k: 1, locked: true, spent }
      : null;
  }

  /** The net's radius and speed. */
  private netR(host: BossHost): number {
    return host.playerR * MACROPHAGE.callR;
  }

  private netSpeed(host: BossHost): number {
    return host.playerBaseSpeed * MACROPHAGE.callSpeed;
  }

  /** The wall source and the net forming at it read: on screen with the net's margin, clear of the thumbs and the boss bar. */
  private sourceShown(host: BossHost, call: { wx: number; wy: number }, inset = 1): boolean {
    const v = host.view;
    const m = this.netR(host) * inset;
    return (
      readable(v, host.zones, call.wx, call.wy, m) &&
      !this.coveredAt(host, v, call.wx, call.wy, m, true)
    );
  }

  /** Where the net is, t seconds after it leaves the wall: a steady turn, a share of the current, gone at the wall. */
  private netTrack(
    host: BossHost,
    call: { wx: number; wy: number; h0: number; turn: number },
  ): NetTrack {
    const dt = MACROPHAGE.pathStep;
    const n = Math.ceil(lifeSecs(host, MACROPHAGE.callLife) / dt) + 1;
    const v = this.netSpeed(host);
    const k = SPECIES.callNet.flowFactor ?? 1;
    const lim = host.arenaR - this.netR(host);
    const xy = new Float64Array(n * 2);
    let x = call.wx;
    let y = call.wy;
    let h = call.h0;
    let gone = n;
    for (let i = 0; i < n; i++) {
      xy[i * 2] = x;
      xy[i * 2 + 1] = y;
      if (i > 0 && len(x, y) > lim && gone === n) {
        gone = i;
      }
      h += call.turn * dt;
      x += Math.cos(h) * v * dt;
      y += Math.sin(h) * v * dt;
      if (host.flowAt && k > 0) {
        host.flowAt(x, y, this.flow2);
        x += this.flow2.x * k * dt;
        y += this.flow2.y * k * dt;
      }
    }
    return { xy, gone };
  }

  /**
   * Starts a Call from a wall the swimmer can see: a source on the rim in view, clear of the
   * thumbs, the boss bar and her body, close enough for its net to reach where the swimmer
   * is, whose curved flight leaves the swimmer a way out. Nothing is owed when none fits.
   */
  private tryCall(host: BossHost, c: Creature): boolean {
    if (!this.tellOpen(host, c, MACROPHAGE.callTell)) {
      this.covered++;
      return false;
    }
    const v = this.netSpeed(host);
    const reach = v * MACROPHAGE.callLife;
    const nr = this.netR(host);
    const rim = host.arenaR - nr - 6;
    const px = host.playerX;
    const py = host.playerY;
    const base = Math.atan2(py, px);
    let why: "cover" | "exit" = "cover";
    let proofs = 0;
    for (let deg = 0; deg <= 180 && proofs < MACROPHAGE.reachTries; deg += MACROPHAGE.callStep) {
      for (const sgn of deg === 0 || deg === 180 ? [1] : [1, -1]) {
        const a = base + (sgn * deg * Math.PI) / 180;
        const wx = Math.cos(a) * rim;
        const wy = Math.sin(a) * rim;
        const d = len(px - wx, py - wy);
        if (d < MACROPHAGE.callNear * reach || d > MACROPHAGE.callFar * reach) {
          continue;
        }
        if (len(wx - c.x, wy - c.y) < c.r + MACROPHAGE.callApart * host.playerR) {
          continue;
        }
        const call0 = { wx, wy, h0: 0, turn: 0 };
        if (!this.sourceShown(host, call0, MACROPHAGE.callInset)) {
          continue;
        }
        const t = d / v;
        const toP = Math.atan2(py - wy, px - wx);
        for (const turn of [MACROPHAGE.callTurn, -MACROPHAGE.callTurn]) {
          const h0 = toP - (turn * t) / 2;
          if (Math.cos(h0 - (a + Math.PI)) < 0.2) {
            continue;
          }
          const call = { wx, wy, h0, turn };
          proofs++;
          if (!this.callExit(host, call, MACROPHAGE.callTell, 0)) {
            why = "exit";
            continue;
          }
          this.call = call;
          this.locked = false;
          this.state = State.CallTelegraph;
          this.stateTimer = MACROPHAGE.callTell;
          this.callTells++;
          this.toldCall = true;
          c.telegraphKind = VEIN_TELEGRAPH.call;
          this.beginTell(host);
          this.cast = this.serial;
          host.emit({ type: "enemyWindup", id: c.id, x: wx, y: wy, kind: "call", cast: this.cast });
          return true;
        }
      }
    }
    if (why === "cover") {
      this.covered++;
    } else {
      this.refused++;
    }
    return false;
  }

  /**
   * Whether the swimmer has a way out of a net released `wait` seconds from now: the net,
   * forming at the wall and then on its curved flight, goes into the shared exit test with
   * everything else, her own body drifting on as any body does, on the stick she holds.
   */
  private callExit(
    host: BossHost,
    call: { wx: number; wy: number; h0: number; turn: number },
    wait: number,
    since: number,
  ): boolean {
    if (!host.exitClear || !host.playerAlive) {
      return true;
    }
    const dt = MACROPHAGE.pathStep;
    const track = this.netTrack(host, call);
    const last = Math.min(track.xy.length / 2, track.gone) - 1;
    return host.exitClear(
      {
        skip: -1,
        r: this.netR(host),
        horizon: wait + lifeSecs(host, MACROPHAGE.callLife),
        at: (t, o) => {
          const i = Math.round((t - wait) / dt);
          if (i > last) {
            o.x = 1e9;
            o.y = 1e9;
            return;
          }
          const k = Math.max(0, i);
          o.x = track.xy[k * 2];
          o.y = track.xy[k * 2 + 1];
        },
      },
      since,
    );
  }

  /** The net leaves the wall on its planned heading, credited to the tell that showed its source. */
  private fireCall(
    host: BossHost,
    c: Creature,
    call: { wx: number; wy: number; h0: number; turn: number },
  ): void {
    const t = host.time;
    const age = this.cue.age(this.tellCue, t);
    const since = age > 0 ? t - age : -1;
    const cue = this.tellCue;
    this.endTell();
    const n = fireAntibody(
      (def, sx, sy, sr) => host.spawnCreature(def, sx, sy, sr, 0),
      call.wx,
      call.wy,
      call.h0,
      this.netSpeed(host),
      this.netR(host),
      0,
      MACROPHAGE.callLife,
      SPECIES.callNet,
    );
    n.parentId = c.id;
    n.curve = call.turn;
    this.shots.push(n.id);
    this.dropCast.set(n.id, cue);
    if (since >= 0 && readable(host.view, host.zones, n.x, n.y, n.r * MACROPHAGE.viewInset)) {
      this.cue.start(n.id, since);
      this.seen.add(n.id);
    }
    host.emit({
      type: "antibodyFire",
      id: c.id,
      x: call.wx,
      y: call.wy,
      count: 1,
      boss: true,
      kind: "call",
      cast: this.cast,
    });
  }

  /** Each live net turns at its steady rate and keeps its speed. */
  private steerNets(host: BossHost, dt: number): void {
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (n && n.alive && n.curve !== 0) {
        n.heading += n.curve * dt;
        n.vx = Math.cos(n.heading) * n.timer2;
        n.vy = Math.sin(n.heading) * n.timer2;
      }
    }
  }
}

/** A net's planned flight: x,y pairs a path step apart, and the step at which it meets the wall. */
interface NetTrack {
  xy: Float64Array;
  gone: number;
}

function isMacrophage(boss: ApexBoss): boss is MacrophageBoss {
  return boss.kind === "macrophage";
}

export function macrophageOf(boss: ApexBoss | null | undefined): MacrophageBoss | null {
  return boss && isMacrophage(boss) ? boss : null;
}

export const MACROPHAGE_BOSS: BossDef = {
  species: "macrophage",
  title: "MACROPHAGE",
  subtitle: "the big eater",
  radius: MACROPHAGE.radius,
  barColor: 0xd8_5a_3a,
  labelColor: 0xff_c8_8a,
  partColor: 0xff_a8_3a,
  partEmptyColor: 0x40_18_10,
  feast: true,
  create: (host, x, y) => new MacrophageBoss(host, x, y),
};
