import { BEHAVIORS, HUNT_ALERT, HUNT_CHASE, initBehaviorState } from "./behaviors.ts";
import type { BehaviorContext, GroupInfo, Steer } from "./behaviors.ts";
import type { ApexBoss, BossHost, BossParts } from "./boss.ts";
import { bossDef } from "./bosses.ts";
import {
  CARD_AFTER_PICK,
  DEBUT,
  Director,
  FIRST_GAP,
  FIRST_HOLD,
  FIRST_SAG,
  FIRST_SETTLE,
  PICK_AFTER_CARD,
  STAGED,
  debutRatio,
  firstOf,
  CARD_WAIT,
  gateOf,
  isHunter,
} from "./director.ts";
import { DISH_PRESSURE, chaseSpeed, dishCap, vortexRange } from "./dishPressure.ts";
import { DishThreats, reversalOf } from "./dishThreats.ts";
import { veinAttack } from "./veinBehaviors.ts";
import { veinExitClear, veinReact, veinRouteTaken } from "./veinExit.ts";
import { exitClear, rideClear } from "./exitTest.ts";
import { VeinThreats } from "./veinThreats.ts";
import { ARC_HITBOX, ArcPhase, arcContact, arcTouches } from "./arcs.ts";
import { cortexArenaOf } from "./cortex/arena.ts";
import { CortexThreats, cortexThreatsOf } from "./cortex/threats.ts";
import { Feast } from "./feast.ts";
import { feedPaceGain } from "./feedPace.ts";
import { inView, touchesView, underControl } from "./threatGate.ts";
import type { StageThreats, ThreatHost } from "./threatGate.ts";
import type { DirectorHost } from "./director.ts";
import type { HitCredit, SimEvent } from "./events.ts";
import { approachAngle, clamp, clamp01, len, TAU, wrapAngle } from "./math.ts";
import { applyRunMods, NEUTRAL_MODS } from "./meta/modifiers.ts";
import type { RunModifiers } from "./meta/modifiers.ts";
import { newMutationState } from "./mutationState.ts";
import type { MutationState, VirionState } from "./mutationState.ts";
import { MUTATIONS, mutationById, rollDraft, rollEvolutions, stackOf } from "./mutations.ts";
import { composeOpening } from "./opening.ts";
import type { MutationDef, Stacks } from "./mutations.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { coastDistance, slideOnDish, stepPlayerVelocity, topSpeed } from "./player.ts";
import {
  coneAccel,
  mouthOf,
  PULSE,
  pulseAccel,
  pulseReach,
  stepPulseFlow,
} from "./rotiferPulse.ts";
import type { PulseVec } from "./rotiferPulse.ts";
import type { RunCarry } from "./progression.ts";
import { Rng, hashString } from "./rng.ts";
import { SPECIES, bodyRadius, isApex, isBossPart, speciesById } from "./species.ts";
import { STAGES, stageById, viewSpan } from "./stages.ts";
import { CHEMOTAXIS_BASE_RANGE, CHEMOTAXIS_REACH, deriveStats } from "./stats.ts";
import type { PlayerStats } from "./stats.ts";
import { TUNING } from "./tuning.ts";
import { TWISTS } from "./twists.ts";
import type { StageTwist, TwistHost, Vec2 } from "./twists.ts";
import type {
  BehaviorId,
  Creature,
  DashPlan,
  SimInput,
  SpeciesDef,
  StageDef,
  StagePhase,
  ViewRect,
  ViewZone,
} from "./types.ts";
import { ProcLog, TrailingLoss } from "./procLog.ts";
import { WeaveTracker } from "./weave.ts";
import type { WeaveProbe, WeaveReject, WeaveSettle } from "./weave.ts";

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  mass: number;
  alive: boolean;
  capsid: number;
  maxCapsid: number;
  invuln: number;
  facing: number;
  lungeActive: number;
  lungeInvuln: number;
  lungeCharges: number;
  lungeCd: number;
  lungeCdFrom: number;
  lungeDirX: number;
  lungeDirY: number;
  xp: number;
  level: number;
  tier: number;
  frenzy: number;
  frenzyT: number;
  eatsSinceRegen: number;
  dormantUsed: boolean;
  onWall: boolean;
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aimT: number;
}

export interface AllyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  targetId: number;
  angle: number;
  /** A Hive unit carrying a catch home. */
  loaded?: boolean;
}

/** One Hive trip: where it was sent, how long it has been out or coming back, and what it carries. */
export interface HiveTrip {
  state: "home" | "out" | "back";
  t: number;
  cx: number;
  cy: number;
  dirX: number;
  dirY: number;
  pounce: boolean;
  catches: number;
  cargo: number;
}

/** Lysogeny's one host: where the planted cell was, what it pays on your return, and what a phase boundary settles. */
export interface LysoHost {
  state: "none" | "unripe" | "ripe";
  x: number;
  y: number;
  r: number;
  carry: number;
  owed: number;
  phase: StagePhase;
  /** You have swum clear of it since planting; only then does swimming through it pay. */
  away: boolean;
  /** When it was planted and when it ripened, and how far you were (in your radii) when it did. */
  at: number;
  ripeAt: number;
  ripeDist: number;
  openAt: number;
}

export interface RunStats {
  eaten: number;
  maxFrenzy: number;
  grazes: number;
  hitsTaken: number;
  lunges: number;
  pounces: number;
  maxRadius: number;
  bossesDevoured: number;
  timeAlive: number;
  stagesCleared: number;
}

export interface SimOptions {
  seed: number;
  stageId?: string;
  view?: ViewRect;
  carry?: RunCarry;
  mods?: RunModifiers;
  blocked?: ReadonlySet<string>;
  /** Blocked Evolutions that still join an Evolution menu that would otherwise be short or all DASH. */
  reserve?: ReadonlySet<string>;
  finalStage?: boolean;
  /** Keep the proc log (default on); off only to prove the log changes nothing. */
  procLog?: boolean;
}

/** What the sim knows about a meal as it resolves. */
interface MealFacts {
  /** A clone or swarm cell ate it. */
  helper: boolean;
  /** Singularity pulled it. */
  pulled: boolean;
  /** Your own meal during a Lunge. */
  pounce: boolean;
  /** The first such meal of that Lunge. */
  firstPounce: boolean;
  /** At least MT.chain.bigMeal of your radius before the meal. */
  big: boolean;
  /** An ordinary creature, not spill, an Apex or a boss part. */
  ordinary: boolean;
  /** At least MT.payload.bigMeal of your radius before the meal. */
  payloadBig: boolean;
  /** Your radius before the meal. */
  preR: number;
  /** A Chain virion shrank it. */
  kid: boolean;
  /** A Chain virion's hit is what turned it edible. */
  chainFlip: boolean;
}

/** Chain Lysis's verdict on a meal: the two that roll, then the three that never do. */
type ChainRule = "ruleFirstPounce" | "ruleBig" | "ruleNoHelper" | "ruleNoKid" | "ruleNotEligible";

const SPILL_LIFETIME = 14;
/** Shrink sources held to the secondary-shrink budget. */
const CAPPED_SHRINK: ReadonlySet<string> = new Set(["chain", "spore", "tail"]);

/** Bodies that are never ordinary food for a helper or a fork: Colony nodules and buds, Cortex anchors and sparks. */
const NOT_ORDINARY: ReadonlySet<string> = new Set(["nodule", "bud", "arclink", "spark"]);

function blankCreature(species: SpeciesDef): Creature {
  return {
    id: 0,
    species,
    alive: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 1,
    spawnR: 1,
    heading: 0,
    age: 0,
    stun: 0,
    edible: false,
    pounceable: false,
    mode: 0,
    timer: 0,
    timer2: 0,
    turn: 0,
    curve: 0,
    wander: Number.NaN,
    wallTimer: 0,
    groupId: 0,
    tx: 0,
    ty: 0,
    shedAcc: 0,
    lastGraze: 0,
    grazeArmed: false,
    lastSporeHit: 0,
    bonded: false,
    telegraph: 0,
    telegraphKind: 0,
    alert: 0,
    lifetime: Infinity,
    noCull: false,
    recycled: false,
    shotLife: 0,
    parentId: 0,
    slot: 0,
    phase: 0,
    vortex: 0,
  };
}
const SPILL_PICKUP_DELAY = 0.55;
const SELF_HEADING: ReadonlySet<BehaviorId> = new Set<BehaviorId>([
  "patrol",
  "lumber",
  "lunger",
  "shooter",
  "antibody",
]);

const PULSE_MOUTH: PulseVec = { x: 0, y: 0 };
const PULSE_PULL: PulseVec = { x: 0, y: 0 };
/** A displacement under this speed (u/s) is not reported as moving the player. */
const PULL_FELT = 1;

/**
 * The HUD band, the alert mark (its height over the body and half its own height, as shares), the inset the body
 * keeps from the view's sides, the margin it keeps while read and the extra room its held place keeps (as shares of
 * the view's width), and the look a card needs.
 */
const CARD_CLEAR = {
  hud: 0.25,
  mark: 1.3,
  markH: 0.03,
  inset: 0.03,
  edge: 0.02,
  room: 0.05,
  look: 0.3,
};

export class Sim {
  readonly seed: number;
  readonly stage: StageDef;
  readonly arenaR: number;
  readonly rng: Rng;
  readonly mods: RunModifiers;
  readonly blocked: ReadonlySet<string>;
  readonly reserve: ReadonlySet<string>;
  finalStage: boolean;
  private readonly worldRng: Rng;
  private readonly draftRng: Rng;
  private readonly director: Director;
  time = 0;
  phase: StagePhase = "feed";
  phaseTimer = 0;
  readonly creatures: Array<Creature> = [];
  private readonly pool: Array<Creature> = [];
  private readonly byId = new Map<number, Creature>();
  private nextId = 1;
  /** Where each mutation effect came from. */
  readonly procs: ProcLog;
  /** Bodies a Chain virion shrank: eating one never rolls Chain again. */
  private readonly chainKids = new Set<number>();
  /** Bodies a Chain virion's hit turned edible (too big just before it, edible just after), so the proc log can tell flips from hits. */
  private readonly chainFlips = new Set<number>();
  /** When each body last lost mass to a shrink or drain: a flip that soon after is the shrink's. */
  private readonly shrunkAt = new Map<number, number>();
  /** Cells Lytic Payload shrank since the last edibility pass: their flips never count toward the growth ripple. */
  private readonly payloadFlipped = new Set<number>();
  /** Biomass a bud's or the Hive's return paid since the last edibility pass: flips only it caused never trigger a proc. */
  private budPaid = 0;
  /** The claim you just ate yourself, so the pup's drop of it is not logged twice. */
  private pupWon = 0;
  /** First-sight trial: real flips the pup could not see yet, and when; and the claim it marked from one. */
  private readonly pupSight = new Map<number, { at: number; shrunk: boolean }>();
  private pupSightId = 0;
  /** Outgrowth Rush: cells that just turned edible on screen, and when; and the ones already primed once. */
  private readonly rushFlips = new Map<number, { at: number; assisted: boolean }>();
  private readonly rushDone = new Set<number>();
  /** Per-body trailing windows of secondary shrink (see MT.shrinkCap). */
  private readonly shrinkWindows = new Map<number, TrailingLoss>();
  /** The Lunge whose first meal has been eaten (run.lunges at the time). */
  private pounceDash = -1;
  private nextGroup = 1;
  private readonly groups = new Map<number, GroupInfo>();
  readonly player: PlayerState;
  readonly stacks: Stacks = new Map();
  stats: PlayerStats;
  readonly picked: Array<string> = [];
  score = 0;
  readonly run: RunStats = {
    eaten: 0,
    maxFrenzy: 0,
    grazes: 0,
    hitsTaken: 0,
    lunges: 0,
    pounces: 0,
    maxRadius: 0,
    bossesDevoured: 0,
    timeAlive: 0,
    stagesCleared: 0,
  };
  private events: Array<SimEvent> = [];
  private readonly seenThreats = new Set<string>();
  private readonly introduced = new Map<string, number>();
  private readonly stagedDebuts = new Map<string, number>();
  private readonly stagedExamples = new Map<string, number>();
  private lastCard = Number.NEGATIVE_INFINITY;
  private readonly readableSince = new Map<number, number>();
  private readonly enterSpots = new Map<number, Vec2>();
  private lastPick = Number.NEGATIVE_INFINITY;
  private lastDebut = Number.NEGATIVE_INFINITY;
  /** When each threat class's card showed, and its example. */
  private readonly cards = new Map<string, { id: number; at: number }>();
  /** Seconds a level-up draft keeps class cards away: Infinity while one is open or due, else its floor left. */
  private draftQuiet = 0;
  private readonly entrants = new Map<string, { id: number; seen: number; moved: number }>();
  private readonly firstTold = new Set<string>();
  private lastFirstTell = Number.NEGATIVE_INFINITY;
  private lastFirstTold = "";
  private lastAnnounced = "";
  private lastThreatDebut = Number.NEGATIVE_INFINITY;
  private readonly placed = new Set<number>();
  private readonly handKinds = new Set<string>();
  private announcedPlaced = false;
  view: ViewRect;
  private controlZones: ReadonlyArray<ViewZone> = [];
  private viewV: Vec2 = { x: 0, y: 0 };
  private viewAt: { x: number; y: number; t: number } | null = null;
  private cardCheck: ((c: Creature) => boolean) | null = null;
  /** The DASH outcome the body showed at the end of the last step, which the next press buys unless re-aimed. */
  shown: DashPlan | null = null;
  private shownAt = -Infinity;
  boss: ApexBoss | null = null;
  private feast: Feast | null = null;
  readonly twist: StageTwist | null;
  readonly drift: Vec2 = { x: 0, y: 0 };
  readonly pulseFlow: Vec2 = { x: 0, y: 0 };
  private scaledBody: Creature | null = null;
  private scaledK = 1;
  /** The rotifer whose inhale last fed `pulseFlow`, and the one whose vortex pulls the player this step. */
  private pulseFrom = 0;
  private vortexFrom = 0;
  private touchInput = false;
  private readonly flowTmp: Vec2 = { x: 0, y: 0 };
  private levelOffset = 0;
  pendingLevels = 0;
  readonly clones: Array<AllyState> = [];
  readonly spores: Array<AllyState> = [];
  godMode = false;
  fadeShots = true;
  graceEnabled = true;
  /** When she first reached the stage's first feed wave edge in this feed, if she has. */
  private bankedAt = Number.POSITIVE_INFINITY;
  grazeHolding = false;
  private readonly weaveTracker = new WeaveTracker();
  /** Arcs cast at her (a Warden cast or a feed link across her route), with the attack each belongs to. */
  private readonly weaveArcs = new Map<number, string>();
  /** Weave: each firing arc's collision-frame record of her pass, kept until its final verdict. */
  private readonly weaveArcLatch = new Map<
    number,
    { gap: number; touched: boolean; vetoed: boolean; paced: boolean; immune: boolean }
  >();
  private readonly weaveThreats = new Set<string>();
  private readonly weaveAttacks = new Set<string>();
  private readonly weaveOut: Array<WeaveSettle> = [];
  openingIds: ReadonlyArray<number> = [];
  private prevEdibleR = 0;
  private readonly steer: Steer = { ax: 0, ay: 0, cap: 0 };
  private lastLungePressed = false;
  readonly mut: MutationState = newMutationState();
  readonly virions: Array<VirionState> = [];
  /** Hive's three units: home in formation, out to the patch along your heading, or back with what they caught. */
  readonly swarm: Array<AllyState> = [];
  /** The cell a bot pilot is going for, if one drives the sim; read only by the proc log. */
  pilotTargetId = 0;
  readonly hive: HiveTrip = {
    state: "home",
    t: 0,
    cx: 0,
    cy: 0,
    dirX: 1,
    dirY: 0,
    pounce: false,
    catches: 0,
    cargo: 0,
  };
  /** Lysogeny's host, if one is out: untouchable, not a body; only your own swim back through it pays. */
  readonly host: LysoHost = {
    state: "none",
    x: 0,
    y: 0,
    r: 0,
    carry: 0,
    owed: 0,
    phase: "feed",
    away: false,
    at: 0,
    ripeAt: 0,
    ripeDist: 0,
    openAt: 0,
  };
  readonly pullIds: Array<number> = [];
  speedBoost = 1;
  private proofBoost = true;
  readonly threats: DishThreats | null;
  readonly stageThreats: StageThreats | null;
  private threatHostCache: ThreatHost | null = null;
  private reversal = 0;
  private reversalStale = true;
  private readonly mutRng: Rng;
  private readonly boostedStats: PlayerStats;

  constructor(options: SimOptions) {
    this.seed = options.seed >>> 0;
    this.procs = new ProcLog(options.procLog ?? true);
    const stage = stageById(options.stageId ?? "dish");
    this.stage =
      stage.id === "dish"
        ? {
            ...stage,
            director: { ...stage.director, largerShareEnd: DISH_PRESSURE.largerShareEnd },
          }
        : stage;
    this.arenaR = this.stage.arenaRadius;
    this.rng =
      this.stage.index > 1 ? new Rng(this.seed).fork(`stage:${this.stage.id}`) : new Rng(this.seed);
    this.worldRng = this.rng.fork("world");
    this.draftRng = this.rng.fork("draft");
    this.director = new Director(this.rng.fork("director"));
    this.mods = options.mods ?? NEUTRAL_MODS;
    this.blocked = options.blocked ?? new Set();
    this.reserve = options.reserve ?? new Set();
    this.finalStage = options.finalStage ?? STAGES.at(-1)?.id === this.stage.id;
    this.mutRng = new Rng((this.seed ^ hashString("mutations")) >>> 0);
    this.threats =
      this.stage.threats === "dish"
        ? new DishThreats(
            new Rng((this.seed ^ hashString("threats")) >>> 0),
            this.stage.feedPace?.release?.from,
          )
        : null;
    this.stageThreats =
      this.threats ??
      (this.stage.threats === "vein"
        ? new VeinThreats()
        : this.stage.threats === "cortex"
          ? new CortexThreats(new Rng((this.seed ^ hashString("cortex-aim")) >>> 0))
          : null);
    this.stats = applyRunMods(deriveStats(this.stacks), this.mods);
    this.boostedStats = deriveStats(this.stacks);
    const r = this.stage.startRadius * this.mods.headStart;
    this.player = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r,
      mass: r * r,
      alive: true,
      capsid: this.mods.startCapsid,
      maxCapsid: this.mods.startCapsid,
      invuln: 0,
      facing: -Math.PI / 2,
      lungeActive: 0,
      lungeInvuln: 0,
      lungeCharges: 1,
      lungeCd: 0,
      lungeCdFrom: 0,
      lungeDirX: 1,
      lungeDirY: 0,
      xp: 0,
      level: 1,
      tier: 1,
      frenzy: 0,
      frenzyT: 0,
      eatsSinceRegen: 0,
      dormantUsed: false,
      onWall: false,
      moveX: 0,
      moveY: 0,
      aimX: 0,
      aimY: -1,
      aimT: -10,
    };
    this.run.maxRadius = r;
    const twist = this.stage.twist ? TWISTS.get(this.stage.twist) : undefined;
    this.twist = twist ? twist(this.arenaR) : null;
    const cortexArena = cortexArenaOf(this.twist);
    if (cortexArena) {
      cortexThreatsOf(this.stageThreats)?.attach(cortexArena);
    }
    if (options.carry) {
      this.applyCarry(options.carry);
    }
    this.mut.symbiosisLevel = this.player.level;
    this.view = options.view ?? { x: -200, y: -130, w: 400, h: 260 };
    this.prevEdibleR = this.edibleRadius();
    this.twist?.init?.(this.twistHost());
    this.director.populate(this.directorHost());
    if (!options.carry && this.stage.index === 1) {
      const rng = new Rng((hashString(`opening:${this.seed}`) ^ this.seed) >>> 0);
      const opening = composeOpening(
        {
          ...this.directorHost(),
          spawnCreature: (def, x, y, r, g) => this.spawnCreature(def, x, y, r, g, rng),
        },
        rng,
      );
      this.openingIds = opening.map((c) => c.id);
    }
    this.refreshEdibility(false);
  }

  private applyCarry(carry: RunCarry): void {
    for (const [id, n] of carry.stacks) {
      this.stacks.set(id, Math.min(n, mutationById(id).maxStacks));
    }
    this.picked.push(...carry.picked);
    this.stats = applyRunMods(deriveStats(this.stacks), this.mods);
    this.reversalStale = true;
    this.score = carry.score;
    Object.assign(this.run, carry.run);
    this.run.maxRadius = Math.max(this.run.maxRadius, this.player.r);
    const p = this.player;
    p.maxCapsid = carry.maxCapsid;
    p.capsid = clamp(carry.capsid, 1, carry.maxCapsid);
    p.dormantUsed = carry.dormantUsed;
    p.lungeCharges = this.stats.lungeCharges;
    p.level = carry.level;
    this.levelOffset = carry.level - 1;
  }

  carryOut(): RunCarry {
    const p = this.player;
    return {
      seed: this.seed,
      stacks: [...this.stacks.entries()],
      picked: [...this.picked],
      score: this.score,
      run: { ...this.run },
      capsid: p.capsid,
      maxCapsid: p.maxCapsid,
      dormantUsed: p.dormantUsed,
      level: p.level,
    };
  }

  drainEvents(): Array<SimEvent> {
    const out = this.events;
    this.events = [];
    return out;
  }

  emit(event: SimEvent): void {
    this.events.push(event);
    if (this.stats.weave) {
      this.weaveEvent(event);
    }
    if (event.type === "alert" || event.type === "enemyWindup") {
      const id = this.byId.get(event.id)?.species.id;
      if (id && this.debutPlan(id) && !this.firstTold.has(id)) {
        this.firstTold.add(id);
        this.lastFirstTell = this.time;
        this.lastFirstTold = id;
      }
    }
  }

  /** Whether a debuted class's first tell may start now: no later rung's entrant on its way in, a debut gap clear of another threat class's announcement, and its own card read. */
  private firstTellClear(id: string): boolean {
    const gap = this.stage.director?.debutGap ?? TUNING.director.debutGap;
    if (!this.debutPlan(id) || this.firstTold.has(id)) {
      return true;
    }
    const rungs = Object.keys(this.stage.debuts ?? {});
    for (const [other, e] of this.entrants) {
      const c = this.byId.get(e.id);
      if (
        rungs.indexOf(other) > rungs.indexOf(id) &&
        c?.alive &&
        touchesView(this.view, c.x, c.y, c.r)
      ) {
        return false;
      }
    }
    return (
      this.time - this.lastThreatDebut >=
      (this.lastAnnounced !== id ? gap : this.announcedPlaced ? 0 : DEBUT.read)
    );
  }

  setView(view: ViewRect): void {
    this.view = view;
    const x = view.x + view.w / 2;
    const y = view.y + view.h / 2;
    const last = this.viewAt;
    if (last && this.time > last.t) {
      const k = Math.min(1, (this.time - last.t) * 12);
      const dt = this.time - last.t;
      this.viewV = {
        x: this.viewV.x + ((x - last.x) / dt - this.viewV.x) * k,
        y: this.viewV.y + ((y - last.y) / dt - this.viewV.y) * k,
      };
    }
    if (!last || this.time > last.t) {
      this.viewAt = { x, y, t: this.time };
    }
  }

  /**
   * The game's say on a staged class card about to show: false while the card has no place clear of every other
   * threat on screen, or another warning has the centre, so the announcement waits.
   */
  setCardCheck(check: ((c: Creature) => boolean) | null): void {
    this.cardCheck = check;
  }

  setControlZones(zones: ReadonlyArray<ViewZone>): void {
    this.controlZones = zones;
  }

  setTouchInput(touch: boolean): void {
    this.touchInput = touch;
  }

  /** The draft pacer's hold on class cards: Infinity while a draft is open or due, else the seconds left of its floor. */
  setDraftQuiet(seconds: number): void {
    this.draftQuiet = seconds;
  }

  /** Whether a draft due now should wait for a class card just shown. */
  draftWaitsForCard(): boolean {
    const wait = this.stage.director?.cardDraft;
    return wait !== undefined && this.phase === "feed" && this.time - this.lastThreatDebut < wait;
  }

  /** Whether a class's card hold is on: its example the only red one of its class to be in view. */
  cardHeld(id: string): boolean {
    const hold = this.stage.director?.cardHold;
    const card = this.cards.get(id);
    return hold !== undefined && card !== undefined && this.time - card.at < hold;
  }

  progress(): number {
    const s = this.stage;
    return clamp01((this.player.r - s.startRadius) / (s.criticalRadius - s.startRadius));
  }

  edibleRadius(): number {
    return this.player.r * this.stats.edibleMult;
  }

  pounceRadius(): number {
    return this.stats.apex
      ? this.player.r * Math.max(1.3, this.stats.edibleMult)
      : this.edibleRadius();
  }

  currentEdibleRadius(): number {
    return this.player.lungeActive > 0 ? this.pounceRadius() : this.edibleRadius();
  }

  topSpeed(): number {
    return topSpeed(this.player.r, this.stats) * this.speedBoost;
  }

  /** The short side, in world units, of the follow camera's own view at this size and progress. */
  cameraShort(): number {
    return this.player.r * viewSpan(this.progress(), this.stage.viewFloor);
  }

  baseTopSpeed(): number {
    return TUNING.player.baseTopSpeed * this.flowScale();
  }

  xpForNextLevel(): number {
    const lv = this.player.level - this.levelOffset;
    return TUNING.growth.levelBase * Math.pow(lv, TUNING.growth.levelExp);
  }

  xpForCurrentLevel(): number {
    const lv = this.player.level - this.levelOffset - 1;
    return lv <= 0 ? 0 : TUNING.growth.levelBase * Math.pow(lv, TUNING.growth.levelExp);
  }

  inGraceWindow(): boolean {
    return this.graceEnabled && this.time < this.graceEnd();
  }

  /**
   * When the opening grace ends: its set time, or sooner when she arrives banked and reaches the
   * stage's first feed wave edge before it, so that wave still has its threats.
   */
  private graceEnd(): number {
    const graceTime = this.stage.director?.graceTime ?? TUNING.director.graceTime;
    const floor = this.stage.director?.graceBanked;
    return floor === undefined ? graceTime : Math.min(graceTime, Math.max(floor, this.bankedAt));
  }

  graceRadius(): number {
    const d = this.stage.director;
    const end = this.graceEnd();
    const graceTime = d?.graceTime ?? TUNING.director.graceTime;
    const fade =
      ((d?.graceFadeTime ?? TUNING.director.graceFadeTime) * end) / Math.max(graceTime, 1e-6);
    if (!this.graceEnabled || this.phase !== "feed" || this.time >= end + fade) {
      return 0;
    }
    const k = this.time <= end ? 1 : 1 - (this.time - end) / fade;
    const screens = d?.graceSafeScreens ?? TUNING.director.graceSafeScreens;
    return k * (screens * Math.min(this.view.w, this.view.h) + this.player.r);
  }

  growthLocked(): boolean {
    return this.phase !== "feed" && this.phase !== "dead";
  }

  levelProgress(): number {
    const lo = this.xpForCurrentLevel();
    const hi = this.xpForNextLevel();
    return clamp01((this.player.xp - lo) / (hi - lo));
  }

  efficiency(): number {
    const g = TUNING.growth;
    const stageScale =
      this.phase === "feed"
        ? (this.stage.feedGrowthScale ?? 1) * feedPaceGain(this.stage.feedPace, this.player.r)
        : 1;
    return (
      g.efficiency *
      stageScale *
      Math.pow(
        TUNING.startRadius / Math.max(this.player.r, TUNING.startRadius),
        g.efficiencySizeExp,
      )
    );
  }

  frenzyWindow(): number {
    return this.stats.frenzyWindow;
  }

  scoreMultiplier(): number {
    const f = TUNING.frenzy;
    return Math.min(f.scoreCap, 1 + f.scorePerStack * this.player.frenzy);
  }

  creatureById(id: number): Creature | undefined {
    return this.byId.get(id);
  }

  bossParts(): BossParts {
    if (!this.boss) {
      return { left: 0, total: 0 };
    }
    return { left: this.boss.partsLeft(this.bossHost()), total: this.boss.totalParts() };
  }

  bossCreature(): Creature | undefined {
    return this.boss ? this.byId.get(this.boss.id) : undefined;
  }

  fedBoss(c: Creature): boolean {
    return this.boss?.feeds === true && c.id === this.boss.id;
  }

  /**
   * The stage boss's own body: only her intended payment changes her size, so no mutation,
   * contact or remote effect shrinks, drains or latches her. A hit reaction may still knock
   * or stun her, which buys separation without paying.
   */
  private bossBody(c: Creature): boolean {
    return this.boss !== null && c.id === this.boss.id;
  }

  private fedPart(c: Creature): boolean {
    return this.boss?.feeds === true && c.parentId !== 0 && c.parentId === this.boss.id;
  }

  huntActive(): boolean {
    const b = this.boss;
    if (!b?.feeds || this.phase !== "boss") {
      return false;
    }
    const m = this.byId.get(b.id);
    return m !== undefined && m.alive && m.r < this.player.r;
  }

  bossEdibleRadius(): number {
    return this.boss?.feeds ? this.player.r : this.edibleRadius();
  }

  lungeCooldownProgress(): number {
    const p = this.player;
    if (p.lungeCharges >= this.stats.lungeCharges) {
      return 1;
    }
    return clamp01(1 - p.lungeCd / this.stats.lungeCooldown);
  }

  step(dtRaw: number, input: SimInput): void {
    const dt = clamp(dtRaw, 0, 1 / 20);
    if (dt <= 0) {
      return;
    }
    this.procs.feed = this.phase === "feed";
    this.time += dt;
    const p = this.player;
    const active = this.fighting();
    const edge = this.stage.feedPace?.edges[0];
    if (edge !== undefined && this.phase === "feed" && p.r >= edge && this.time < this.bankedAt) {
      this.bankedAt = this.time;
    }
    if (active && p.alive) {
      this.run.timeAlive += dt;
      this.readPulls();
      this.stepPlayer(dt, input);
    } else {
      p.vx *= Math.exp(-4 * dt);
      p.vy *= Math.exp(-4 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    if (this.phase === "outbreak" || this.phase === "evolution" || this.phase === "complete") {
      return;
    }
    this.updateGroups(dt);
    this.stepCreatures(dt);
    if (this.stageThreats) {
      this.stageThreats.update(this.threatHost(), dt);
    }
    this.pullPlayer(dt);
    if (this.boss) {
      this.boss.update(this.bossHost(), dt);
    }
    if (active && p.alive) {
      this.stepAllies(dt);
      if (this.phase !== "boss") {
        this.announceThreats();
      }
      this.stepInteractions(dt);
      this.stepMutations(dt);
      this.stepTimers(dt);
    }
    this.stepFeast();
    this.refreshEdibility(true);
    this.stepPhase(dt);
    if (this.host.state !== "none" && this.phase !== this.host.phase && this.phase !== "dead") {
      this.settleHost();
    }
    this.director.update(this.directorHost(), dt, this.phase === "feed");
    if (this.twist) {
      this.twist.update(this.twistHost(), dt);
    }
    this.trackIntroductions();
    if (active && p.alive && this.phase !== "boss") {
      this.prepareDebuts();
      this.announceThreats();
    }
    this.compact();
    this.dashPreview();
  }

  /** A feed swimmer the stage calls out before showing stays veiled until its species' own callout: nothing of it is drawn, not even an edge mark. */
  veiled(c: Creature): boolean {
    return (
      this.phase === "feed" &&
      gateOf(this.stage, c.species) > 0 &&
      !this.seenThreats.has(c.species.id) &&
      this.twist?.debutsFirst?.(c) === true
    );
  }

  /** Where the one routed unseen giant is swimming to, beside the swimmer's line ahead. */
  giantRoute(c: Creature): Readonly<Vec2> | undefined {
    return this.director.crossingOf(c);
  }

  patrolling(c: Creature, safeR = this.graceRadius()): boolean {
    const d = this.stage.director;
    if (!d?.patrolAccel || this.phase !== "feed" || safeR > 0 || !this.player.alive) {
      return false;
    }
    if (!c.alive || c.stun > 0 || c.mode !== 0 || c.telegraph > 0 || c.r < this.edibleRadius()) {
      return false;
    }
    if (this.threats?.tellOf(c, this.time)) {
      return false;
    }
    if (this.clearlyShown(c)) {
      return this.director.yields(c);
    }
    return this.director.patrols(c);
  }

  /** Runs a gate callback with a creature's velocity in world units, even mid-behaviour while it is size-scaled. */
  private inWorldUnits<T>(c: Creature, read: () => T): T {
    const k = c === this.scaledBody ? this.scaledK : 1;
    if (k === 1) {
      return read();
    }
    const vx = c.vx;
    const vy = c.vy;
    c.vx = vx * k;
    c.vy = vy * k;
    const out = read();
    c.vx = vx;
    c.vy = vy;
    return out;
  }

  sizeSpeed(c: Creature): number {
    const s = this.stage.sizeSpeed;
    const def = c.species;
    if (!s || def.hazard || isBossPart(def) || isApex(def) || this.director.unscaled(c)) {
      return 1;
    }
    if (def.behavior === "hunt" && (c.mode === HUNT_ALERT || c.mode === HUNT_CHASE)) {
      return 1;
    }
    return clamp(Math.pow(c.r / bodyRadius(def), s.pow), s.min, s.max);
  }

  /** A red body of a class not yet named swims straight away from her until it is out of view. */
  private stageWithdraw(c: Creature, out: Steer): void {
    const p = this.player;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const accel = Math.max(c.species.params.accel, this.topSpeed() * 4);
    out.ax = (dx / d) * accel;
    out.ay = (dy / d) * accel;
    out.cap = Math.max(out.cap, c.species.params.speed, this.topSpeed() * 1.15);
  }

  private stageEntering(c: Creature): boolean {
    if (this.settling(c)) {
      return true;
    }
    return (
      STAGED.on &&
      !!this.stage.director?.firsts &&
      !this.seenThreats.has(c.species.id) &&
      this.director.preparedFirst(c.species.id) === c.id &&
      this.cardOpen()
    );
  }

  /** The example of a card shown under FIRST_SETTLE ago, not telling: it keeps the place in view it was named at. */
  private settling(c: Creature): boolean {
    const at = this.stagedDebuts.get(c.species.id);
    return (
      at !== undefined &&
      this.time - at < FIRST_SETTLE &&
      this.stagedExamples.get(c.species.id) === c.id &&
      !this.threats?.tellOf(c, this.time)
    );
  }

  /** A prepared first example swims to the nearest place it reads clear (inset, off the thumbs and the HUD band) and holds off her until it is named, then keeps that place while it settles. */
  private stageEnter(c: Creature, out: Steer, dt: number): void {
    const p = this.player;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const accel = Math.max(c.species.params.accel, this.topSpeed() * 4);
    out.cap = Math.max(out.cap, c.species.params.speed, this.topSpeed() * 1.15);
    const closing = Math.max(0, -((c.vx - p.vx) * dx + (c.vy - p.vy) * dy) / d);
    if (d - p.r - c.r < Math.max(p.r * 0.6, closing * 0.6)) {
      out.ax = (dx / d) * accel;
      out.ay = (dy / d) * accel;
      return;
    }
    const spot = this.heldSpot(c, p.r * 2 + c.r);
    if (this.settling(c) && dt > 0) {
      const sx = this.viewV.x + (spot.x - c.x) * 4;
      const sy = this.viewV.y + (spot.y - c.y) * 4;
      const haste = this.mods.creatureSpeedMult || 1;
      out.ax = (sx - c.vx) / (dt * haste);
      out.ay = (sy - c.vy) / (dt * haste);
      out.cap = Math.max(out.cap, len(sx, sy) + 1);
      return;
    }
    const top = out.cap;
    let wx = p.vx + (spot.x - c.x) * 3;
    let wy = p.vy + (spot.y - c.y) * 3;
    const w = len(wx, wy);
    if (w > top) {
      wx *= top / w;
      wy *= top / w;
    }
    out.ax = clamp((wx - c.vx) * 8, -accel, accel);
    out.ay = clamp((wy - c.vy) * 8, -accel, accel);
  }

  /** The example's place in the view, kept while it still reads clear and stands off her, so it does not chase a shifting target. */
  private heldSpot(c: Creature, stand: number): Vec2 {
    const v = this.view;
    const p = this.player;
    const kept = this.enterSpots.get(c.id);
    if (kept) {
      const x = v.x + v.w * kept.x;
      const y = v.y + v.h * kept.y;
      if (
        len(x - p.x, y - p.y) >= stand &&
        this.readableAt(x, y, c.r * 1.08 + v.w * CARD_CLEAR.room)
      ) {
        return { x, y };
      }
    }
    const q = this.readableSpot(c, stand);
    this.enterSpots.set(c.id, { x: (q.x - v.x) / v.w, y: (q.y - v.y) / v.h });
    return q;
  }

  /** The nearest place in view an example of `c`'s size reads clear and stands at least `stand` off her. */
  private readableSpot(c: Creature, stand: number): Vec2 {
    const p = this.player;
    const v = this.view;
    let best: Vec2 | undefined;
    let near = Number.POSITIVE_INFINITY;
    for (let i = 1; i < 12; i++) {
      for (let j = 1; j < 16; j++) {
        const x = v.x + (v.w * i) / 12;
        const y = v.y + (v.h * j) / 16;
        if (
          len(x - p.x, y - p.y) < stand ||
          !this.readableAt(x, y, c.r * 1.08 + v.w * CARD_CLEAR.room)
        ) {
          continue;
        }
        const d = len(x - c.x, y - c.y);
        if (d < near) {
          near = d;
          best = { x, y };
        }
      }
    }
    if (best) {
      return best;
    }
    const side = c.x >= p.x ? 1 : -1;
    return { x: p.x + side * stand, y: p.y - v.h * 0.1 };
  }

  private patrol(c: Creature, out: Steer): void {
    const d = this.stage.director;
    const p = this.player;
    const route = this.director.routeOf(c);
    if (route) {
      const rx = route.x - c.x;
      const ry = route.y - c.y;
      const rd = len(rx, ry) || 1;
      const top = c.species.params.speed * (this.director.yields(c) ? 1 : (d?.patrolSpeed ?? 1));
      const settle = Math.min(1, rd / (c.r * 2));
      const accel = len(c.vx, c.vy) < top * settle ? (d?.patrolAccel ?? 0) : 0;
      out.ax = (rx / rd) * accel - c.vx * (1 - settle);
      out.ay = (ry / rd) * accel - c.vy * (1 - settle);
      out.cap = top;
      return;
    }
    const sp = len(p.vx, p.vy);
    const ahead = d?.patrolAhead ?? 0;
    const tx = sp > 1 ? p.x + (p.vx / sp) * ahead : p.x;
    const ty = sp > 1 ? p.y + (p.vy / sp) * ahead : p.y;
    const dx = tx - c.x;
    const dy = ty - c.y;
    const dist = len(dx, dy) || 1;
    const cap = Math.min(out.cap, c.species.params.speed * (d?.patrolSpeed ?? 1));
    const accel = len(c.vx, c.vy) < cap ? (d?.patrolAccel ?? 0) : 0;
    out.ax += (dx / dist) * accel;
    out.ay += (dy / dist) * accel;
    out.cap = cap;
  }

  private clearlyShown(c: Creature): boolean {
    const v = this.view;
    const inside = c.x > v.x && c.x < v.x + v.w && c.y > v.y && c.y < v.y + v.h;
    return inside && !underControl(v, this.controlZones, c.x, c.y);
  }

  private trackIntroductions(): void {
    const v = this.view;
    for (const c of this.creatures) {
      const def = c.species;
      if (!c.alive || gateOf(this.stage, def) <= 0 || this.introduced.has(def.id)) {
        continue;
      }
      const inside = c.x > v.x && c.x < v.x + v.w && c.y > v.y && c.y < v.y + v.h;
      if (inside ? !underControl(v, this.controlZones, c.x, c.y) : this.twist?.waivesIntro?.(c)) {
        this.introduced.set(def.id, this.time);
      }
    }
  }

  /**
   * Keeps each class's one entrant at its debut ratio of the swimmer while no part of it is in view,
   * recycles one that has stayed out of view for DEBUT.wait (or past the release), and lets one that
   * became food go as food. No other red body of an unannounced class stays off screen to come in.
   */
  private prepareDebuts(): void {
    const v = this.view;
    const er = this.edibleRadius();
    for (const id of Object.keys(this.stage.debuts ?? {})) {
      const def = speciesById(id);
      const plan = this.debutPlan(id);
      if (
        !def ||
        !plan ||
        (def.minProgress ?? 0) <= 0 ||
        this.progress() < (def.minProgress ?? 0)
      ) {
        continue;
      }
      if (this.debutRadius(plan) >= er && this.debutOpen(id) && this.entrantReady(id)) {
        const c = this.spawnWild(def, this.player.x, this.player.y, this.debutRadius(plan), 0);
        if (!this.regroup(c, 1)) {
          this.despawn(c);
          this.entrants.delete(id);
        }
      }
    }
    for (const [id, e] of this.entrants) {
      const c = this.byId.get(e.id);
      const plan = this.debutPlan(id);
      if (!plan || this.seenThreats.has(id) || !c?.alive || c.species.id !== id || c.r < er) {
        this.entrants.delete(id);
        continue;
      }
      if (touchesView(v, c.x, c.y, c.r)) {
        e.seen = this.time;
        continue;
      }
      const r = this.debutRadius(plan);
      if (!touchesView(v, c.x, c.y, Math.max(c.r, r) + 6)) {
        c.r = r;
      }
      if (this.time - e.seen > DEBUT.wait || this.player.r >= DEBUT.release) {
        this.despawn(c);
        this.entrants.delete(id);
      } else if (this.entrantReady(id)) {
        if (this.time - e.moved > DEBUT.regroup) {
          this.regroup(c, 1);
          e.moved = this.time;
        }
      } else if (touchesView(v, c.x, c.y, c.r + this.player.r * 4)) {
        if (this.regroup(c, -1)) {
          e.moved = this.time;
        } else {
          this.despawn(c);
          this.entrants.delete(id);
        }
      }
    }
    for (const c of this.creatures) {
      if (c.alive && c.r >= er && this.unnamed(c) && this.entrants.get(c.species.id)?.id !== c.id) {
        if (!touchesView(v, c.x, c.y, c.r + 6)) {
          this.despawn(c);
        }
      } else if (
        c.alive &&
        c.species.behavior === "anchor" &&
        this.heldSibling(c) &&
        !touchesView(v, c.x, c.y, c.r + 6) &&
        touchesView(v, c.x, c.y, c.r + this.player.r * 4)
      ) {
        this.despawn(c);
      }
    }
  }

  /** A red-capable body of a laddered threat class whose card has not been shown. */
  private unnamed(c: Creature): boolean {
    return (
      (c.species.minProgress ?? 0) > 0 &&
      !this.seenThreats.has(c.species.id) &&
      this.debutPlan(c.species.id) !== undefined &&
      !this.placed.has(c.id)
    );
  }

  /** Whether a class's one entrant may be brought in now: its turn, and its card clear to follow on arrival. */
  private debutOpen(id: string): boolean {
    const plan = this.debutPlan(id);
    if (!plan || this.seenThreats.has(id) || this.entrants.has(id) || this.debutWaits(id)) {
      return false;
    }
    if (
      this.player.r >= DEBUT.release ||
      this.player.r < (plan.from ?? 0) ||
      this.inGraceWindow()
    ) {
      return false;
    }
    if ((speciesById(id)?.minProgress ?? 0) <= 0 && this.huntersNamed()) {
      return false;
    }
    return this.entrantWait(id) <= DEBUT.enter;
  }

  /** Whether any laddered threat class has had its card. */
  private huntersNamed(): boolean {
    return Object.keys(this.stage.debuts ?? {}).some(
      (id) => (speciesById(id)?.minProgress ?? 0) > 0 && this.seenThreats.has(id),
    );
  }

  /** Seconds until a class's entrant may come into view, its card following: 0 when it may now. */
  private entrantWait(id: string): number {
    if (this.debutWaits(id)) {
      return Number.POSITIVE_INFINITY;
    }
    const gap = this.stage.director?.debutGap ?? TUNING.director.debutGap;
    const cardGap = this.stage.director?.cardGap ?? gap;
    const quiet = this.stage.director?.cardDraft !== undefined ? this.draftQuiet : 0;
    return Math.max(
      0,
      this.lastDebut + cardGap - this.time,
      this.lastFirstTell + gap - this.time,
      quiet,
    );
  }

  private entrantReady(id: string): boolean {
    return this.entrantWait(id) <= 0;
  }

  /**
   * Moves an entrant that is wholly out of view to just past the view's edge ahead of her travel,
   * off her line on the roomier side, so its whole body can come in clear of her; or, while its card
   * cannot follow yet, well behind her, out of her way.
   */
  private regroup(c: Creature, ahead: 1 | -1): boolean {
    const p = this.player;
    const v = this.view;
    const sp = len(p.vx, p.vy);
    const d0 = len(p.x, p.y) || 1;
    const bx = sp > 20 ? p.vx / sp : -p.x / d0;
    const by = sp > 20 ? p.vy / sp : -p.y / d0;
    const far = ahead > 0 ? 6 : p.r * 4 + 6;
    const lat = p.r + c.r + p.r * DEBUT.berth + DEBUT.inset;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const turns =
      ahead > 0 ? [0] : [Math.PI, (Math.PI * 2) / 3, -(Math.PI * 2) / 3, Math.PI / 2, -Math.PI / 2];
    let best: { x: number; y: number } | undefined;
    let bestRoom = 0;
    for (const turn of turns) {
      const ux = bx * Math.cos(turn) - by * Math.sin(turn);
      const uy = bx * Math.sin(turn) + by * Math.cos(turn);
      const ex = Math.abs(ux) > 1e-6 ? v.w / 2 / Math.abs(ux) : Number.POSITIVE_INFINITY;
      const ey = Math.abs(uy) > 1e-6 ? v.h / 2 / Math.abs(uy) : Number.POSITIVE_INFINITY;
      const edge = Math.min(ex, ey);
      for (const side of [1, -1]) {
        for (const k of [1, 0.5, 1.5]) {
          let x = cx + ux * edge - uy * side * lat * k;
          let y = cy + uy * edge + ux * side * lat * k;
          for (let i = 0; i < 12 && touchesView(v, x, y, c.r + far); i++) {
            x += ux * c.r;
            y += uy * c.r;
          }
          if (touchesView(v, x, y, c.r + far) || len(x, y) > this.arenaR - c.r - 8) {
            continue;
          }
          let room = Number.POSITIVE_INFINITY;
          for (const o of this.creatures) {
            if (o.alive && o !== c && o.r >= this.edibleRadius()) {
              room = Math.min(room, len(o.x - x, o.y - y) - o.r - c.r);
            }
          }
          if (room > bestRoom) {
            bestRoom = room;
            best = { x, y };
          }
        }
      }
      if (best) {
        break;
      }
    }
    if (best) {
      c.x = best.x;
      c.y = best.y;
      c.vx = 0;
      c.vy = 0;
      c.heading = Math.atan2(cy - best.y, cx - best.x);
    }
    return best !== undefined;
  }

  /**
   * Brings a class's entrant to the nearest place its whole body shows clear of the HUD and the
   * controls once its card can follow, and keeps it just out of view until then.
   */
  private enter(c: Creature, out: Steer): void {
    const v = this.view;
    const ready = this.entrantReady(c.species.id);
    const m = c.r + DEBUT.inset * 2;
    let tx: number;
    let ty: number;
    if (ready) {
      tx = Math.min(Math.max(c.x, v.x + m), v.x + v.w - m);
      ty = Math.min(Math.max(c.y, v.y + v.h * DEBUT.hud + m), v.y + v.h - m);
      for (const z of this.controlZones) {
        const zx = v.x + z.x * v.w;
        const zy = v.y + z.y * v.h;
        const zr = z.r * v.w + c.r + DEBUT.inset;
        const d = len(tx - zx, ty - zy);
        if (d < zr) {
          tx = zx + ((tx - zx) / (d || 1)) * zr;
          ty = zy + ((ty - zy) / (d || 1)) * zr - (d ? 0 : zr);
        }
      }
    } else {
      if (!touchesView(v, c.x, c.y, c.r + 4)) {
        out.ax = -c.vx * 3;
        out.ay = -c.vy * 3;
        return;
      }
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
      const d = len(c.x - cx, c.y - cy) || 1;
      tx = c.x + ((c.x - cx) / d) * (c.r * 2 + 20);
      ty = c.y + ((c.y - cy) / d) * (c.r * 2 + 20);
    }
    const dx = tx - c.x;
    const dy = ty - c.y;
    const d = len(dx, dy);
    const top = Math.max(
      c.species.params.speed * 1.8 * this.mods.creatureSpeedMult,
      this.topSpeed() * DEBUT.stride,
    );
    const want = Math.min(top, d * 2);
    out.ax = ((d > 1 ? dx / d : 0) * want - c.vx) * 3;
    out.ay = ((d > 1 ? dy / d : 0) * want - c.vy) * 3;
    out.cap = top;
  }

  /** Whether a class's entrant has left its card's size window, so it cannot be named as it is. */
  private outgrown(c: Creature): boolean {
    const plan = this.debutPlan(c.species.id);
    return !plan || Math.abs(c.r / this.player.r - plan.ratio) > DEBUT.slack + 1e-9;
  }

  /** Swims an entrant that cannot be named now (out of its size window, or its card not yet clear) straight away from her until it is out of view. */
  private withdraw(c: Creature, out: Steer): void {
    const p = this.player;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const top = this.topSpeed() * DEBUT.flee;
    out.ax = ((dx / d) * top - c.vx) * DEBUT.fleeRate;
    out.ay = ((dy / d) * top - c.vy) * DEBUT.fleeRate;
    out.cap = top;
  }

  /** Keeps an unnamed body clear of her: it gives way off her contact line until its card. */
  private shy(c: Creature, out: Steer): void {
    const p = this.player;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    if (d > p.r + c.r + p.r * DEBUT.berth * 2) {
      return;
    }
    const sp = len(p.vx, p.vy);
    let ux = dx / d;
    let uy = dy / d;
    if (sp > 20) {
      const vx = p.vx / sp;
      const vy = p.vy / sp;
      const side = dx * -vy + dy * vx >= 0 ? 1 : -1;
      ux = -vy * side * 0.8 + ux * 0.2;
      uy = vx * side * 0.8 + uy * 0.2;
      const u = len(ux, uy) || 1;
      ux /= u;
      uy /= u;
    }
    const top = Math.max(
      c.species.params.speed * 1.8 * this.mods.creatureSpeedMult,
      this.topSpeed() * DEBUT.stride * 1.5,
    );
    out.ax = (ux * top - c.vx) * 4;
    out.ay = (uy * top - c.vy) * 4;
    out.cap = top;
  }

  private announceThreats(): void {
    const staged = STAGED.on && this.stage.director?.firsts;
    const gap = this.stage.director?.debutGap ?? TUNING.director.debutGap;
    if (this.time - this.lastDebut < (this.stage.director?.cardGap ?? gap)) {
      return;
    }
    if (
      this.stage.director?.cardDraft !== undefined &&
      (this.draftQuiet > 0 || this.pendingLevels > 0)
    ) {
      return;
    }
    if (staged && (!this.cardOpen() || this.warningOn())) {
      return;
    }
    const twist = this.twist;
    const c =
      (twist?.debutsFirst && this.debutInView((d) => twist.debutsFirst?.(d) === true)) ||
      this.debutInView(null);
    if (c && (c.species.id === this.lastFirstTold || this.time - this.lastFirstTell >= gap)) {
      this.entrants.delete(c.species.id);
      this.seenThreats.add(c.species.id);
      this.lastDebut = this.time;
      this.lastAnnounced = c.species.id;
      this.announcedPlaced = this.placed.has(c.id);
      this.cards.set(c.species.id, { id: c.id, at: this.time });
      if ((c.species.minProgress ?? 0) > 0) {
        this.lastThreatDebut = this.time;
      }
      if (firstOf(this.stage, c.species.id)) {
        this.stagedDebuts.set(c.species.id, this.time);
        this.stagedExamples.set(c.species.id, c.id);
        this.lastCard = this.time;
        this.enterSpots.clear();
        const v = this.view;
        this.enterSpots.set(c.id, { x: (c.x - v.x) / v.w, y: (c.y - v.y) / v.h });
      }
      this.emit({ type: "threatDebut", id: c.id, species: c.species.id, x: c.x, y: c.y });
    }
  }

  /** A staged class card may show now: spaced from the last card and pick, no draft due, no first attack still on. */
  cardOpen(): boolean {
    return (
      this.time - this.lastCard >= FIRST_GAP &&
      this.time - this.lastPick >= CARD_AFTER_PICK &&
      this.pendingLevels === 0 &&
      this.phase === "feed" &&
      !(this.threats?.firstTelling(this.time) ?? false)
    );
  }

  /** Another warning is on: a hunter in view mid-tell, or the apex on its way. A class card does not start inside it. */
  private warningOn(): boolean {
    if (this.phase !== "feed") {
      return true;
    }
    const v = this.view;
    return this.creatures.some((c) => c.alive && c.telegraph > 0 && touchesView(v, c.x, c.y, c.r));
  }

  /** The example's body and the mark over it are clear of the thumbs and the HUD band. */
  private readable(c: Creature): boolean {
    return this.readableAt(c.x, c.y, c.r + this.view.w * CARD_CLEAR.edge);
  }

  /** A body of radius `r` at (x, y), with its mark over it, shows inset in the view, clear of the thumbs and the HUD band. */
  private readableAt(x: number, y: number, r: number): boolean {
    const v = this.view;
    if (
      !inView(v, x, y, r, v.w * CARD_CLEAR.inset) ||
      underControl(v, this.controlZones, x, y, r)
    ) {
      return false;
    }
    const mark = y - r * CARD_CLEAR.mark;
    const markH = v.h * CARD_CLEAR.markH;
    return mark - markH >= v.y + v.h * CARD_CLEAR.hud;
  }

  /** Where `c` will be against the view `t` seconds on, at its velocity relative to the camera's drift. */
  private readableAhead(c: Creature, t: number): boolean {
    return this.readableAt(c.x + (c.vx - this.viewV.x) * t, c.y + (c.vy - this.viewV.y) * t, c.r);
  }

  private debutInView(only: ((c: Creature) => boolean) | null): Creature | undefined {
    const clear = this.stage.director?.debutClear ?? TUNING.director.debutClear;
    const v = this.view;
    const er = this.edibleRadius();
    const staged = STAGED.on && !!this.stage.director?.firsts;
    for (const c of this.creatures) {
      const def = c.species;
      const first = staged && firstOf(this.stage, def.id) !== undefined;
      const plan = this.debutPlan(def.id);
      if (
        !c.alive ||
        ((def.minProgress ?? 0) <= 0 && !plan && !first) ||
        this.seenThreats.has(def.id)
      ) {
        continue;
      }
      if (only && !only(c)) {
        continue;
      }
      if (first) {
        const held = this.director.preparedFirst(def.id);
        const clearFor = this.readable(c) ? (this.readableSince.get(c.id) ?? this.time) : undefined;
        if (clearFor === undefined) {
          this.readableSince.delete(c.id);
        } else {
          this.readableSince.set(c.id, clearFor);
        }
        if (
          (held !== undefined && held !== c.id) ||
          c.r < this.edibleRadius() ||
          c.r < this.player.r * ((firstOf(this.stage, def.id)?.ratio ?? 0) - FIRST_SAG) ||
          clearFor === undefined ||
          this.time - clearFor < CARD_CLEAR.look ||
          !this.readableAhead(c, FIRST_SETTLE) ||
          this.creatures.some(
            (o) =>
              o !== c &&
              o.alive &&
              o.species === def &&
              o.r >= this.edibleRadius() &&
              touchesView(v, o.x, o.y, o.r),
          ) ||
          (this.cardCheck !== null && !this.cardCheck(c))
        ) {
          continue;
        }
        return c;
      }
      if (plan && !this.debutReady(c, plan, er)) {
        continue;
      }
      const shown = plan
        ? inView(v, c.x, c.y, c.r, DEBUT.inset) &&
          c.y - c.r > v.y + v.h * DEBUT.hud &&
          !underControl(v, this.controlZones, c.x, c.y, c.r)
        : clear
          ? this.clearlyShown(c)
          : c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
      if (shown && (this.stage.director?.cardHold === undefined || this.soleRed(c, er))) {
        return c;
      }
    }
    return undefined;
  }

  /**
   * Whether `c` is the only red body of its class touching the view, with no red body of another
   * laddered class beside it whose read is still open (unnamed, or under its own card hold).
   */
  private soleRed(c: Creature, er: number): boolean {
    const v = this.view;
    return !this.creatures.some(
      (o) =>
        o.alive &&
        o !== c &&
        o.r >= er &&
        touchesView(v, o.x, o.y, o.r) &&
        (o.species === c.species ||
          (this.debutPlan(o.species.id) !== undefined &&
            (!this.seenThreats.has(o.species.id) || this.cardHeld(o.species.id)))),
    );
  }

  /** A red body of a class under its card hold other than its example: it keeps out of view. */
  private heldSibling(c: Creature): boolean {
    return (
      this.cardHeld(c.species.id) &&
      this.cards.get(c.species.id)?.id !== c.id &&
      !this.placed.has(c.id) &&
      c.r >= this.edibleRadius()
    );
  }

  private stepPlayer(dt: number, input: SimInput): void {
    const p = this.player;
    const s = this.stats;
    p.moveX = input.moveX;
    p.moveY = input.moveY;
    const steer = len(input.moveX, input.moveY);
    if (steer >= TUNING.lunge.aimDeliberate) {
      p.aimX = input.moveX / steer;
      p.aimY = input.moveY / steer;
      p.aimT = this.time;
    }
    const aimX = input.aimX ?? 0;
    const aimY = input.aimY ?? 0;
    const aim = len(aimX, aimY);
    if (aim > 1e-6) {
      p.aimX = aimX / aim;
      p.aimY = aimY / aim;
      p.aimT = this.time;
    }
    const pressed = input.lunge && !this.lastLungePressed;
    this.lastLungePressed = input.lunge;
    if (pressed && p.lungeCharges > 0 && p.lungeActive <= 0) {
      this.startLunge();
    }
    if (p.lungeActive > 0) {
      p.lungeActive -= dt;
      const sp = this.topSpeed() * TUNING.lunge.speedMult;
      p.vx = p.lungeDirX * sp;
      p.vy = p.lungeDirY * sp;
      if (p.lungeActive <= 0) {
        p.lungeActive = 0;
        const k = TUNING.lunge.exitMult;
        p.vx = p.lungeDirX * this.topSpeed() * k;
        p.vy = p.lungeDirY * this.topSpeed() * k;
      }
    }
    p.lungeInvuln = Math.max(0, p.lungeInvuln - dt);
    if (p.lungeCharges < s.lungeCharges) {
      p.lungeCd -= dt;
      if (p.lungeCd <= 0) {
        p.lungeCharges++;
        this.emit({ type: "lungeReady", charges: p.lungeCharges });
        if (p.lungeCharges < s.lungeCharges) {
          p.lungeCdFrom = this.time + p.lungeCd;
          p.lungeCd += s.lungeCooldown;
        } else {
          p.lungeCd = 0;
        }
      }
    }
    stepPlayerVelocity(p, input.moveX, input.moveY, this.moveStats(), dt, p.lungeActive > 0);
    this.flowAt(p.x, p.y, this.drift);
    p.x += (p.vx + this.drift.x + this.pulseFlow.x) * dt;
    p.y += (p.vy + this.drift.y + this.pulseFlow.y) * dt;
    p.onWall = slideOnDish(p, this.arenaR, TUNING.player.wallFriction, dt);
    const sp = len(p.vx, p.vy);
    if (sp > 4) {
      p.facing = approachAngle(p.facing, Math.atan2(p.vy, p.vx), 10 * dt);
    }
    p.invuln = Math.max(0, p.invuln - dt);
  }

  flowScale(): number {
    const t = TUNING.player;
    return Math.pow(
      Math.max(this.player.r, TUNING.startRadius) / TUNING.startRadius,
      t.topSpeedSizeExp,
    );
  }

  flowAt(x: number, y: number, out: Vec2): Vec2 {
    if (!this.twist?.flowAt) {
      out.x = 0;
      out.y = 0;
      return out;
    }
    this.twist.flowAt(x, y, this.time, out);
    const k = this.flowScale();
    out.x *= k;
    out.y *= k;
    return out;
  }

  lungeAim(): Vec2 {
    const p = this.player;
    if (this.time - p.aimT <= TUNING.lunge.aimMemory) {
      return { x: p.aimX, y: p.aimY };
    }
    const v = len(p.vx, p.vy);
    if (v >= 0.1) {
      return { x: p.vx / v, y: p.vy / v };
    }
    return { x: Math.cos(p.facing), y: Math.sin(p.facing) };
  }

  private startLunge(): void {
    const p = this.player;
    const m = this.mut;
    const now = this.lungeAim();
    const shown = this.time - this.shownAt <= 0.1 ? this.shown : null;
    const kept = shown !== null && now.x * shown.ax + now.y * shown.ay >= Math.cos(MT.lysis.reaim);
    const plan = kept ? shown : this.previewPlan();
    m.planId = plan?.id ?? 0;
    m.planKind = plan?.kind ?? "deflect";
    m.planUntil = this.time + TUNING.lunge.duration + MT.lysis.promiseGrace;
    m.planStickX = p.moveX;
    m.planStickY = p.moveY;
    if (plan && plan.id === m.quietId) {
      m.quietId = 0;
    }
    const aim = kept ? { x: shown.ax, y: shown.ay } : now;
    p.lungeDirX = aim.x;
    p.lungeDirY = aim.y;
    p.lungeActive = TUNING.lunge.duration;
    p.lungeInvuln = TUNING.lunge.invulnTime;
    this.pulseFlow.x = 0;
    this.pulseFlow.y = 0;
    if (p.lungeCharges === this.stats.lungeCharges) {
      p.lungeCd = this.stats.lungeCooldown;
      p.lungeCdFrom = this.time;
    }
    p.lungeCharges--;
    this.run.lunges++;
    this.mut.budTakeoffX = p.x;
    this.mut.budTakeoffY = p.y;
    this.mut.budTakeoffDash = this.run.lunges;
    this.emit({ type: "lunge", dirX: p.lungeDirX, dirY: p.lungeDirY });
  }

  private fighting(): boolean {
    return this.phase === "feed" || this.phase === "critical" || this.phase === "boss";
  }

  private behaviorContext(): BehaviorContext {
    const p = this.player;
    const gate = this.fighting() ? this.stageThreats : null;
    const hunting = this.phase === "feed" ? gate : null;
    const dish = this.phase === "feed" ? this.threats : null;
    return {
      rng: this.worldRng,
      arenaR: this.arenaR,
      time: this.time,
      player: {
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        r: p.r,
        alive: p.alive && this.phase !== "dead",
      },
      edibleR: this.currentEdibleRadius(),
      safeR: this.graceRadius(),
      groups: this.groups,
      playerTopSpeed: this.baseTopSpeed(),
      speedMult: this.mods.creatureSpeedMult,
      pursuit: dish
        ? {
            speed: chaseSpeed(this.progress()),
            accel: DISH_PRESSURE.chaseAccel,
            sense: DISH_PRESSURE.chaseSense,
            giveUp: DISH_PRESSURE.chaseGiveUp,
            most: DISH_PRESSURE.chaseMost,
            rest: DISH_PRESSURE.chaseRest,
            wallLane: DISH_PRESSURE.wallLane,
          }
        : undefined,
      admitAlert: gate?.admitAlert
        ? (c) =>
            !this.director.harmless(c) &&
            !this.awaitsCard(c) &&
            this.inWorldUnits(c, () => hunting?.admitAlert?.(c, this.threatHost()) ?? false)
        : undefined,
      releaseTell: gate?.releaseTell
        ? (c) => gate.releaseTell?.(c, this.threatHost()) ?? true
        : undefined,
      lockTell: gate?.lockTell ? (c) => gate.lockTell?.(c, this.threatHost()) ?? true : undefined,
      holdLock: gate?.holdLock ? (c) => gate.holdLock?.(c, this.threatHost()) ?? false : undefined,
      rimFollow:
        dish && DISH_PRESSURE.followBand > 0
          ? {
              band: DISH_PRESSURE.followBand,
              reach: DISH_PRESSURE.followReach,
              ahead: DISH_PRESSURE.followAhead,
            }
          : undefined,
      emit: (e) => this.emit(e),
      spawn: (def, x, y, r) => this.spawnCreature(def, x, y, r, 0),
      flowAt: (x, y, out) => this.flowAt(x, y, out),
    };
  }

  private updateGroups(dt: number): void {
    for (const g of this.groups.values()) {
      g.cx = 0;
      g.cy = 0;
      g.vx = 0;
      g.vy = 0;
      g.n = 0;
    }
    for (const c of this.creatures) {
      if (!c.alive || c.groupId === 0) {
        continue;
      }
      let g = this.groups.get(c.groupId);
      if (!g) {
        g = { cx: 0, cy: 0, vx: 0, vy: 0, n: 0, tx: c.tx, ty: c.ty, timer: 0 };
        this.groups.set(c.groupId, g);
      }
      g.cx += c.x;
      g.cy += c.y;
      g.vx += c.vx;
      g.vy += c.vy;
      g.n++;
    }
    for (const [id, g] of this.groups) {
      if (g.n === 0) {
        this.groups.delete(id);
        continue;
      }
      g.cx /= g.n;
      g.cy /= g.n;
      g.vx /= g.n;
      g.vy /= g.n;
      g.timer -= dt;
      if (g.timer <= 0 || len(g.tx - g.cx, g.ty - g.cy) < 60) {
        const a = this.worldRng.angle();
        const d = this.worldRng.range(0, this.arenaR * 0.8);
        g.tx = Math.cos(a) * d;
        g.ty = Math.sin(a) * d;
        g.timer = this.worldRng.range(3, 7);
      }
    }
  }

  private keepClear(c: Creature, safeR: number, out: Steer): void {
    const p = this.player;
    const fx = c.x - p.x;
    const fy = c.y - p.y;
    const fd = len(fx, fy) || 1;
    const edge = safeR + c.r;
    if (fd >= edge) {
      return;
    }
    const nx = fx / fd;
    const ny = fy / fd;
    const inward = -(c.vx * nx + c.vy * ny);
    if (inward > 0) {
      c.vx += nx * inward;
      c.vy += ny * inward;
    }
    const along = out.ax * nx + out.ay * ny;
    const push = Math.max(0, along) + 120 * (1 - fd / edge);
    out.ax = out.ax - along * nx + push * nx;
    out.ay = out.ay - along * ny + push * ny;
  }

  private stepCreatures(dt: number): void {
    const ctx = this.behaviorContext();
    const out = this.steer;
    const p = this.player;
    const guide = this.phase === "feed" && this.stageThreats?.guide ? this.threatHost() : null;
    const feastBoss = this.feast?.open ? this.bossCreature() : undefined;
    const edibleR = feastBoss ? this.currentEdibleRadius() : 0;
    const staging = STAGED.on && !!this.stage.director?.firsts;
    for (const c of this.creatures) {
      if (!c.alive) {
        continue;
      }
      c.age += dt;
      c.wallTimer = Math.max(0, c.wallTimer - dt);
      c.alert = Math.max(0, c.alert - dt);
      if (c.lifetime < Infinity) {
        c.lifetime -= c.species.hazard ? dt / this.mods.hazardLifeMult : dt;
        if (c.lifetime <= 0) {
          if (c.species.hazard) {
            this.emit({ type: "shrink", id: c.id, x: c.x, y: c.y, amount: 1, source: "expire" });
          }
          this.despawn(c);
          continue;
        }
      }
      out.ax = 0;
      out.ay = 0;
      out.cap = c.species.params.speed;
      if (c.stun > 0) {
        c.stun -= dt;
        out.ax = -c.vx * 3;
        out.ay = -c.vy * 3;
        out.cap = 1e6;
      } else if (staging && this.settling(c)) {
        this.stageEnter(c, out, dt);
      } else if (this.threats?.steer(c, this.threatHost(), dt)) {
        continue;
      } else if (!this.threats?.drive(c, this.threatHost(), dt, out)) {
        const k = this.sizeSpeed(c);
        c.vx /= k;
        c.vy /= k;
        this.scaledBody = c;
        this.scaledK = k;
        BEHAVIORS[c.species.behavior](c, ctx, dt, out);
        this.scaledBody = null;
        this.scaledK = 1;
        c.vx *= k;
        c.vy *= k;
        out.ax *= k;
        out.ay *= k;
        out.cap *= k;
        if (guide) {
          this.stageThreats?.guide?.(c, guide, out);
        }
        if (
          this.phase === "feed" &&
          c.species.behavior !== "anchor" &&
          this.heldSibling(c) &&
          touchesView(this.view, c.x, c.y, c.r + this.player.r * 4)
        ) {
          this.withdraw(c, out);
        } else if (this.phase === "feed" && this.unnamed(c)) {
          if (this.entrants.get(c.species.id)?.id !== c.id) {
            this.shy(c, out);
          } else if (
            this.outgrown(c) ||
            (!this.entrantReady(c.species.id) && touchesView(this.view, c.x, c.y, c.r))
          ) {
            this.withdraw(c, out);
          } else {
            this.enter(c, out);
            this.shy(c, out);
          }
        }
        if (this.patrolling(c, ctx.safeR)) {
          this.patrol(c, out);
        }
        if (staging && this.director.withdrawing(c)) {
          this.stageWithdraw(c, out);
        } else if (staging && this.stageEntering(c)) {
          this.stageEnter(c, out, dt);
        }
      }
      if (isBossPart(c.species) || isApex(c.species)) {
        if (isApex(c.species)) {
          this.integrateCreature(c, dt, 1e6);
        }
        continue;
      }
      if (feastBoss && c.stun <= 0) {
        this.feast?.steer(c, feastBoss, this.time, edibleR, out);
      }
      if (ctx.safeR > 0 && c.stun <= 0 && c.species.spawnWeight > 0 && c.r >= ctx.edibleR) {
        this.keepClear(c, ctx.safeR, out);
      }
      if (this.phase === "critical" && c.species.spawnWeight > 0) {
        const fx = c.x - p.x;
        const fy = c.y - p.y;
        const fd = len(fx, fy) || 1;
        out.ax += (fx / fd) * 420;
        out.ay += (fy / fd) * 420;
        out.cap = Math.max(out.cap, c.species.params.speed * 1.6 + 40);
      }
      const haste = this.mods.creatureSpeedMult;
      c.vx += out.ax * haste * dt;
      c.vy += out.ay * haste * dt;
      this.integrateCreature(c, dt, out.cap * haste);
      if (this.director.quiet(c)) {
        this.mouthAway(c, dt);
      }
      if (c.species.behavior === "vortex" && c.r >= this.edibleRadius()) {
        const pulse = this.threats?.pull(c, this.time);
        if (pulse) {
          this.applyPulse(c, pulse.aim, pulse.prey, dt);
        } else if (c.vortex > 0.05 && !this.director.harmless(c) && !this.awaitsCard(c)) {
          this.applyVortex(c, dt);
        }
      }
    }
  }

  private mouthAway(c: Creature, dt: number): void {
    const p = this.player;
    const away = Math.atan2(c.y - p.y, c.x - p.x);
    if (Math.abs(wrapAngle(c.heading - away)) > Math.PI / 2) {
      c.heading = approachAngle(c.heading, away, 4 * dt);
    }
  }

  /** The rotifer whose inhale or vortex moved the player this step, or 0. */
  pulledBy(): number {
    return this.pullOnPlayer()?.pullBy ?? 0;
  }

  /** A feed body of a gated kind whose card has not shown: it may not alert, pull or hurt by contact. */
  awaitsCard(c: Creature): boolean {
    return (
      this.phase === "feed" && this.gatedId(c.species.id) && !this.seenThreats.has(c.species.id)
    );
  }

  private gatedId(id: string): boolean {
    const def = speciesById(id);
    return (
      CARD_WAIT.on && def !== undefined && !this.handKinds.has(id) && gateOf(this.stage, def) > 0
    );
  }

  /** A giant that cannot hurt yet: unseen, or met and not yet armed (3 s past his look, swollen for a fresh reaction, clear of him). */
  giantCalm(c: Creature): boolean {
    return this.director.harmless(c);
  }

  /** A harmless giant showing no danger yet: dimmed rim, mouth turned away. */
  giantQuiet(c: Creature): boolean {
    return this.director.quiet(c);
  }

  /** A giant swelling to arm: rim back, still harmless. */
  giantArming(c: Creature): boolean {
    return this.director.arming(c);
  }

  private integrateCreature(c: Creature, dt: number, cap: number): void {
    const sp = len(c.vx, c.vy);
    if (sp > cap) {
      const k = Math.max(cap / sp, Math.exp(-5 * dt));
      c.vx *= k;
      c.vy *= k;
    }
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (this.twist?.flowAt) {
      const f = this.flowAt(c.x, c.y, this.flowTmp);
      const k = (c.species.flowFactor ?? 1) * dt;
      c.x += f.x * k;
      c.y += f.y * k;
    }
    const d = len(c.x, c.y);
    const limit = this.arenaR - c.r;
    if (d > limit && d > 0) {
      const nx = c.x / d;
      const ny = c.y / d;
      c.x = nx * limit;
      c.y = ny * limit;
      const radial = c.vx * nx + c.vy * ny;
      const slide =
        this.phase === "feed" &&
        DISH_PRESSURE.wallLane > 0 &&
        this.threats !== null &&
        c.species.behavior === "hunt" &&
        c.mode === HUNT_CHASE;
      if (radial > 0) {
        const k = slide ? 1 : 1.6;
        c.vx -= nx * radial * k;
        c.vy -= ny * radial * k;
      }
      if (!slide) {
        c.wallTimer = 0.12;
      }
      if (c.species.behavior === "patrol") {
        c.heading = Math.atan2(-c.y, -c.x) + this.worldRng.range(-0.6, 0.6);
      }
    }
    if (
      c.species.faces &&
      !SELF_HEADING.has(c.species.behavior) &&
      !isBossPart(c.species) &&
      !isApex(c.species) &&
      !this.threats?.holdsHeading(c)
    ) {
      const s2 = len(c.vx, c.vy);
      if (s2 > 6) {
        const travel = Math.atan2(c.vy, c.vx);
        c.heading = approachAngle(c.heading, travel, 5 * dt);
        if (!Number.isNaN(c.wander)) {
          c.wander = approachAngle(c.wander, travel, 5 * dt);
        }
      }
    }
  }

  private pulsePlayer(): boolean {
    const p = this.player;
    const edible = this.edibleRadius();
    for (const rot of this.creatures) {
      if (!rot.alive || rot.species.behavior !== "vortex" || rot.r < edible) {
        continue;
      }
      const pulse = this.threats?.pull(rot, this.time);
      if (!pulse?.live) {
        continue;
      }
      if (pulse.player > 0 && p.r < rot.r) {
        this.pulseFrom = rot.id;
        const m = mouthOf(rot, pulse.aim, PULSE_MOUTH);
        const reach = pulseReach(rot);
        pulseAccel(m.x, m.y, pulse.aim, reach, p.x, p.y, p.r, pulse.player, PULSE_PULL);
      }
      return true;
    }
    return false;
  }

  private readPulls(): void {
    if (!this.threats) {
      return;
    }
    this.threats.readPulls(this.threatHost());
    if (this.threats.takeFlowCut()) {
      this.pulseFlow.x = 0;
      this.pulseFlow.y = 0;
    }
  }

  private pullPlayer(dt: number): void {
    const p = this.player;
    PULSE_PULL.x = 0;
    PULSE_PULL.y = 0;
    this.vortexFrom = 0;
    const live = p.alive && this.phase !== "dead" && this.graceRadius() <= 0;
    const cut = this.threats?.takeFlowCut() ?? false;
    const pulsing = live && this.pulsePlayer();
    if (p.lungeActive > 0 || cut) {
      this.pulseFlow.x = 0;
      this.pulseFlow.y = 0;
    } else {
      stepPulseFlow(this.pulseFlow, PULSE_PULL.x, PULSE_PULL.y, dt, this.topSpeed());
    }
    if (!live || pulsing) {
      return;
    }
    const edible = this.edibleRadius();
    let strongest = 0;
    for (const rot of this.creatures) {
      if (!rot.alive || rot.species.behavior !== "vortex" || rot.r < edible || p.r >= rot.r) {
        continue;
      }
      if (
        rot.vortex <= 0.05 ||
        this.director.harmless(rot) ||
        this.awaitsCard(rot) ||
        this.threats?.pull(rot, this.time)
      ) {
        continue;
      }
      const range = vortexRange(rot);
      const mx = rot.x + Math.cos(rot.heading) * rot.r * 0.85;
      const my = rot.y + Math.sin(rot.heading) * rot.r * 0.85;
      const dx = mx - p.x;
      const dy = my - p.y;
      const d = len(dx, dy);
      if (d < range && d > 1) {
        const f =
          DISH_PRESSURE.pullStrength *
          rot.vortex *
          DISH_PRESSURE.pullPlayer *
          (1 - d / range) *
          (0.55 + 0.45 * (1 - p.r / rot.r));
        p.vx += (dx / d) * f * dt;
        p.vy += (dy / d) * f * dt;
        if (f > strongest) {
          strongest = f;
          this.vortexFrom = rot.id;
        }
      }
    }
  }

  private applyVortex(rot: Creature, dt: number): void {
    const range = vortexRange(rot);
    const strength = DISH_PRESSURE.pullStrength * rot.vortex;
    const mx = rot.x + Math.cos(rot.heading) * rot.r * 0.85;
    const my = rot.y + Math.sin(rot.heading) * rot.r * 0.85;
    for (const c of this.creatures) {
      if (!c.alive || c === rot || c.r >= rot.r * 0.7 || isBossPart(c.species)) {
        continue;
      }
      if (isApex(c.species)) {
        continue;
      }
      const dx = mx - c.x;
      const dy = my - c.y;
      const d = len(dx, dy);
      if (d < range && d > rot.r * 0.3) {
        const f = strength * 1.2 * (1 - d / range);
        c.vx += (dx / d) * f * dt;
        c.vy += (dy / d) * f * dt;
      }
    }
  }

  private applyPulse(rot: Creature, aim: number, prey: number, dt: number): void {
    const m = mouthOf(rot, aim, PULSE_MOUTH);
    const reach = pulseReach(rot);
    const edible = this.edibleRadius();
    const strength = DISH_PRESSURE.pullStrength * PULSE.prey * prey;
    for (const c of this.creatures) {
      if (!c.alive || c === rot || c.r >= rot.r * PULSE.preyRatio || c.r >= edible) {
        continue;
      }
      if (c.species.hazard || c.species.behavior === "spill" || isBossPart(c.species)) {
        continue;
      }
      if (isApex(c.species) || !touchesView(this.view, c.x, c.y, c.r)) {
        continue;
      }
      coneAccel(m.x, m.y, aim, reach, c.x, c.y, strength, PULSE_PULL);
      c.vx += PULSE_PULL.x * dt;
      c.vy += PULSE_PULL.y * dt;
    }
    if (rot.vortex > 0.05) {
      this.applyVortex(rot, dt);
    }
  }

  private stepAllies(dt: number): void {
    const p = this.player;
    const s = this.stats;
    while (this.spores.length < s.sporeCount) {
      this.spores.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 3, targetId: 0, angle: 0 });
    }
    const sporeOrbit = p.r * 2 + 6;
    for (let i = 0; i < this.spores.length; i++) {
      const sp = this.spores[i];
      sp.angle = this.time * 2.4 + (i / this.spores.length) * TAU;
      sp.r = Math.max(3, p.r * 0.22);
      sp.x = p.x + Math.cos(sp.angle) * sporeOrbit;
      sp.y = p.y + Math.sin(sp.angle) * sporeOrbit;
    }
    while (this.clones.length < s.cloneCount) {
      const a = this.worldRng.angle();
      this.clones.push({
        x: p.x + Math.cos(a) * p.r * 2,
        y: p.y + Math.sin(a) * p.r * 2,
        vx: 0,
        vy: 0,
        r: p.r * MT.mitosis.size,
        targetId: 0,
        angle: (this.clones.length * Math.PI) / Math.max(1, s.cloneCount) + Math.PI * 0.75,
      });
    }
    const top = this.topSpeed();
    for (let i = 0; i < this.clones.length; i++) {
      const cl = this.clones[i];
      cl.r = p.r * MT.mitosis.size;
      let target = cl.targetId ? this.byId.get(cl.targetId) : undefined;
      if (
        target &&
        (!target.alive || target.r >= cl.r || len(target.x - p.x, target.y - p.y) > p.r * 9)
      ) {
        target = undefined;
        cl.targetId = 0;
      }
      if (!target) {
        let best = p.r * 6.5;
        for (const c of this.creatures) {
          if (!c.alive || c.r >= cl.r || c.species.hazard || c.parentId) {
            continue;
          }
          if (isApex(c.species)) {
            continue;
          }
          const d = len(c.x - cl.x, c.y - cl.y);
          if (d < best) {
            best = d;
            target = c;
          }
        }
        cl.targetId = target ? target.id : 0;
      }
      let tx: number;
      let ty: number;
      if (target) {
        tx = target.x;
        ty = target.y;
      } else {
        const a = p.facing + Math.PI + (i === 0 ? -0.9 : 0.9);
        tx = p.x + Math.cos(a) * p.r * 2.1;
        ty = p.y + Math.sin(a) * p.r * 2.1;
      }
      const dx = tx - cl.x;
      const dy = ty - cl.y;
      const d = len(dx, dy) || 1;
      const want = Math.min(top * (target ? 1.05 : 1.2), d * 6);
      const tvx = (dx / d) * want;
      const tvy = (dy / d) * want;
      const k = 1 - Math.exp(-8 * dt);
      cl.vx += (tvx - cl.vx) * k;
      cl.vy += (tvy - cl.vy) * k;
      cl.x += cl.vx * dt;
      cl.y += cl.vy * dt;
      const cd = len(cl.x, cl.y);
      if (cd > this.arenaR - cl.r) {
        cl.x *= (this.arenaR - cl.r) / cd;
        cl.y *= (this.arenaR - cl.r) / cd;
      }
      if (target && len(target.x - cl.x, target.y - cl.y) < cl.r + target.r * 0.8) {
        this.eat(target, true, cl.x, cl.y, MT.mitosis.pay);
        cl.targetId = 0;
      }
    }
  }

  private stepInteractions(dt: number): void {
    const p = this.player;
    const s = this.stats;
    const edibleR = this.currentEdibleRadius();
    const grazeGap = TUNING.graze.gapBase + TUNING.graze.gapPerRadius * p.r;
    const chemoRange = this.chemotaxisRange();
    const auraRange = 2.2 * p.r;
    const sporeR = this.spores.length > 0 ? this.spores[0].r : 0;
    this.grazeHolding = false;
    const boss = this.boss;
    for (const c of this.creatures) {
      if (!c.alive || boss?.intangible?.(c)) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy);
      const edible =
        !c.species.hazard && c.r < (this.bossBody(c) ? this.bossEdibleRadius() : edibleR);
      if (edible) {
        c.grazeArmed = false;
        if (d < p.r + c.r * 0.9 && (c.species.behavior !== "spill" || c.age > SPILL_PICKUP_DELAY)) {
          this.eat(c, false, p.x, p.y);
          if (!p.alive) {
            return;
          }
          continue;
        }
        if (
          chemoRange > 0 &&
          c.r < p.r * 0.4 &&
          d < chemoRange &&
          d > 1 &&
          !isBossPart(c.species)
        ) {
          const f = (520 + 2 * p.r) * (1 - (d / chemoRange) * 0.6);
          c.vx -= (dx / d) * f * dt;
          c.vy -= (dy / d) * f * dt;
        }
      } else {
        const hitDist = (p.r + c.r) * TUNING.capsid.damageHitboxScale;
        if (d < hitDist) {
          c.grazeArmed = false;
          c.lastGraze = this.time;
          this.contactDanger(c, d, dx, dy);
          if (!p.alive || this.phase === "dead") {
            return;
          }
        } else if (d < p.r + c.r + grazeGap) {
          if (
            !c.grazeArmed &&
            p.invuln <= 0 &&
            this.time - c.lastGraze > TUNING.graze.cooldown &&
            len(p.vx, p.vy) > this.topSpeed() * 0.35
          ) {
            c.grazeArmed = true;
          }
          if (c.grazeArmed) {
            this.grazeHolding = true;
          }
        } else if (c.grazeArmed) {
          this.settleGraze(c);
        }
      }
      if (
        s.auraRate > 0 &&
        d < auraRange + c.r * 0.5 &&
        c.species.behavior !== "spill" &&
        !this.bossBody(c)
      ) {
        this.auraDrain(c, dt);
      }
      if (sporeR > 0 && !edible && !this.bossBody(c)) {
        for (const sp of this.spores) {
          if (this.time - c.lastSporeHit < 0.8) {
            break;
          }
          if (len(c.x - sp.x, c.y - sp.y) < sporeR + c.r) {
            c.lastSporeHit = this.time;
            this.shrinkCreature(c, 0.1, "spore");
            const kx = c.x - p.x;
            const ky = c.y - p.y;
            const kd = len(kx, ky) || 1;
            const kick = isApex(c.species) ? 60 : 220;
            c.vx += (kx / kd) * kick;
            c.vy += (ky / kd) * kick;
          }
        }
      }
    }
  }

  private settleGraze(c: Creature): void {
    const p = this.player;
    c.grazeArmed = false;
    c.lastGraze = this.time;
    const bonus = Math.round(c.r * TUNING.graze.scorePerRadius * this.scoreMultiplier());
    this.score += bonus;
    this.run.grazes++;
    if (p.frenzy > 0) {
      p.frenzyT = this.frenzyWindow();
    }
    this.emit({ type: "graze", id: c.id, x: c.x, y: c.y, score: bonus });
  }

  /** How far Chemotaxis draws small prey in, or 0 without it. */
  chemotaxisRange(): number {
    const p = this.player;
    const s = this.stats;
    const base = s.chemotaxisRange > 0 ? s.chemotaxisRange * p.r + CHEMOTAXIS_REACH : 0;
    if (!this.mut.overdrive) {
      return base;
    }
    return base > 0
      ? base * MT.overdrive.chemotaxis
      : CHEMOTAXIS_BASE_RANGE * p.r + CHEMOTAXIS_REACH;
  }

  /** The prey Chemotaxis is drawing in nearest you, for the whiskers to bend toward. */
  chemotaxisPrey(): Creature | null {
    const range = this.chemotaxisRange();
    const p = this.player;
    if (range <= 0) {
      return null;
    }
    let best: Creature | null = null;
    let bestD = range;
    for (const c of this.creatures) {
      if (!c.alive || !c.edible || c.species.hazard || c.r >= p.r * 0.4 || isBossPart(c.species)) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (d < bestD && d > 1) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private contactDanger(c: Creature, d: number, dx: number, dy: number): void {
    const p = this.player;
    const nx = d > 0 ? dx / d : 1;
    const ny = d > 0 ? dy / d : 0;
    const m = this.mut;
    if (c.id === m.latchId) {
      return;
    }
    if (c.id === m.quietId) {
      if (this.time < m.quietUntil) {
        if (m.quietHold) {
          const hit = (p.r + c.r) * TUNING.capsid.damageHitboxScale;
          p.x = c.x - nx * hit;
          p.y = c.y - ny * hit;
          const inward = p.vx * nx + p.vy * ny;
          if (inward > 0) {
            p.vx -= nx * inward;
            p.vy -= ny * inward;
          }
        }
        return;
      }
      m.quietId = 0;
    }
    if (!c.species.hazard && this.huntActive() && !this.fedBoss(c)) {
      const push = Math.max(len(c.vx, c.vy), this.topSpeed() * 0.8);
      c.vx = nx * push;
      c.vy = ny * push;
      c.stun = Math.max(c.stun, 0.35);
      return;
    }
    if (c.id === m.planId && this.time <= m.planUntil) {
      this.keepPromise(c, nx, ny);
      return;
    }
    if (
      p.invuln > 0 ||
      p.lungeInvuln > 0 ||
      this.godMode ||
      this.director.harmless(c) ||
      this.awaitsCard(c) ||
      (this.phase === "boss" && this.boss?.harmlessBody?.(c) === true)
    ) {
      return;
    }
    let credit: HitCredit | undefined;
    if (this.boss?.owns?.(c.id) ?? false) {
      const host = this.bossHost();
      if (this.boss?.allowHit && !this.boss.allowHit(c, host)) {
        return;
      }
      credit = this.boss?.credit?.(c, host);
    } else if (this.stageThreats) {
      const host = this.threatHost();
      if (!this.stageThreats.allowHit(c, host)) {
        return;
      }
      credit = this.stageThreats.credit?.(c, host);
    }
    this.hit(c, nx, ny, 0, 0, "", credit);
  }

  /** A boss limb's contact: the boss's own gate and credit, then an ordinary hit by the boss. */
  private bossStrike(by: Creature, fromX: number, fromY: number): boolean {
    const p = this.player;
    if (!p.alive || !this.fighting() || p.invuln > 0 || p.lungeInvuln > 0 || this.godMode) {
      return false;
    }
    const host = this.bossHost();
    if (this.boss?.allowHit && !this.boss.allowHit(by, host)) {
      return false;
    }
    const credit = this.boss?.credit?.(by, host);
    const dx = fromX - p.x;
    const dy = fromY - p.y;
    const d = len(dx, dy);
    this.hit(by, d > 0 ? dx / d : 1, d > 0 ? dy / d : 0, fromX, fromY, "", credit);
    return true;
  }

  hurtPlayer(fromX: number, fromY: number, source = "arc", arcId?: number): boolean {
    const p = this.player;
    const active = this.fighting();
    if (!p.alive || !active || p.invuln > 0 || p.lungeInvuln > 0 || this.godMode) {
      return false;
    }
    const dx = fromX - p.x;
    const dy = fromY - p.y;
    const d = len(dx, dy);
    this.hit(null, d > 0 ? dx / d : 1, d > 0 ? dy / d : 0, fromX, fromY, source, undefined, arcId);
    return true;
  }

  /**
   * What else is moving the player as she is hit, for telemetry: a rotifer's inhale (its flow),
   * a rotifer's vortex (folded into her own velocity), or a current. `pullVx`/`pullVy` is the
   * displacement on top of her own velocity.
   */
  private pullOnPlayer(): {
    pull: "inhale" | "vortex" | "current";
    pullBy?: number;
    pullVx: number;
    pullVy: number;
  } | null {
    const f = this.pulseFlow;
    const d = this.drift;
    const flow = { pullVx: f.x + d.x, pullVy: f.y + d.y };
    if (this.pulseFrom > 0 && len(f.x, f.y) >= PULL_FELT) {
      return { pull: "inhale", pullBy: this.pulseFrom, ...flow };
    }
    if (this.vortexFrom > 0) {
      return { pull: "vortex", pullBy: this.vortexFrom, ...flow };
    }
    if (len(d.x, d.y) >= PULL_FELT) {
      return { pull: "current", ...flow };
    }
    return null;
  }

  private hit(
    c: Creature | null,
    nx: number,
    ny: number,
    fromX = 0,
    fromY = 0,
    source = "",
    credit?: HitCredit,
    arcId?: number,
  ): void {
    const p = this.player;
    const s = this.stats;
    if (this.mut.latchId !== 0) {
      this.releaseLatch("break");
    }
    const contact = {
      nx,
      ny,
      inVx: p.vx,
      inVy: p.vy,
      ...(c
        ? {
            byVx: c.vx,
            byVy: c.vy,
            byMode: c.mode,
            ...(c.species.hazard && c.parentId > 0 ? { byParent: c.parentId } : null),
          }
        : null),
      ...this.pullOnPlayer(),
    };
    p.capsid--;
    this.run.hitsTaken++;
    const fraction = this.phase === "feed" ? this.stage.feedSpill : undefined;
    const spill = p.mass * (fraction ?? TUNING.capsid.spillFraction);
    p.mass -= spill;
    p.r = Math.sqrt(p.mass);
    this.spawnSpill(spill);
    const kb = TUNING.capsid.knockback * Math.pow(p.r / TUNING.startRadius, 0.5);
    p.vx = -nx * kb;
    p.vy = -ny * kb;
    p.lungeActive = 0;
    p.invuln = TUNING.capsid.invulnTime;
    if (c && c.species.hazard && c.lifetime < Infinity) {
      this.emit({ type: "shrink", id: c.id, x: c.x, y: c.y, amount: 1, source: "spent" });
      this.despawn(c);
    }
    this.emit({
      type: "hit",
      x: p.x + nx * p.r,
      y: p.y + ny * p.r,
      fromX: c ? c.x : fromX,
      fromY: c ? c.y : fromY,
      capsid: p.capsid,
      spilled: spill,
      byId: c ? c.id : 0,
      bySpecies: c ? c.species.id : source,
      fatal: p.capsid <= 0 && !(s.dormant && !p.dormantUsed),
      ...contact,
      ...credit,
      ...(arcId === undefined ? null : { arcId }),
    });
    if (s.titan && c) {
      this.shrinkCreature(c, 0.3, "titan");
      const kick = isApex(c.species) ? 140 : 420;
      c.vx = nx * kick;
      c.vy = ny * kick;
      c.stun = Math.max(c.stun, 0.6);
      this.emit({ type: "titanRepel", id: c.id, x: c.x, y: c.y });
    }
    if (s.molt) {
      const radius = p.r * 5 + 50;
      for (const o of this.creatures) {
        if (!o.alive || o.species.behavior === "spill") {
          continue;
        }
        if (len(o.x - p.x, o.y - p.y) - o.r < radius) {
          this.shrinkCreature(o, 0.25, "molt");
          o.stun = Math.max(o.stun, 1.5);
        }
      }
      this.emit({ type: "molt", x: p.x, y: p.y, radius });
    }
    if (p.capsid <= 0) {
      if (s.dormant && !p.dormantUsed) {
        p.dormantUsed = true;
        p.capsid = 1;
        p.invuln = 2.2;
        const radius = p.r * 8 + 120;
        for (const o of this.creatures) {
          if (!o.alive || o.species.behavior === "spill") {
            continue;
          }
          const ox = o.x - p.x;
          const oy = o.y - p.y;
          const od = len(ox, oy) || 1;
          if (od - o.r < radius) {
            this.shrinkCreature(o, 0.3, "dormant");
            const kick = isApex(o.species) ? 220 : 600;
            o.vx = (ox / od) * kick;
            o.vy = (oy / od) * kick;
            o.stun = Math.max(o.stun, 1);
          }
        }
        this.emit({ type: "revive", x: p.x, y: p.y, radius });
      } else {
        p.alive = false;
        p.capsid = 0;
        this.phase = "dead";
        if (this.budOut()) {
          this.loseBud();
        }
        if (this.hive.state !== "home") {
          this.endHive("dead");
        }
        if (this.host.state !== "none") {
          this.loseHost();
        }
        if (c) {
          c.stun = Math.max(c.stun, TUNING.capsid.killerHold);
          c.vx = 0;
          c.vy = 0;
        }
        this.emit({
          type: "death",
          x: p.x,
          y: p.y,
          killer: c ? c.species.id : source,
          killerId: c ? c.id : 0,
          killerX: c ? c.x : fromX,
          killerY: c ? c.y : fromY,
          killerR: c ? c.r : 0,
        });
      }
    }
  }

  private auraDrain(c: Creature, dt: number): void {
    const resist = c.species.shrinkResist ?? 1;
    const before = c.r * c.r;
    const lost = before * this.stats.auraRate * resist * dt;
    c.r = Math.sqrt(Math.max(0, before - lost));
    this.noteShrink(c, before, c.r * c.r);
    this.procs.drain(c, before, c.r * c.r, this.time);
    c.shedAcc += lost;
    const moteR = Math.max(2.5, Math.min(5, c.r * 0.3));
    if (c.shedAcc >= moteR * moteR) {
      this.spawnShed(c, c.shedAcc, 1);
      c.shedAcc = 0;
    }
    if (c.r < 2.2) {
      this.dissolve(c, "aura");
    }
  }

  shrinkCreature(c: Creature, frac: number, source: string): void {
    if (!c.alive || this.bossBody(c)) {
      return;
    }
    const resist = c.species.shrinkResist ?? 1;
    const f = CAPPED_SHRINK.has(source) ? this.capShrink(c, frac * resist) : frac * resist;
    if (f <= 0) {
      return;
    }
    const before = c.r * c.r;
    c.r *= 1 - f;
    this.noteShrink(c, before, c.r * c.r);
    this.procs.shrink(c, source, before, c.r * c.r, this.time);
    this.emit({ type: "shrink", id: c.id, x: c.x, y: c.y, amount: f, source });
    if (c.r < 2.2) {
      this.dissolve(c, source);
    }
  }

  private noteShrink(c: Creature, before: number, after: number): void {
    this.shrinkWindow(c.id).add(this.time, before, after);
    this.shrunkAt.set(c.id, this.time);
  }

  private shrinkWindow(id: number): TrailingLoss {
    let w = this.shrinkWindows.get(id);
    if (!w) {
      w = new TrailingLoss(MT.shrinkCap.windowS);
      this.shrinkWindows.set(id, w);
    }
    return w;
  }

  /**
   * Secondary shrink keeps to its per-body budget: inside any trailing window, no more than a share
   * of the mass the body had at the window's start. Returns the radius fraction this shrink may take.
   */
  private capShrink(c: Creature, f: number): number {
    const mass = c.r * c.r;
    const want = mass * (1 - (1 - f) * (1 - f));
    const room = this.shrinkWindow(c.id).room(this.time, mass, MT.shrinkCap.mass);
    if (want <= room) {
      return f;
    }
    return room <= 0 ? 0 : 1 - Math.sqrt(1 - room / mass);
  }

  private dissolve(c: Creature, source: string): void {
    if (isApex(c.species)) {
      c.r = 2.3;
      return;
    }
    this.emit({ type: "shrink", id: c.id, x: c.x, y: c.y, amount: 1, source });
    this.despawn(c);
  }

  private spawnShed(c: Creature, area: number, maxCount: number): void {
    const def = speciesById(this.stage.moteSpecies) ?? SPECIES.mote;
    const count = clamp(Math.round(area / 30), 1, maxCount);
    const r = Math.max(2.4, Math.min(bodyRadius(def) * 1.2, Math.sqrt(area / count)));
    for (let i = 0; i < count; i++) {
      const a = this.worldRng.angle();
      const m = this.spawnCreature(def, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, r, 0);
      m.vx = c.vx + Math.cos(a) * this.worldRng.range(60, 140);
      m.vy = c.vy + Math.sin(a) * this.worldRng.range(60, 140);
      m.lifetime = 20;
      m.mode = 1;
    }
  }

  private spawnSpill(area: number): void {
    const p = this.player;
    const def = SPECIES.spill;
    const count = clamp(Math.round(area / 24), 4, 14);
    const r = Math.sqrt(area / count);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + this.worldRng.range(-0.3, 0.3);
      const speed = this.worldRng.range(140, 320) * Math.pow(p.r / TUNING.startRadius, 0.4);
      const m = this.spawnCreature(
        def,
        p.x + Math.cos(a) * p.r * 0.8,
        p.y + Math.sin(a) * p.r * 0.8,
        r,
        0,
      );
      m.vx = Math.cos(a) * speed + p.vx * 0.3;
      m.vy = Math.sin(a) * speed + p.vy * 0.3;
      m.lifetime = SPILL_LIFETIME;
    }
  }

  private eat(c: Creature, byClone: boolean, atX: number, atY: number, helperPay = 0.85): void {
    const p = this.player;
    const s = this.stats;
    const f = TUNING.frenzy;
    const isSpill = c.species.id === "spill";
    const pounce = !byClone && !isSpill && p.lungeActive > 0;
    const firstPounce = pounce && this.pounceDash !== this.run.lunges;
    if (firstPounce) {
      this.pounceDash = this.run.lunges;
    }
    const meal: MealFacts = {
      helper: byClone,
      pulled: this.mut.singularityT > 0 && this.pullIds.includes(c.id),
      pounce,
      firstPounce,
      big: c.r >= MT.chain.bigMeal * p.r,
      payloadBig: c.r >= MT.payload.bigMeal * p.r,
      preR: p.r,
      ordinary: !isSpill && !isApex(c.species) && !this.fedPart(c),
      kid: this.chainKids.has(c.id),
      chainFlip: this.chainFlips.has(c.id),
    };
    this.procs.beginMeal(c, byClone, meal.pulled, pounce, this.run.lunges, p.r);
    if (!byClone && !isSpill && this.host.state === "unripe") {
      this.ripenHost();
    }
    const spotted =
      MT.pup.spotter &&
      !byClone &&
      c.id === this.mut.pupClaim &&
      !this.mut.pupGoing &&
      this.time - this.mut.pupClaimAt < MT.pup.headStart &&
      this.pupClaimSafe(c);
    if (!byClone && c.id === this.mut.pupClaim) {
      this.procs.pupLost("player");
      this.pupWon = c.id;
      if (c.id === this.pupSightId) {
        this.procs.pupSightAssist();
      }
    }
    const bigGame = this.bigGamePay(meal);
    if (isSpill) {
      if (p.frenzyT > 0) {
        p.frenzyT = Math.max(p.frenzyT, this.frenzyWindow());
      }
    } else {
      if (p.frenzyT > 0) {
        p.frenzy++;
        const callouts: ReadonlyArray<number> = f.callouts;
        if (callouts.includes(p.frenzy)) {
          this.emit({ type: "frenzyCallout", stacks: p.frenzy });
        }
      } else {
        p.frenzy = 0;
      }
      p.frenzyT = this.frenzyWindow();
      this.run.maxFrenzy = Math.max(this.run.maxFrenzy, p.frenzy);
      if (!byClone && this.stats.weave) {
        this.weaveMeal();
      }
    }
    let gain: number;
    if (isSpill) {
      gain = c.r * c.r * TUNING.capsid.spillReturn;
    } else {
      const frenzyBonus = Math.min(f.biomassCap, f.biomassPerStack * p.frenzy);
      const base = this.fedPart(c)
        ? (this.boss?.partGain?.(c) ?? 0)
        : c.r * c.r * this.efficiency();
      gain =
        base *
        s.biomassMult *
        (1 + frenzyBonus) *
        (pounce ? 1 + TUNING.lunge.pounceBonus : 1) *
        (byClone ? helperPay : 1) *
        (meal.pulled && meal.ordinary ? MT.singularity.pulledPay : 1) *
        bigGame;
      if (this.hostEligible(c, meal)) {
        gain = this.plantHost(c, gain);
      }
    }
    const points = isSpill ? 0 : c.r * this.scoreMultiplier();
    this.score += points;
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!isSpill && !this.growthLocked()) {
      p.xp += gain;
    }
    if (!isSpill) {
      this.run.eaten++;
    }
    if (pounce) {
      this.run.pounces++;
    }
    if (!byClone && !isSpill && this.mods.lungeRefund > 0 && p.lungeCharges < s.lungeCharges) {
      p.lungeCd = Math.max(
        0.001,
        p.lungeCdFrom + TUNING.lunge.refundFloor - this.time,
        p.lungeCd - s.lungeCooldown * this.mods.lungeRefund,
      );
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    const isBoss = isApex(c.species);
    this.emit({
      type: "eat",
      id: c.id,
      species: c.species.id,
      x: c.x,
      y: c.y,
      r: c.r,
      score: Math.round(points),
      gain,
      pounce,
      frenzy: p.frenzy,
      byClone,
      boss: isBoss,
    });
    if (byClone) {
      this.emit({ type: "cloneEat", x: atX, y: atY });
    }
    this.emit({ type: "grow", r: p.r, prevR });
    if (p.frenzy > 0 && !isSpill) {
      this.emit({ type: "frenzy", stacks: p.frenzy });
    }
    if (!isSpill && s.regenEvery > 0) {
      p.eatsSinceRegen++;
      if (p.eatsSinceRegen >= s.regenEvery) {
        p.eatsSinceRegen = 0;
        if (p.capsid < p.maxCapsid) {
          p.capsid++;
          this.emit({ type: "heal", capsid: p.capsid });
        }
        this.emit({ type: "regenTick" });
      }
    }
    this.afterEat(c, isSpill || isBoss, meal);
    this.procs.endMeal();
    const parentId = c.parentId;
    this.despawn(c);
    if (parentId && this.boss && parentId === this.boss.id) {
      this.boss.onPartEaten(this.bossHost(), c);
    }
    if (!isBoss && p.r > prevR && this.boss?.playerGrew) {
      this.boss.playerGrew(this.bossHost());
    }
    if (isBoss) {
      this.run.bossesDevoured++;
      this.phase = "outbreak";
      this.settleHost();
      this.phaseTimer = 0;
      p.invuln = 99;
      this.emit({ type: "bossDevour", id: c.id, x: c.x, y: c.y, r: c.r });
    }
    this.checkGrowth();
    if (spotted) {
      this.pupSpot(c, gain * MT.pup.spotterShare);
    }
  }

  /** Spotter: you bit the pup's mark inside your head start, so it darts in beside the bite and the meal pays a bonus. */
  private pupSpot(c: Creature, gain: number): void {
    const m = this.mut;
    const p = this.player;
    const d = len(c.x - p.x, c.y - p.y) || 1;
    const out = p.r * (1 + 1.5 * MT.pup.size);
    m.pupSpringX = ((c.x - p.x) / d) * out;
    m.pupSpringY = ((c.y - p.y) / d) * out;
    m.pupSpringT = MT.pup.springTime;
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!this.growthLocked()) {
      p.xp += gain;
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.procs.pupSpot(gain);
    this.emit({ type: "pupSpot", x: c.x, y: c.y, gain });
    this.emit({ type: "grow", r: p.r, prevR });
    this.checkGrowth();
  }

  private checkGrowth(): void {
    const p = this.player;
    while (p.xp >= this.xpForNextLevel()) {
      p.level++;
      this.pendingLevels++;
      this.emit({ type: "level", level: p.level });
    }
    this.updateTier();
  }

  private updateTier(): void {
    const p = this.player;
    const radii = TUNING.growth.tierRadii;
    let tier = 1;
    for (const tr of radii) {
      if (p.r >= tr) {
        tier++;
      }
    }
    if (tier !== p.tier) {
      const prev = p.tier;
      p.tier = tier;
      this.emit({ type: "tier", tier, prevTier: prev });
    }
  }

  private stepTimers(dt: number): void {
    const p = this.player;
    if (p.frenzyT > 0 && !this.grazeHolding) {
      p.frenzyT -= dt;
      if (p.frenzyT <= 0) {
        p.frenzyT = 0;
        if (p.frenzy > 0) {
          this.emit({ type: "frenzyEnd", stacks: p.frenzy });
        }
        p.frenzy = 0;
      }
    }
  }

  /** Phage Tail: one fork from the eaten cell into the nearest red cells in reach, a small mass share each. */
  private tailFork(meal: Creature): void {
    const p = this.player;
    const edibleR = this.currentEdibleRadius();
    const reach = MT.tail.reach * p.r;
    const near = this.creatures
      .filter((c) => c !== meal && this.ordinaryCell(c) && c.r >= edibleR && this.seen(c))
      .map((c) => ({ c, d: len(c.x - meal.x, c.y - meal.y) - c.r }))
      .filter((o) => o.d <= reach)
      .sort((a, b) => a.d - b.d || a.c.id - b.c.id)
      .slice(0, MT.tail.targets);
    if (near.length === 0) {
      return;
    }
    const mass = MT.tail.shrink[Math.min(this.stats.tailRank, MT.tail.shrink.length) - 1];
    const frac = 1 - Math.sqrt(1 - mass);
    for (const { c } of near) {
      this.shrinkCreature(c, frac, "tail");
    }
    this.emit({
      type: "tailFork",
      x: meal.x,
      y: meal.y,
      targets: near.map(({ c }) => ({ id: c.id, x: c.x, y: c.y })),
    });
  }

  /** Lytic Payload: one outward ripple from a big meal flips the nearest red cells near your size into food. */
  private payload(meal: Creature): void {
    const p = this.player;
    const edibleR = this.edibleRadius();
    const reach = MT.payload.reach * p.r;
    const rank = Math.min(this.stats.payloadRank, MT.payload.flips.length);
    const near = this.creatures
      .filter(
        (c) =>
          c !== meal &&
          this.ordinaryCell(c) &&
          !c.edible &&
          c.r >= edibleR &&
          c.r <= edibleR * MT.payload.margin &&
          this.seen(c) &&
          !this.committed(c),
      )
      .map((c) => ({ c, d: len(c.x - meal.x, c.y - meal.y) - c.r }))
      .filter((o) => o.d <= reach)
      .sort((a, b) => a.d - b.d || a.c.id - b.c.id)
      .slice(0, MT.payload.flips[rank - 1]);
    for (const { c } of near) {
      this.shrinkCreature(c, 1 - (edibleR * MT.payload.under) / c.r, "payload");
      this.payloadFlipped.add(c.id);
    }
    if (near.length > 0) {
      this.procs.payloadRipple(near.length);
    }
    this.emit({
      type: "payload",
      x: meal.x,
      y: meal.y,
      reach,
      targets: near.map(({ c }) => ({ id: c.id, x: c.x, y: c.y })),
    });
  }

  /**
   * A body mid-attack that a flip or a companion must never touch: telling, alerted, locked, chasing or attacking,
   * a Cortex intercept through its dash after the telegraph clears, or either end of a live Cortex link. A red
   * body in any behaviour mode counts; food in a mode is only fleeing or resting, so food counts on its tell alone.
   */
  private committed(c: Creature): boolean {
    return (
      c.telegraph > 0 ||
      (c.mode !== 0 && !c.edible) ||
      this.threats?.tellOf(c, this.time) !== undefined ||
      c.alert > 0 ||
      cortexThreatsOf(this.stageThreats)?.aim.intercepting(c.id) === true ||
      cortexArenaOf(this.twist)?.arcs.busy(c.id) === true
    );
  }

  /** A cell on screen just turned to food: Outgrowth Rush may prime toward it once. */
  private rushNotice(c: Creature): void {
    if (
      this.phase !== "feed" ||
      !this.ordinaryCell(c) ||
      !this.seen(c) ||
      this.rushDone.has(c.id)
    ) {
      return;
    }
    const assisted = this.time - (this.shrunkAt.get(c.id) ?? -Infinity) <= MT.rush.assistWindow;
    this.rushFlips.set(c.id, { at: this.time, assisted });
  }

  /** Whether your stick is held toward `c` past the Rush deflection and inside its cone. */
  private steeringAt(c: Creature): boolean {
    const p = this.player;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const stick = len(p.moveX, p.moveY);
    return (
      stick >= MT.rush.stick &&
      (p.moveX * dx + p.moveY * dy) / (stick * d) >= Math.cos(MT.rush.cone)
    );
  }

  private stepRush(dt: number): void {
    const m = this.mut;
    if (!this.stats.rush) {
      return;
    }
    if (m.rushId !== 0) {
      const t = this.byId.get(m.rushId);
      m.rushT -= dt;
      const reason =
        !t || !t.alive
          ? "gone"
          : !t.edible
            ? "lost"
            : !this.steeringAt(t)
              ? "turned"
              : m.rushT <= 0
                ? "time"
                : null;
      if (reason) {
        this.emit({ type: "rushEnd", id: m.rushId, reason });
        m.rushId = 0;
        m.rushT = 0;
      }
    }
    for (const [id, f] of this.rushFlips) {
      const c = this.byId.get(id);
      if (
        !c ||
        !c.alive ||
        !c.edible ||
        this.time - f.at > MT.rush.window ||
        this.rushDone.has(id)
      ) {
        this.rushFlips.delete(id);
        continue;
      }
      if (m.rushId === 0 && this.phase === "feed" && this.steeringAt(c)) {
        m.rushId = id;
        m.rushT = MT.rush.time;
        this.rushDone.add(id);
        this.rushFlips.delete(id);
        this.procs.rushPrime(f.assisted);
        this.emit({ type: "rushPrime", id, assisted: f.assisted });
      }
    }
  }

  /** Fever: the first meal of a spent DASH heats one pore; with all lit, the next one vents instead. */
  private feverPounce(): void {
    const m = this.mut;
    if (m.feverHeat >= MT.fever.heat) {
      m.feverHeat = 0;
      this.vent();
      return;
    }
    m.feverHeat++;
    const p = this.player;
    this.emit({ type: "feverHeat", heat: m.feverHeat, x: p.x, y: p.y });
  }

  /** The local vent: ordinary threats near you shrink; edible prey, hazards, Apexes and bosses are spared. */
  private vent(): void {
    const p = this.player;
    const edibleR = this.currentEdibleRadius();
    const reach = MT.fever.ventRadius * p.r;
    for (const c of this.creatures) {
      if (!this.ventable(c) || c.r < edibleR) {
        continue;
      }
      if (len(c.x - p.x, c.y - p.y) - c.r > reach) {
        continue;
      }
      this.shrinkCreature(c, MT.fever.ventShrink, "fever");
    }
    this.emit({ type: "feverVent", x: p.x, y: p.y, r: reach });
  }

  /** A red cell just turned to food: the Pup claims a shrink's flip in reach, or else your latest outgrowth. */
  private pupNotice(c: Creature, grew: boolean): void {
    const p = this.player;
    const m = this.mut;
    const shrunk = this.time - (this.shrunkAt.get(c.id) ?? -Infinity) <= MT.pup.flipWindow;
    if ((!shrunk && !grew) || this.phase !== "feed" || !this.ordinaryCell(c) || !this.pupSafe(c)) {
      return;
    }
    if (!this.seen(c) || len(c.x - p.x, c.y - p.y) - c.r > MT.pup.reach * p.r) {
      if (MT.pup.sightTrial) {
        this.pupSight.set(c.id, { at: this.time, shrunk });
      }
      return;
    }
    if (m.pupClaim !== 0 && (m.pupGoing || (m.pupShrunk && !shrunk))) {
      return;
    }
    if (m.pupClaim !== 0) {
      this.procs.pupLost("replaced");
    }
    this.pupMark(c, shrunk);
  }

  /** The pup marks a cell: your head start begins now. */
  private pupMark(c: Creature, shrunk: boolean): void {
    const m = this.mut;
    this.pupSight.delete(c.id);
    this.pupSightId = 0;
    this.procs.pupClaim(shrunk);
    m.pupSpringT = 0;
    m.pupClaim = c.id;
    m.pupClaimAt = this.time;
    m.pupShrunk = shrunk;
    m.pupGoing = false;
    m.pupCommit = false;
    this.emit({ type: "pupClaim", id: c.id, x: c.x, y: c.y, shrunk });
  }

  /** On screen and not veiled: the only cells the Tail forks into or the Pup claims. */
  private seen(c: Creature): boolean {
    return touchesView(this.view, c.x, c.y, c.r) && !this.veiled(c);
  }

  /** Where the pup rests: on its tether behind your rear rim. */
  pupHome(): Vec2 {
    const p = this.player;
    const sp = len(p.vx, p.vy);
    const hx = sp > 1 ? p.vx / sp : p.aimX;
    const hy = sp > 1 ? p.vy / sp : p.aimY;
    return { x: p.x - hx * p.r * MT.pup.home, y: p.y - hy * p.r * MT.pup.home };
  }

  private stepPup(dt: number): void {
    const m = this.mut;
    const p = this.player;
    if (!this.stats.pup) {
      return;
    }
    const claimed = m.pupClaim !== 0 ? this.byId.get(m.pupClaim) : undefined;
    let target = claimed;
    if (m.pupClaim !== 0) {
      const gone = !claimed || !claimed.alive || !claimed.edible || this.phase !== "feed";
      if (
        gone ||
        !this.ordinaryCell(claimed) ||
        !this.seen(claimed) ||
        !this.pupClaimSafe(claimed)
      ) {
        if (this.pupWon !== m.pupClaim) {
          this.procs.pupLost(gone ? "gone" : "unsafe");
        }
        m.pupClaim = 0;
        m.pupGoing = false;
      }
    }
    if (MT.pup.sightTrial && m.pupClaim === 0) {
      target = this.pupFirstSight();
    }
    this.stepPupScrap(dt);
    const home = this.pupHome();
    if (m.pupX === 0 && m.pupY === 0) {
      m.pupX = home.x;
      m.pupY = home.y;
    }
    let goal = home;
    if (target && m.pupClaim !== 0) {
      const waited = this.time - m.pupClaimAt;
      if (!m.pupGoing) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const d = len(dx, dy) || 1;
        const closing = (p.vx * dx + p.vy * dy) / d > this.topSpeed() * 0.3;
        const stick = len(p.moveX, p.moveY);
        const aimed =
          stick >= MT.pup.commitStick &&
          (p.moveX * dx + p.moveY * dy) / (stick * d) >= Math.cos(MT.pup.commitCone);
        m.pupCommit = aimed && (m.pupCommit || waited < MT.pup.headStart);
        if ((waited >= MT.pup.headStart && !closing && !m.pupCommit) || waited >= MT.pup.maxWait) {
          m.pupGoing = true;
          this.procs.pupGo();
          this.emit({ type: "pupGo", id: target.id });
        }
      }
      if (m.pupGoing) {
        goal = target;
      }
    } else if (m.pupScrapLife > 0) {
      goal = { x: m.pupScrapX, y: m.pupScrapY };
    }
    m.pupSpringT = Math.max(0, m.pupSpringT - dt);
    const step = this.topSpeed() * MT.pup.speed * dt;
    const gx = goal.x - m.pupX;
    const gy = goal.y - m.pupY;
    const gd = len(gx, gy);
    if (gd <= step) {
      m.pupX = goal.x;
      m.pupY = goal.y;
    } else {
      m.pupX += (gx / gd) * step;
      m.pupY += (gy / gd) * step;
    }
    if (
      m.pupScrapLife > 0 &&
      m.pupClaim === 0 &&
      len(m.pupScrapX - m.pupX, m.pupScrapY - m.pupY) <= p.r * MT.pup.size
    ) {
      this.payPupScrap();
    }
    if (
      target &&
      m.pupGoing &&
      len(target.x - m.pupX, target.y - m.pupY) <= target.r + p.r * MT.pup.size
    ) {
      m.pupClaim = 0;
      m.pupGoing = false;
      this.procs.pupEat();
      if (target.id === this.pupSightId) {
        this.procs.pupSightEat();
      }
      this.emit({ type: "pupEat", id: target.id, x: target.x, y: target.y });
      this.eat(target, true, m.pupX, m.pupY, MT.pup.pay);
    }
  }

  /** A bud is out: foraging, or swimming home with what it caught. */
  budOut(): boolean {
    return this.mut.budLife > 0 || this.mut.budHome;
  }

  /** Budding: the first bite of a feed DASH leaves one bud at the spot the DASH took off from. */
  private spawnBud(): void {
    const m = this.mut;
    m.budX = m.budTakeoffX;
    m.budY = m.budTakeoffY;
    m.budLife = MT.budding.forage;
    m.budHome = false;
    m.budHomeT = 0;
    m.budTarget = 0;
    m.budCatches = 0;
    m.budCargo = 0;
    this.procs.bud("spawns");
    this.emit({ type: "budSpawn", x: m.budX, y: m.budY });
  }

  /**
   * What a helper may catch: calm, on-screen, ordinary food that no boss owns, that the Pup has not reserved, and that
   * you are not already going for (steering at it within `aimed` of your rim, or about to touch it). Budding and the
   * Hive both forage by this.
   */
  private helperPrey(c: Creature, aimed = Infinity): boolean {
    const m = this.mut;
    const p = this.player;
    if (!this.isPrey(c) || !this.ordinaryCell(c) || !this.seen(c) || this.committed(c)) {
      return false;
    }
    if (c.r >= this.edibleRadius() || c.id === m.pupClaim || this.bossBody(c)) {
      return false;
    }
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const stick = len(p.moveX, p.moveY);
    if (
      stick >= MT.budding.stick &&
      d - c.r - p.r <= aimed &&
      (p.moveX * dx + p.moveY * dy) / (stick * d) >= Math.cos(MT.budding.cone)
    ) {
      return false;
    }
    return d - c.r - p.r > p.r * MT.budding.yours;
  }

  /** What a bud may catch: helper prey within its leash of you. */
  private budPrey(c: Creature): boolean {
    const p = this.player;
    return len(c.x - p.x, c.y - p.y) - c.r <= MT.budding.leash * p.r && this.helperPrey(c);
  }

  private stepBud(dt: number): void {
    const m = this.mut;
    const p = this.player;
    if (!this.budOut()) {
      return;
    }
    if (this.phase !== "feed" || !p.alive || !this.stats.budding) {
      this.loseBud();
      return;
    }
    const r = p.r * MT.budding.size;
    if (!m.budHome) {
      m.budLife = Math.max(0, m.budLife - dt);
      let target = m.budTarget !== 0 ? this.byId.get(m.budTarget) : undefined;
      if (target && !this.budPrey(target)) {
        target = undefined;
      }
      if (!target) {
        let best = Infinity;
        for (const c of this.creatures) {
          const d = len(c.x - m.budX, c.y - m.budY) - c.r;
          if (d < best && this.budPrey(c)) {
            best = d;
            target = c;
          }
        }
      }
      m.budTarget = target?.id ?? 0;
      if (target) {
        this.budSwim(target.x, target.y, this.topSpeed() * MT.budding.speed * dt);
        if (
          len(target.x - m.budX, target.y - m.budY) <= target.r + r &&
          target.r < this.edibleRadius()
        ) {
          this.budCatch(target);
        }
      } else {
        const ax = m.budX - p.x;
        const ay = m.budY - p.y;
        const ad = len(ax, ay) || 1;
        const keep = p.r * MT.budding.idle;
        this.budSwim(
          p.x + (ax / ad) * keep,
          p.y + (ay / ad) * keep,
          this.topSpeed() * MT.budding.speed * dt,
        );
      }
      if (m.budCatches >= MT.budding.catches || m.budLife <= 0) {
        m.budLife = 0;
        m.budHome = true;
        m.budHomeT = 0;
        m.budTarget = 0;
      }
      return;
    }
    m.budHomeT += dt;
    this.budSwim(p.x, p.y, this.topSpeed() * MT.budding.homeSpeed * dt);
    if (len(p.x - m.budX, p.y - m.budY) <= p.r + r) {
      this.budReturn();
    } else if (m.budHomeT >= MT.budding.homeLimit) {
      this.loseBud();
    }
  }

  private budSwim(x: number, y: number, step: number): void {
    const m = this.mut;
    const d = len(x - m.budX, y - m.budY);
    if (d <= step) {
      m.budX = x;
      m.budY = y;
    } else {
      m.budX += ((x - m.budX) / d) * step;
      m.budY += ((y - m.budY) / d) * step;
    }
  }

  /** The bud takes a cell whole: it leaves the dish now and pays you once, when the bud comes home. */
  private budCatch(c: Creature): void {
    const m = this.mut;
    m.budCargo += c.r * c.r * this.efficiency() * this.stats.biomassMult * MT.budding.pay;
    m.budCatches++;
    m.budTarget = 0;
    this.procs.bud("catches");
    this.emit({ type: "budCatch", id: c.id, x: c.x, y: c.y, r: c.r, species: c.species.id });
    this.despawn(c);
  }

  private budReturn(): void {
    const m = this.mut;
    const p = this.player;
    const gain = m.budCargo;
    const catches = m.budCatches;
    this.clearBud();
    if (catches === 0) {
      this.emit({ type: "budReturn", x: p.x, y: p.y, gain: 0, catches: 0 });
      return;
    }
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!this.growthLocked()) {
      p.xp += gain;
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.budPaid += gain;
    this.procs.bud("returns");
    this.emit({ type: "budReturn", x: m.budX, y: m.budY, gain, catches });
    this.emit({ type: "grow", r: p.r, prevR });
    this.checkGrowth();
  }

  private loseBud(): void {
    const m = this.mut;
    const catches = m.budCatches;
    this.clearBud();
    this.procs.bud("lost");
    this.emit({ type: "budLost", x: m.budX, y: m.budY, catches });
  }

  private clearBud(): void {
    const m = this.mut;
    m.budLife = 0;
    m.budHome = false;
    m.budHomeT = 0;
    m.budTarget = 0;
    m.budCatches = 0;
    m.budCargo = 0;
  }

  /**
   * What every Pup mark needs when it is chosen, on every step it is held, at its catch and right before a spotter
   * bonus: edible against your live size this tick, and no attack in any state (telling, locked, alerted, chasing,
   * lunging, firing, intercepting), a Dish hunter still alerted or chasing included. Fleeing food is fine.
   */
  private pupSafe(c: Creature): boolean {
    return (
      c.r < this.edibleRadius() &&
      !this.committed(c) &&
      veinAttack(c) === undefined &&
      !(c.species.behavior === "hunt" && (c.mode === HUNT_ALERT || c.mode === HUNT_CHASE))
    );
  }

  /** A first-sight mark (and a Hive unit's prey) needs more: no hunter in any mode but idle. */
  private pupSightSafe(c: Creature): boolean {
    return this.pupSafe(c) && !(c.mode !== 0 && isHunter(c.species));
  }

  /** The check the mark you hold must pass: first sight's for a first-sight mark, the shared one for any other. */
  private pupClaimSafe(c: Creature): boolean {
    return c.id === this.pupSightId ? this.pupSightSafe(c) : this.pupSafe(c);
  }

  /**
   * First-sight trial: the idle pup marks the nearest remembered flip the first time it is on screen, in reach, calm,
   * ordinary and not the cell you are steering at. Each flip is marked at most once.
   */
  private pupFirstSight(): Creature | undefined {
    const p = this.player;
    let best: Creature | undefined;
    let bestShrunk = false;
    let bestD = Infinity;
    const stick = len(p.moveX, p.moveY);
    for (const [id, f] of this.pupSight) {
      const c = this.byId.get(id);
      if (
        !c ||
        !c.alive ||
        !c.edible ||
        this.phase !== "feed" ||
        this.time - f.at > MT.pup.sightMemory
      ) {
        this.pupSight.delete(id);
        continue;
      }
      if (!this.ordinaryCell(c) || !this.seen(c) || !this.pupSightSafe(c)) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      if (d - c.r > MT.pup.reach * p.r) {
        continue;
      }
      if (
        stick >= MT.pup.commitStick &&
        (p.moveX * dx + p.moveY * dy) / (stick * d) >= Math.cos(MT.pup.commitCone)
      ) {
        continue;
      }
      if (d - c.r < bestD) {
        bestD = d - c.r;
        best = c;
        bestShrunk = f.shrunk;
      }
    }
    if (!best) {
      return undefined;
    }
    this.pupMark(best, bestShrunk);
    this.pupSightId = best.id;
    this.procs.pupSight();
    return best;
  }

  /** The first bite of a feed DASH: the pup springs toward it, unpaid, and (trial only) a scrap may wait there. */
  private pupBite(c: Creature): void {
    const m = this.mut;
    if (this.phase !== "feed") {
      return;
    }
    if (m.pupClaim === 0) {
      const p = this.player;
      const d = len(c.x - p.x, c.y - p.y) || 1;
      const out = p.r * (1 + 1.5 * MT.pup.size);
      m.pupSpringX = ((c.x - p.x) / d) * out;
      m.pupSpringY = ((c.y - p.y) / d) * out;
      m.pupSpringT = MT.pup.springTime;
      this.procs.pupSpring();
      this.emit({ type: "pupSpring", x: c.x, y: c.y });
    }
    if (MT.pup.scrapTrial && m.pupScrapLife <= 0) {
      m.pupScrapPending = true;
      m.pupScrapAt = this.time;
      m.pupScrapX = c.x;
      m.pupScrapY = c.y;
      m.pupScrapGain =
        c.r * c.r * this.efficiency() * this.stats.biomassMult * MT.pup.pay * MT.pup.scrapShare;
    }
  }

  /** The scrap trial: once this step's flips have had their chance to be claimed, a bite with none leaves the scrap. */
  private stepPupScrap(dt: number): void {
    const m = this.mut;
    if (m.pupScrapPending && this.time > m.pupScrapAt) {
      m.pupScrapPending = false;
      if (m.pupClaim === 0 && this.phase === "feed") {
        m.pupScrapLife = MT.pup.scrapLife;
        m.pupSpringT = 0;
      }
    }
    if (m.pupScrapLife > 0) {
      m.pupScrapLife = this.phase === "feed" ? Math.max(0, m.pupScrapLife - dt) : 0;
    }
  }

  private payPupScrap(): void {
    const m = this.mut;
    const p = this.player;
    const gain = m.pupScrapGain;
    m.pupScrapLife = 0;
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!this.growthLocked()) {
      p.xp += gain;
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.procs.pupScrap(gain);
    this.emit({ type: "pupScrap", x: m.pupScrapX, y: m.pupScrapY, gain });
    this.emit({ type: "grow", r: p.r, prevR });
    this.checkGrowth();
  }

  isPrey(c: Creature): boolean {
    return c.alive && c.edible && !c.species.hazard && c.species.behavior !== "spill";
  }

  frenzyRingFill(): number {
    const p = this.player;
    return clamp01(p.frenzyT / (this.mut.hungry ? MT.hunger.step : this.frenzyWindow()));
  }

  private moveStats(): PlayerStats {
    if (this.speedBoost === 1) {
      return this.stats;
    }
    Object.assign(this.boostedStats, this.stats);
    this.boostedStats.topSpeedMult = this.stats.topSpeedMult * this.speedBoost;
    return this.boostedStats;
  }

  private stepMutations(dt: number): void {
    if (!this.player.alive) {
      return;
    }
    this.stepPup(dt);
    this.stepBud(dt);
    this.stepRush(dt);
    this.stepSymbiosis();
    this.stepHunger(dt);
    this.stepWeave();
    this.stepLatch(dt);
    this.stepSingularity(dt);
    this.stepVirions(dt);
    this.stepSwarm(dt);
    this.stepHost();
    this.stepAdrenaline(dt);
    this.stepSpeedBoost(dt);
  }

  /** Big Game: the multiplier this meal pays, and whether the next big one is primed. */
  private bigGamePay(meal: MealFacts): number {
    if (stackOf(this.stacks, "gigantism") <= 0 || meal.helper || !meal.ordinary) {
      return 1;
    }
    const m = this.mut;
    const paid = meal.big && m.bigPrimed;
    if (paid) {
      this.emit({ type: "bigGame", state: "paid" });
    } else if (!meal.big && !m.bigPrimed) {
      this.emit({ type: "bigGame", state: "primed" });
    }
    m.bigPrimed = !meal.big;
    return paid ? 1 + MT.bigGame.bonus : 1;
  }

  /** Which meals Chain Lysis may roll on: your own first meal of a Lunge, or your own big meal. */
  private chainRule(meal: MealFacts): ChainRule {
    if (meal.helper) {
      return "ruleNoHelper";
    }
    if (meal.kid) {
      return "ruleNoKid";
    }
    if (meal.firstPounce) {
      return "ruleFirstPounce";
    }
    return meal.big ? "ruleBig" : "ruleNotEligible";
  }

  private afterEat(c: Creature, skip: boolean, meal: MealFacts): void {
    const s = this.stats;
    const m = this.mut;
    if (skip) {
      return;
    }
    if (s.chainChance > 0 && c.species.sizeClass !== "XS") {
      const rule = this.chainRule(meal);
      const rolls = rule === "ruleFirstPounce" || rule === "ruleBig";
      const fired =
        rolls && this.mutRng.chance(s.chainChance * (meal.pulled ? MT.chain.pulledChance : 1));
      this.procs.chainRoll(fired);
      if (fired) {
        this.chainBurst(c.x, c.y);
      }
    }
    if (s.tailRank > 0 && meal.firstPounce && meal.ordinary && this.player.alive) {
      this.tailFork(c);
    }
    if (s.pup && meal.firstPounce && meal.ordinary && this.player.alive) {
      this.pupBite(c);
    }
    if (
      s.budding &&
      meal.firstPounce &&
      meal.ordinary &&
      this.player.alive &&
      this.phase === "feed" &&
      !this.budOut() &&
      m.budTakeoffDash === this.run.lunges
    ) {
      this.spawnBud();
    }
    if (
      s.swarmCount > 0 &&
      !meal.helper &&
      ((meal.ordinary && c.r >= MT.hive.bigMeal * meal.preR) || this.fedPart(c)) &&
      this.hive.state === "home" &&
      (this.phase === "feed" || this.phase === "boss") &&
      this.player.alive
    ) {
      this.sendHive(meal.pounce);
    }
    if (
      s.payloadRank > 0 &&
      meal.payloadBig &&
      meal.ordinary &&
      !meal.helper &&
      !meal.kid &&
      this.player.alive
    ) {
      this.payload(c);
    }
    if (s.fever && meal.firstPounce && meal.ordinary) {
      this.feverPounce();
    }
    if (s.singularity && m.singularityT <= 0 && !meal.helper && (meal.kid || meal.chainFlip)) {
      if (meal.chainFlip) {
        this.procs.singularityChainSkip();
      } else {
        this.procs.singularityChainHit();
      }
    } else if (s.singularity && m.singularityT <= 0 && !meal.helper) {
      m.singularityCount++;
      this.procs.singularityCharge();
      if (m.singularityCount >= MT.singularity.every) {
        m.singularityCount = 0;
        this.implode();
      }
    }
  }

  private chainBurst(x: number, y: number): void {
    const n = Math.min(MT.chain.virions, MT.chain.maxLive - this.virions.length);
    if (n <= 0) {
      this.procs.burstBlocked("maxLive");
      return;
    }
    const base = this.mutRng.angle();
    const sp = this.topSpeed() * MT.chain.speedMult * 0.6;
    const r = Math.max(1.6, this.player.r * 0.14);
    for (let i = 0; i < n; i++) {
      const a = base + (i / n) * TAU;
      this.virions.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r,
        targetId: 0,
        life: MT.chain.life,
      });
    }
    this.procs.burst(this.virions.slice(this.virions.length - n), MT.chain.virions);
    this.emit({ type: "chainBurst", x, y, count: n });
  }

  private stepVirions(dt: number): void {
    if (this.virions.length === 0) {
      return;
    }
    const range = Math.max(this.view.w, this.view.h) * MT.chain.rangeScreens;
    const sp = this.topSpeed() * MT.chain.speedMult;
    const k = 1 - Math.exp(-MT.chain.homing * dt);
    let w = 0;
    for (let i = 0; i < this.virions.length; i++) {
      const v = this.virions[i];
      v.life -= dt;
      let target = v.targetId ? this.byId.get(v.targetId) : undefined;
      if (target && (!target.alive || target.edible)) {
        target = undefined;
      }
      if (!target) {
        target = this.virionTarget(v, range);
        v.targetId = target ? target.id : 0;
      }
      if (target) {
        const dx = target.x - v.x;
        const dy = target.y - v.y;
        const d = len(dx, dy) || 1;
        v.vx += ((dx / d) * sp - v.vx) * k;
        v.vy += ((dy / d) * sp - v.vy) * k;
      } else {
        const drag = Math.exp(-2.5 * dt);
        v.vx *= drag;
        v.vy *= drag;
      }
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      if (target && len(target.x - v.x, target.y - v.y) < target.r + v.r) {
        this.emit({ type: "virionHit", id: target.id, x: v.x, y: v.y });
        this.procs.virionHit(v);
        this.chainKids.add(target.id);
        const wasEdible = target.r < this.edibleRadius();
        this.shrinkCreature(target, MT.chain.shrink, "chain");
        if (!wasEdible && target.r < this.edibleRadius()) {
          this.chainFlips.add(target.id);
        }
        continue;
      }
      if (v.life > 0) {
        this.virions[w++] = v;
      }
    }
    this.virions.length = w;
  }

  private virionTarget(v: VirionState, range: number): Creature | undefined {
    let best: Creature | undefined;
    let bestScore = Infinity;
    for (const c of this.creatures) {
      if (!c.alive || c.edible || c.species.behavior === "spill" || this.bossBody(c)) {
        continue;
      }
      const d = len(c.x - v.x, c.y - v.y);
      if (d > range + c.r) {
        continue;
      }
      let taken = 0;
      for (const o of this.virions) {
        if (o !== v && o.targetId === c.id) {
          taken++;
        }
      }
      const score = d + taken * range * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  private stepSymbiosis(): void {
    const p = this.player;
    const m = this.mut;
    if (p.level <= m.symbiosisLevel) {
      return;
    }
    const gained = p.level - m.symbiosisLevel;
    m.symbiosisLevel = p.level;
    if (!this.stats.symbiosis) {
      return;
    }
    const before = p.capsid;
    p.capsid = Math.min(p.maxCapsid, p.capsid + gained);
    const healed = p.capsid > before;
    if (healed) {
      this.emit({ type: "heal", capsid: p.capsid });
    }
    this.emit({ type: "symbiosis", x: p.x, y: p.y, healed });
  }

  /** Weave: measures every committed attack she could graze now on the geometry that lands it, and settles passes. */
  private stepWeave(): void {
    if (!this.stats.weave) {
      return;
    }
    const p = this.player;
    const band = MT.weave.band * p.r;
    const far = band * 3;
    const probes: Array<WeaveProbe> = [];
    const edibleR = this.currentEdibleRadius();
    const boss = this.boss;
    for (const c of this.creatures) {
      if (!c.alive || boss?.intangible?.(c) || boss?.harmlessBody?.(c)) {
        continue;
      }
      const shot = c.species.hazard;
      if (!shot && (c.species.behavior !== "lunger" || c.r < edibleR)) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      const clearance = d - (p.r + c.r) * TUNING.capsid.damageHitboxScale;
      const threat = `c${c.id}`;
      if (clearance > far && !this.weaveTracker.isOpen(threat)) {
        continue;
      }
      let committed: boolean;
      if (shot) {
        committed = c.species.id !== "spark" && c.vx * dx + c.vy * dy < 0;
      } else {
        const a = veinAttack(c);
        committed = a?.kind === "lunge" && !a.telling;
      }
      probes.push({
        threat,
        attack: shot
          ? `shot:${c.parentId || c.species.id}:${Math.round((this.time - c.age) * 20)}`
          : `lunge:${c.id}`,
        kind: shot ? "shot" : "lunge",
        clearance,
        committed,
        verdict: false,
        x: c.x - (dx / d) * c.r,
        y: c.y - (dy / d) * c.r,
      });
    }
    const arcs = cortexArenaOf(this.twist)?.arcs.arcs ?? [];
    for (const arc of arcs) {
      const latch = this.weaveArcLatch.get(arc.id);
      if (!latch) {
        continue;
      }
      const threat = `a${arc.id}`;
      if (arc.phase !== ArcPhase.Fire) {
        if (this.weaveTracker.isOpen(threat)) {
          const clean =
            arc.fireDone && !latch.touched && !latch.vetoed && latch.paced && !latch.immune;
          this.weaveTracker.verdict(threat, clean, this.weaveOut);
        }
        this.weaveArcLatch.delete(arc.id);
        continue;
      }
      const clearance = latch.touched ? Math.min(latch.gap, 0) : latch.gap;
      if (clearance > far && !this.weaveTracker.isOpen(threat)) {
        continue;
      }
      const hit = arcContact(arc, p.x, p.y);
      const attack = this.weaveArcs.get(arc.id);
      probes.push({
        threat,
        attack: attack ?? `arc:${arc.id}`,
        kind: "arc",
        clearance,
        committed: attack !== undefined && arc.armedForPlayer && !arc.hitPlayer && !latch.vetoed,
        verdict: true,
        immune: latch.immune,
        moving: latch.paced,
        x: hit.x,
        y: hit.y,
      });
    }
    if (this.weaveArcLatch.size > arcs.length) {
      const live = new Set(arcs.map((a) => a.id));
      for (const id of this.weaveArcLatch.keys()) {
        if (!live.has(id)) {
          this.weaveArcLatch.delete(id);
        }
      }
    }
    const bp = boss?.weaveProbe?.(this.bossHost());
    if (bp && (bp.clearance <= far || this.weaveTracker.isOpen(bp.key))) {
      probes.push({
        threat: bp.key,
        attack: bp.key,
        kind: bp.kind,
        clearance: bp.clearance,
        committed: true,
        verdict: true,
        x: bp.x,
        y: bp.y,
      });
    }
    const moving = len(p.vx, p.vy) > this.topSpeed() * MT.weave.pace;
    this.weaveTracker.step(
      probes,
      band,
      p.invuln > 0 || p.lungeInvuln > 0 || this.godMode,
      moving,
      this.weaveOut,
    );
    this.settleWeaves();
  }

  /**
   * Weave: an arc's collision check on her. Her clearance, a touch (even one that deals nothing), a safety veto, and her
   * immunity and pace inside the band are all read here, on the frame the arc itself measures her.
   */
  private weaveArcSample(arcId: number, gap: number, vetoed: boolean): void {
    if (!this.stats.weave) {
      return;
    }
    const p = this.player;
    let latch = this.weaveArcLatch.get(arcId);
    if (!latch) {
      latch = { gap, touched: false, vetoed: false, paced: false, immune: false };
      this.weaveArcLatch.set(arcId, latch);
    }
    latch.gap = gap;
    latch.touched ||= gap <= 0;
    latch.vetoed ||= vetoed;
    if (gap <= MT.weave.band * p.r) {
      latch.immune ||= p.invuln > 0 || p.lungeInvuln > 0 || this.godMode;
      latch.paced ||= len(p.vx, p.vy) > this.topSpeed() * MT.weave.pace;
    }
  }

  /** Whether a Weave pass is still open and may yet step her streak. */
  weavePending(): boolean {
    return this.weaveTracker.pending;
  }

  private weaveEvent(e: SimEvent): void {
    if (e.type === "hit") {
      this.weaveTracker.hit();
    } else if (e.type === "linkTell" && (e.target === "cross" || e.target === "deny")) {
      this.weaveArcs.set(e.arc, `link:${e.arc}`);
    } else if (e.type === "bossCast" && e.phase === "fire") {
      for (const id of e.arcs ?? []) {
        this.weaveArcs.set(id, `cast:${e.id}:${e.cast}`);
      }
    } else if (e.type === "bossRush") {
      this.weaveTracker.verdict(
        `${e.kind === "reach" ? "reach" : "engulf"}:${e.id}:${e.cast}`,
        e.out === "whiff",
        this.weaveOut,
      );
      this.settleWeaves();
    }
  }

  private settleWeaves(): void {
    const out = this.weaveOut;
    for (const settle of out) {
      this.settleWeave(settle);
    }
    out.length = 0;
  }

  /**
   * A pass settled. A verified one is a streak step when neither its threat nor its attack has counted and fewer than
   * `MT.weave.steps` steps came since her last personal meal: a new streak at Frenzy 1, or +1 and a fresh window, as a
   * meal refreshes it. It is not a meal: no mass, no score, and nothing that counts meals sees it.
   */
  private settleWeave(s: WeaveSettle): void {
    const p = this.player;
    const m = this.mut;
    const { pass } = s;
    const where = this.phase === "boss" ? ":boss" : "";
    let reject: WeaveReject | undefined = s.reject;
    if (!reject) {
      this.procs.weave("verified");
      this.procs.weave(`verified:${pass.kind}${where}`);
      if (this.weaveThreats.has(pass.threat)) {
        reject = "threatUsed";
      } else if (this.weaveAttacks.has(pass.attack)) {
        reject = "attackUsed";
      } else if (m.weaveSteps >= MT.weave.steps) {
        reject = "capped";
      }
    }
    if (reject) {
      this.procs.weave(`rejected:${reject}`);
      return;
    }
    this.weaveThreats.add(pass.threat);
    this.weaveAttacks.add(pass.attack);
    m.weaveSteps++;
    const started = p.frenzyT <= 0;
    p.frenzy = started ? 1 : p.frenzy + 1;
    p.frenzyT = Math.max(p.frenzyT, this.frenzyWindow());
    this.run.maxFrenzy = Math.max(this.run.maxFrenzy, p.frenzy);
    m.weaveStepAt = this.time;
    this.procs.weave("steps");
    this.procs.weave(`steps:${pass.kind}${where}`);
    this.procs.weave(started ? "started" : "added");
    this.procs.weave(`step${m.weaveSteps}`);
    const callouts: ReadonlyArray<number> = TUNING.frenzy.callouts;
    if (callouts.includes(p.frenzy)) {
      this.emit({ type: "frenzyCallout", stacks: p.frenzy });
    }
    this.emit({
      type: "weave",
      kind: pass.kind,
      threat: pass.threat,
      x: pass.x,
      y: pass.y,
      stacks: p.frenzy,
    });
  }

  /** A personal meal: the next two Weave steps open again; a meal inside the window a step opened is logged. */
  private weaveMeal(): void {
    const m = this.mut;
    if (m.weaveStepAt >= 0 && this.time - m.weaveStepAt <= this.frenzyWindow()) {
      this.procs.weave("mealAfterStep");
    }
    m.weaveStepAt = -1;
    m.weaveSteps = 0;
  }

  private stepHunger(dt: number): void {
    const p = this.player;
    const m = this.mut;
    const step = MT.hunger.step;
    if (m.hungry && (p.frenzy === 0 || p.frenzyT > step + 0.01)) {
      m.hungry = false;
    }
    if (!this.stats.hunger || p.frenzy <= 1 || p.frenzyT <= 0 || p.frenzyT - dt > 0) {
      return;
    }
    if (len(p.vx, p.vy) < this.topSpeed() * MT.hunger.fastSpeed) {
      return;
    }
    p.frenzy--;
    p.frenzyT = step + dt;
    m.hungry = true;
    this.emit({ type: "hungerTick", stacks: p.frenzy });
  }

  /** A body a DASH may spend its one special contact on: ordinary, red, not a pounce meal, and no part of a boss fight. */
  private ordinaryBody(c: Creature): boolean {
    return (
      !c.species.hazard &&
      !c.edible &&
      c.r >= this.pounceRadius() &&
      this.phase === "feed" &&
      !this.bossBody(c) &&
      !this.fedPart(c) &&
      !(this.boss?.owns?.(c.id) ?? false) &&
      !isBossPart(c.species) &&
      !isApex(c.species)
    );
  }

  /** What a Tail fork may shrink or the Pup may claim: an ordinary cell, never a nodule, bud, anchor or spark. */
  private ordinaryCell(c: Creature): boolean {
    return this.ventable(c) && !NOT_ORDINARY.has(c.species.behavior);
  }

  /** What a Fever vent may touch, in any phase: an ordinary cell no boss owns. */
  private ventable(c: Creature): boolean {
    return (
      c.alive &&
      !c.species.hazard &&
      c.species.behavior !== "spill" &&
      !this.bossBody(c) &&
      !this.fedPart(c) &&
      !(this.boss?.owns?.(c.id) ?? false) &&
      !isBossPart(c.species) &&
      !isApex(c.species)
    );
  }

  /** After a brake or deflect: the bounced cell is solid but harmless while you recover the fresh response time. */
  recovering(): boolean {
    const m = this.mut;
    return m.quietId !== 0 && m.quietHold && this.time < m.quietUntil;
  }

  private bondReady(): boolean {
    const m = this.mut;
    return this.stats.parasite && m.parasiteCd <= 0 && m.latchId === 0 && this.player.invuln <= 0;
  }

  /** A body telling, locked or chasing: Bond never takes one mid-attack. */
  private engaged(c: Creature): boolean {
    return c.telegraph > 0 || c.mode !== 0 || this.threats?.tellOf(c, this.time) !== undefined;
  }

  /**
   * Bond's admission from (px, py) along (dx, dy): a bigger, calm, uncovered cell never bonded before, whose
   * centre the DASH ray passes within its own radius, with a proved held-stick peel from where you would sit.
   */
  private bondAdmits(
    c: Creature,
    px: number,
    py: number,
    dx: number,
    dy: number,
    t0: number,
  ): boolean {
    if (c.bonded || c.r <= this.player.r || this.engaged(c)) {
      return false;
    }
    if (underControl(this.view, this.controlZones, c.x, c.y, c.r)) {
      return false;
    }
    const qx = c.x - px;
    const qy = c.y - py;
    if (qx * dx + qy * dy <= 0 || Math.abs(qx * dy - qy * dx) >= c.r) {
      return false;
    }
    const e = len(px - c.x, py - c.y) || 1;
    return this.peelClear(c, (px - c.x) / e, (py - c.y) / e, t0);
  }

  /**
   * The held-stick peel from the latched seat on the (ux, uy) side of the host, `ahead` seconds from now:
   * release at the peel speed, stick held outward, clear of every red body and inside the rim for a fresh
   * response time, with room to spare.
   */
  private peelClear(host: Creature, ux: number, uy: number, ahead: number): boolean {
    const p = this.player;
    const hx = host.x + host.vx * ahead;
    const hy = host.y + host.vy * ahead;
    const seat = host.r + p.r * 1.55;
    const sp = this.topSpeed() * 0.9;
    return this.routeClear(
      hx + ux * seat,
      hy + uy * seat,
      ux * sp + host.vx,
      uy * sp + host.vy,
      [[ux, uy]],
      ahead,
      p.r * MT.lysis.landingRoom,
    );
  }

  /**
   * Your own controller from (x, y) at (vx, vy), for each held stick, over a fresh response time that starts
   * `t0` seconds from now: inside the rim and clear of every red body on its predicted path, by `room`.
   */
  private routeClear(
    x: number,
    y: number,
    vx: number,
    vy: number,
    sticks: ReadonlyArray<readonly [number, number]>,
    t0: number,
    room: number,
    quiet: Creature | null = null,
    hold = false,
  ): boolean {
    const p = this.player;
    const stats = this.moveStats();
    const dt = 1 / 60;
    const steps = Math.ceil(MT.lysis.response / dt);
    const reach = quiet ? (p.r + quiet.r) * TUNING.capsid.damageHitboxScale : 0;
    for (const [sx, sy] of sticks) {
      const body = { x, y, vx, vy, r: p.r };
      let skip = quiet?.id ?? 0;
      for (let i = 0; i <= steps; i++) {
        if (i > 0) {
          stepPlayerVelocity(body, sx, sy, stats, dt, false);
          body.x += body.vx * dt;
          body.y += body.vy * dt;
        }
        if (len(body.x, body.y) > this.arenaR - p.r) {
          return false;
        }
        const t = t0 + i * dt;
        if (
          quiet &&
          !hold &&
          skip !== 0 &&
          len(body.x - quiet.x - quiet.vx * t, body.y - quiet.y - quiet.vy * t) >= reach + room
        ) {
          skip = 0;
        }
        if (!this.clearAt(body.x, body.y, t, room, skip)) {
          return false;
        }
      }
    }
    return true;
  }

  /** No red body, at its predicted place `t` seconds from now, within reach of you at (x, y) plus `room`. */
  private clearAt(x: number, y: number, t: number, room: number, skipId: number): boolean {
    const p = this.player;
    const scale = TUNING.capsid.damageHitboxScale;
    for (const o of this.creatures) {
      if (!o.alive || o.id === skipId || this.boss?.intangible?.(o)) {
        continue;
      }
      if (!o.species.hazard && o.r < this.edibleRadius()) {
        continue;
      }
      if (len(x - o.x - o.vx * t, y - o.y - o.vy * t) < (p.r + o.r) * scale + room) {
        return false;
      }
    }
    return this.arcsClearAt(x, y, t, room);
  }

  /** No charging or firing arc that will be burning `t` seconds from now touches you at (x, y), with `room`. */
  private arcsClearAt(x: number, y: number, t: number, room: number): boolean {
    const field = cortexArenaOf(this.twist)?.arcs;
    if (!field) {
      return true;
    }
    const r = this.player.r * ARC_HITBOX.player + room;
    for (const arc of field.arcs) {
      if (arc.harmless || arc.bait !== 0) {
        continue;
      }
      let from: number;
      let until: number;
      if (arc.phase === ArcPhase.Charge) {
        from = arc.charge - arc.t;
        until = from + arc.fire;
      } else if (arc.phase === ArcPhase.Fire) {
        from = 0;
        until = arc.fire - arc.t;
      } else {
        continue;
      }
      if (t >= from - 1 / 60 && t <= until + 1 / 60 && arcTouches(arc, x, y, r)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Lysis Wake's proof, swept: with relative motion the DASH left carries you out of this one body's far side;
   * every tick of the DASH line from here to its end (the landing) is clear of every other body and inside the
   * rim; and from the landing, at the DASH's exit speed, each of the held stick, neutral and reverse stays clear
   * of every red body, this one included, for a fresh response time.
   */
  private wakeLanding(
    c: Creature,
    px: number,
    py: number,
    dx: number,
    dy: number,
    remaining: number,
    stickX: number,
    stickY: number,
    t0: number,
  ): { x: number; y: number; t: number } | null {
    const p = this.player;
    const scale = TUNING.capsid.damageHitboxScale;
    const sp = this.topSpeed() * TUNING.lunge.speedMult;
    const h = (p.r + c.r) * scale;
    const qx = px - c.x;
    const qy = py - c.y;
    const vx = dx * sp - c.vx;
    const vy = dy * sp - c.vy;
    const a = vx * vx + vy * vy;
    const b = qx * vx + qy * vy;
    const disc = b * b - a * (qx * qx + qy * qy - h * h);
    if (a < 1 || disc < 0) {
      return null;
    }
    const rel = Math.sqrt(a);
    const out = (-b + Math.sqrt(disc)) / a;
    const t = out + (len(c.vx, c.vy) * out * 0.5) / rel;
    if (t <= 0 || t > remaining) {
      return null;
    }
    const room = p.r * MT.lysis.landingRoom;
    const dt = 1 / 60;
    for (let tau = 0; tau <= remaining + 1e-9; tau += dt) {
      const x = px + dx * sp * tau;
      const y = py + dy * sp * tau;
      if (len(x, y) > this.arenaR - p.r - (tau >= remaining - dt ? room : 0)) {
        return null;
      }
      if (!this.clearAt(x, y, t0 + tau, 0, c.id)) {
        return null;
      }
    }
    const lx = px + dx * sp * remaining;
    const ly = py + dy * sp * remaining;
    const tl = t0 + remaining;
    if (len(lx - c.x - c.vx * tl, ly - c.y - c.vy * tl) < h + room) {
      return null;
    }
    const exit = this.topSpeed() * TUNING.lunge.exitMult;
    const sticks: Array<readonly [number, number]> = [
      [0, 0],
      [-dx, -dy],
    ];
    if (len(stickX, stickY) >= 0.01) {
      sticks.push([stickX, stickY]);
    }
    if (!this.routeClear(lx, ly, dx * exit, dy * exit, sticks, tl, room)) {
      return null;
    }
    return { x: lx, y: ly, t };
  }

  /** One DASH contact, one outcome: a Bond when ready and admitted, else Lysis Wake's pass or deflect, else none. */
  private dashOutcome(
    c: Creature,
    px: number,
    py: number,
    dx: number,
    dy: number,
    remaining: number,
    stickX: number,
    stickY: number,
    t0: number,
  ): DashPlan | null {
    if (!this.ordinaryBody(c)) {
      return null;
    }
    const ex = px - c.x;
    const ey = py - c.y;
    const e = len(ex, ey) || 1;
    const rimX = c.x + (ex / e) * c.r;
    const rimY = c.y + (ey / e) * c.r;
    if (this.bondReady() && this.bondAdmits(c, px, py, dx, dy, t0)) {
      return { kind: "bond", id: c.id, x: rimX, y: rimY, t: 0, ax: dx, ay: dy };
    }
    if (!this.stats.lysis) {
      return null;
    }
    const land = this.wakeLanding(c, px, py, dx, dy, remaining, stickX, stickY, t0);
    return land
      ? { kind: "pass", id: c.id, x: land.x, y: land.y, t: land.t, ax: dx, ay: dy }
      : { kind: "deflect", id: c.id, x: rimX, y: rimY, t: 0, ax: dx, ay: dy };
  }

  /**
   * What a DASH pressed now along the current aim would do at its first red contact, for the body marks; the
   * press binds exactly this. Pounce meals on the way are skipped as meals; none is promised past the reach.
   */
  dashPreview(): DashPlan | null {
    this.shown = this.previewPlan();
    this.shownAt = this.time;
    return this.shown;
  }

  private previewPlan(): DashPlan | null {
    const p = this.player;
    const s = this.stats;
    if (
      !(s.parasite || s.lysis) ||
      !p.alive ||
      p.lungeCharges <= 0 ||
      p.lungeActive > 0 ||
      this.mut.latchId !== 0
    ) {
      return null;
    }
    const aim = this.lungeAim();
    const sp = this.topSpeed() * TUNING.lunge.speedMult;
    const dur = TUNING.lunge.duration;
    const reach = sp * dur;
    const meal = this.pounceRadius();
    let first: Creature | null = null;
    let firstS = Infinity;
    for (const c of this.creatures) {
      if (!c.alive || this.boss?.intangible?.(c) || (!c.species.hazard && c.r < meal)) {
        continue;
      }
      const h = (p.r + c.r) * TUNING.capsid.damageHitboxScale;
      const qx = c.x - p.x;
      const qy = c.y - p.y;
      const along = qx * aim.x + qy * aim.y;
      const perp2 = qx * qx + qy * qy - along * along;
      if (perp2 >= h * h || along < 0) {
        continue;
      }
      const enter = Math.max(0, along - Math.sqrt(h * h - perp2));
      if (enter <= reach && enter < firstS) {
        firstS = enter;
        first = c;
      }
    }
    if (!first) {
      return null;
    }
    const tc = firstS / sp;
    const cx = p.x + aim.x * firstS;
    const cy = p.y + aim.y * firstS;
    const plan = this.dashOutcome(first, cx, cy, aim.x, aim.y, dur - tc, p.moveX, p.moveY, tc);
    if (!plan || !this.pinchClear(first, cx, cy, aim.x, aim.y, tc, p.moveX, p.moveY)) {
      return null;
    }
    return plan;
  }

  /**
   * The way into the promised contact and the brake out of it, proved at the press: every DASH tick to the
   * contact clear of every other body and burn; then the near-side recoil, from the contact at its bounce speed,
   * keeps a fresh response time on the held stick, neutral and reverse. Without both, nothing is promised.
   */
  private pinchClear(
    c: Creature,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
    tc: number,
    stickX: number,
    stickY: number,
  ): boolean {
    const p = this.player;
    const dt = 1 / 60;
    for (let tau = 0; tau < tc; tau += dt) {
      const k = tau / Math.max(tc, 1e-9);
      if (!this.clearAt(p.x + (cx - p.x) * k, p.y + (cy - p.y) * k, tau, 0, c.id)) {
        return false;
      }
    }
    const hx = c.x + c.vx * tc - cx;
    const hy = c.y + c.vy * tc - cy;
    const h = len(hx, hy) || 1;
    const bounce = this.topSpeed() * 1.1;
    const sticks: Array<readonly [number, number]> = [
      [0, 0],
      [-dx, -dy],
    ];
    if (len(stickX, stickY) >= 0.01) {
      sticks.push([stickX, stickY]);
    }
    return this.routeClear(
      cx,
      cy,
      (-hx / h) * bounce,
      (-hy / h) * bounce,
      sticks,
      tc,
      p.r * MT.lysis.landingRoom * 0.5,
      c,
      true,
    );
  }

  /**
   * The bound promise met its body: do what was shown, re-proved from here. A promise the world has since
   * closed brakes off the near side, unhurt; it never turns into another outcome.
   */
  private keepPromise(c: Creature, nx: number, ny: number): void {
    const p = this.player;
    const m = this.mut;
    const kind = m.planKind;
    m.planId = 0;
    if (!this.ordinaryBody(c)) {
      this.wakeDeflect(c, nx, ny, kind);
      return;
    }
    if (kind === "bond") {
      if (this.bondReady() && this.bondAdmits(c, p.x, p.y, p.lungeDirX, p.lungeDirY, 0)) {
        this.latch(c);
      } else {
        this.wakeDeflect(c, nx, ny, kind);
      }
      return;
    }
    if (kind === "pass" && p.lungeActive > 0) {
      const land = this.wakeLanding(
        c,
        p.x,
        p.y,
        p.lungeDirX,
        p.lungeDirY,
        p.lungeActive,
        m.planStickX,
        m.planStickY,
        0,
      );
      if (land) {
        this.wakePass(c, {
          kind: "pass",
          id: c.id,
          x: land.x,
          y: land.y,
          t: land.t,
          ax: p.lungeDirX,
          ay: p.lungeDirY,
        });
        return;
      }
    }
    this.wakeDeflect(c, nx, ny, kind);
  }

  private wakePass(c: Creature, plan: DashPlan): void {
    const p = this.player;
    const m = this.mut;
    m.quietId = c.id;
    m.quietHold = false;
    m.quietUntil = this.time + p.lungeActive + MT.lysis.quietAfter;
    m.passId = c.id;
    m.passAx = p.lungeDirX;
    m.passAy = p.lungeDirY;
    this.emit({ type: "lysisWake", id: c.id, x: p.x, y: p.y, lx: plan.x, ly: plan.y });
  }

  /** The safe near-side bounce: Wake's deflect, or a promise the world closed after the press. */
  private wakeDeflect(c: Creature, nx: number, ny: number, kind: DashPlan["kind"]): void {
    const p = this.player;
    const m = this.mut;
    p.lungeActive = 0;
    const bounce = this.topSpeed() * 1.1;
    p.vx = -nx * bounce;
    p.vy = -ny * bounce;
    m.quietId = c.id;
    m.quietHold = true;
    m.quietUntil = this.time + MT.lysis.response;
    const x = p.x + nx * p.r;
    const y = p.y + ny * p.r;
    this.emit(
      kind === "deflect"
        ? { type: "lysisDeflect", id: c.id, x, y }
        : { type: "dashBrake", id: c.id, x, y, promised: kind },
    );
  }

  /** A completed Wake pass: a small share of the passed body's area, paid once at plain food efficiency. */
  private payPass(c: Creature): void {
    const p = this.player;
    const mass = c.r * c.r;
    const want = mass * MT.lysis.passPay * (c.species.shrinkResist ?? 1);
    const take = Math.min(want, this.shrinkWindow(c.id).room(this.time, mass, MT.shrinkCap.mass));
    if (take <= 0) {
      return;
    }
    c.r = Math.sqrt(mass - take);
    this.noteShrink(c, mass, c.r * c.r);
    this.procs.shrink(c, "wake", mass, c.r * c.r, this.time);
    this.emit({
      type: "shrink",
      id: c.id,
      x: c.x,
      y: c.y,
      amount: 1 - c.r / Math.sqrt(mass),
      source: "wake",
    });
    const gain = take * this.efficiency();
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!this.growthLocked()) {
      p.xp += gain;
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.emit({ type: "wakePay", id: c.id, x: c.x, y: c.y, gain });
    this.emit({ type: "grow", r: p.r, prevR });
    this.checkGrowth();
  }

  private latch(c: Creature): void {
    const p = this.player;
    const m = this.mut;
    const t = MT.parasite;
    const resist = c.species.shrinkResist ?? 1;
    c.bonded = true;
    m.latchId = c.id;
    m.latchT = t.latchTime;
    m.latchAngle = Math.atan2(p.y - c.y, p.x - c.x);
    m.latchMass = c.r * c.r;
    m.latchDrain = m.latchMass * t.drain * resist;
    m.latchLeft = m.latchDrain;
    m.latchAcc = 0;
    m.latchChunk = m.latchDrain / clamp(Math.round(m.latchDrain / 40), t.minChunks, t.maxChunks);
    c.stun = Math.max(c.stun, t.latchTime + 0.25);
    p.lungeActive = 0;
    this.emit({
      type: "latch",
      id: c.id,
      x: c.x + Math.cos(m.latchAngle) * c.r,
      y: c.y + Math.sin(m.latchAngle) * c.r,
    });
  }

  /**
   * A quiet body can hurt again once its time runs out, and a bond release's or Wake pass's also once you
   * separate. A brake's or deflect's holds for a fresh response time, solid but harmless.
   */
  private stepQuiet(): void {
    const m = this.mut;
    if (m.passId !== 0 && m.passId !== m.quietId) {
      m.passId = 0;
    }
    if (m.quietId === 0) {
      return;
    }
    const q = this.byId.get(m.quietId);
    const p = this.player;
    if (m.passId !== 0 && q && q.alive && p.alive && this.time < m.quietUntil) {
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      if (
        len(dx, dy) >= (p.r + q.r) * TUNING.capsid.damageHitboxScale &&
        dx * m.passAx + dy * m.passAy > 0
      ) {
        m.passId = 0;
        this.payPass(q);
      }
    }
    if (
      !q ||
      !q.alive ||
      this.time >= m.quietUntil ||
      (!m.quietHold && len(q.x - p.x, q.y - p.y) >= (p.r + q.r) * TUNING.capsid.damageHitboxScale)
    ) {
      m.quietId = 0;
    }
  }

  private stepLatch(dt: number): void {
    const p = this.player;
    const m = this.mut;
    const t = MT.parasite;
    m.parasiteCd = Math.max(0, m.parasiteCd - dt);
    if (m.latchId === 0) {
      this.stepQuiet();
      return;
    }
    const host = this.byId.get(m.latchId);
    if (!host || !host.alive || host.edible || p.lungeActive > 0 || this.phase !== "feed") {
      this.releaseLatch("break");
      return;
    }
    const steer = len(p.moveX, p.moveY);
    if (
      steer >= TUNING.lunge.aimDeliberate &&
      (p.moveX * Math.cos(m.latchAngle) + p.moveY * Math.sin(m.latchAngle)) / steer >= t.peel
    ) {
      this.releaseLatch("peel");
      return;
    }
    if (!this.peelClear(host, Math.cos(m.latchAngle), Math.sin(m.latchAngle), dt)) {
      this.releaseLatch("done");
      return;
    }
    m.latchT -= dt;
    const before = host.r * host.r;
    const want = Math.min((m.latchDrain * dt) / t.latchTime, m.latchLeft);
    const room = this.shrinkWindow(host.id).room(this.time, before, MT.shrinkCap.mass);
    host.r = Math.sqrt(Math.max(2.3 * 2.3, before - Math.min(want, Math.max(0, room))));
    const paid = before - host.r * host.r;
    this.noteShrink(host, before, host.r * host.r);
    m.latchLeft -= want;
    m.latchAcc += paid;
    if (m.latchAcc >= m.latchChunk - 1e-6) {
      this.spawnDrainMote(host, m.latchAcc);
      m.latchAcc = 0;
    }
    const dist = host.r + p.r * 1.55;
    p.x = host.x + Math.cos(m.latchAngle) * dist;
    p.y = host.y + Math.sin(m.latchAngle) * dist;
    p.vx = host.vx;
    p.vy = host.vy;
    const pd = len(p.x, p.y);
    const lim = this.arenaR - p.r;
    if (pd > lim) {
      p.x *= lim / pd;
      p.y *= lim / pd;
      this.releaseLatch("break");
      return;
    }
    if (m.latchT <= 0) {
      this.releaseLatch("done");
    }
  }

  private spawnDrainMote(host: Creature, area: number): void {
    const p = this.player;
    const dx = p.x - host.x;
    const dy = p.y - host.y;
    const d = len(dx, dy) || 1;
    const r = Math.max(2.4, Math.min(Math.sqrt(area), p.r * 0.7));
    const m = this.spawnCreature(
      SPECIES.mote,
      p.x - (dx / d) * p.r * 0.8,
      p.y - (dy / d) * p.r * 0.8,
      r,
      0,
    );
    m.vx = (dx / d) * 120;
    m.vy = (dy / d) * 120;
    m.lifetime = 20;
    m.mode = 1;
  }

  private releaseLatch(how: "done" | "peel" | "break"): void {
    const p = this.player;
    const m = this.mut;
    const id = m.latchId;
    const host = this.byId.get(id);
    if (host && host.alive && m.latchAcc > 1) {
      this.spawnDrainMote(host, m.latchAcc);
    }
    m.latchAcc = 0;
    m.latchId = 0;
    m.latchT = 0;
    m.parasiteCd = MT.parasite.cooldown;
    m.quietId = id;
    m.quietHold = false;
    m.quietUntil = this.time + MT.parasite.quietMax;
    if (how !== "break" && host && host.alive) {
      let dx = Math.cos(m.latchAngle);
      let dy = Math.sin(m.latchAngle);
      if (how === "peel") {
        const steer = len(p.moveX, p.moveY) || 1;
        dx = p.moveX / steer;
        dy = p.moveY / steer;
      }
      const sp = this.topSpeed() * 0.9;
      p.vx = dx * sp + host.vx;
      p.vy = dy * sp + host.vy;
    }
    this.emit({ type: "unlatch", id, x: p.x, y: p.y });
  }

  private implode(): void {
    const v = this.view;
    const p = this.player;
    this.pullIds.length = 0;
    for (const c of this.creatures) {
      if (!c.alive || !c.edible || c.species.hazard) {
        continue;
      }
      if (isApex(c.species) || isBossPart(c.species)) {
        continue;
      }
      if (c.x < v.x || c.x > v.x + v.w || c.y < v.y || c.y > v.y + v.h) {
        continue;
      }
      this.pullIds.push(c.id);
    }
    this.mut.singularityT = MT.singularity.pullTime;
    this.procs.pull(this.pullIds.length);
    this.emit({ type: "singularity", x: p.x, y: p.y, count: this.pullIds.length });
  }

  private stepSingularity(dt: number): void {
    const m = this.mut;
    const p = this.player;
    if (m.singularityT <= 0) {
      this.pullIds.length = 0;
      return;
    }
    m.singularityT = Math.max(0, m.singularityT - dt);
    const k = 1 - m.singularityT / MT.singularity.pullTime;
    const top = topSpeed(p.r, this.stats);
    for (const id of this.pullIds) {
      const c = this.byId.get(id);
      if (!c || !c.alive || !c.edible) {
        continue;
      }
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = len(dx, dy) || 1;
      const sp = Math.min(top * (1.5 + 7 * k * k) + 60, (d / dt) * 0.9);
      c.vx = (dx / d) * sp + p.vx;
      c.vy = (dy / d) * sp + p.vy;
      c.stun = Math.max(c.stun, 0.12);
    }
  }

  /**
   * What a Hive unit may catch: helper prey that is also safe for a first-sight mark (no attack in any state, edible
   * against your live size), not a bud's or another unit's target, not being pulled to you, and inside the patch.
   */
  private hivePrey(c: Creature, unit: AllyState): boolean {
    const h = this.hive;
    const reach = MT.hive.patch * this.player.r;
    return (
      len(c.x - h.cx, c.y - h.cy) - c.r <= reach &&
      c.id !== this.mut.budTarget &&
      !this.pullIds.includes(c.id) &&
      !this.swarm.some((o) => o !== unit && o.targetId === c.id) &&
      this.helperPrey(c, MT.hive.aimed * this.player.r) &&
      this.pupSightSafe(c)
    );
  }

  /** A big personal meal (or a boss part you caught) sends the swarm out along the heading you came in on. */
  private sendHive(pounce: boolean): void {
    const h = this.hive;
    const p = this.player;
    const v = this.view;
    const sp = len(p.vx, p.vy);
    const dirX = sp > 1 ? p.vx / sp : p.aimX;
    const dirY = sp > 1 ? p.vy / sp : p.aimY;
    const far = (pounce ? MT.hive.pounceFan : MT.hive.fan) * p.r;
    const inset = Math.min(v.w, v.h) * MT.hive.inset;
    let cx = clamp(p.x + dirX * far, v.x + inset, v.x + v.w - inset);
    let cy = clamp(p.y + dirY * far, v.y + inset, v.y + v.h - inset);
    const room = this.arenaR - MT.hive.patch * p.r * 0.5;
    const cd = len(cx, cy);
    if (cd > room && cd > 0) {
      cx *= room / cd;
      cy *= room / cd;
    }
    h.state = "out";
    h.t = 0;
    h.cx = cx;
    h.cy = cy;
    h.dirX = dirX;
    h.dirY = dirY;
    h.pounce = pounce;
    h.catches = 0;
    h.cargo = 0;
    const kick = this.topSpeed() * MT.hive.outSpeed;
    for (const u of this.swarm) {
      u.targetId = 0;
      u.loaded = false;
      u.vx = dirX * kick;
      u.vy = dirY * kick;
    }
    this.procs.hive(pounce ? "sendsPounce" : "sends");
    this.emit({ type: "hiveSend", x: p.x, y: p.y, cx, cy, pounce });
  }

  private stepSwarm(dt: number): void {
    const p = this.player;
    const h = this.hive;
    const n = this.stats.swarmCount;
    while (this.swarm.length < n) {
      const a = (this.swarm.length / n) * TAU;
      this.swarm.push({
        x: p.x + Math.cos(a) * p.r * 2,
        y: p.y + Math.sin(a) * p.r * 2,
        vx: 0,
        vy: 0,
        r: p.r * MT.hive.size,
        targetId: 0,
        angle: a,
      });
    }
    if (this.swarm.length === 0) {
      return;
    }
    if (h.state !== "home" && this.phase !== "feed" && this.phase !== "boss") {
      this.endHive("phase");
    }
    const top = this.topSpeed();
    const k = 1 - Math.exp(-7 * dt);
    h.t += dt;
    if (h.state === "out" && (h.catches >= MT.hive.catches || h.t >= MT.hive.hunt)) {
      h.state = "back";
      h.t = 0;
      this.procs.hive(h.catches >= MT.hive.catches ? "back:full" : "back:time");
    }
    let home = 0;
    for (let i = 0; i < this.swarm.length; i++) {
      const u = this.swarm[i];
      u.r = Math.max(2.2, p.r * MT.hive.size);
      const a =
        this.time * 1.3 + (i / this.swarm.length) * TAU + Math.sin(this.time * 0.7 + i * 2.1) * 0.5;
      u.angle = a;
      let tx: number;
      let ty: number;
      let speed: number;
      let target: Creature | undefined;
      if (h.state === "out") {
        target = u.targetId ? this.byId.get(u.targetId) : undefined;
        if (target && !this.hivePrey(target, u)) {
          target = undefined;
        }
        if (!target) {
          let best = Infinity;
          for (const c of this.creatures) {
            const d = len(c.x - u.x, c.y - u.y) - c.r;
            if (d < best && this.hivePrey(c, u)) {
              best = d;
              target = c;
            }
          }
        }
        u.targetId = target ? target.id : 0;
        if (target) {
          tx = target.x;
          ty = target.y;
        } else {
          const side = (i - (this.swarm.length - 1) / 2) * MT.hive.spread * p.r;
          tx = h.cx - h.dirY * side;
          ty = h.cy + h.dirX * side;
        }
        speed = top * MT.hive.outSpeed;
      } else if (h.state === "back") {
        u.targetId = 0;
        tx = p.x + p.vx * 0.2;
        ty = p.y + p.vy * 0.2;
        speed = top * MT.hive.homeSpeed;
      } else {
        u.targetId = 0;
        const sp = len(p.vx, p.vy);
        if (sp > top * MT.hive.gatherSpeed) {
          const ga =
            Math.atan2(p.vy, p.vx) +
            (i - (this.swarm.length - 1) / 2) * MT.hive.gatherArc +
            0.15 * Math.sin(this.time * 2.3 + i * 2.1);
          tx = p.x + Math.cos(ga) * p.r * MT.hive.gather;
          ty = p.y + Math.sin(ga) * p.r * MT.hive.gather;
          speed = top * MT.hive.homeSpeed;
        } else {
          const orbit = p.r * (MT.hive.orbit + 0.5 * Math.sin(this.time * 1.9 + i * 2.3));
          tx = p.x + Math.cos(a) * orbit;
          ty = p.y + Math.sin(a) * orbit;
          speed = top * 1.35;
        }
      }
      const dx = tx - u.x;
      const dy = ty - u.y;
      const d = len(dx, dy) || 1;
      const want = Math.min(speed, d * 7);
      const carry = h.state === "out" ? 0 : 1;
      u.vx += ((dx / d) * want + p.vx * carry - u.vx) * k;
      u.vy += ((dy / d) * want + p.vy * carry - u.vy) * k;
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      const sd = len(u.x, u.y);
      if (sd > this.arenaR - u.r) {
        u.x *= (this.arenaR - u.r) / sd;
        u.y *= (this.arenaR - u.r) / sd;
      }
      if (
        h.state === "out" &&
        target &&
        h.catches < MT.hive.catches &&
        len(target.x - u.x, target.y - u.y) < u.r + target.r &&
        this.hivePrey(target, u)
      ) {
        this.hiveCatch(target, i);
      }
      if (h.state === "back" && len(p.x - u.x, p.y - u.y) <= p.r * MT.hive.dock + u.r) {
        home++;
      }
    }
    if (h.state === "back") {
      if (home === this.swarm.length) {
        this.hiveReturn();
      } else if (h.t >= MT.hive.homeLimit) {
        this.endHive("late");
      }
    }
  }

  /** A unit takes a cell whole: it leaves the dish now and pays you once, when the swarm is home. */
  private hiveCatch(c: Creature, unit: number): void {
    const h = this.hive;
    h.cargo += c.r * c.r * this.efficiency() * this.stats.biomassMult * MT.hive.pay;
    h.catches++;
    this.swarm[unit].targetId = 0;
    this.swarm[unit].loaded = true;
    this.procs.hive("catches");
    if (c.id === this.pilotTargetId) {
      this.procs.hive("catches:pilotTarget");
    }
    this.emit({ type: "hiveCatch", id: c.id, unit, x: c.x, y: c.y, r: c.r, species: c.species.id });
    this.despawn(c);
  }

  private hiveReturn(): void {
    const h = this.hive;
    const p = this.player;
    const gain = h.cargo;
    const catches = h.catches;
    this.clearHive();
    if (catches === 0) {
      this.procs.hive("empty");
      this.emit({ type: "hiveReturn", x: p.x, y: p.y, gain: 0, catches: 0 });
      return;
    }
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!this.growthLocked()) {
      p.xp += gain;
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.budPaid += gain;
    this.procs.hive("paid");
    this.procs.hive("paidCatches", catches);
    this.emit({ type: "hiveReturn", x: p.x, y: p.y, gain, catches });
    this.emit({ type: "grow", r: p.r, prevR });
    this.checkGrowth();
  }

  /** A trip that never pays: the stage moved on, you died, or the swarm could not reach you in time. */
  private endHive(why: "phase" | "late" | "dead"): void {
    const catches = this.hive.catches;
    this.clearHive();
    this.procs.hive(`aborted:${why}`);
    if (catches > 0) {
      this.procs.hive("lostCatches", catches);
    }
    this.emit({ type: "hiveAbort", why, catches });
  }

  private clearHive(): void {
    const h = this.hive;
    h.state = "home";
    h.t = 0;
    h.catches = 0;
    h.cargo = 0;
    for (const u of this.swarm) {
      u.targetId = 0;
      u.loaded = false;
    }
  }

  /** Lysogeny: your own DASH's first meal, on an ordinary cell of the host band, with no host already out. */
  private hostEligible(c: Creature, meal: MealFacts): boolean {
    const t = MT.lysogeny;
    return (
      this.stats.lysogeny &&
      meal.firstPounce &&
      meal.ordinary &&
      !meal.helper &&
      this.host.state === "none" &&
      this.player.alive &&
      (this.phase === "feed" || this.phase === "critical" || this.phase === "boss") &&
      c.r >= t.min * meal.preR &&
      c.r <= t.max * meal.preR &&
      this.ordinaryCell(c)
    );
  }

  /** Why a host may not sit here: too near the dish wall, or on a hazard or a live arc you would have to cross. */
  private hostUnsafe(x: number, y: number, r: number): "edge" | "hazard" | null {
    const p = this.player;
    if (len(x, y) > this.arenaR - r - MT.lysogeny.edge) {
      return "edge";
    }
    const reach = Math.max(r, p.r);
    for (const c of this.creatures) {
      if (c.alive && c.species.hazard && len(c.x - x, c.y - y) < c.r + reach) {
        return "hazard";
      }
    }
    for (const a of cortexArenaOf(this.twist)?.arcs.arcs ?? []) {
      if (!a.harmless && a.phase !== ArcPhase.Done && arcTouches(a, x, y, reach)) {
        return "hazard";
      }
    }
    return null;
  }

  /** Plant the host where the cell was and return what the bite pays now; an unsafe spot pays in full and plants nothing. */
  private plantHost(c: Creature, full: number): number {
    const t = MT.lysogeny;
    const why = this.hostUnsafe(c.x, c.y, c.r);
    if (why) {
      this.procs.lysogeny(`declined:${why}`);
      this.emit({ type: "hostDecline", x: c.x, y: c.y, why });
      return full;
    }
    const h = this.host;
    h.state = "unripe";
    h.x = c.x;
    h.y = c.y;
    h.r = c.r;
    h.carry = full * t.later;
    h.owed = full * t.settle;
    h.phase = this.phase;
    h.away = false;
    h.at = this.time;
    this.procs.lysogeny("planted");
    this.procs.lysogeny(`planted:${this.phase}`);
    this.emit({ type: "hostPlant", x: h.x, y: h.y, r: h.r, carry: h.carry });
    return full * t.now;
  }

  private ripenHost(): void {
    const h = this.host;
    const p = this.player;
    const seen = touchesView(this.view, h.x, h.y, h.r);
    h.state = "ripe";
    h.ripeAt = this.time;
    h.ripeDist = len(h.x - p.x, h.y - p.y) / p.r;
    this.procs.lysogeny("ripened");
    if (!seen) {
      this.procs.lysogeny("ripenedOff");
    }
    this.emit({ type: "hostRipen", x: h.x, y: h.y, seen });
    if (h.away) {
      this.openHost();
    }
  }

  /** Ripe and swum clear of: the flower opens and asks you to swim back. */
  private openHost(): void {
    const h = this.host;
    const seen = touchesView(this.view, h.x, h.y, h.r);
    h.openAt = this.time;
    this.procs.lysogeny("opened");
    if (!seen) {
      this.procs.lysogeny("openedOff");
    }
    this.emit({ type: "hostOpen", x: h.x, y: h.y, seen });
  }

  /** A ripe host pays when you swim back through it, once you have been clear of it; nothing else can touch it. */
  private stepHost(): void {
    const h = this.host;
    const p = this.player;
    if (h.state === "none") {
      return;
    }
    const d = len(p.x - h.x, p.y - h.y);
    if (!h.away) {
      h.away = d > p.r + h.r;
      if (h.away && h.state === "ripe") {
        this.openHost();
      }
      return;
    }
    if (h.state === "ripe" && d <= p.r + h.r * MT.lysogeny.reach) {
      const gain = h.carry;
      this.procs.lysogeny("cashed");
      this.procs.lysogeny("cashS", this.time - h.ripeAt);
      this.procs.lysogeny("openS", this.time - h.openAt);
      this.procs.lysogeny("cashDist", h.ripeDist);
      this.emit({ type: "hostCash", x: h.x, y: h.y, gain, share: gain / p.mass });
      this.clearHost();
      this.payHost(gain);
    }
  }

  /** The stage moved on: the host's unpaid ordinary half pays once, before the Feast, never as XP after the lock. */
  private settleHost(): void {
    const h = this.host;
    if (h.state === "none") {
      return;
    }
    const gain = h.owed;
    const ripe = h.state === "ripe";
    this.procs.lysogeny("settled");
    this.procs.lysogeny(ripe ? "settled:ripe" : "settled:unripe");
    this.emit({ type: "hostSettle", x: h.x, y: h.y, gain, ripe });
    this.clearHost();
    if (this.player.alive) {
      this.payHost(gain);
    }
  }

  private loseHost(): void {
    const h = this.host;
    const ripe = h.state === "ripe";
    this.procs.lysogeny("lost");
    if (ripe) {
      this.procs.lysogeny("lost:ripe");
    }
    this.emit({ type: "hostLost", x: h.x, y: h.y, ripe });
    this.clearHost();
  }

  private clearHost(): void {
    const h = this.host;
    h.state = "none";
    h.carry = 0;
    h.owed = 0;
  }

  /** A payment, not a meal: growth and XP (before the lock) only, its flips kept out of every proc. */
  private payHost(gain: number): void {
    const p = this.player;
    const prevR = p.r;
    p.mass += gain;
    p.r = Math.sqrt(p.mass);
    if (!this.growthLocked()) {
      p.xp += gain;
    }
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.budPaid += gain;
    this.emit({ type: "grow", r: p.r, prevR });
    this.checkGrowth();
  }

  private stepAdrenaline(dt: number): void {
    const s = this.stats;
    const p = this.player;
    const m = this.mut;
    if (s.adrenalineDuration <= 0) {
      return;
    }
    m.adrenalineCd = Math.max(0, m.adrenalineCd - dt);
    if (m.adrenalineCd > 0 || p.invuln > 0 || p.lungeInvuln > 0 || m.latchId !== 0) {
      return;
    }
    let best: Creature | undefined;
    let bestT: number = MT.adrenaline.lookahead;
    for (const c of this.creatures) {
      if (!c.alive || c.edible) {
        continue;
      }
      if (c.id === m.planId && this.time <= m.planUntil) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      const gap = d - (p.r + c.r) * TUNING.capsid.damageHitboxScale;
      if (gap <= 0 || gap > p.r * MT.adrenaline.gapRadii + c.r * 0.5) {
        continue;
      }
      const closing = ((p.vx - c.vx) * dx + (p.vy - c.vy) * dy) / d;
      if (closing <= 1) {
        continue;
      }
      const t = gap / closing;
      if (t < bestT) {
        bestT = t;
        best = c;
      }
    }
    if (!best) {
      return;
    }
    m.adrenalineCd = s.adrenalineCooldown;
    this.emit({
      type: "adrenaline",
      id: best.id,
      x: best.x,
      y: best.y,
      slow: MT.adrenaline.slow,
      duration: s.adrenalineDuration,
    });
  }

  private closingOnPrey(): boolean {
    const p = this.player;
    const sp = len(p.vx, p.vy);
    if (sp < topSpeed(p.r, this.stats) * MT.sense.minSpeed) {
      return false;
    }
    let best = Math.max(this.view.w, this.view.h) * MT.sense.rangeScreens;
    let bx = 0;
    let by = 0;
    for (const c of this.creatures) {
      if (!this.isPrey(c)) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy);
      if (d < best) {
        best = d;
        bx = dx;
        by = dy;
      }
    }
    if (bx === 0 && by === 0) {
      return false;
    }
    return (p.vx * bx + p.vy * by) / (sp * Math.max(best, 1e-6)) >= MT.sense.closingDot;
  }

  private stepSpeedBoost(dt: number): void {
    const s = this.stats;
    const p = this.player;
    const m = this.mut;
    const over = s.overdrive && p.frenzy >= MT.overdrive.frenzy && p.frenzyT > 0;
    if (over !== m.overdrive) {
      m.overdrive = over;
      this.emit({ type: "overdrive", active: over });
    }
    m.senseClosing = s.senseStacks > 0 && this.closingOnPrey();
    const target =
      (over ? 1 + MT.overdrive.speed : 1) *
      (m.senseClosing ? 1 + s.senseSpeed : 1) *
      (m.rushId !== 0 ? 1 + MT.rush.boost : 1);
    this.speedBoost += (target - this.speedBoost) * (1 - Math.exp(-MT.speedBoostRate * dt));
    if (Math.abs(target - this.speedBoost) < 1e-3) {
      this.speedBoost = target;
    }
  }

  private refreshEdibility(emitFlips: boolean): void {
    const edibleR = this.edibleRadius();
    const pounceR = this.pounceRadius();
    const grew = edibleR > this.prevEdibleR + 1e-6;
    const withoutBud =
      this.budPaid > 0
        ? Math.sqrt(Math.max(0, this.player.mass - this.budPaid)) * this.stats.edibleMult
        : edibleR;
    let flipsToEdible = 0;
    for (const c of this.creatures) {
      if (!c.alive) {
        continue;
      }
      const fed = this.fedBoss(c);
      const edible = !c.species.hazard && c.r < (fed ? this.player.r : edibleR);
      const pounceable =
        !this.bossBody(c) && !edible && !c.species.hazard && this.stats.apex && c.r < pounceR;
      if (edible !== c.edible) {
        c.edible = edible;
        if (emitFlips && c.age > 0.05) {
          this.emit({ type: "flip", id: c.id, edible });
          if (!edible) {
            this.pupSight.delete(c.id);
          }
          if (edible && !fed && c.r >= withoutBud) {
            c.pounceable = pounceable;
            continue;
          }
          if (edible && this.stats.pup) {
            this.pupNotice(c, grew);
          }
          if (edible && this.stats.rush) {
            this.rushNotice(c);
          }
          if (edible && grew && !this.payloadFlipped.has(c.id)) {
            flipsToEdible++;
          }
        }
      }
      c.pounceable = pounceable;
    }
    if (flipsToEdible >= 3) {
      this.emit({ type: "ripple", count: flipsToEdible });
    }
    this.payloadFlipped.clear();
    this.budPaid = 0;
    this.prevEdibleR = edibleR;
  }

  private stepPhase(dt: number): void {
    const p = this.player;
    if (this.phase === "feed" && p.r >= this.stage.criticalRadius) {
      this.phase = "critical";
      this.settleHost();
      this.phaseTimer = TUNING.boss.warningTime;
      if (bossDef(this.stage.bossSpecies).feast) {
        this.feast = new Feast(this.creatures);
      }
      this.emit({ type: "criticalMass" });
    } else if (this.phase === "critical") {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.spawnBoss();
      }
    }
  }

  spawnBoss(): void {
    if (this.boss) {
      return;
    }
    const p = this.player;
    const v = this.view;
    const def = bossDef(this.stage.bossSpecies);
    const dist = Math.hypot(v.w, v.h) / 2 + def.radius + 30;
    let best = { x: 0, y: 0 };
    let bestScore = -Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const x = p.x + Math.cos(a) * dist;
      const y = p.y + Math.sin(a) * dist;
      const fromCenter = len(x, y);
      const score =
        -Math.max(0, fromCenter - (this.arenaR - def.radius - 20)) * 10 - fromCenter * 0.1;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    const fc = len(best.x, best.y);
    const lim = this.arenaR - def.radius - 10;
    if (fc > lim) {
      best.x *= lim / fc;
      best.y *= lim / fc;
    }
    this.phase = "boss";
    this.settleHost();
    this.boss = def.create(this.bossHost(), best.x, best.y);
    const bossBody = this.bossCreature();
    if (bossBody) {
      bossBody.r *= this.mods.bossScale;
    }
    if (bossBody && def.feast) {
      (this.feast ??= new Feast(this.creatures)).arrive(
        this.time,
        this.baseTopSpeed(),
        this.efficiency(),
      );
    }
  }

  private stepFeast(): void {
    const f = this.feast;
    const b = this.boss;
    if (!f?.open || !f.arrived || !b) {
      return;
    }
    const m = this.bossCreature();
    if (!m || !m.alive || m.r < this.bossEdibleRadius()) {
      f.close();
      return;
    }
    const meals = f.meals(
      this.time,
      m,
      (id) => this.byId.get(id),
      this.player,
      this.currentEdibleRadius(),
    );
    for (const meal of meals) {
      const c = meal.prey;
      const before = m.r * m.r;
      this.despawn(c);
      f.owing += meal.credit;
      this.feastGrow(f, m);
      this.emit({
        type: "bossEat",
        eaterId: m.id,
        eater: "boss",
        preyId: c.id,
        species: c.species.id,
        preyMass: c.r * c.r,
        eaterGain: meal.credit,
        bossMassBefore: before,
        bossMassAfter: m.r * m.r,
        x: c.x,
        y: c.y,
      });
    }
    this.feastGrow(f, m);
  }

  private feastGrow(f: Feast, m: Creature): void {
    const area = f.growth(m, this.player);
    if (area <= 0) {
      return;
    }
    if (this.boss?.feed) {
      this.boss.feed(this.bossHost(), area);
    } else {
      m.r = Math.sqrt(m.r * m.r + area);
    }
  }

  feastLeft(): number {
    return this.feast?.left() ?? 0;
  }

  beginEvolution(): Array<MutationDef> {
    this.phase = "evolution";
    this.settleHost();
    const dead = this.deadOffers();
    const reserve = new Set([...this.reserve].filter((id) => !dead.has(id)));
    return rollEvolutions(this.draftRng, this.stacks, 3, this.offerBlocked(), reserve);
  }

  applyEvolution(id: string): void {
    if (id) {
      this.applyMutation(id);
    }
    const p = this.player;
    p.capsid = Math.min(p.maxCapsid, p.capsid + this.mods.evolveHeal);
    this.emit({ type: "heal", capsid: p.capsid });
    this.completeStage();
  }

  completeStage(): void {
    this.run.stagesCleared++;
    this.phase = "complete";
    this.settleHost();
  }

  draftChoiceCount(): number {
    return 3 + this.stats.draftBonus + this.mods.draftBonus;
  }

  rollDraft(
    exclude: ReadonlyArray<string> = [],
    count = this.draftChoiceCount(),
  ): Array<MutationDef> {
    const guarantee = this.firstDraft() && count >= this.draftChoiceCount();
    const blocked = this.offerBlocked(exclude);
    if (exclude.some((id) => mutationById(id).rarity === "legendary")) {
      for (const def of MUTATIONS) {
        if (def.rarity === "legendary") {
          blocked.add(def.id);
        }
      }
    }
    return rollDraft(this.draftRng, this.stacks, this.stage.index, count, blocked, guarantee);
  }

  firstDraft(): boolean {
    return this.stage.index === 1 && this.player.level - this.pendingLevels <= 1;
  }

  draftsAhead(): boolean {
    if (!this.finalStage || this.pendingLevels > 1) {
      return true;
    }
    if (this.phase !== "feed") {
      return false;
    }
    const p = this.player;
    const room = this.stage.criticalRadius * this.stage.criticalRadius - p.mass;
    return this.xpForNextLevel() - p.xp <= room;
  }

  deadOffers(): Set<string> {
    const dead = new Set<string>();
    const dormantReady = this.stats.dormant && !this.player.dormantUsed;
    if (this.mods.fixedCapsid === 1 && !dormantReady) {
      dead.add("molt");
      dead.add("titan");
    }
    if (!this.draftsAhead()) {
      dead.add("hypermutation");
    }
    return dead;
  }

  private offerBlocked(exclude: ReadonlyArray<string> = []): Set<string> {
    return new Set([...this.blocked, ...exclude, ...this.deadOffers()]);
  }

  consumeLevel(): void {
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.lastPick = this.time;
  }

  /** A staged class card showed moments ago: a level-up draft due now waits, banked, until it has been read. */
  cardHold(): boolean {
    return (
      STAGED.on && !!this.stage.director?.firsts && this.time - this.lastCard < PICK_AFTER_CARD
    );
  }

  /** The announced example of a staged class while the class's other red members are held out of view. */
  heldExample(speciesId: string): number | undefined {
    const at = this.stagedDebuts.get(speciesId);
    if (at === undefined || this.time - at >= FIRST_HOLD || this.threats?.firstRead(speciesId)) {
      return undefined;
    }
    return this.stagedExamples.get(speciesId);
  }

  applyMutation(id: string): void {
    const def = mutationById(id);
    const cur = this.stacks.get(id) ?? 0;
    if (cur >= def.maxStacks) {
      return;
    }
    this.stacks.set(id, cur + 1);
    this.picked.push(id);
    const before = this.stats;
    this.stats = applyRunMods(deriveStats(this.stacks), this.mods);
    this.reversalStale = true;
    const p = this.player;
    const capsidDelta = this.stats.maxCapsidBonus - before.maxCapsidBonus;
    if (capsidDelta > 0 && this.mods.fixedCapsid <= 0) {
      p.maxCapsid += capsidDelta;
      const heal = id === "capsid" ? 1 : capsidDelta;
      p.capsid = Math.min(p.maxCapsid, p.capsid + heal);
      this.emit({ type: "heal", capsid: p.capsid });
    } else if (capsidDelta < 0) {
      p.maxCapsid = Math.max(1, p.maxCapsid + capsidDelta);
      p.capsid = Math.min(p.capsid, p.maxCapsid);
    }
    if (this.mods.fixedCapsid > 0) {
      p.maxCapsid = this.mods.fixedCapsid;
    }
    p.maxCapsid = Math.max(1, p.maxCapsid);
    p.capsid = Math.min(p.capsid, p.maxCapsid);
    if (this.stats.lungeCharges > before.lungeCharges) {
      p.lungeCharges = Math.min(this.stats.lungeCharges, p.lungeCharges + 1);
    }
    this.refreshEdibility(true);
  }

  shockwave(radius: number, strength: number): void {
    const p = this.player;
    for (const c of this.creatures) {
      if (!c.alive || isBossPart(c.species)) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      if (d - c.r > radius) {
        continue;
      }
      const k = (1 - Math.max(0, d - c.r) / radius) * strength * (isApex(c.species) ? 0.25 : 1);
      c.vx += (dx / d) * k;
      c.vy += (dy / d) * k;
      c.stun = Math.max(c.stun, 0.35);
    }
  }

  setPlayerRadius(r: number): void {
    const p = this.player;
    const prevR = p.r;
    p.r = Math.max(2, r);
    p.mass = p.r * p.r;
    this.run.maxRadius = Math.max(this.run.maxRadius, p.r);
    this.emit({ type: "grow", r: p.r, prevR });
    this.updateTier();
  }

  grantXp(amount: number): void {
    this.player.xp += amount;
    this.checkGrowth();
  }

  skipStage(): void {
    if (this.phase === "outbreak" || this.phase === "evolution" || this.phase === "complete") {
      return;
    }
    if (!this.boss) {
      this.spawnBoss();
    }
    const boss = this.bossCreature();
    if (boss) {
      boss.r = Math.min(boss.r, this.player.r * 0.8);
      this.eat(boss, false, this.player.x, this.player.y);
    }
  }

  /** Places a creature by hand; a staged class placed this way counts as already introduced, and no placed class waits for its card. */
  debugSpawn(speciesId: string, x: number, y: number, r?: number): Creature {
    const def = speciesById(speciesId);
    if (!def) {
      throw new Error(`Unknown species ${speciesId}`);
    }
    this.handKinds.add(def.id);
    if (firstOf(this.stage, def.id)) {
      this.seenThreats.add(def.id);
    }
    const c = this.spawnCreature(def, x, y, r ?? bodyRadius(def), 0);
    this.placed.add(c.id);
    return c;
  }

  clearCreatures(): void {
    this.director.dropResidents();
    for (const c of this.creatures) {
      this.despawn(c);
    }
    this.compact();
    this.pulseFlow.x = 0;
    this.pulseFlow.y = 0;
  }

  /**
   * Spawns a body the stage brings in. The first body of a class the stage debuts, brought in at its
   * debut size before its card, is that class's one entrant.
   */
  private spawnWild(def: SpeciesDef, x: number, y: number, r: number, g: number): Creature {
    const c = this.spawnCreature(def, x, y, r, g);
    const plan = this.debutPlan(def.id);
    if (
      plan &&
      this.phase === "feed" &&
      !this.seenThreats.has(def.id) &&
      !this.entrants.has(def.id) &&
      r >= this.debutRadius(plan) - 1e-6
    ) {
      this.entrants.set(def.id, { id: c.id, seen: this.time, moved: this.time });
    }
    return c;
  }

  /**
   * Whether `c` can carry its class's announcement: red and within the slack of its ratio, and for a
   * laddered threat its class's one entrant before the release; a Red Cell only from her `from`
   * radius and only before any threat's card (first or not at all).
   */
  private debutReady(c: Creature, plan: { ratio: number; from?: number }, er: number): boolean {
    if (c.r < er) {
      return false;
    }
    if (this.placed.has(c.id)) {
      return true;
    }
    if (this.inGraceWindow()) {
      return false;
    }
    const fits = Math.abs(c.r / this.player.r - plan.ratio) <= DEBUT.slack + 1e-9;
    if ((c.species.minProgress ?? 0) > 0) {
      return this.entrants.get(c.species.id)?.id === c.id && fits && this.player.r < DEBUT.release;
    }
    return fits && this.player.r >= (plan.from ?? 0) && !this.huntersNamed();
  }

  /**
   * A first example's radius: its ratio of hers, ahead of her growth. On schedule that is within
   * its class's normal sizes; past it (a Head Start) it is the one introductory size exception.
   */
  private debutRadius(plan: { ratio: number }): number {
    return debutRatio(plan.ratio) * this.player.r;
  }

  /** The stage's debut for a class, unless debuts are switched off. */
  private debutPlan(id: string): { ratio: number; from?: number } | undefined {
    return DEBUT.on ? this.stage.debuts?.[id] : undefined;
  }

  /** Whether a laddered class still waits for an earlier rung's announcement. */
  private debutWaits(id: string): boolean {
    if (!this.debutPlan(id)) {
      return false;
    }
    for (const rung of Object.keys(this.stage.debuts ?? {})) {
      if (rung === id) {
        return false;
      }
      if ((speciesById(rung)?.minProgress ?? 0) > 0 && !this.seenThreats.has(rung)) {
        return true;
      }
    }
    return false;
  }

  private spawnCreature(
    def: SpeciesDef,
    x: number,
    y: number,
    r: number,
    groupId: number,
    rng: Rng = this.worldRng,
  ): Creature {
    const c = this.pool.pop() ?? blankCreature(def);
    c.id = this.nextId++;
    c.species = def;
    c.alive = true;
    c.x = x;
    c.y = y;
    c.vx = 0;
    c.vy = 0;
    c.r = r;
    c.spawnR = r;
    c.age = 0;
    c.stun = 0;
    c.edible = !def.hazard && r < this.edibleRadius();
    c.pounceable = false;
    c.wallTimer = 0;
    c.groupId = groupId;
    c.shedAcc = 0;
    c.lastGraze = -10;
    c.grazeArmed = false;
    c.lastSporeHit = -10;
    c.bonded = false;
    c.telegraph = 0;
    c.telegraphKind = 0;
    c.alert = 0;
    c.lifetime = Infinity;
    c.noCull = false;
    c.recycled = false;
    c.shotLife = 0;
    c.parentId = 0;
    c.slot = 0;
    c.vortex = 0;
    initBehaviorState(c, rng, this.arenaR);
    this.creatures.push(c);
    this.byId.set(c.id, c);
    return c;
  }

  private despawn(c: Creature): void {
    if (!c.alive) {
      return;
    }
    c.alive = false;
    this.byId.delete(c.id);
    this.stageThreats?.forget(c.id);
    this.chainKids.delete(c.id);
    this.chainFlips.delete(c.id);
    this.pupSight.delete(c.id);
    this.shrunkAt.delete(c.id);
    this.rushFlips.delete(c.id);
    this.rushDone.delete(c.id);
    this.shrinkWindows.delete(c.id);
    this.procs.forget(c.id);
  }

  recueThreats(): void {
    this.pulseFlow.x = 0;
    this.pulseFlow.y = 0;
    this.stageThreats?.recue(this.time);
    this.boss?.recue?.(this.time);
    this.twist?.recue?.(this.time);
  }

  private playerReversal(): number {
    if (this.reversalStale) {
      this.reversalStale = false;
      const stats = this.stats;
      const body = { x: 0, y: 0, vx: 0, vy: 0, r: TUNING.startRadius };
      this.reversal = reversalOf(
        (vx, dt) => {
          body.vx = vx;
          body.vy = 0;
          stepPlayerVelocity(body, 1, 0, stats, dt, false);
          return body.vx;
        },
        topSpeed(body.r, stats),
      );
      this.stageThreats?.updateBudgets(this.reversal);
    }
    return this.reversal;
  }

  threatHost(): ThreatHost {
    const p = this.player;
    const reversal = this.playerReversal();
    let h = this.threatHostCache;
    if (!h) {
      h = {
        time: 0,
        view: this.view,
        zones: this.controlZones,
        arenaR: this.arenaR,
        player: { x: 0, y: 0, vx: 0, vy: 0, r: 0, alive: false },
        edibleR: 0,
        topSpeed: 0,
        reversal: 0,
        progress: 0,
        graceR: 0,
        active: false,
        armed: false,
        bossOwns: (id) => this.boss?.owns?.(id) ?? false,
        creatures: this.creatures,
        byId: (id) => this.byId.get(id),
        spawn: (def, x, y, r) => this.spawnCreature(def, x, y, r, 0),
        emit: (e) => this.emit(e),
        flowAt: (x, y, out) => this.flowAt(x, y, out),
        debuted: this.seenThreats,
        firstTellClear: (id) => this.firstTellClear(id),
        unannounced: (id) =>
          ((this.director.resident(id) ||
            firstOf(this.stage, id) !== undefined ||
            this.gatedId(id)) &&
            !this.seenThreats.has(id)) ||
          this.director.guarded(id),
        debutAt: (id) => this.stagedDebuts.get(id),
        firstExample: (id) => this.heldExample(id),
        calm: (c) => this.director.harmless(c),
        quiet: (c) => this.director.quiet(c),
        veiled: (c) => this.veiled(c),
        steer: (body, mx, my, dt) =>
          stepPlayerVelocity(
            body,
            mx,
            my,
            this.proofBoost ? this.moveStats() : this.stats,
            dt,
            false,
          ),
      };
      this.threatHostCache = h;
    }
    h.time = this.time;
    h.view = this.view;
    h.zones = this.controlZones;
    h.touch = this.touchInput;
    h.player.x = p.x;
    h.player.y = p.y;
    h.player.vx = p.vx;
    h.player.vy = p.vy;
    h.player.r = p.r;
    h.player.lunge = p.lungeActive;
    h.player.moveX = p.moveX;
    h.player.moveY = p.moveY;
    h.player.dash = p.lungeCharges > 0 && p.lungeActive <= 0;
    h.player.flowX = this.pulseFlow.x;
    h.player.flowY = this.pulseFlow.y;
    h.player.alive = p.alive && this.phase !== "dead";
    h.edibleR = this.edibleRadius();
    h.topSpeed = this.topSpeed();
    h.baseTop = this.baseTopSpeed();
    h.creatureSpeed = this.mods.creatureSpeedMult;
    h.hazardLife = this.mods.hazardLifeMult;
    h.mealGain = this.efficiency() * this.stats.biomassMult;
    h.reversal = reversal;
    h.progress = this.progress();
    h.graceR = this.graceRadius();
    h.active = this.phase === "feed" && p.alive;
    h.armed = p.alive && this.fighting();
    return h;
  }

  private compact(): void {
    let w = 0;
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.alive) {
        this.creatures[w++] = c;
      } else {
        this.pool.push(c);
      }
    }
    this.creatures.length = w;
  }

  private directorHost(): DirectorHost {
    const p = this.player;
    return {
      stage: this.stage,
      arenaR: this.arenaR,
      creatures: this.creatures,
      playerX: p.x,
      playerY: p.y,
      playerR: p.r,
      playerVX: p.vx,
      playerVY: p.vy,
      edibleR: this.edibleRadius(),
      progress: this.progress(),
      view: this.view,
      bossActive: this.phase === "boss",
      hunterBias: this.mods.hunterBias,
      capOf: this.threats ? (def) => dishCap(def.id) : undefined,
      graceR: this.graceRadius(),
      graceHold: this.inGraceWindow(),
      seenThreats: this.seenThreats,
      debutHeld: (id) =>
        (speciesById(id)?.minProgress ?? 0) > 0 &&
        this.debutPlan(id) !== undefined &&
        !this.seenThreats.has(id),
      debutOpen: (id) => this.debutOpen(id),
      cardHeld: (id) => this.cardHeld(id),
      time: this.time,
      introduced: this.introduced,
      cardAt: this.lastCard,
      cardOpen: STAGED.on && !!this.stage.director?.firsts && this.cardOpen(),
      held: (id) => this.heldExample(id),
      spared: this.feast ? (id) => this.feast?.has(id) ?? false : undefined,
      shown: (c) => this.clearlyShown(c),
      callHunter: this.threats ? () => this.threats?.takeCall() : undefined,
      spawnCreature: (def, x, y, r, g) => this.spawnWild(def, x, y, r, g),
      despawn: (c) => this.despawn(c),
      newGroupId: () => this.nextGroup++,
    };
  }

  bossHost(): BossHost {
    const p = this.player;
    const sp = len(p.vx, p.vy);
    const coast = sp > 0 ? coastDistance(sp, p.r, this.moveStats()) / sp : 0;
    const stopX = p.x + p.vx * coast;
    const stopY = p.y + p.vy * coast;
    return {
      rng: this.worldRng,
      arenaR: this.arenaR,
      time: this.time,
      playerX: p.x,
      playerY: p.y,
      playerR: p.r,
      playerVX: p.vx,
      playerVY: p.vy,
      playerStopX: stopX,
      playerStopY: stopY,
      playerTopSpeed: this.topSpeed(),
      playerBaseSpeed: this.baseTopSpeed(),
      playerSwimSpeed: topSpeed(p.r, this.stats),
      playerAlive: p.alive,
      playerHeld: len(p.moveX, p.moveY) > 0.05,
      playerInvuln: Math.max(p.invuln, p.lungeInvuln),
      edibleR: this.edibleRadius(),
      view: this.view,
      viewBase: this.cameraShort(),
      zones: this.controlZones,
      reversal: this.playerReversal(),
      touch: this.touchInput,
      fadeShots: this.fadeShots,
      hurt: (x, y, source) => this.hurtPlayer(x, y, source),
      strike: (by, x, y) => this.bossStrike(by, x, y),
      spawnCreature: (def, x, y, r, g) => this.spawnCreature(def, x, y, r, g),
      creatureById: (id) => this.byId.get(id),
      countAlive: (speciesId) => this.countAlive(speciesId),
      forEachCreature: (fn) => {
        for (const c of this.creatures) {
          if (c.alive) {
            fn(c);
          }
        }
      },
      despawn: (c) => this.despawn(c),
      shed: (c, area, maxCount) => this.spawnShed(c, area, maxCount),
      emit: (e) => this.emit(e),
      twist: this.twist,
      mods: this.mods,
      feastPrey: (id) => this.feast?.has(id) ?? false,
      growPlayer: (area) => {
        const p = this.player;
        this.setPlayerRadius(Math.sqrt(p.r * p.r + area));
      },
      flowAt: (x, y, out) => this.flowAt(x, y, out),
      exitClear: (path, since) => {
        const h = this.threatHost();
        return veinExitClear(h, Math.max(0, veinReact(h) - since), undefined, path, true);
      },
      routeTaken: (route, path) => veinRouteTaken(this.threatHost(), route, path, true),
      exitWorld: (world, rules, since, still) => {
        const h = this.threatHost();
        if (still) {
          h.player.x = stopX;
          h.player.y = stopY;
          h.player.vx = 0;
          h.player.vy = 0;
          h.player.moveX = 0;
          h.player.moveY = 0;
        }
        return this.proofUnboosted(rules.unboosted, h, () =>
          exitClear(h, world, { ...rules, reactLeft: Math.max(0, veinReact(h) - since) }),
        );
      },
      rideWorld: (world, plan, rules, since) => {
        const h = this.threatHost();
        return this.proofUnboosted(rules.unboosted, h, () =>
          rideClear(h, world, plan, {
            ...rules,
            reactLeft: Math.max(0, veinReact(h) - since),
          }),
        );
      },
    };
  }

  /** Runs `proof` with the swimmer steering at its unboosted speed when `unboosted` is set. */
  private proofUnboosted(
    unboosted: boolean | undefined,
    h: ThreatHost,
    proof: () => boolean,
  ): boolean {
    if (!unboosted) {
      return proof();
    }
    const top = h.topSpeed;
    this.proofBoost = false;
    h.topSpeed = topSpeed(this.player.r, this.stats);
    try {
      return proof();
    } finally {
      this.proofBoost = true;
      h.topSpeed = top;
    }
  }

  private countAlive(speciesId: string): number {
    let n = 0;
    for (const c of this.creatures) {
      if (c.alive && c.species.id === speciesId) {
        n++;
      }
    }
    return n;
  }

  private twistHost(): TwistHost {
    const p = this.player;
    return {
      rng: this.worldRng,
      arenaR: this.arenaR,
      time: this.time,
      phase: this.phase,
      player: { x: p.x, y: p.y, vx: p.vx, vy: p.vy, r: p.r, alive: p.alive },
      edibleR: this.edibleRadius(),
      view: this.view,
      zones: this.controlZones,
      reversal: this.playerReversal(),
      creatures: this.creatures,
      spawnCreature: (def, x, y, r, g) => this.spawnWild(def, x, y, r, g),
      despawn: (c) => this.despawn(c),
      countAlive: (speciesId) => this.countAlive(speciesId),
      newGroupId: () => this.nextGroup++,
      emit: (e) => this.emit(e),
      playerBody: p,
      allies: this.clones,
      topSpeed: this.topSpeed(),
      creatureById: (id) => this.byId.get(id),
      shrinkCreature: (c, frac, source) => this.shrinkCreature(c, frac, source),
      hurtPlayer: (x, y, arcId) => this.hurtPlayer(x, y, "arc", arcId),
      arcSample: (arcId, gap, vetoed) => this.weaveArcSample(arcId, gap, vetoed),
      mods: this.mods,
      debuted: this.seenThreats,
      debutAt: this.lastDebut,
    };
  }
}
