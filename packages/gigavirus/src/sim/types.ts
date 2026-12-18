export type BehaviorId =
  | "inert"
  | "drift"
  | "skittish"
  | "school"
  | "patrol"
  | "hunt"
  | "vortex"
  | "bud"
  | "spill"
  | "nodule"
  | "colony"
  | "apex"
  | "burst"
  | "anchor"
  | "arclink"
  | "spark"
  | "stream"
  | "alertChase"
  | "lunger"
  | "shooter"
  | "lumber"
  | "antibody";

export type SizeClass =
  | "XS"
  | "S"
  | "M"
  | "L"
  | "XL"
  | "XXL"
  | "Giant"
  | "Hazard"
  | "Apex"
  | "Part";

export interface BehaviorParams {
  speed: number;
  accel: number;
  jitter?: number;
  sense?: number;
  burstSpeed?: number;
  burstCooldown?: number;
  turnRate?: number;
  /** Edible, it wanders on a slowly turning heading (radians per root second) instead of jittering. */
  wander?: number;
  /** Edible, it starts away from a swimmer who comes close at this speed, at most a share of her top speed. */
  startle?: number;
  alertTime?: number;
  giveUpTime?: number;
  pullRange?: number;
  pullStrength?: number;
  groupMin?: number;
  groupMax?: number;
  fieldRange?: number;
  fieldSlow?: number;
  linkRange?: number;
  chaseSpeed?: number;
  chaseTime?: number;
  restTime?: number;
  windup?: number;
  dashSpeed?: number;
  dashTime?: number;
  cooldown?: number;
  keepDistance?: number;
  shots?: number;
  spread?: number;
  notice?: number;
  /** Seconds an antibody from this shooter lives (default: the antibody's own life). */
  shotLife?: number;
  /**
   * While she is within this many units of the wall, a shooter keeps its distance from a
   * station beside her on the rim side, `rimAngle` radians off her outward normal toward
   * its own side, instead of circling inboard of her.
   */
  rimBand?: number;
  rimAngle?: number;
}

export interface SpeciesDef {
  id: string;
  name: string;
  artKey: string;
  sizeClass: SizeClass;
  bodyDiameter: number;
  canvas: number;
  behavior: BehaviorId;
  params: BehaviorParams;
  faces: boolean;
  hazard: boolean;
  aware: boolean;
  spawnWeight: number;
  maxAlive: number;
  colors: ReadonlyArray<number>;
  wobble: number;
  shrinkResist?: number;
  flowFactor?: number;
  minProgress?: number;
  bossMaxAlive?: number;
  /** Params the species fights by once she has grown to `fromR`, in place of `params`. */
  late?: { fromR: number; params: BehaviorParams };
}

/**
 * Where on the screen's edge a recycled body enters: sides weighted by `lean` toward her
 * travel, then near the point her travel leaves the screen, moved `inboard` of a screen's
 * short side toward the arena's middle (negative: toward the wall), give or take `spread`
 * of the side.
 */
export interface EdgeAim {
  lean: number;
  spread: number;
  inboard: number;
}

export interface StageDef {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  arenaRadius: number;
  startRadius: number;
  criticalRadius: number;
  ladder: ReadonlyArray<string>;
  moteSpecies: string;
  bossSpecies: string;
  music: string;
  palette: {
    bgDeep: number;
    bgMid: number;
    rim: number;
    caustic: number;
    particulate: number;
    accent: number;
    speck?: number;
    bokeh?: number;
  };
  bgBaseKey: string;
  bgParticulateKey: string;
  twist?: string;
  director?: Partial<DirectorTuning>;
  /** From `from` progress on, the camera's short axis spans at least `span` player radii. */
  viewFloor?: { from: number; span: number };
  feedGrowthScale?: number;
  /**
   * The first readable example of each class, by species: its radius over the swimmer's when it
   * is first shown (`ratio`), prepared out of view once she reaches radius `from`. Only that
   * example is sized, and the class is announced on it alone, while it is still red.
   */
  debuts?: Readonly<Record<string, { ratio: number; from?: number }>>;
  feedPace?: FeedPace;
  feedSpill?: number;
  sizeSpeed?: SizeSpeed;
  threats?: "dish" | "vein" | "cortex";
}

export interface SizeSpeed {
  pow: number;
  min: number;
  max: number;
}

export interface HunterSlots {
  huntersEarly: number;
  huntersLate: number;
  huntersLateAt: number;
  alertGap: number;
}

export interface FeedPace {
  edges: ReadonlyArray<number>;
  gains: ReadonlyArray<number>;
  blend: number;
  /** The last mouthfuls into critical, from radius `from`: growth at `gain` times, `edible` easy meals kept near, no dispatch. */
  release?: { from: number; gain: number; edible: number };
}

export interface DirectorTuning {
  basePopulation: number;
  populationAreaExp: number;
  maxPopulation: number;
  largerShareStart: number;
  largerShareEnd: number;
  guaranteeEdible: number;
  guaranteeScreens: number;
  spawnPerSecond: number;
  cullSmallRatio: number;
  staleAge: number;
  cullDistanceScreens: number;
  moteShare: number;
  bossPopulationScale: number;
  inViewMin: number;
  inViewMax: number;
  edgeFillPerSecond: number;
  graceTime: number;
  graceSafeScreens: number;
  graceFadeTime: number;
  /** With a feed pace: the grace ends when she first reaches its first wave edge, but not before this. */
  graceBanked?: number;
  debutGap: number;
  introGap: number;
  /** Seconds between two threat class cards (else the debut gap). */
  cardGap?: number;
  /**
   * Seconds after a class card during which its example is the class's only red body in view: no
   * other red member of the class is brought in, and any off screen keeps out.
   */
  cardHold?: number;
  /** No class card inside a level-up draft or its floor, and a draft due within this many seconds after a card waits. */
  cardDraft?: number;
  /** A schooling class's first school after its card: at most this many, entering together from off screen. */
  firstSchool?: number;
  rimFoodBand: number;
  rimFoodKeep: number;
  rimFoodShiftMin: number;
  rimFoodShiftMax: number;
  rimFoodInBoss: boolean;
  recycleSpecies: string;
  recycleFrom: number;
  recycleRedInView: number;
  recycleGap: number;
  recycleClear: number;
  recycleEvery: number;
  reserveMin: number;
  reserveMax: number;
  residents: Readonly<Record<string, number>>;
  residentNear: readonly [number, number];
  residentFar: number;
  residentApart: number;
  patrolAhead: number;
  patrolAccel: number;
  patrolSpeed: number;
  debutClear: boolean;
  /**
   * Classes the stage introduces one at a time: from her radius `r`, each by a first example prepared out of
   * view at `ratio` times her projected radius. Until announced, a listed class is kept out of every other spawn path.
   */
  firsts: Readonly<Record<string, { r: number; ratio: number }>> | null;
  /**
   * Edge recycling of one species at its native sizes over a window of progress, in place of
   * `recycleSpecies` there: whenever fewer than `redInView` red bodies are on screen, every
   * `every` seconds a far one is brought to the screen's edge, or a new one placed just
   * above her edibility. Resistance's hunting season runs it busier by the season's cap factor.
   */
  nativeRecycle: {
    species: string;
    from: number;
    until: number;
    every: number;
    redInView: number;
    place?: EdgeAim;
    /** Largest size as a multiple of the species' body radius (else the usual variance). */
    maxScale?: number;
    /** Count only the species' own red bodies on screen toward `redInView`. */
    ownRed?: boolean;
  } | null;
}

export interface Creature {
  id: number;
  species: SpeciesDef;
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  spawnR: number;
  heading: number;
  age: number;
  stun: number;
  edible: boolean;
  pounceable: boolean;
  mode: number;
  timer: number;
  timer2: number;
  turn: number;
  /** A shot's steady signed turn, radians a second (a Call net's curve); 0 flies straight. */
  curve: number;
  /** A calm prey's wander steering (NaN until it first wanders); its displayed heading follows its velocity instead. */
  wander: number;
  wallTimer: number;
  groupId: number;
  tx: number;
  ty: number;
  shedAcc: number;
  lastGraze: number;
  grazeArmed: boolean;
  lastSporeHit: number;
  /** Parasitic Bond attached to this body once; one attach per creature life. */
  bonded: boolean;
  telegraph: number;
  telegraphKind: number;
  alert: number;
  lifetime: number;
  noCull: boolean;
  recycled: boolean;
  /** Seconds the antibodies of the volley this body is telling will live, fixed as its tell starts. */
  shotLife: number;
  parentId: number;
  slot: number;
  phase: number;
  vortex: number;
}

/** The one outcome a DASH contact resolves to: a Bond at the rim, a Lysis Wake pass to a proved landing, or a deflect. */
export interface DashPlan {
  kind: "bond" | "pass" | "deflect";
  id: number;
  /** The rim point for a bond or deflect; for a pass, the landing where the DASH ends. */
  x: number;
  y: number;
  /** For a pass, seconds of DASH until clear of the body. */
  t: number;
  /** The DASH direction this outcome was proved along. */
  ax: number;
  ay: number;
}

export interface SimInput {
  moveX: number;
  moveY: number;
  lunge: boolean;
  aimX?: number;
  aimY?: number;
}

export interface ViewScreen {
  w: number;
  h: number;
  dpr: number;
  safe: { top: number; right: number; bottom: number; left: number };
}

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  screen?: ViewScreen;
}

export interface ViewZone {
  x: number;
  y: number;
  r: number;
}

export type StagePhase =
  | "feed"
  | "critical"
  | "boss"
  | "outbreak"
  | "evolution"
  | "complete"
  | "dead";
