import { ARC_HITBOX, ArcPhase, ArcShape, arcContact } from "../arcs.ts";
import type { Arc } from "../arcs.ts";
import type { ApexBoss, BossDef, BossHost } from "../boss.ts";
import { duelFrame, frameBoss, holdPan, keepInBox, usableBox } from "../camera/frame.ts";
import type { BandBias, HeldKeep } from "../camera/frame.ts";
import type { CameraRest } from "../camera/frame.ts";
import { CAMERA_LEAD, CueClock, reactionBudget } from "../camera/reaction.ts";
import { anchorFieldRadius } from "../fields.ts";
import { approachAngle, clamp, len, TAU, wrapAngle } from "../math.ts";
import { underControl } from "../threatGate.ts";
import type { TwistHost } from "../twists.ts";
import { VEIN_EXIT } from "../veinExit.ts";
import type { VeinExitPath } from "../veinExit.ts";
import type { Creature, ViewRect, ViewZone } from "../types.ts";
import { arcBudget, cortexArenaOf, segDist, SYNAPSE } from "./arena.ts";
import type { ArcTarget, CortexArena } from "./arena.ts";
import { LANE, planRingLane } from "./ringLane.ts";
import type { LaneDisk, LaneRing, LaneSlow, RingLane } from "./ringLane.ts";
import { CORTEX_SPECIES } from "./species.ts";
import { harmlessInFight, liveBurns, wardenExitClear, wardenRideClear } from "./wardenExit.ts";

const EXIT_HORIZON = 2.6;
const EXIT_AFTER = 0.3;
/** The longest stretch of her own path a proof follows, in seconds. */
const PATH_SPAN = 9;
import type { ArcGeom, Burn } from "./wardenExit.ts";

export const WARDEN = {
  radius: 140,
  arriveSpeed: 270,
  huntSpeedFactor: 0.86,
  huntSpeedMin: 150,
  huntSpeedMax: 430,
  huntAccel: 560,
  turnRate: 2.1,
  lead: 0.3,
  /** Hunt before her first cast, so spokes are introduced near 12 s and rings near 22 s. */
  firstPattern: 8,
  huntTime: [6.5, 8.5] as const,
  enragedHunt: 2.2,
  pounceRange: 2.3,
  pounceCooldown: 4.2,
  pounceTelegraph: 0.75,
  ringPounceTelegraph: 0.62,
  pounceDuration: 0.5,
  pounceSpeedFactor: 2.3,
  recoverTime: 0.55,
  contactRecover: 0.9,
  recoilSpeed: 260,
  castTelegraph: 0.7,
  spokeCount: [4, 5, 6] as const,
  spokeSpin: 0.42,
  spokeCharge: 1.1,
  spokeFire: 3.6,
  spokeLength: 1300,
  ringCount: [2, 2, 3] as const,
  ringCharge: 1.0,
  ringStagger: 0.15,
  ringFire: 7,
  ringClose: [72, 80, 88] as const,
  ringBase: 3.2,
  ringBaseAdd: 80,
  ringSpacing: 3,
  ringSpacingAdd: 40,
  ringGapPlayer: 2.6,
  ringGapMin: 0.34,
  ringGapMax: 0.8,
  ringGapTurn: [1.1, 1.9] as const,
  /** A ring cast proves one full-throw heading at its first opening after this fresh reaction, held stick carried. */
  ringReact: 0.4,
  /** And still clears aimed this far either side of the opening's centre: the thumb's error. */
  ringAim: (7.5 * Math.PI) / 180,
  /** Its gaps may be widened this much before the cast defers. */
  ringWiden: 1.3,
  /** Turned-gap sets she tries as authored before she lines the gaps up behind the first. */
  ringAuthored: 3,
  orbitSpeed: 0.38,
  orbitGap: 60,
  arcWidth: 9,
  /** A paid bait takes this share of her starting area. */
  baitLoss: 0.15,
  /** And grows the swimmer by this share of her entry area, up to `creditCap` in all. */
  baitCredit: 0.014,
  creditCap: 0.1,
  /** A crossing counts only while her rush still carries this share of its speed into the line. */
  crossPace: 0.5,
  /** Her crossing line is staged first this long into her hunt, then again this long after it settles. */
  crossFirst: 0.3,
  crossEvery: 5,
  /** A crossing she stood down from is offered again this soon. */
  crossRetry: 1,
  /** The line charges this long: the swimmer's time to read it, line up and choose. */
  crossCharge: 2,
  /** It stays lit this long past her release. */
  crossTail: 0.3,
  /** The gap from her edge to the swimmer's at which she stages it, and where between them it lies. */
  crossGap: [110, 520] as const,
  crossAt: 0.45,
  /** Where between them her line may lie, tried in turn for one drawn clear of every neuron and web. */
  crossAlong: [0.45, 0.35, 0.55, 0.25, 0.65] as const,
  /** She lays it this much wider of every body than its own width, for their drift while it is lit. */
  crossBodyPad: 24,
  /** Half its length past her own and the swimmer's radii. */
  crossReach: 40,
  /** She keeps at least this gap while a crossing is due, so she never crowds the line. */
  crossStandoff: 140,
  /** How far off the gap she needs she may stand, and the step of her search for it. */
  crossSlack: 30,
  /** With no framed standoff on her axis she circles the swimmer at this gap for a new one. */
  crossCircle: 260,
  /** A crossing she could not frame on screen and clear of the thumbs: she circles this long first. */
  crossReframe: 0.6,
  crossStep: 40,
  /** Bearings around the swimmer she tries for a proving standoff when her own does not prove. */
  crossBearings: 12,
  /** Bearings nearest her own she tries where the camera must follow her to frame the line. */
  crossFollow: 5,
  /** Exit proofs her search among standoffs the camera must follow may spend in one frame. */
  crossProofs: 12,
  /** Her staged offer must also prove from this much nearer, a margin for the room's drift. */
  crossMargin: 40,
  /** A crossing she cannot frame this long gives way to her next cast. */
  crossGiveUp: 6,
  /** In her opening, a retried or later line is offered at least this far round from her last one. */
  crossNewAngle: 0.7,
  /** In her opening she reaches a standoff at up to this share of the swimmer's top speed. */
  openSeek: 1.25,
  openAccel: 1400,
  /** In her opening she stages once this near her standoff; the offer still has to frame and prove its gap. */
  openSlack: 90,
  /** Her first line is lit by this far into the fight from wherever she frames one, her lock still proving its way out. */
  openBy: 2,
  /** Her rings are cast no sooner than this far into the fight: the line and a spoke pocket come first. */
  ringsFrom: 20,
  /** A cast is cued only from where her whole disk reads and a preflight of the cast proves; she seeks such a spot this far from the swimmer. */
  castGap: [160, 300] as const,
  castCheck: 0.25,
  /** Before her first cast she starts finding its spot this long ahead, so the cue can start on time. */
  castLead: 1.5,
  /** She cues a cast only once she has all but stopped where it proved. */
  castStill: 60,
  /** In her opening, no new line after this many seconds before her first spoke cast, so the spokes run early in 8-14 s and leave room for her 14-20 s line. */
  openLastOffer: 5.5,
  /** Her first cast waits for her first line; only a fight with no safe line by now casts first. */
  openNoLine: 12,
  /** Tries at one crossing, a first and a quick clean retry, before her next cast. */
  crossTries: 2,
  /** A settled crossing hands over to her next cast within this long. */
  crossToCast: 2.5,
  /** Her hunt must have this long left before a cast to stage one: the line pauses her clock. */
  crossLead: 1,
  /** She brakes this hard to crouch while her line charges, and the line is laid past where she stops. */
  crossBrake: 1800,
  /** After a cast her next crossing comes this soon, from wherever the cast left her. */
  crossAfterCast: 0.8,
  zapStun: 0.6,
  zapKick: 220,
  minionCount: [3, 5] as const,
  minionRatio: [0.24, 0.5] as const,
  minionCap: 16,
  fleeSpeedFactor: 0.6,
  tierRatios: [0.8, 0.62] as const,
  visibleBudget: 1.14,
  heldGap: 0.5,
  tellPostpone: 0.22,
  zoneSlack: 0.5,
  zoneStep: 0.05,
  /** Seconds before a pounce's release that its aim freezes and its way out is proven fresh. */
  pounceLock: 0.4,
  /** A crossing's pounce tells for today's .75 s: `crossTrack` of aiming, then `crossLock` from lock to rush. */
  crossTrack: 0.2,
  crossLock: 0.55,
  /** Fans tried around the swimmer before a spoke cast stands down. */
  spokeTries: 6,
  /** The fastest a pocket may turn where the swimmer rides it, as a fraction of her top speed. */
  pocketPace: 0.7,
  /** The boss bar's band at the top of the view, as a fraction of its height. */
  hudTop: 0.16,
  /** Margin past a part's edge that has to be shown, as a fraction of the view's width. */
  shownPad: 0.015,
  /** The duel frame rests at `duelFrom` of the camera's own zoom and pulls back no further than `duelFloor`. */
  duelFrom: 0.62,
  duelFloor: 0.52,
  /** The swimmer's body stays this far, as a fraction of view width, in from every usable edge. */
  duelInner: 0.1,
  /**
   * While the camera holds still for her cues it looks `lead` s ahead along the swimmer's held
   * heading and eases (at most `speed` view widths a second) the least distance that keeps the
   * swimmer `inner` of view width in from the usable edges; past that it moves only as far as
   * the swimmer's own motion takes its disk to the edge.
   */
  heldPan: { inner: 0.06, lead: 0.8, speed: 0.4 },
  /** Step, in seconds, of the frame-by-frame check that the held camera keeps her whole across a cue. */
  panStep: 1 / 30,
  /**
   * Seconds a held stick is carried through a cue (her reaction window) before the swimmer is
   * taken as letting go and coasting to rest for the rest of it.
   */
  keepHold: 0.4,
  pathStep: 1 / 60,
} as const;

/** How long a crossing's pounce tells: her aim, then the committed part the swimmer reacts to. */
function crossTell(): number {
  return WARDEN.crossTrack + WARDEN.crossLock;
}

type WardenAttack = "pounce" | WardenPattern;

function readable(v: ViewRect, zones: ReadonlyArray<ViewZone>, x: number, y: number): boolean {
  return x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h && !underControl(v, zones, x, y);
}

/** What a ring lane has to walk around (still neurons she cannot eat) and through (anchor webs). */
function laneObstacles(host: BossHost) {
  const pr = host.playerR;
  const blockers: Array<LaneDisk> = [];
  const slows: Array<LaneSlow> = [];
  host.forEachCreature((o) => {
    const p = o.species.params;
    if (o.species.behavior === "arclink" && p.speed <= 0 && o.r >= host.edibleR) {
      blockers.push({ x: o.x, y: o.y, r: o.r });
    } else if (o.species.behavior === "anchor") {
      slows.push({
        x: o.x,
        y: o.y,
        r: anchorFieldRadius(o) + pr * 0.5,
        k: 1 - (p.fieldSlow ?? 0.5),
      });
    }
  });
  return { blockers, slows };
}

function haste(host: BossHost): number {
  return host.mods?.creatureSpeedMult ?? 1;
}

export const WARDEN_TELEGRAPH = { pounce: 2, spokes: 4, rings: 5 } as const;

const State = {
  Arrive: 0,
  Hunt: 1,
  PounceTelegraph: 2,
  Pounce: 3,
  Recover: 4,
  CastTelegraph: 5,
  Spokes: 6,
  Rings: 7,
  Flee: 8,
} as const;
type State = (typeof State)[keyof typeof State];

const STATE_NAMES = [
  "arrive",
  "hunt",
  "pounce-telegraph",
  "pounce",
  "recover",
  "cast-telegraph",
  "spokes",
  "rings",
  "flee",
];

export type WardenPattern = "spokes" | "rings";

const WARDENS = new WeakMap<ApexBoss, WardenBoss>();

export function wardenOf(boss: ApexBoss | null): WardenBoss | null {
  return (boss && WARDENS.get(boss)) ?? null;
}

export class WardenBoss implements ApexBoss, ArcTarget {
  readonly id: number;
  readonly baseR: number;
  readonly arena: CortexArena | null;
  private state: State = State.Arrive;
  private stateTimer = 0;
  private huntTimer: number = WARDEN.firstPattern;
  private pounceCd = 1.5;
  private heading = 0;
  private pounceX = 0;
  private pounceY = 0;
  private ringX = 0;
  private ringY = 0;
  private orbitAngle = 0;
  private orbitDir = 1;
  private spinDir = 1;
  private wasEdible = false;
  private nextPattern: WardenPattern = "spokes";
  pattern: WardenPattern | null = null;
  casting: WardenPattern | null = null;
  /** Paid baits, of which through her own arcs, and zaps that paid nothing. */
  zaps = 0;
  selfZaps = 0;
  passiveZaps = 0;
  patterns = 0;
  ringFallbacks = 0;
  /** Ring sets she tried to cast and admitted, by tier, and how many she had to line up or widen. */
  readonly ringSets = {
    attempted: [0, 0, 0],
    admitted: [0, 0, 0],
    lined: [0, 0, 0],
    widened: [0, 0, 0],
  };
  lane: RingLane | null = null;
  laneArcs: Array<number> = [];
  held = 0;
  cancelled = 0;
  private readonly cue = new CueClock();
  private readonly heldAt = new Map<number, number>();
  private resumedAt = Number.NEGATIVE_INFINITY;
  private budget: number = WARDEN.visibleBudget;
  private tellCue = 0;
  /** How long her current rush lasts: a crossing rush carries her through where the swimmer stood. */
  private rush: number = WARDEN.pounceDuration;
  private tellBroken = false;
  private serial = 0;
  /** The current attack's cast number, shared by its tell, lock, fire and every hit it lands. */
  cast = 0;
  private locked = false;
  private lockedAt = 0;
  /** The cast of the fight's first crossing pounce to lock: its teaching cues show strongest. */
  private firstCross = 0;
  private lockWait = 0;
  /** The cast whose pounce last landed: each pounce pays at most once, and her body never hurts outside one. */
  private paid = 0;
  private pounceSpeed = 0;
  /** Her recovery follows a pounce, not a bump, and earns the pounce's cooldown. */
  private pounced = false;
  /** Arcs she already touched when her pounce locked: crossing them pays nothing. */
  private readonly lockTouch = new Set<number>();
  private readonly startA: number;
  private entryA = 0;
  /** The area her baits have paid the swimmer so far. */
  paidArea = 0;
  private owed = 0;
  /** Which cast laid each of her arcs, and how many of a cast's arcs have hurt the swimmer. */
  private readonly castOf = new Map<number, number>();
  private readonly castHits = new Map<number, number>();
  /** The cast whose remaining arcs are re-proven once the swimmer's invulnerability ends. */
  private recheckCast = 0;
  private readonly fizzle = new Set<number>();
  /** Arc hits landed as a cast's first, second and third or later, and arcs that passed harmless. */
  readonly landed = [0, 0, 0];
  fizzled = 0;
  rechecks = 0;
  recheckFails = 0;
  private readonly counts: Record<string, number> = {};
  private lastRefusal = "";
  /** Her crossing line: charging or lit, its pounce called and released, crossed on the rush. */
  private bait: {
    arc: number;
    cast: number;
    called: boolean;
    released: boolean;
    crossed: boolean;
    /** Her rush reached the swimmer, even where the hit itself was held back: no miss, no pay. */
    touched: boolean;
    x: number;
    y: number;
  } | null = null;
  private baitT: number = WARDEN.crossFirst;
  private startT = -1;
  private lastHost: BossHost | null = null;
  /** Crossings and casts take turns: one cast between crossings, never a cast over a staged line. */
  private crossTurn = true;
  private crossWait = 0;
  private crossTries = 0;
  /** Where her next crossing is staged from: the nearest proving standoff on any bearing around the swimmer. */
  private spot: { x: number; y: number; g: number; here: boolean } | null = null;
  private spotAt = Number.NEGATIVE_INFINITY;
  private spotB: number | null = null;
  /** Her last line's bearing, and in her opening the bearing her next line has to turn away from. */
  private lineB = 0;
  private awayB: number | null = null;
  /** Her first line has been offered and settled: until then she neither bumps nor crowds the swimmer. */
  private taught = false;
  /** Spoke casts her opening has had to give up: every second one hands over to a line. */
  private spokeBlocks = 0;
  private lateAt = Number.NEGATIVE_INFINITY;
  private stand: { x: number; y: number; r: number } | null = null;
  private duel: {
    ox: number;
    oy: number;
    k: number;
    x?: number;
    y?: number;
    keep?: HeldKeep;
  } | null = null;
  private quiet = false;
  /** Where she seeks to stage a cast, the bearing around the swimmer it lies on, and her distance to it at the last check. */
  private castSpot: { x: number; y: number; b: number; d?: number } | null = null;
  private castStale: Array<number> = [];
  private castCheckAt = Number.NEGATIVE_INFINITY;
  private castBrake = false;
  /** Exit proofs her standoff searches have spent. */
  private proofs = 0;
  /** Her search among standoffs the camera must follow her to frame, resumed each frame. */
  private follow: { tries: Array<number>; at: number } | null = null;
  private reframeUntil = Number.NEGATIVE_INFINITY;
  /** How often the gap a held swimmer needs at lock was found, and how often none was. */
  readonly sizing = {
    found: 0,
    none: 0,
    here: 0,
    unframed: 0,
    turned: 0,
    why: { off: 0, line: 0, lend: 0, body: 0, exit: 0 },
    gaps: [] as Array<number>,
  };
  /** Each step from eligible hunt time to a paid crossing, with the times of the first and sixth payment. */
  readonly funnel = {
    eligible: 0,
    checks: 0,
    noGeometry: 0,
    offered: 0,
    calledOff: 0,
    called: 0,
    vetoed: 0,
    released: 0,
    crossed: 0,
    landed: 0,
    paid: 0,
    firstOffer: -1,
    firstPaid: -1,
    sixthPaid: -1,
    offReasons: {} as Record<string, number>,
    geometry: { near: 0, far: 0, hidden: 0, body: 0, time: 0 },
  };
  private readonly pathX = new Float64Array(Math.ceil(PATH_SPAN / WARDEN.pathStep) + 1);
  private readonly pathY = new Float64Array(Math.ceil(PATH_SPAN / WARDEN.pathStep) + 1);

  constructor(host: BossHost, x: number, y: number) {
    WARDENS.set(this, this);
    const c = host.spawnCreature(CORTEX_SPECIES.warden, x, y, WARDEN.radius, 0);
    c.noCull = true;
    this.id = c.id;
    this.baseR = c.r;
    this.startA = c.r * c.r;
    this.heading = Math.atan2(host.playerY - y, host.playerX - x);
    c.heading = this.heading;
    this.arena = cortexArenaOf(host.twist);
    if (this.arena) {
      this.arena.target = this;
    }
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  partsLeft(): number {
    return 0;
  }

  totalParts(): number {
    return 0;
  }

  onPartEaten(): void {}

  /** Proofs and cover checks each attack failed, by attack and reason, for the fight record. */
  vetoes(): Readonly<Record<string, number>> {
    return this.counts;
  }

  /** Counts a failed check; true when the attack has to act on it. */
  private refuse(kind: WardenAttack, why: string): boolean {
    if (this.quiet) {
      return true;
    }
    const key = `${kind}:${why}`;
    this.counts[key] = (this.counts[key] ?? 0) + 1;
    this.lastRefusal = key;
    return true;
  }

  stateName(): string {
    return STATE_NAMES[this.state] ?? "?";
  }

  tier(c: Creature): number {
    const k = c.r / this.baseR;
    return k > WARDEN.tierRatios[0] ? 0 : k > WARDEN.tierRatios[1] ? 1 : 2;
  }

  private huntSpeed(host: BossHost): number {
    return (
      clamp(
        host.playerTopSpeed * WARDEN.huntSpeedFactor,
        WARDEN.huntSpeedMin,
        WARDEN.huntSpeedMax,
      ) * haste(host)
    );
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    if (this.entryA === 0) {
      this.entryA = host.playerR * host.playerR;
      this.startT = host.time;
    }
    this.lastHost = host;
    this.settleBait(host, c);
    if (this.state !== State.CastTelegraph && !this.bait) {
      const cast = this.castSpot;
      const at = this.spot;
      this.duel = cast
        ? this.duelFor(host, { x: cast.x, y: cast.y, r: c.r })
        : at
          ? this.duelFor(host, { x: at.x, y: at.y, r: c.r })
          : null;
    }
    if (this.duel) {
      this.duel.keep = this.keepOf(host);
    }
    this.panHeld(host, c, dt);
    if (this.owed > 0) {
      host.growPlayer?.(this.owed);
      this.owed = 0;
    }
    if (this.recheckCast !== 0 && (host.playerInvuln ?? 0) <= 0) {
      this.recheck(host, c, this.recheckCast);
      this.recheckCast = 0;
    }
    this.budget = Math.max(WARDEN.visibleBudget, reactionBudget(host.reversal));
    const edible = c.r < host.edibleR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      c.telegraph = 0;
      if (edible) {
        this.cancelPounce(host, c);
        this.endTell();
        this.arena?.arcs.fadeOwned(this.id);
        if (this.casting) {
          this.castCancel(host, this.casting, "interrupted");
        }
        this.casting = null;
        this.state = State.Flee;
      } else if (this.state === State.Flee) {
        this.enterHunt(host, WARDEN.enragedHunt);
      }
    }
    if (this.pattern && this.arena && this.arena.arcs.countOwned(this.id) === 0) {
      host.emit({
        type: "bossCast",
        id: this.id,
        kind: this.pattern,
        phase: "end",
        cast: this.cast,
      });
      this.pattern = null;
    }
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      c.heading = this.heading;
      this.updateCues(host, c);
      return;
    }
    this.stateTimer -= dt;
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    let tvx = 0;
    let tvy = 0;
    let accel: number = WARDEN.huntAccel;
    if (
      gap < 2 &&
      this.taught &&
      (this.state === State.Hunt || this.state === State.Recover) &&
      this.stateTimer < WARDEN.contactRecover - 0.2
    ) {
      c.vx = (-dx / d) * WARDEN.recoilSpeed * haste(host);
      c.vy = (-dy / d) * WARDEN.recoilSpeed * haste(host);
      this.state = State.Recover;
      this.stateTimer = WARDEN.contactRecover;
      this.pounceCd = Math.max(this.pounceCd, 1.6);
    }
    switch (this.state) {
      case State.Arrive: {
        this.heading = Math.atan2(dy, dx);
        tvx = (dx / d) * WARDEN.arriveSpeed * haste(host);
        tvy = (dy / d) * WARDEN.arriveSpeed * haste(host);
        if (gap < WARDEN.crossGap[1] + WARDEN.crossSlack * 3) {
          this.enterHunt(host, WARDEN.firstPattern);
        }
        break;
      }
      case State.Hunt: {
        if (this.bait) {
          const arc = this.arena?.arcs.get(this.bait.arc);
          if (arc && arc.phase === ArcPhase.Fire && !this.bait.called) {
            this.bait.called = true;
            host.emit({ type: "bossBait", id: c.id, arc: arc.id, phase: "call" });
            if (this.startPounce(host, c, crossTell())) {
              this.funnel.called++;
              this.bait.cast = this.cast;
              break;
            }
            this.funnel.calledOff++;
            this.funnel.offReasons[this.lastRefusal] =
              (this.funnel.offReasons[this.lastRefusal] ?? 0) + 1;
            this.standDown(host, c, this.lastRefusal);
            break;
          }
          const want = Math.atan2(host.playerY - c.y, host.playerX - c.x);
          this.heading = approachAngle(this.heading, want, WARDEN.turnRate * dt);
          accel = WARDEN.crossBrake;
          tvx = 0;
          tvy = 0;
          break;
        }
        const gathering =
          this.patterns === 0 && host.time - this.startT < WARDEN.ringsFrom && !this.bait;
        const speed = gathering ? this.seekSpeed(host) : this.huntSpeed(host);
        const want = Math.atan2(
          host.playerY + host.playerVY * WARDEN.lead - c.y,
          host.playerX + host.playerVX * WARDEN.lead - c.x,
        );
        this.heading = approachAngle(this.heading, want, WARDEN.turnRate * dt);
        const pending = this.crossTurn && !this.pattern;
        const due = pending && this.baitT <= 0;
        const close = gap < WARDEN.crossGap[1] + WARDEN.crossSlack * 3;
        const ft = host.time - this.startT;
        const spot = due && close ? this.crossSpot(host, c) : null;
        if (!due) {
          this.spotB = null;
        }
        const need = spot ? spot.g : 0;
        let pace = due && close ? 0 : 1;
        tvx = Math.cos(this.heading) * speed * pace;
        tvy = Math.sin(this.heading) * speed * pace;
        if (spot?.here && host.time >= this.reframeUntil) {
          accel = WARDEN.crossBrake;
          tvx = 0;
          tvy = 0;
        } else if (spot && host.time >= this.reframeUntil) {
          const sx = spot.x - c.x;
          const sy = spot.y - c.y;
          const sd = len(sx, sy);
          const near =
            sd <= WARDEN.crossSlack ||
            (ft < WARDEN.ringsFrom && sd <= WARDEN.openSlack && gap >= spot.g - WARDEN.crossSlack);
          if (!near) {
            pace = 1;
            const opening = ft < WARDEN.ringsFrom;
            const seek = this.seekSpeed(host);
            if (opening) {
              accel = WARDEN.openAccel;
            }
            const rx = c.x - host.playerX;
            const ry = c.y - host.playerY;
            const qx = spot.x - host.playerX;
            const qy = spot.y - host.playerY;
            const turn = wrapAngle(Math.atan2(qy, qx) - Math.atan2(ry, rx));
            const k = clamp(sd / 160, 0.25, 1);
            if (Math.abs(turn) > 0.6) {
              const rr = len(rx, ry) || 1;
              const side = Math.sign(turn);
              const toward = clamp((len(qx, qy) - rr) / 120, -1, 1);
              tvx = ((-ry / rr) * side + (rx / rr) * toward) * seek * k;
              tvy = ((rx / rr) * side + (ry / rr) * toward) * seek * k;
            } else {
              tvx = (sx / sd) * seek * k;
              tvy = (sy / sd) * seek * k;
            }
            if (opening) {
              tvx += host.playerVX;
              tvy += host.playerVY;
              const tv = len(tvx, tvy);
              if (tv > seek) {
                tvx *= seek / tv;
                tvy *= seek / tv;
              }
            }
            if (Math.abs(turn) > 0.05) {
              this.sizing.turned += dt;
            }
          } else {
            accel = WARDEN.crossBrake;
          }
        } else if ((pending || ft < WARDEN.ringsFrom) && close) {
          const side = this.orbitDir;
          const toward = clamp((gap - WARDEN.crossCircle) / 200, -1, 1);
          const ax = Math.cos(this.heading);
          const ay = Math.sin(this.heading);
          tvx = (ax * toward - ay * side) * speed * 0.7;
          tvy = (ay * toward + ax * side) * speed * 0.7;
        } else if (pace === 0) {
          accel = WARDEN.crossBrake;
        }
        if (!this.taught && gap < WARDEN.crossGap[0]) {
          const away = this.seekSpeed(host);
          tvx = (-dx / d) * away;
          tvy = (-dy / d) * away;
          accel = WARDEN.openAccel;
        }
        this.huntTimer -= dt;
        if (!host.playerAlive) {
          break;
        }
        if (!this.pattern && this.crossTurn) {
          this.funnel.eligible += dt;
          this.baitT -= dt;
          this.crossWait += dt;
        }
        const ringsWait = this.nextPattern === "rings" && ft < WARDEN.ringsFrom;
        const lineFirst = this.patterns > 0 || this.funnel.offered > 0 || ft >= WARDEN.openNoLine;
        const firstDue =
          this.patterns === 0 && this.spokeBlocks === 0 && ft >= WARDEN.firstPattern && !this.bait;
        const castDue =
          (this.huntTimer <= 0 || firstDue) &&
          ft >= WARDEN.firstPattern &&
          (!this.crossTurn || this.crossWait > WARDEN.crossGiveUp || firstDue);
        const readying =
          this.patterns === 0 &&
          !this.bait &&
          this.funnel.offered > 0 &&
          ft >= WARDEN.firstPattern - WARDEN.castLead &&
          ft < WARDEN.firstPattern;
        if (castDue && ringsWait && !this.crossTurn) {
          this.crossNext();
        } else if ((castDue || readying) && !ringsWait && this.arena && lineFirst) {
          const staged = this.stageCast(host, c, this.nextPattern);
          if (staged === "ready" && castDue) {
            this.crossTurn = false;
            this.startCast(host, c, this.nextPattern);
          } else if (staged === "brake" || staged === "ready") {
            tvx = 0;
            tvy = 0;
            accel = WARDEN.crossBrake;
          } else if (staged === "seek" && this.castSpot) {
            const sx = this.castSpot.x - c.x;
            const sy = this.castSpot.y - c.y;
            const sd = len(sx, sy) || 1;
            const seek = this.seekSpeed(host) * clamp(sd / 160, 0.25, 1);
            tvx = (sx / sd) * seek + host.playerVX;
            tvy = (sy / sd) * seek + host.playerVY;
            accel = WARDEN.openAccel;
          }
        } else if (due && pace === 0) {
          this.stageCrossing(host, c, need);
        } else if (
          due &&
          close &&
          this.funnel.offered === 0 &&
          ft >= WARDEN.openBy &&
          host.time - this.lateAt >= 0.25
        ) {
          this.lateAt = host.time;
          if (this.provesFrom(host, c)) {
            this.stageCrossing(host, c, WARDEN.crossGap[0]);
          }
        }
        break;
      }
      case State.PounceTelegraph: {
        c.telegraph = Math.max(0.001, this.stateTimer);
        accel = 1100;
        const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
        const lock = this.bait?.called ? WARDEN.crossLock : WARDEN.pounceLock;
        if (!this.locked && this.stateTimer > lock) {
          this.pounceX = host.playerX;
          this.pounceY = host.playerY;
          this.heading = approachAngle(
            this.heading,
            Math.atan2(this.pounceY - c.y, this.pounceX - c.x),
            6 * dt,
          );
        } else if (!this.locked) {
          this.locked = true;
          this.lockedAt = host.time;
          const wait = Math.max(0, this.stateTimer, this.holdLeft(host, gap, speed));
          this.lockWait = wait;
          if (
            !this.pounceExit(host, c, this.heading, wait, 0, speed) &&
            this.refuse("pounce", "lock")
          ) {
            this.blockPounce(host, c);
            break;
          }
          if (this.bait?.called && !this.bodyShown(host, c) && this.refuse("pounce", "hidden")) {
            this.blockPounce(host, c);
            break;
          }
          if (this.bait?.called && this.firstCross === 0) {
            this.firstCross = this.bait.cast;
          }
          host.emit({ type: "attackLock", id: c.id });
          this.touchingAt(c);
        }
        if (this.stateTimer <= 0 && (this.tellBroken || !this.front(host, c))) {
          this.cancelPounce(host, c);
          this.enterHunt(host, Math.max(this.huntTimer, WARDEN.tellPostpone));
          this.pounceCd = WARDEN.tellPostpone;
        } else if (this.stateTimer <= 0 && this.ready(host, gap, speed)) {
          if (
            host.time - this.lockedAt > this.lockWait + WARDEN.pathStep &&
            !this.pounceExit(host, c, this.heading, 0, 0, speed) &&
            this.refuse("pounce", "late")
          ) {
            this.blockPounce(host, c);
            break;
          }
          c.telegraph = 0;
          c.vx = Math.cos(this.heading) * speed;
          c.vy = Math.sin(this.heading) * speed;
          this.pounceSpeed = speed;
          this.pounced = true;
          this.state = State.Pounce;
          if (this.bait?.called && !this.bait.released) {
            this.bait.released = true;
            this.funnel.released++;
          }
          this.stateTimer = this.rush;
          host.emit({ type: "bossSurge", id: c.id, kind: "pounce", cast: this.cast });
        }
        break;
      }
      case State.Pounce: {
        if (this.bait?.released && gap < 0) {
          this.bait.touched = true;
        }
        const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
        tvx = Math.cos(this.heading) * speed;
        tvy = Math.sin(this.heading) * speed;
        accel = 4000;
        if (this.stateTimer <= 0) {
          this.endTell();
          this.state = State.Recover;
          this.stateTimer = WARDEN.recoverTime;
        }
        break;
      }
      case State.Recover: {
        accel = 700;
        this.huntTimer -= dt;
        if (this.stateTimer <= 0) {
          this.pounceCd = this.pounced ? WARDEN.pounceCooldown : this.pounceCd;
          this.pounced = false;
          this.state = State.Hunt;
        }
        break;
      }
      case State.CastTelegraph: {
        c.telegraph = Math.max(0, this.stateTimer);
        accel = 900;
        if (this.stateTimer <= 0) {
          c.telegraph = 0;
          c.telegraphKind = 0;
          const pattern = this.casting ?? "rings";
          this.casting = null;
          if (pattern === "spokes") {
            this.startSpokes(host, c);
          } else {
            this.startRings(host, c);
          }
        }
        break;
      }
      case State.Spokes: {
        accel = 900;
        this.heading += this.spinDir * WARDEN.spokeSpin * dt;
        if (!this.pattern) {
          this.enterHunt(host, this.rollHunt(host));
          this.crossNext();
        }
        break;
      }
      case State.Rings: {
        const live = this.liveRings();
        if (live.length === 0) {
          this.enterHunt(host, this.rollHunt(host));
          this.crossNext();
          this.pounceCd = 0;
          break;
        }
        let outer = 0;
        let fired = false;
        for (const ring of live) {
          outer = Math.max(outer, ring.radius);
          fired = fired || ring.phase === ArcPhase.Fire;
        }
        this.orbitAngle += this.orbitDir * WARDEN.orbitSpeed * dt;
        const orbitR = outer + c.r + WARDEN.orbitGap;
        let ox = this.ringX + Math.cos(this.orbitAngle) * orbitR;
        let oy = this.ringY + Math.sin(this.orbitAngle) * orbitR;
        const od = len(ox, oy);
        const lim = host.arenaR - c.r - 6;
        if (od > lim) {
          ox *= lim / od;
          oy *= lim / od;
        }
        const tx = ox - c.x;
        const ty = oy - c.y;
        const td = len(tx, ty);
        const speed = Math.min(this.huntSpeed(host), td * 2.6);
        tvx = td > 0 ? (tx / td) * speed : 0;
        tvy = td > 0 ? (ty / td) * speed : 0;
        accel = 700;
        this.heading = approachAngle(this.heading, Math.atan2(dy, dx), 4 * dt);
        const fromRing = len(host.playerX - this.ringX, host.playerY - this.ringY);
        if (
          fired &&
          this.patterns > 2 &&
          host.playerAlive &&
          fromRing > outer + host.playerR + WARDEN.arcWidth
        ) {
          this.startPounce(host, c, WARDEN.ringPounceTelegraph);
        }
        break;
      }
      case State.Flee: {
        const speed = host.playerTopSpeed * WARDEN.fleeSpeedFactor * haste(host);
        let ax = -dx / d;
        let ay = -dy / d;
        const toCenter = len(c.x, c.y) || 1;
        const edge = host.arenaR - c.r - 160;
        if (toCenter > edge) {
          const w = Math.min(1, (toCenter - edge) / 160);
          ax = ax * (1 - w) + (-c.x / toCenter) * w + (-dy / d) * w * 0.8;
          ay = ay * (1 - w) + (-c.y / toCenter) * w + (dx / d) * w * 0.8;
        }
        const a = Math.atan2(ay, ax) + Math.sin(host.time * 2.6) * 0.7;
        this.heading = approachAngle(this.heading, a, 6 * dt);
        tvx = Math.cos(a) * speed;
        tvy = Math.sin(a) * speed;
        accel = 600;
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
    c.heading = this.heading;
    this.updateCues(host, c);
  }

  owns(id: number): boolean {
    return id === this.id;
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (c.id !== this.id) {
      return true;
    }
    if (this.state !== State.Pounce || this.paid === this.cast) {
      return false;
    }
    const t = host.time;
    const pouncing = this.state === State.Pounce && this.tellCue !== 0;
    const id = pouncing ? this.tellCue : c.id;
    if (this.cue.age(id, t) >= this.budget) {
      this.paid = this.cast;
      return true;
    }
    if (this.bait?.released) {
      this.bait.touched = true;
    }
    const last = this.heldAt.get(id);
    if (last === undefined || t - last > WARDEN.heldGap) {
      this.held++;
      host.emit({ type: "heldBack", id, x: c.x, y: c.y, species: "warden" });
    }
    this.heldAt.set(id, t);
    return false;
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.heldAt.clear();
  }

  private updateCues(host: BossHost, c: Creature): void {
    const t = host.time;
    const v = host.view;
    const z = host.zones;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    this.cue.update(c.id, t, readable(v, z, c.x + Math.cos(toP) * c.r, c.y + Math.sin(toP) * c.r));
    if (this.tellCue !== 0) {
      const ok = this.front(host, c);
      this.cue.update(this.tellCue, t, ok);
      if (!ok && this.state === State.PounceTelegraph) {
        this.tellBroken = true;
      }
    }
  }

  private front(host: BossHost, c: Creature): boolean {
    const x = c.x + Math.cos(this.heading) * c.r;
    const y = c.y + Math.sin(this.heading) * c.r;
    return readable(host.view, host.zones, x, y);
  }

  /** How much longer `ready` will hold the release, with the gap as it is now. */
  private holdLeft(host: BossHost, gap: number, speed: number): number {
    const reach = Math.max(0, gap) / Math.max(1, speed);
    return this.budget - reach - this.cue.age(this.tellCue, host.time);
  }

  private ready(host: BossHost, gap: number, speed: number): boolean {
    const reach = Math.max(0, gap) / Math.max(1, speed);
    return this.cue.age(this.tellCue, host.time) + reach >= this.budget;
  }

  /** Whether a part at (x, y), `b` past its edge, is shown: on screen, clear of the thumbs and the boss bar. */
  private shown(host: BossHost, x: number, y: number, b: number, v = host.view): boolean {
    return (
      x - b >= v.x &&
      x + b <= v.x + v.w &&
      y + b <= v.y + v.h &&
      y - b >= v.y + v.h * WARDEN.hudTop &&
      !underControl(v, host.zones, x, y, b)
    );
  }

  /**
   * Shown now and still shown once a swimmer holding for her line has stopped and the camera's
   * lead has settled back onto it.
   */
  private shownHeld(host: BossHost, x: number, y: number, b: number): boolean {
    return this.shown(host, x, y, b) && this.shown(host, x, y, b, this.heldView(host));
  }

  /**
   * The view once a swimmer holding for her line has stopped and the camera has settled: framing
   * her where she stands and the swimmer together, as the follow camera does, whatever it is
   * showing now.
   */
  private heldView(host: BossHost): ViewRect {
    const v = host.view;
    const at = this.stand;
    if (!at || !host.viewBase) {
      return {
        ...v,
        x: v.x + host.playerStopX - host.playerX - host.playerVX * CAMERA_LEAD,
        y: v.y + host.playerStopY - host.playerY - host.playerVY * CAMERA_LEAD,
      };
    }
    const sx = host.playerStopX;
    const sy = host.playerStopY;
    const zoom = Math.min(v.w, v.h) / host.viewBase;
    const f = this.duelRest(host, at) ?? frameBoss(sx, sy, sx, sy, zoom, v.w, v.h, at);
    const w = v.w / f.zoom;
    const h = v.h / f.zoom;
    return { ...v, x: f.x - w / 2, y: f.y - h / 2, w, h };
  }

  /** The camera's duel rest with the swimmer stopped where it would stop and her standing at `at`. */
  private duelRest(host: BossHost, at: { x: number; y: number; r: number }): CameraRest | null {
    const v = host.view;
    if (!host.viewBase) {
      return null;
    }
    return duelFrame(
      { x: host.playerStopX, y: host.playerStopY, r: host.playerR },
      at,
      Math.min(v.w, v.h) / host.viewBase,
      v.w,
      v.h,
      WARDEN.duelFrom,
      WARDEN.duelFloor,
      usableBox(v.w, v.h, WARDEN.hudTop, host.zones),
      WARDEN.shownPad,
      WARDEN.duelInner,
    );
  }

  /** Her duel frame for standing at `at`, as the camera's offset from the swimmer and zoom scale. */
  private duelFor(
    host: BossHost,
    at: { x: number; y: number; r: number },
  ): { ox: number; oy: number; k: number } | null {
    const rest = this.duelRest(host, at);
    if (!rest || !host.viewBase) {
      return null;
    }
    const v = host.view;
    return {
      ox: rest.x - host.playerStopX,
      oy: rest.y - host.playerStopY,
      k: rest.zoom / (Math.min(v.w, v.h) / host.viewBase),
    };
  }

  duelFrame(): {
    ox: number;
    oy: number;
    k: number;
    x?: number;
    y?: number;
    keep?: HeldKeep;
  } | null {
    const d = this.duel;
    if (d && d.x !== undefined && !this.holding()) {
      return { ox: d.ox, oy: d.oy, k: d.k, keep: d.keep };
    }
    return d;
  }

  keepFrame(): HeldKeep | null {
    return this.lastHost ? this.keepOf(this.lastHost) : null;
  }

  bandBias(): BandBias | null {
    const host = this.lastHost;
    const c = host?.creatureById(this.id);
    if (
      !host ||
      !c?.alive ||
      this.holding() ||
      this.state === State.PounceTelegraph ||
      this.state === State.Pounce
    ) {
      return null;
    }
    return {
      boss: { x: c.x, y: c.y, r: c.r },
      box: this.keepOf(host).box,
      pad: WARDEN.shownPad,
      inner: WARDEN.heldPan.inner,
    };
  }

  /** The camera holds still from her line's offer through its pounce, and through each cast's tell. */
  private holding(): boolean {
    return this.bait ? true : this.state === State.CastTelegraph;
  }

  /** The usable box the camera keeps the swimmer's whole disk inside while she duels. */
  private keepOf(host: BossHost): HeldKeep {
    const v = host.view;
    return { box: usableBox(v.w, v.h, WARDEN.hudTop, host.zones), pad: WARDEN.shownPad };
  }

  /** One step of the held camera: still while both disks keep clear, panning swimmer first ahead of a clip. */
  private panHeld(host: BossHost, c: Creature, dt: number): void {
    const d = this.duel;
    if (!d || d.x === undefined || d.y === undefined || !this.holding()) {
      return;
    }
    const v = host.view;
    const keep = this.keepOf(host);
    d.keep = keep;
    const lead = WARDEN.heldPan.lead;
    const at = holdPan(
      d.x,
      d.y,
      v.w,
      v.h,
      keep,
      {
        x: host.playerX,
        y: host.playerY,
        vx: host.playerHeld ? host.playerVX : (host.playerStopX - host.playerX) / lead,
        vy: host.playerHeld ? host.playerVY : (host.playerStopY - host.playerY) / lead,
        r: host.playerR,
      },
      { x: c.x, y: c.y, r: c.r },
      WARDEN.heldPan,
      dt,
    );
    d.x = at.x;
    d.y = at.y;
  }

  /**
   * Under the swimmer's input as it is now for `span` s (a held stick carries its velocity, as
   * her proofs carry it; a released one coasts to rest), the held camera, panning swimmer first,
   * shows her whole disk at (x, y) in every frame.
   */
  private keepsHer(host: BossHost, x: number, y: number, r: number, span: number): boolean {
    const v = host.view;
    const keep = this.keepOf(host);
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const held = host.playerHeld ?? true;
    const coast =
      sp > 0 ? (2 * len(host.playerStopX - host.playerX, host.playerStopY - host.playerY)) / sp : 0;
    const lim = host.arenaR - host.playerR;
    const n = Math.ceil(span / WARDEN.panStep);
    const dt = span / n;
    const her = { x, y, r };
    const b = r + keep.pad * v.w;
    let at = keepInBox(
      v.x + v.w / 2,
      v.y + v.h / 2,
      v.w,
      v.h,
      keep.box,
      host.playerX,
      host.playerY,
      host.playerR + keep.pad * v.w,
    );
    const hold = held ? Math.min(span, WARDEN.keepHold) : 0;
    for (let i = 0; i <= n; i++) {
      const t = i * dt;
      const th = Math.min(t, hold);
      const u = coast <= 0 ? 0 : (1 - Math.min(1, (t - th) / coast)) ** 2;
      const moving = t < hold;
      let px =
        host.playerX +
        host.playerVX * k * th +
        (t > hold ? (host.playerStopX - host.playerX) * (1 - u) : 0);
      let py =
        host.playerY +
        host.playerVY * k * th +
        (t > hold ? (host.playerStopY - host.playerY) * (1 - u) : 0);
      const vx = moving ? host.playerVX * k : 0;
      const vy = moving ? host.playerVY * k : 0;
      const pd = len(px, py);
      if (pd > lim) {
        px = (px / pd) * lim;
        py = (py / pd) * lim;
      }
      if (i > 0) {
        const sw = { x: px, y: py, vx, vy, r: host.playerR };
        at = holdPan(at.x, at.y, v.w, v.h, keep, sw, her, WARDEN.heldPan, dt);
      }
      if (!this.shown(host, x, y, b, { ...v, x: at.x - v.w / 2, y: at.y - v.h / 2 })) {
        return false;
      }
    }
    return true;
  }

  /**
   * Her front at (x, y) passes the check her called pounce makes, for a swimmer that holds still
   * through her line's charge: shown on the settled view and clear of the thumbs by the slack of
   * her pounce tell.
   */
  private tellHeld(host: BossHost, x: number, y: number): boolean {
    const v = host.view;
    const held = this.heldView(host);
    const slack = WARDEN.zoneSlack * host.playerTopSpeed * crossTell();
    return (
      this.shownHeld(host, x, y, WARDEN.shownPad * v.w) &&
      !underControl(v, host.zones, x, y, slack) &&
      !underControl(held, host.zones, x, y, slack)
    );
  }

  /**
   * Both live disks, hers and the swimmer's, read whole in the view the camera shows now, and so
   * does the swimmer where it comes to rest; that view is the one the camera then holds still.
   */
  private pairSettled(host: BossHost, c: Creature): boolean {
    const pad = WARDEN.shownPad * host.view.w + host.playerR;
    return (
      this.bodyShown(host, c) &&
      this.shown(host, host.playerX, host.playerY, pad) &&
      this.shown(host, host.playerStopX, host.playerStopY, pad)
    );
  }

  /** The camera held still on the view it shows now, as an offset from the swimmer's rest and a zoom scale. */
  private holdView(host: BossHost): {
    ox: number;
    oy: number;
    k: number;
    x: number;
    y: number;
    keep: HeldKeep;
  } | null {
    const v = host.view;
    if (!host.viewBase) {
      return null;
    }
    const x = v.x + v.w / 2;
    const y = v.y + v.h / 2;
    return {
      ox: x - host.playerStopX,
      oy: y - host.playerStopY,
      k: host.viewBase / Math.min(v.w, v.h),
      x,
      y,
      keep: this.keepOf(host),
    };
  }

  /** Her whole body is on the view now, clear of the HUD and the thumbs. */
  private bodyShown(host: BossHost, c: Creature): boolean {
    return this.shown(host, c.x, c.y, WARDEN.shownPad * host.view.w + c.r);
  }

  private tellOpen(host: BossHost, x: number, y: number, tell: number): boolean {
    const v = host.view;
    if (!this.shown(host, x, y, WARDEN.shownPad * v.w)) {
      return false;
    }
    if (host.zones.length === 0) {
      return true;
    }
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const n = Math.ceil(tell / WARDEN.zoneStep);
    for (let i = 0; i <= n; i++) {
      const tau = (tell * i) / n;
      const px = x - host.playerVX * k * tau;
      const py = y - host.playerVY * k * tau;
      if (underControl(v, host.zones, px, py, WARDEN.zoneSlack * top * tau)) {
        return false;
      }
    }
    return true;
  }

  private endTell(): void {
    if (this.tellCue !== 0) {
      this.cue.forget(this.tellCue);
      this.heldAt.delete(this.tellCue);
      this.tellCue = 0;
    }
    this.tellBroken = false;
  }

  private cancelPounce(host: BossHost, c: Creature, reason?: "blocked"): void {
    if (this.state !== State.PounceTelegraph) {
      return;
    }
    this.endTell();
    this.cancelled++;
    c.telegraph = 0;
    c.telegraphKind = 0;
    host.emit(reason ? { type: "tellCancel", id: c.id, reason } : { type: "tellCancel", id: c.id });
  }

  /** A pounce whose way out no longer proves stands down and comes back soon, proven again. */
  private blockPounce(host: BossHost, c: Creature): void {
    this.cancelPounce(host, c, "blocked");
    this.enterHunt(host, Math.max(this.huntTimer, WARDEN.tellPostpone));
    this.pounceCd = WARDEN.tellPostpone;
  }

  private castCancel(
    host: BossHost,
    kind: WardenPattern,
    reason: "blocked" | "covered" | "interrupted",
  ): void {
    host.emit({ type: "bossCast", id: this.id, kind, phase: "cancel", cast: this.cast, reason });
  }

  /**
   * Her body from now: it brakes at `accel` for `wait` seconds, then (when `dash` is set) rushes
   * on `heading` for the pounce and brakes out of it, else keeps braking or orbits. Returned as
   * a path for the exit test, `horizon` seconds long, that strikes only while she pounces: her
   * body does no harm outside one.
   */
  private bodyPath(
    c: Creature,
    wait: number,
    accel: number,
    dash: { heading: number; speed: number } | null,
    horizon: number,
    orbit?: {
      cx: number;
      cy: number;
      r: number;
      angle: number;
      dir: number;
      speed: number;
      lim: number;
    },
  ): VeinExitPath {
    const dt = WARDEN.pathStep;
    const xs = this.pathX;
    const ys = this.pathY;
    let x = c.x;
    let y = c.y;
    let vx = c.vx;
    let vy = c.vy;
    const n = Math.min(xs.length, Math.ceil(horizon / dt));
    for (let i = 0; i < n; i++) {
      const t = (i + 1) * dt;
      let tx = 0;
      let ty = 0;
      let a = accel;
      if (dash && t > wait && t <= wait + this.rush) {
        tx = Math.cos(dash.heading) * dash.speed;
        ty = Math.sin(dash.heading) * dash.speed;
        a = t - dt <= wait ? Number.POSITIVE_INFINITY : 4000;
      } else if (dash && t > wait) {
        a = 700;
      } else if (orbit) {
        const g = orbit.angle + orbit.dir * WARDEN.orbitSpeed * t;
        let ox = orbit.cx + Math.cos(g) * orbit.r;
        let oy = orbit.cy + Math.sin(g) * orbit.r;
        const od = len(ox, oy);
        if (od > orbit.lim) {
          ox *= orbit.lim / od;
          oy *= orbit.lim / od;
        }
        const td = len(ox - x, oy - y);
        const sp = Math.min(orbit.speed, td * 2.6);
        tx = td > 0 ? ((ox - x) / td) * sp : 0;
        ty = td > 0 ? ((oy - y) / td) * sp : 0;
      }
      const ddx = tx - vx;
      const ddy = ty - vy;
      const dl = len(ddx, ddy);
      const step = a * dt;
      if (dl <= step) {
        vx = tx;
        vy = ty;
      } else {
        vx += (ddx / dl) * step;
        vy += (ddy / dl) * step;
      }
      x += vx * dt;
      y += vy * dt;
      xs[i] = x;
      ys[i] = y;
    }
    const from = dash ? wait : Number.POSITIVE_INFINITY;
    const to = from + this.rush;
    return {
      skip: c.id,
      r: c.r,
      horizon: n * dt,
      at: (t, out) => {
        const i = clamp(Math.round(t / dt) - 1, 0, n - 1);
        const strikes = t >= from - dt && t <= to + dt && n > 0;
        out.x = strikes ? xs[i] : Number.POSITIVE_INFINITY;
        out.y = strikes ? ys[i] : Number.POSITIVE_INFINITY;
      },
    };
  }

  /**
   * Whether the swimmer has a way out of a pounce on `heading` released `wait` seconds from
   * now, read for `since` seconds already, with every live arc on the floor in the test.
   */
  private pounceExit(
    host: BossHost,
    c: Creature,
    heading: number,
    wait: number,
    since: number,
    speed: number,
    still = false,
  ): boolean {
    const path = this.bodyPath(
      c,
      wait,
      1100,
      { heading, speed },
      wait + this.rush + WARDEN.recoverTime,
    );
    return wardenExitClear(host, this.burns(), path, since, still);
  }

  private rollHunt(host: BossHost): number {
    return host.rng.range(WARDEN.huntTime[0], WARDEN.huntTime[1]);
  }

  private enterHunt(host: BossHost, time: number): void {
    const c = host.creatureById(this.id);
    if (c) {
      c.telegraph = 0;
      this.heading = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    }
    this.state = State.Hunt;
    this.huntTimer = time;
  }

  private startPounce(host: BossHost, c: Creature, telegraph: number): boolean {
    const px = host.playerX + host.playerVX * 0.25;
    const py = host.playerY + host.playerVY * 0.25;
    const a = Math.atan2(py - c.y, px - c.x);
    if (
      !this.tellOpen(host, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, telegraph) &&
      this.refuse("pounce", "covered")
    ) {
      return false;
    }
    if (this.bait?.called && !this.bodyShown(host, c) && this.refuse("pounce", "hidden")) {
      return false;
    }
    const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
    const gap = len(host.playerX - c.x, host.playerY - c.y) - c.r - host.playerR;
    this.rush = this.bait?.called ? this.crossRush(host, gap) : WARDEN.pounceDuration;
    const wait = Math.max(telegraph, this.budget - Math.max(0, gap) / Math.max(1, speed));
    if (!this.pounceExit(host, c, a, wait, 0, speed) && this.refuse("pounce", "tell")) {
      return false;
    }
    this.state = State.PounceTelegraph;
    this.locked = false;
    this.cast++;
    this.stateTimer = telegraph;
    this.pounceX = px;
    this.pounceY = py;
    this.endTell();
    this.serial++;
    this.tellCue = -3000 - this.serial;
    this.cue.start(this.tellCue, Math.max(host.time, this.resumedAt));
    c.telegraph = telegraph;
    c.telegraphKind = WARDEN_TELEGRAPH.pounce;
    host.emit({
      type: "bossTelegraph",
      id: c.id,
      kind: "surge",
      x: c.x,
      y: c.y,
      tx: this.pounceX,
      ty: this.pounceY,
      attack: "pounce",
      cast: this.cast,
    });
    return true;
  }

  private startCast(host: BossHost, c: Creature, pattern: WardenPattern): void {
    this.cast++;
    this.duel = this.holdView(host);
    host.emit({ type: "bossCast", id: c.id, kind: pattern, phase: "tell", cast: this.cast });
    this.state = State.CastTelegraph;
    this.stateTimer = WARDEN.castTelegraph;
    this.casting = pattern;
    c.telegraph = WARDEN.castTelegraph;
    c.telegraphKind = pattern === "spokes" ? WARDEN_TELEGRAPH.spokes : WARDEN_TELEGRAPH.rings;
    this.nextPattern = pattern === "spokes" ? "rings" : "spokes";
  }

  /**
   * Stages a cast like her line: she cues it only from where her whole disk reads in the view the
   * camera holds and a quiet preflight of the cast proves from there; otherwise she seeks such a
   * spot, bearing by bearing; if none proves she goes back to hunting with nothing owed.
   */
  private stageCast(
    host: BossHost,
    c: Creature,
    pattern: WardenPattern,
  ): "ready" | "brake" | "seek" | "none" {
    if (host.time - this.castCheckAt < WARDEN.castCheck) {
      return this.castBrake ? "brake" : this.castSpot ? "seek" : "none";
    }
    this.castCheckAt = host.time;
    this.castBrake = false;
    if (this.castViable(host, c, pattern)) {
      this.castStale = [];
      if (len(c.vx, c.vy) > WARDEN.castStill) {
        this.castSpot = {
          x: c.x,
          y: c.y,
          b: Math.atan2(c.y - host.playerStopY, c.x - host.playerStopX),
        };
        this.castBrake = true;
        return "brake";
      }
      this.castSpot = null;
      return "ready";
    }
    const spot = this.castSpot;
    if (spot && len(spot.x - c.x, spot.y - c.y) <= WARDEN.crossSlack) {
      this.castStale.push(spot.b);
    }
    this.castSpot = spot && this.keepsGoal(host, c, spot) ? spot : this.castSpotNear(host, c);
    if (!this.castSpot) {
      this.castStale = [];
      this.huntTimer =
        host.time - this.startT < WARDEN.ringsFrom ? WARDEN.crossRetry : this.rollHunt(host);
      this.crossNext();
      return "none";
    }
    return "seek";
  }

  /**
   * She keeps the bearing she seeks while its standoff (at her current gap from the swimmer, as
   * a fresh pick would place it) is still legal (inside the glass, shown in the view the camera
   * holds) and she is closing on it, until she is within the slack of it; only then does she look
   * for another. Where she casts from is still proven where she stands.
   */
  private keepsGoal(
    host: BossHost,
    c: Creature,
    spot: { x: number; y: number; b: number; d?: number },
  ): boolean {
    const d0 = len(c.x - host.playerStopX, c.y - host.playerStopY) - c.r - host.playerR;
    const at = c.r + host.playerR + clamp(d0, WARDEN.castGap[0], WARDEN.castGap[1]);
    spot.x = host.playerStopX + Math.cos(spot.b) * at;
    spot.y = host.playerStopY + Math.sin(spot.b) * at;
    const d = len(spot.x - c.x, spot.y - c.y);
    const closing = spot.d === undefined || d < spot.d;
    spot.d = d;
    if (d <= WARDEN.crossSlack || !closing || len(spot.x, spot.y) > host.arenaR - c.r) {
      return false;
    }
    this.stand = { x: spot.x, y: spot.y, r: c.r };
    return this.shown(
      host,
      spot.x,
      spot.y,
      WARDEN.shownPad * host.view.w + c.r,
      this.heldView(host),
    );
  }

  /** The nearest standoff around the swimmer, not yet tried, from which her whole disk would read once the camera frames her there. */
  private castSpotNear(host: BossHost, c: Creature): { x: number; y: number; b: number } | null {
    const own = Math.atan2(c.y - host.playerStopY, c.x - host.playerStopX);
    const d0 = len(c.x - host.playerStopX, c.y - host.playerStopY) - c.r - host.playerR;
    const g = clamp(d0, WARDEN.castGap[0], WARDEN.castGap[1]);
    const at = c.r + host.playerR + g;
    const pad = WARDEN.shownPad * host.view.w + c.r;
    for (let k = 0; k < WARDEN.crossBearings; k++) {
      const side = k % 2 === 1 ? 1 : -1;
      const b = own + (k === 0 ? 0 : side * Math.ceil(k / 2)) * (TAU / WARDEN.crossBearings);
      if (this.castStale.some((s) => Math.abs(wrapAngle(s - b)) < 0.3)) {
        continue;
      }
      const x = host.playerStopX + Math.cos(b) * at;
      const y = host.playerStopY + Math.sin(b) * at;
      if (len(x, y) > host.arenaR - c.r) {
        continue;
      }
      this.stand = { x, y, r: c.r };
      if (this.shown(host, x, y, pad, this.heldView(host))) {
        return { x, y, b };
      }
    }
    return null;
  }

  /** A quiet preflight: her whole disk reads in the view shown now, which the camera holds through the cue, and the cast proves from where she stands. */
  private castViable(host: BossHost, c: Creature, pattern: WardenPattern): boolean {
    if (!this.bodyShown(host, c) || !this.keepsHer(host, c.x, c.y, c.r, WARDEN.castTelegraph)) {
      return false;
    }
    this.quiet = true;
    const draws = host.rng.save();
    try {
      if (pattern === "spokes") {
        return this.spokePlan(host, c, WARDEN.castTelegraph) !== null;
      }
      const rx = this.ringX;
      const ry = this.ringY;
      this.ringX = host.playerX;
      this.ringY = host.playerY;
      const ok = this.planRings(host, c, this.tier(c)) !== null;
      this.ringX = rx;
      this.ringY = ry;
      return ok || this.spokePlan(host, c, WARDEN.castTelegraph) !== null;
    } finally {
      this.quiet = false;
      host.rng.restore(draws);
    }
  }

  /** Her spoke fan, `lead` seconds from now, as the swimmer holding its stick meets it. */
  private spokePlan(
    host: BossHost,
    c: Creature,
    lead: number,
  ): { angle: number; spin: number } | null {
    const n = WARDEN.spokeCount[this.tier(c)];
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const charge = Math.max(WARDEN.spokeCharge, arcBudget(host)) + lead;
    const fire = WARDEN.spokeFire * (host.mods?.hazardLifeMult ?? 1);
    const turn = this.patterns % 2 === 0 ? 1 : -1;
    return this.spokeFan(host, c, n, toPlayer + Math.PI / n, turn, charge, fire);
  }

  private startSpokes(host: BossHost, c: Creature, from?: WardenPattern): void {
    const arena = this.arena;
    if (!arena) {
      this.enterHunt(host, this.rollHunt(host));
      return;
    }
    const n = WARDEN.spokeCount[this.tier(c)];
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const charge = Math.max(WARDEN.spokeCharge, arcBudget(host));
    const fire = WARDEN.spokeFire * (host.mods?.hazardLifeMult ?? 1);
    const turn = this.patterns % 2 === 0 ? 1 : -1;
    const fan = this.spokeFan(host, c, n, toPlayer + Math.PI / n, turn, charge, fire);
    if (!fan) {
      const opening = host.time - this.startT < WARDEN.ringsFrom;
      this.castCancel(host, from ?? "spokes", "blocked");
      this.enterHunt(host, opening ? WARDEN.crossRetry : WARDEN.enragedHunt);
      this.nextPattern = from === "rings" || opening ? "spokes" : "rings";
      if (opening && ++this.spokeBlocks % 2 === 0 && this.patterns > 0) {
        this.crossNext();
      }
      return;
    }
    this.spinDir = fan.spin;
    const ids: Array<number> = [];
    for (let i = 0; i < n; i++) {
      ids.push(
        arena.arcs.add({
          shape: ArcShape.Spoke,
          owner: this.id,
          immune: this.id,
          cx: c.x,
          cy: c.y,
          angle: fan.angle + (i / n) * TAU,
          spin: this.spinDir * WARDEN.spokeSpin,
          inner: c.r + 10,
          outer: WARDEN.spokeLength,
          charge,
          fire,
          fade: 0.3,
          width: WARDEN.arcWidth,
          shrink: 0.25,
          residue: 1,
          seed: host.rng.next() * 1000,
        }).id,
      );
    }
    for (const id of ids) {
      this.castOf.set(id, this.cast);
    }
    this.releaseMinions(host, c, toPlayer + Math.PI / n, n);
    this.pattern = "spokes";
    this.patterns++;
    this.state = State.Spokes;
    host.emit({
      type: "bossCast",
      id: c.id,
      kind: "spokes",
      phase: "fire",
      cast: this.cast,
      ...(from && from !== "spokes" ? { from } : null),
      arcs: ids,
    });
  }

  /**
   * The fan to cast: the one aimed between the swimmer's spokes when its way out proves fresh
   * and the spokes near her are shown, else the first other turn of it that does. Null when
   * none does.
   */
  private spokeFan(
    host: BossHost,
    c: Creature,
    n: number,
    aim: number,
    turn: number,
    charge: number,
    fire: number,
  ): { angle: number; spin: number } | null {
    const live = this.burns();
    const path = this.bodyPath(c, 0, 900, null, EXIT_HORIZON);
    const wedge = TAU / n;
    const steps = WARDEN.spokeTries;
    let refused = false;
    for (const spin of [turn, -turn]) {
      for (let k = 0; k < steps; k++) {
        const j = k % 2 === 0 ? k / 2 : -(k + 1) / 2;
        const angle = aim + (j / steps) * wedge;
        const why = this.spokeVerdict(host, c, n, angle, spin, charge, fire, live, path);
        if (why === null) {
          if (k > 0 || spin !== turn) {
            this.refuse("spokes", "retried");
          }
          return { angle, spin };
        }
        if (!refused) {
          refused = true;
          if (!this.refuse("spokes", why)) {
            return { angle, spin };
          }
        }
      }
    }
    this.refuse("spokes", "vetoed");
    return null;
  }

  private spokeVerdict(
    host: BossHost,
    c: Creature,
    n: number,
    angle: number,
    spin: number,
    charge: number,
    fire: number,
    live: ReadonlyArray<Burn>,
    path: VeinExitPath,
  ): "covered" | "tell" | null {
    const burns = live.slice();
    const bearing = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    let lo: ArcGeom | null = null;
    let hi: ArcGeom | null = null;
    let loD = Number.POSITIVE_INFINITY;
    let hiD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      const arc: ArcGeom = {
        shape: ArcShape.Spoke,
        ax: 0,
        ay: 0,
        bx: 0,
        by: 0,
        cx: c.x,
        cy: c.y,
        angle: angle + (i / n) * TAU,
        spin: spin * WARDEN.spokeSpin,
        inner: c.r + 10,
        outer: WARDEN.spokeLength,
        radius: 0,
        closeSpeed: 0,
        minRadius: 0,
        gapAngle: 0,
        gapHalf: 0,
        width: WARDEN.arcWidth,
      };
      burns.push({ arc, from: charge, to: charge + fire });
      const diff = wrapAngle(arc.angle + arc.spin * charge - bearing);
      if (diff >= 0 && diff < hiD) {
        hiD = diff;
        hi = arc;
      } else if (diff < 0 && -diff < loD) {
        loD = -diff;
        lo = arc;
      }
    }
    const reach = host.playerTopSpeed * (charge + WARDEN.pounceLock) + host.playerR;
    const pad = WARDEN.arcWidth + WARDEN.shownPad * host.view.w;
    for (const arc of [lo, hi]) {
      if (!arc) {
        continue;
      }
      const g = arc.angle + arc.spin * charge;
      const u = clamp(
        (host.playerX - c.x) * Math.cos(g) + (host.playerY - c.y) * Math.sin(g),
        arc.inner,
        arc.outer,
      );
      const x = c.x + Math.cos(g) * u;
      const y = c.y + Math.sin(g) * u;
      if (len(x - host.playerX, y - host.playerY) < reach && !this.shown(host, x, y, pad)) {
        return "covered";
      }
    }
    const pockets: Array<number> = [];
    for (let k = 0; k < n; k++) {
      pockets.push(angle + ((k + 0.5) / n) * TAU);
    }
    return this.pocketRide(host, c, pockets, spin * WARDEN.spokeSpin, charge + fire, burns, path)
      ? null
      : "tell";
  }

  /**
   * Whether the swimmer, after a fresh reaction, can ride one of the fan's pockets through its
   * whole charge and fire: she swims to the pocket's middle at some distance from the hub and
   * turns with it, never faster than she can swim, clear of every spoke, her body and the rest.
   */
  private pocketRide(
    host: BossHost,
    c: { x: number; y: number; r: number },
    pockets: Array<number>,
    spin: number,
    until: number,
    burns: ReadonlyArray<Burn>,
    path: VeinExitPath,
  ): boolean {
    const pr = host.playerR;
    const top = host.playerTopSpeed;
    const hubD = len(c.x, c.y);
    const d0 = len(host.playerX - c.x, host.playerY - c.y);
    const radii = [d0, c.r + pr * 2.5, c.r + pr * 4, c.r + pr * 6].filter(
      (rho) =>
        rho >= c.r + pr * 1.5 &&
        Math.abs(spin) * rho <= top * WARDEN.pocketPace &&
        hubD + rho <= host.arenaR - pr,
    );
    const bearing = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    pockets.sort((a, b) => Math.abs(wrapAngle(a - bearing)) - Math.abs(wrapAngle(b - bearing)));
    for (const phi0 of pockets) {
      for (const rho of radii) {
        const plan = (x: number, y: number, t: number, out: { x: number; y: number }): void => {
          const phi = phi0 + spin * t;
          const px = c.x + Math.cos(phi) * rho;
          const py = c.y + Math.sin(phi) * rho;
          out.x = (-Math.sin(phi) * rho * spin + (px - x) * 3) / top;
          out.y = (Math.cos(phi) * rho * spin + (py - y) * 3) / top;
        };
        if (wardenRideClear(host, burns, path, plan, until + EXIT_AFTER, 0)) {
          return true;
        }
      }
    }
    return false;
  }

  private startRings(host: BossHost, c: Creature): void {
    const arena = this.arena;
    if (!arena) {
      this.enterHunt(host, this.rollHunt(host));
      return;
    }
    const tier = this.tier(c);
    const pr = host.playerR;
    this.ringX = host.playerX + host.playerVX * 0.12;
    this.ringY = host.playerY + host.playerVY * 0.12;
    const plan = this.planRings(host, c, tier);
    if (!plan) {
      this.ringFallbacks++;
      this.nextPattern = "rings";
      this.startSpokes(host, c, "rings");
      return;
    }
    this.lane = plan.lane;
    this.laneArcs = plan.rings.map(
      (ring) =>
        arena.arcs.add({
          shape: ArcShape.Ring,
          owner: this.id,
          cx: this.ringX,
          cy: this.ringY,
          radius: ring.radius,
          closeSpeed: WARDEN.ringClose[tier],
          minRadius: Math.max(24, pr * 0.3),
          gapAngle: ring.gapAngle,
          gapHalf: ring.gapHalf,
          charge: ring.charge,
          fire: ring.fire,
          fade: 0.3,
          width: WARDEN.arcWidth,
          shrink: 0.25,
          residue: 2,
          seed: host.rng.next() * 1000,
        }).id,
    );
    for (const id of this.laneArcs) {
      this.castOf.set(id, this.cast);
    }
    this.orbitAngle = Math.atan2(c.y - this.ringY, c.x - this.ringX);
    this.orbitDir = host.rng.sign();
    this.releaseMinions(host, c, this.orbitAngle + Math.PI, 3);
    this.pattern = "rings";
    this.patterns++;
    this.state = State.Rings;
    host.emit({
      type: "bossCast",
      id: c.id,
      kind: "rings",
      phase: "fire",
      cast: this.cast,
      arcs: this.laneArcs.slice(),
    });
  }

  /**
   * Whether a ring set may open: its first gap shown, and the lane's swim proven fresh: after
   * a touch reaction the swimmer heads for each gap, waits in it until its ring has passed,
   * and swims on, clear of every ring, her orbit either way round, and every live arc.
   */
  /**
   * A ring cast holds only if one straight full-throw heading at its displayed first opening,
   * taken after a fresh `ringReact` with the held stick carried, clears every ring of the cast,
   * everything live and her orbit, and still does aimed `ringAim` either side: no DASH, no wait,
   * no hidden stop and no second turn.
   */
  private ringVerdict(
    host: BossHost,
    c: Creature,
    tier: number,
    rings: ReadonlyArray<LaneRing>,
  ): "covered" | "tell" | null {
    const first = rings[0];
    if (!this.openingShown(host, first)) {
      return "covered";
    }
    const burns = this.burns();
    let outer = 0;
    for (const ring of rings) {
      outer = Math.max(outer, ring.radius);
      burns.push({
        arc: {
          shape: ArcShape.Ring,
          ax: 0,
          ay: 0,
          bx: 0,
          by: 0,
          cx: this.ringX,
          cy: this.ringY,
          angle: 0,
          spin: 0,
          inner: 0,
          outer: 0,
          radius: ring.radius,
          closeSpeed: WARDEN.ringClose[tier],
          minRadius: Math.max(24, host.playerR * 0.3),
          gapAngle: ring.gapAngle,
          gapHalf: ring.gapHalf,
          width: WARDEN.arcWidth,
        },
        from: ring.charge,
        to: ring.charge + ring.fire,
      });
    }
    let until = 0;
    for (const ring of rings) {
      until = Math.max(until, ring.charge + ring.fire);
    }
    until = Math.min(PATH_SPAN, until);
    const aim = this.openingAim(host, first);
    const clear = outer + 2 * host.playerR;
    const since = (host.touch ? VEIN_EXIT.reactTouch : VEIN_EXIT.react) - WARDEN.ringReact;
    const orbit = {
      cx: this.ringX,
      cy: this.ringY,
      r: outer + c.r + WARDEN.orbitGap,
      angle: Math.atan2(c.y - this.ringY, c.x - this.ringX),
      dir: 1,
      speed: this.huntSpeed(host),
      lim: host.arenaR - c.r - 6,
    };
    for (const dir of [1, -1]) {
      orbit.dir = dir;
      const path = this.bodyPath(c, 0, 700, null, until, orbit);
      for (const err of [0, -WARDEN.ringAim, WARDEN.ringAim]) {
        const ux = Math.cos(aim + err);
        const uy = Math.sin(aim + err);
        const plan = (x: number, y: number, _t: number, o: { x: number; y: number }): void => {
          const on = len(x - this.ringX, y - this.ringY) < clear;
          o.x = on ? ux : 0;
          o.y = on ? uy : 0;
        };
        if (!wardenRideClear(host, burns, path, plan, until, since)) {
          return "tell";
        }
      }
    }
    return null;
  }

  /**
   * Whether the swimmer, after a fresh reaction, can swim a ring lane: head for each gap, wait
   * in it until its ring has passed, and swim on, clear of everything in `burns`.
   */
  private laneRide(
    host: BossHost,
    lane: RingLane,
    burns: ReadonlyArray<Burn>,
    path: VeinExitPath,
    until: number,
  ): boolean {
    const top = host.playerTopSpeed;
    const near = host.playerR * 0.5;
    let at = 1;
    let stop = 0;
    const plan = (x: number, y: number, t: number, out: { x: number; y: number }): void => {
      let q = lane.path[Math.min(at, lane.path.length - 1)];
      const s0 = lane.stops[stop];
      const atStop = s0 !== undefined && len(q.x - s0.x, q.y - s0.y) < 0.5;
      if (len(q.x - x, q.y - y) < near) {
        if (atStop && t < s0.pass) {
          q = { x: s0.x, y: s0.y };
        } else {
          if (atStop) {
            stop++;
          }
          at = Math.min(at + 1, lane.path.length - 1);
          q = lane.path[at];
        }
      }
      const dx = q.x - x;
      const dy = q.y - y;
      const d = len(dx, dy);
      const k = d > 1e-6 ? Math.min(1, d / (top * 0.15)) / d : 0;
      out.x = dx * k;
      out.y = dy * k;
    };
    return wardenRideClear(host, burns, path, plan, until, 0, (LANE.margin * 0.75) / host.playerR);
  }

  private planRings(
    host: BossHost,
    c: Creature,
    tier: number,
  ): { rings: Array<LaneRing>; lane: RingLane } | null {
    const pr = host.playerR;
    const n = WARDEN.ringCount[tier];
    const base = pr * WARDEN.ringBase + WARDEN.ringBaseAdd;
    const spacing = pr * WARDEN.ringSpacing + WARDEN.ringSpacingAdd;
    const fire = WARDEN.ringFire * (host.mods?.hazardLifeMult ?? 1);
    const start = host.rng.angle();
    if (!this.quiet) {
      this.ringSets.attempted[tier]++;
    }
    const sets: Array<{ offsets: Array<number>; widen: number }> = [];
    for (let s = 0; s < WARDEN.ringAuthored; s++) {
      sets.push({ offsets: this.gapOffsets(host, n), widen: 1 });
    }
    const lined = new Array<number>(n).fill(0);
    sets.push({ offsets: lined, widen: 1 }, { offsets: lined, widen: WARDEN.ringWiden });
    let refused = false;
    for (const set of sets) {
      for (let k = 0; k < LANE.rotations; k++) {
        const g0 = start + (k / LANE.rotations) * TAU;
        const rings = set.offsets.map((o, i) => {
          const radius = base + spacing * i;
          return {
            radius,
            gapAngle: g0 + o,
            gapHalf: Math.min(
              WARDEN.ringGapMax,
              clamp((pr * WARDEN.ringGapPlayer) / radius, WARDEN.ringGapMin, WARDEN.ringGapMax) *
                set.widen,
            ),
            charge: Math.max(WARDEN.ringCharge, arcBudget(host)) + WARDEN.ringStagger * i,
            fire,
          };
        });
        if (!this.openingShown(host, rings[0])) {
          continue;
        }
        const why = this.ringVerdict(host, c, tier, rings);
        if (why === null) {
          if (refused) {
            this.refuse("rings", "retried");
          }
          if (!this.quiet) {
            this.ringSets.admitted[tier]++;
            if (set.offsets === lined) {
              this.ringSets.lined[tier]++;
            }
            if (set.widen > 1) {
              this.ringSets.widened[tier]++;
            }
          }
          return { rings, lane: this.straightLane(host, rings) };
        }
        if (!refused) {
          refused = true;
          this.refuse("rings", why);
        }
      }
    }
    if (refused) {
      this.refuse("rings", "vetoed");
    }
    return null;
  }

  /** The heading from the swimmer at the centre of a ring's displayed opening. */
  private openingAim(host: BossHost, ring: LaneRing): number {
    return Math.atan2(
      this.ringY + Math.sin(ring.gapAngle) * ring.radius - host.playerY,
      this.ringX + Math.cos(ring.gapAngle) * ring.radius - host.playerX,
    );
  }

  /** The way she shows: one straight swim at the first opening, let go once past the outermost ring. */
  private straightLane(host: BossHost, rings: ReadonlyArray<LaneRing>): RingLane {
    const aim = this.openingAim(host, rings[0]);
    const reach = Math.max(...rings.map((r) => r.radius)) + 2 * host.playerR;
    return {
      stops: [],
      slack: 0,
      path: [
        { x: host.playerX, y: host.playerY },
        { x: host.playerX + Math.cos(aim) * reach, y: host.playerY + Math.sin(aim) * reach },
      ],
    };
  }

  /** The first opening and both its shoulders read on the view, clear of the HUD and the thumbs. */
  private openingShown(host: BossHost, first: LaneRing | undefined): boolean {
    if (!first) {
      return false;
    }
    const pad = WARDEN.arcWidth + WARDEN.shownPad * host.view.w;
    for (const a of [
      first.gapAngle,
      first.gapAngle - first.gapHalf,
      first.gapAngle + first.gapHalf,
    ]) {
      const x = this.ringX + Math.cos(a) * first.radius;
      const y = this.ringY + Math.sin(a) * first.radius;
      if (!this.shown(host, x, y, pad)) {
        return false;
      }
    }
    return true;
  }

  private gapOffsets(host: BossHost, n: number): Array<number> {
    const out = [0];
    let gap = 0;
    let turn = host.rng.sign();
    for (let i = 1; i < n; i++) {
      gap += turn * host.rng.range(WARDEN.ringGapTurn[0], WARDEN.ringGapTurn[1]);
      out.push(gap);
      if (host.rng.chance(0.35)) {
        turn = -turn;
      }
    }
    return out;
  }

  private liveRings(): Array<Arc> {
    const out: Array<Arc> = [];
    if (!this.arena) {
      return out;
    }
    for (const a of this.arena.arcs.arcs) {
      if (a.owner === this.id && a.shape === ArcShape.Ring && a.phase !== ArcPhase.Done) {
        if (a.phase !== ArcPhase.Fade) {
          out.push(a);
        }
      }
    }
    return out;
  }

  private releaseMinions(host: BossHost, c: Creature, around: number, slots: number): void {
    const def = CORTEX_SPECIES.wardenGlia;
    const room = WARDEN.minionCap - host.countAlive(def.id);
    const count = Math.min(host.rng.int(WARDEN.minionCount[0], WARDEN.minionCount[1]), room);
    for (let i = 0; i < count; i++) {
      const a = around + ((i % slots) / slots) * TAU + host.rng.range(-0.25, 0.25);
      const ratio = host.rng.range(WARDEN.minionRatio[0], WARDEN.minionRatio[1]);
      const r = Math.max(def.bodyDiameter * 0.3, host.playerR * ratio);
      const m = host.spawnCreature(
        def,
        c.x + Math.cos(a) * (c.r + r),
        c.y + Math.sin(a) * (c.r + r),
        r,
        0,
      );
      const speed = host.rng.range(160, 240);
      m.vx = Math.cos(a) * speed;
      m.vy = Math.sin(a) * speed;
    }
  }

  /**
   * Every live arc the swimmer has to escape. Her bait link is the room's own, but it never
   * hurts the swimmer: its safety is kept apart from its use as her bait, so it is no wall.
   */
  private burns(): Array<Burn> {
    return liveBurns(this.arena ? this.arena.arcs.arcs : []);
  }

  vetoesArc(arc: Arc): boolean {
    return this.fizzle.has(arc.id);
  }

  allowPlayerHit(arc: Arc): boolean {
    if (!this.fizzle.has(arc.id)) {
      return true;
    }
    this.fizzle.delete(arc.id);
    this.fizzled++;
    arc.phase = ArcPhase.Fade;
    arc.t = 0;
    return false;
  }

  playerHit(arc: Arc): void {
    const cast = this.castOf.get(arc.id);
    if (cast === undefined) {
      return;
    }
    const n = (this.castHits.get(cast) ?? 0) + 1;
    this.castHits.set(cast, n);
    this.landed[Math.min(n, 3) - 1]++;
    this.recheckCast = cast;
  }

  /**
   * A hit has thrown the swimmer off the pocket or lane her cast was proven on. As her
   * invulnerability ends, the cast's remaining arcs are proven again, fresh, from where she
   * is: the pocket ride between the spokes left, or a lane through the rings she is still
   * inside. If none exists, each of them passes her without harm, fading as it touches.
   */
  private recheck(host: BossHost, c: Creature, cast: number): void {
    const all = this.arena?.arcs.arcs ?? [];
    const left = all.filter(
      (a) =>
        this.castOf.get(a.id) === cast &&
        !a.hitPlayer &&
        (a.phase === ArcPhase.Charge || a.phase === ArcPhase.Fire),
    );
    if (left.length === 0 || !host.playerAlive) {
      return;
    }
    this.rechecks++;
    const burns = this.burns();
    let until = 0;
    for (const b of burns) {
      if (left.some((a) => a === b.arc)) {
        until = Math.max(until, b.to);
      }
    }
    until = Math.min(until, PATH_SPAN);
    const path = this.bodyPath(c, 0, 700, null, 0);
    let ok: boolean;
    if (left[0].shape === ArcShape.Spoke) {
      const a0 = left[0];
      const angles = left.map((a) => a.angle).sort((x, y) => x - y);
      const pockets = angles.map((g, i) => {
        const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + TAU;
        return (g + next) / 2;
      });
      ok = this.pocketRide(
        host,
        { x: a0.cx, y: a0.cy, r: a0.inner - 10 },
        pockets,
        a0.spin,
        until,
        burns,
        path,
      );
    } else {
      const d = len(host.playerX - left[0].cx, host.playerY - left[0].cy);
      const inside = left.filter((a) => a.radius > d).sort((x, y) => x.radius - y.radius);
      if (inside.length === 0) {
        ok = wardenExitClear(host, burns, path, 0);
      } else {
        const a0 = inside[0];
        const { blockers, slows } = laneObstacles(host);
        const lane = planRingLane({
          cx: a0.cx,
          cy: a0.cy,
          px: host.playerX,
          py: host.playerY,
          pr: host.playerR,
          speed: host.playerTopSpeed * LANE.speedFrac,
          reversal: host.reversal,
          reaction: host.touch ? VEIN_EXIT.reactTouch : LANE.reaction,
          arenaR: host.arenaR,
          closeSpeed: a0.closeSpeed,
          minRadius: a0.minRadius,
          width: a0.width,
          rings: inside.map((a) => ({
            radius: a.radius,
            gapAngle: a.gapAngle,
            gapHalf: a.gapHalf,
            charge: a.phase === ArcPhase.Charge ? Math.max(0, a.charge - a.t) : 0,
            fire: a.phase === ArcPhase.Charge ? a.fire : Math.max(0, a.fire - a.t),
          })),
          blockers,
          slows,
        });
        ok = lane !== null && this.laneRide(host, lane, burns, path, until);
      }
    }
    if (!ok) {
      this.recheckFails++;
      for (const a of left) {
        this.fizzle.add(a.id);
      }
    }
  }

  private crossNext(): void {
    this.crossTurn = true;
    this.crossWait = 0;
    this.crossTries = 0;
    this.baitT = Math.min(this.baitT, WARDEN.crossAfterCast);
  }

  private castNext(): void {
    this.crossTurn = false;
    this.crossTries = 0;
    this.huntTimer = Math.min(this.huntTimer, WARDEN.crossToCast);
  }

  /** The smallest gap, with her on `bearing` toward the swimmer, at which her framed crossing proves; -1 if none. */
  private proveGap(host: BossHost, c: Creature, bearing: number, framed = true): number {
    const held = framed || host.viewBase !== undefined;
    const ux = Math.cos(bearing);
    const uy = Math.sin(bearing);
    const pad = WARDEN.shownPad * host.view.w;
    const half = c.r + host.playerR + WARDEN.crossReach;
    for (let g = WARDEN.crossGap[0]; g <= WARDEN.crossGap[1]; g += WARDEN.crossStep) {
      const at = c.r + host.playerR + g;
      const x = host.playerStopX - ux * at;
      const y = host.playerStopY - uy * at;
      this.stand = { x, y, r: c.r };
      if (!this.shownHeld(host, x, y, pad + c.r)) {
        this.sizing.why.off++;
        if (held) {
          return -1;
        }
      }
      const mx = x + ux * (c.r + g * WARDEN.crossAt);
      const my = y + uy * (c.r + g * WARDEN.crossAt);
      if (
        !this.shownHeld(host, mx - uy * half, my + ux * half, pad) ||
        !this.shownHeld(host, mx + uy * half, my - ux * half, pad)
      ) {
        this.sizing.why.lend++;
      }
      if (
        held &&
        (!this.shownHeld(host, mx - uy * half, my + ux * half, pad) ||
          !this.shownHeld(host, mx + uy * half, my - ux * half, pad) ||
          !this.tellHeld(host, x + ux * c.r, y + uy * c.r))
      ) {
        this.sizing.why.line++;
        continue;
      }
      if (!this.clearAlong(host, c, x, y, ux, uy, g)) {
        this.sizing.why.body++;
        continue;
      }
      this.proofs++;
      if (this.ghostProves(host, c, x, y, ux, uy, g)) {
        return g;
      }
      this.sizing.why.exit++;
    }
    return -1;
  }

  /**
   * Her locked pounce from (x, y), `g` from a swimmer that lets go now, leaves it a proven way
   * out; and still does from `crossMargin` nearer, so the room's drift over the line's charge
   * does not take the offer back at her lock.
   */
  private ghostProves(
    host: BossHost,
    c: Creature,
    x: number,
    y: number,
    ux: number,
    uy: number,
    g: number,
  ): boolean {
    const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
    const heading = Math.atan2(uy, ux);
    const rush = this.rush;
    let ok = true;
    for (const m of [0, WARDEN.crossMargin]) {
      const at = Math.max(0, g - m);
      const wait = WARDEN.crossLock + Math.max(0, this.budget - crossTell() - at / speed);
      const ghost: Creature = { ...c, x: x + ux * (g - at), y: y + uy * (g - at), vx: 0, vy: 0 };
      this.rush = this.crossRush(host, at);
      if (!this.pounceExit(host, ghost, heading, wait, 0, speed, true)) {
        ok = false;
        break;
      }
    }
    this.rush = rush;
    return ok;
  }

  /** A crossing rush lasts until her front has reached the far side of where the swimmer stood. */
  private crossRush(host: BossHost, gap: number): number {
    const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
    return Math.max(
      WARDEN.pounceDuration,
      (Math.max(0, gap) + 2 * host.playerR) / Math.max(1, speed),
    );
  }

  /** Her own stopping point, if a crossing staged from it now proves for this swimmer held still until lock. */
  private proveHere(
    host: BossHost,
    c: Creature,
  ): { x: number; y: number; g: number; here: boolean } | null {
    const sp = len(c.vx, c.vy);
    const slide = (sp * sp) / (2 * WARDEN.crossBrake);
    const x = c.x + (sp > 0 ? (c.vx / sp) * slide : 0);
    const y = c.y + (sp > 0 ? (c.vy / sp) * slide : 0);
    const d = len(host.playerStopX - x, host.playerStopY - y) || 1;
    const g = d - c.r - host.playerR;
    if (g < WARDEN.crossGap[0] || g > WARDEN.crossGap[1]) {
      return null;
    }
    const ux = (host.playerStopX - x) / d;
    const uy = (host.playerStopY - y) / d;
    const pad = WARDEN.shownPad * host.view.w;
    const half = c.r + host.playerR + WARDEN.crossReach;
    const mx = x + ux * (c.r + g * WARDEN.crossAt);
    const my = y + uy * (c.r + g * WARDEN.crossAt);
    this.stand = { x, y, r: c.r };
    if (
      !this.shownHeld(host, x, y, pad + c.r) ||
      !this.shownHeld(host, mx - uy * half, my + ux * half, pad) ||
      !this.shownHeld(host, mx + uy * half, my - ux * half, pad) ||
      !this.shownHeld(host, x + ux * c.r, y + uy * c.r, pad) ||
      !this.tellHeld(host, x + ux * c.r, y + uy * c.r)
    ) {
      return null;
    }
    if (!this.clearAlong(host, c, x, y, ux, uy, g)) {
      return null;
    }
    if (!this.ghostProves(host, c, x, y, ux, uy, g)) {
      return null;
    }
    return { x, y, g, here: true };
  }

  /**
   * Sizes her next offer to this swimmer: on her current bearing if it proves, else on the
   * nearest other bearing around the swimmer, so a room that cannot give one axis gives another.
   */
  private crossSpot(
    host: BossHost,
    c: Creature,
  ): { x: number; y: number; g: number; here: boolean } | null {
    if (this.follow) {
      return this.followOn(host, c);
    }
    if (host.time - this.spotAt < 0.25) {
      return this.spot;
    }
    this.spotAt = host.time;
    const here = this.proveHere(host, c);
    if (here && !this.stale(Math.atan2(host.playerStopY - here.y, host.playerStopX - here.x))) {
      this.spot = here;
      this.sizing.found++;
      this.sizing.here++;
      return here;
    }
    const own = Math.atan2(host.playerStopY - c.y, host.playerStopX - c.x);
    const ways: Array<number> = [];
    for (let k = 0; k < WARDEN.crossBearings; k++) {
      const side = k % 2 === 1 ? 1 : -1;
      const b = own + (k === 0 ? 0 : side * Math.ceil(k / 2)) * (TAU / WARDEN.crossBearings);
      if (!this.stale(b)) {
        ways.push(b);
      }
    }
    const reach = ways.map((b) => this.reachIn(host, c, b));
    const order = ways.map((_, i) => i).sort((i, j) => reach[i] - reach[j]);
    const tries = this.spotB === null ? [] : [this.spotB];
    for (const i of order) {
      tries.push(ways[i]);
    }
    for (const b of tries) {
      const g = this.proveGap(host, c, b, true);
      if (g >= 0) {
        return this.settleSpot(host, c, b, g, true);
      }
    }
    this.follow = {
      tries: tries.slice(0, WARDEN.crossFollow + (this.spotB === null ? 0 : 1)),
      at: 0,
    };
    if (this.spot?.here) {
      this.spot = null;
    }
    return this.followOn(host, c);
  }

  /** Her search among standoffs the camera must follow her to frame, at most `crossProofs` exit proofs a frame. */
  private followOn(
    host: BossHost,
    c: Creature,
  ): { x: number; y: number; g: number; here: boolean } | null {
    const follow = this.follow!;
    const spent = this.proofs;
    while (follow.at < follow.tries.length && this.proofs - spent < WARDEN.crossProofs) {
      const b = follow.tries[follow.at++];
      const g = this.proveGap(host, c, b, false);
      if (g >= 0) {
        this.follow = null;
        return this.settleSpot(host, c, b, g, false);
      }
    }
    if (follow.at < follow.tries.length) {
      return this.spot;
    }
    this.follow = null;
    this.spotAt = host.time;
    this.spot = null;
    this.spotB = null;
    this.sizing.none++;
    return null;
  }

  /** How soon she reaches a standoff on bearing `b` at her present gap, the swimmer holding its course. */
  private reachIn(host: BossHost, c: Creature, b: number): number {
    const d0 = len(host.playerX - c.x, host.playerY - c.y) - c.r - host.playerR;
    const at = c.r + host.playerR + clamp(d0, WARDEN.crossGap[0], WARDEN.crossGap[1]);
    const sx = host.playerStopX - Math.cos(b) * at - c.x;
    const sy = host.playerStopY - Math.sin(b) * at - c.y;
    const vx = host.playerVX;
    const vy = host.playerVY;
    const v = this.seekSpeed(host);
    const a = vx * vx + vy * vy - v * v;
    const k = sx * vx + sy * vy;
    const d2 = sx * sx + sy * sy;
    if (Math.abs(a) < 1e-6) {
      return k < 0 ? d2 / (-2 * k) : Number.POSITIVE_INFINITY;
    }
    const disc = k * k - a * d2;
    if (disc < 0) {
      return Number.POSITIVE_INFINITY;
    }
    const r = Math.sqrt(disc);
    const t0 = (-k - r) / a;
    const t1 = (-k + r) / a;
    const t = Math.min(
      t0 >= 0 ? t0 : Number.POSITIVE_INFINITY,
      t1 >= 0 ? t1 : Number.POSITIVE_INFINITY,
    );
    return t;
  }

  /** How fast she makes for a standoff: in her opening up to `openSeek` of the swimmer's top speed. */
  private seekSpeed(host: BossHost): number {
    const speed = this.huntSpeed(host);
    return host.time - this.startT < WARDEN.ringsFrom
      ? Math.max(speed, host.playerTopSpeed * WARDEN.openSeek * haste(host))
      : speed;
  }

  private settleSpot(
    host: BossHost,
    c: Creature,
    b: number,
    g: number,
    framed: boolean,
  ): { x: number; y: number; g: number; here: boolean } {
    const at = c.r + host.playerR + g;
    this.spot = {
      x: host.playerStopX - Math.cos(b) * at,
      y: host.playerStopY - Math.sin(b) * at,
      g,
      here: false,
    };
    this.spotB = b;
    this.spotAt = host.time;
    this.sizing.found++;
    if (!framed) {
      this.sizing.unframed++;
    }
    if (this.sizing.gaps.length < 400) {
      this.sizing.gaps.push(g);
    }
    return this.spot;
  }

  /**
   * Stages her crossing line across her approach: square to the bearing from her to the swimmer,
   * between them, wider than both their bodies, every point of it on screen and clear of the
   * thumbs. It never touches the swimmer; it charges for the swimmer to read and choose, then
   * lights, and her pounce is called at the swimmer.
   */
  private stageCrossing(host: BossHost, c: Creature, need: number): boolean {
    const arena = this.arena;
    if (!arena || c.r < host.edibleR) {
      return false;
    }
    this.funnel.checks++;
    const fire = crossTell() + this.budget + WARDEN.crossTail;
    const no = this.funnel.geometry;
    if (
      this.patterns === 0 &&
      this.funnel.offered > 0 &&
      host.time - this.startT > WARDEN.openLastOffer
    ) {
      no.time++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      return false;
    }
    if (need <= 0) {
      no.far++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      return false;
    }
    const sp = len(c.vx, c.vy);
    const slide = (sp * sp) / (2 * WARDEN.crossBrake);
    const ox = c.x + (sp > 0 ? (c.vx / sp) * slide : 0);
    const oy = c.y + (sp > 0 ? (c.vy / sp) * slide : 0);
    const d = len(host.playerStopX - ox, host.playerStopY - oy) || 1;
    const room = d - c.r - host.playerR;
    if (room < need - WARDEN.crossSlack) {
      no.near++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      return false;
    }
    const ux = (host.playerStopX - ox) / d;
    const uy = (host.playerStopY - oy) / d;
    const half = c.r + host.playerR + WARDEN.crossReach;
    const pad = WARDEN.shownPad * host.view.w;
    const g = Math.atan2(uy, ux);
    if (!this.pairSettled(host, c)) {
      no.hidden++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      return false;
    }
    this.stand = { x: ox, y: oy, r: c.r };
    if (
      !this.shownHeld(host, ox, oy, pad + c.r) ||
      !this.keepsHer(host, ox, oy, c.r, WARDEN.crossCharge + crossTell()) ||
      !this.tellHeld(host, ox + Math.cos(g) * c.r, oy + Math.sin(g) * c.r)
    ) {
      no.hidden++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      this.reframeUntil = host.time + WARDEN.crossReframe;
      return false;
    }
    let ax = 0;
    let ay = 0;
    let bx = 0;
    let by = 0;
    let framed = false;
    let clear = false;
    for (const at of WARDEN.crossAlong) {
      const mx = ox + ux * (c.r + room * at);
      const my = oy + uy * (c.r + room * at);
      ax = mx - uy * half;
      ay = my + ux * half;
      bx = mx + uy * half;
      by = my - ux * half;
      if (
        !this.shownHeld(host, ax, ay, pad) ||
        !this.shownHeld(host, bx, by, pad) ||
        !this.shownHeld(host, mx, my, pad)
      ) {
        continue;
      }
      framed = true;
      if (this.lineClear(host, ax, ay, bx, by, WARDEN.crossCharge + fire)) {
        clear = true;
        break;
      }
    }
    if (!framed) {
      no.hidden++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      this.reframeUntil = host.time + WARDEN.crossReframe;
      return false;
    }
    if (!clear) {
      no.body++;
      this.funnel.noGeometry++;
      this.baitT = 0.25;
      return false;
    }
    const arc = arena.arcs.add({
      shape: ArcShape.Line,
      owner: this.id,
      bait: this.id,
      ax,
      ay,
      bx,
      by,
      charge: WARDEN.crossCharge,
      fire: fire + this.crossRush(host, room),
      fade: 0.3,
      width: WARDEN.arcWidth,
      seed: host.rng.range(0, 1000),
    });
    this.funnel.offered++;
    this.duel = this.holdView(host);
    this.lineB = g;
    this.awayB = null;
    if (this.funnel.firstOffer < 0) {
      this.funnel.firstOffer = host.time - this.startT;
    }
    this.bait = {
      arc: arc.id,
      cast: 0,
      called: false,
      released: false,
      crossed: false,
      touched: false,
      x: 0,
      y: 0,
    };
    host.emit({ type: "bossBait", id: c.id, arc: arc.id, phase: "offer" });
    return true;
  }

  /**
   * Her crossing settles with its rush: a fresh crossing of the lit line on a rush that missed
   * the swimmer pays; a rush that caught the swimmer, or never crossed, pays nothing. If she
   * gives the pounce up before the rush she stands down and the line goes out.
   */
  private settleBait(host: BossHost, c: Creature): void {
    const bait = this.bait;
    if (!bait) {
      return;
    }
    const arc = this.arena?.arcs.get(bait.arc);
    const live =
      arc !== undefined && (arc.phase === ArcPhase.Charge || arc.phase === ArcPhase.Fire);
    if (!bait.called) {
      if (!live || this.state !== State.Hunt || c.r < host.edibleR) {
        this.standDown(host, c, live ? "interrupted" : "lost");
      } else if (arc && !this.lineClear(host, arc.ax, arc.ay, arc.bx, arc.by, 0, 0)) {
        this.standDown(host, c, "body");
      }
      return;
    }
    if (this.state === State.PounceTelegraph || this.state === State.Pounce) {
      return;
    }
    if (!bait.released) {
      this.funnel.vetoed++;
      this.funnel.offReasons[`after:${this.lastRefusal}`] =
        (this.funnel.offReasons[`after:${this.lastRefusal}`] ?? 0) + 1;
      this.standDown(host, c, "vetoed");
      return;
    }
    if (live) {
      arc.phase = ArcPhase.Fade;
      arc.t = 0;
    }
    this.bait = null;
    this.turnAway(host);
    this.castNext();
    if (!bait.crossed) {
      return;
    }
    if (this.paid === bait.cast || bait.touched) {
      this.funnel.landed++;
      return;
    }
    this.pay(host, c, bait.arc, bait.x, bait.y);
  }

  /** No neuron or web lies on her line, nor drifts onto it within `span` seconds: it is never drawn through a body. */
  private lineClear(
    host: BossHost,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    span = 0,
    margin: number = WARDEN.arcWidth + WARDEN.crossBodyPad,
  ): boolean {
    let clear = true;
    host.forEachCreature((o) => {
      if (
        !clear ||
        !o.alive ||
        o.id === this.id ||
        (o.species.behavior !== "arclink" && o.species.behavior !== "anchor")
      ) {
        return;
      }
      for (let t = 0; t <= span + 1e-6; t += 0.25) {
        if (segDist(ax, ay, bx, by, o.x + o.vx * t, o.y + o.vy * t) < o.r + margin) {
          clear = false;
          return;
        }
      }
    });
    return clear;
  }

  /** Her pounce from where she will stop, at whatever gap that leaves, proves for the swimmer held still. */
  private provesFrom(host: BossHost, c: Creature): boolean {
    const sp = len(c.vx, c.vy);
    const slide = (sp * sp) / (2 * WARDEN.crossBrake);
    const x = c.x + (sp > 0 ? (c.vx / sp) * slide : 0);
    const y = c.y + (sp > 0 ? (c.vy / sp) * slide : 0);
    const d = len(host.playerStopX - x, host.playerStopY - y) || 1;
    const g = d - c.r - host.playerR;
    if (g < WARDEN.crossGap[0]) {
      return false;
    }
    const ux = (host.playerStopX - x) / d;
    const uy = (host.playerStopY - y) / d;
    this.proofs++;
    return this.ghostProves(host, c, x, y, ux, uy, g);
  }

  /** Some place between her at (x, y) and the swimmer `g` beyond where her line lies clear of every body. */
  private clearAlong(
    host: BossHost,
    c: Creature,
    x: number,
    y: number,
    ux: number,
    uy: number,
    g: number,
  ): boolean {
    const half = c.r + host.playerR + WARDEN.crossReach;
    for (const at of WARDEN.crossAlong) {
      const mx = x + ux * (c.r + g * at);
      const my = y + uy * (c.r + g * at);
      if (this.lineClear(host, mx - uy * half, my + ux * half, mx + uy * half, my - ux * half)) {
        return true;
      }
    }
    return false;
  }

  /** In her opening, her next line comes from a new angle. */
  private turnAway(host: BossHost): void {
    this.taught = true;
    this.awayB = host.time - this.startT < WARDEN.ringsFrom ? this.lineB : null;
    this.spot = null;
    this.spotB = null;
    this.follow = null;
    this.spotAt = Number.NEGATIVE_INFINITY;
  }

  /** A bearing her opening still turns away from. */
  private stale(b: number): boolean {
    return this.awayB !== null && Math.abs(wrapAngle(b - this.awayB)) < WARDEN.crossNewAngle;
  }

  private standDown(host: BossHost, c: Creature, reason: string): void {
    const bait = this.bait;
    if (!bait) {
      return;
    }
    const arc = this.arena?.arcs.get(bait.arc);
    if (arc && (arc.phase === ArcPhase.Charge || arc.phase === ArcPhase.Fire)) {
      arc.phase = ArcPhase.Fade;
      arc.t = 0;
    }
    this.bait = null;
    this.turnAway(host);
    this.baitT = Math.max(this.baitT, WARDEN.crossRetry);
    this.crossTries++;
    if (this.crossTries >= WARDEN.crossTries) {
      this.castNext();
    }
    host.emit({ type: "bossBait", id: c.id, arc: bait.arc, phase: "standDown", reason });
  }

  /** The arcs her body already overlaps as her pounce locks; crossing them is no new crossing. */
  private touchingAt(c: Creature): void {
    this.lockTouch.clear();
    for (const a of this.arena?.arcs.arcs ?? []) {
      if (arcContact(a, c.x, c.y).d < a.width + c.r * ARC_HITBOX.creature) {
        this.lockTouch.add(a.id);
      }
    }
  }

  /** A fresh crossing of her own lit line on her committed rush, at pace, where the swimmer sees it. */
  private crossing(host: TwistHost, c: Creature, arc: Arc, x: number, y: number): boolean {
    if (
      !this.bait ||
      arc.id !== this.bait.arc ||
      !this.bait.released ||
      this.state !== State.Pounce ||
      arc.phase !== ArcPhase.Fire ||
      this.lockTouch.has(arc.id) ||
      !readable(host.view, host.zones, x, y)
    ) {
      return false;
    }
    const into = ((x - c.x) * c.vx + (y - c.y) * c.vy) / (len(x - c.x, y - c.y) || 1);
    return into >= this.pounceSpeed * WARDEN.crossPace;
  }

  onArcHit(host: TwistHost, c: Creature, arc: Arc, x: number, y: number): void {
    if (!c.alive) {
      return;
    }
    if (this.bait && this.crossing(host, c, arc, x, y)) {
      this.bait.crossed = true;
      this.bait.x = x;
      this.bait.y = y;
      this.funnel.crossed++;
      return;
    }
    this.passiveZaps++;
    host.emit({ type: "bossZap", id: c.id, arc: arc.id, paid: false, x, y });
  }

  /** The payment for a crossing whose rush missed: she jolts and shrinks, and the swimmer grows a little. */
  private pay(host: BossHost, c: Creature, arc: number, x: number, y: number): void {
    this.zaps++;
    this.funnel.paid++;
    if (this.zaps === 1) {
      this.funnel.firstPaid = host.time - this.startT;
    }
    if (this.zaps === 6) {
      this.funnel.sixthPaid = host.time - this.startT;
    }
    const lost = Math.min(this.startA * WARDEN.baitLoss, c.r * c.r - 1);
    c.r = Math.sqrt(c.r * c.r - lost);
    const credit = Math.min(
      this.entryA * WARDEN.baitCredit,
      this.entryA * WARDEN.creditCap - this.paidArea,
    );
    if (credit > 0) {
      this.paidArea += credit;
      this.owed += credit;
    }
    c.stun = Math.max(c.stun, WARDEN.zapStun);
    const kx = c.x - x;
    const ky = c.y - y;
    const kd = len(kx, ky) || 1;
    c.vx = (kx / kd) * WARDEN.zapKick;
    c.vy = (ky / kd) * WARDEN.zapKick;
    c.telegraph = 0;
    host.emit({ type: "bossZap", id: c.id, arc, paid: true, cast: this.cast, x, y });
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x, y, self: true, lost });
  }

  /**
   * Her crossing pounce from its lock to the end of its rush, as the teaching cues read it: the
   * time it locked, her line, and whether it is the fight's first crossing to lock.
   */
  crossCue(): { at: number; arc: number; first: boolean } | null {
    const bait = this.bait;
    if (
      !bait?.called ||
      !this.locked ||
      (this.state !== State.PounceTelegraph && this.state !== State.Pounce)
    ) {
      return null;
    }
    return { at: this.lockedAt, arc: bait.arc, first: bait.cast === this.firstCross };
  }

  /** Neurons and their links' bodies do the swimmer no harm while she is fought. */
  harmlessBody(c: Creature): boolean {
    return harmlessInFight(c);
  }

  /** A scheduled room link waits unless the swimmer keeps a way out with it and everything live. */
  admitLink(ax: number, ay: number, bx: number, by: number, charge: number, fire: number): boolean {
    const host = this.lastHost;
    const c = host?.creatureById(this.id);
    if (!host || !c || !c.alive) {
      return true;
    }
    const link: ArcGeom = {
      shape: ArcShape.Line,
      ax,
      ay,
      bx,
      by,
      cx: 0,
      cy: 0,
      angle: 0,
      spin: 0,
      inner: 0,
      outer: 0,
      radius: 0,
      closeSpeed: 0,
      minRadius: 0,
      gapAngle: 0,
      gapHalf: 0,
      width: SYNAPSE.width,
    };
    const burns = [...this.burns(), { arc: link, from: charge, to: charge + fire }];
    const path = this.bodyPath(c, 0, 700, null, charge + fire);
    return wardenExitClear(host, burns, path, 0);
  }
}

export const WARDEN_BOSS: BossDef = {
  species: "warden",
  title: "THE WARDEN",
  subtitle: "microglia prime",
  radius: WARDEN.radius,
  barColor: 0x8f_7f_e8,
  labelColor: 0xb9_a8_ff,
  partColor: 0x5c_e6_ff,
  partEmptyColor: 0x2a_20_58,
  feast: true,
  create: (host, x, y) => new WardenBoss(host, x, y),
};
