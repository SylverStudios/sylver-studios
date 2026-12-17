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
  /** Seconds an antibody from this shooter lives, and how hard it homes (1 = the antibody's own turn rate). */
  shotLife?: number;
  homing?: number;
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
  /** Params a late-reserve body of this species uses in place of `params`. */
  late?: BehaviorParams;
}

/** From `from` progress on, the camera's short axis spans at least `span` player radii. */
export interface LateView {
  from: number;
  span: number;
}

/**
 * Larger bodies of one species stocked late in a stage: from `from` progress, up to `cap`
 * alive at `size` times the species' body radius; whenever fewer than `redInView` red
 * bodies are on screen, one is placed (or a far one recycled) every `every` seconds.
 * They take no room from the stage's population.
 */
export interface LateReserve {
  species: string;
  from: number;
  cap: number;
  size: number;
  redInView: number;
  every: number;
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
  /** A wider camera late in the stage. */
  lateView?: LateView;
  feedGrowthScale?: number;
  feedPace?: FeedPace;
  threats?: "dish" | "vein" | "cortex";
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
  debutGap: number;
  introGap: number;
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
  lateReserve: LateReserve | null;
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
  wallTimer: number;
  groupId: number;
  tx: number;
  ty: number;
  shedAcc: number;
  lastGraze: number;
  grazeArmed: boolean;
  lastSporeHit: number;
  lastLysis: number;
  telegraph: number;
  telegraphKind: number;
  alert: number;
  lifetime: number;
  noCull: boolean;
  recycled: boolean;
  /** Stocked by the late reserve. */
  late: boolean;
  parentId: number;
  slot: number;
  phase: number;
  vortex: number;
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
