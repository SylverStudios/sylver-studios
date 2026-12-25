import { HUNTER_BEHAVIORS } from "./behaviors.ts";
import { clamp, clamp01, len, lerp } from "./math.ts";
import { HUNTING_SEASON_CAP } from "./meta/resistance.ts";
import type { Rng } from "./rng.ts";
import { bodyRadius, speciesById } from "./species.ts";
import { TUNING } from "./tuning.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, DirectorTuning, EdgeAim, SpeciesDef, StageDef, ViewRect } from "./types.ts";

export interface DirectorHost {
  stage: StageDef;
  arenaR: number;
  creatures: ReadonlyArray<Creature>;
  playerX: number;
  playerY: number;
  playerR: number;
  playerVX: number;
  playerVY: number;
  edibleR: number;
  progress: number;
  view: ViewRect;
  bossActive: boolean;
  hunterBias?: number;
  capOf?(def: SpeciesDef): number | undefined;
  graceR: number;
  graceHold: boolean;
  seenThreats: ReadonlySet<string>;
  /** Whether a class's prepared first example is out and not yet announced, so no other comes. */
  debutHeld?(id: string): boolean;
  /** Whether a class's one entrant may be brought in now. */
  debutOpen?(id: string): boolean;
  /** Whether a class's card hold is on: no other red body of it comes into view. */
  cardHeld?(id: string): boolean;
  time?: number;
  introduced?: ReadonlyMap<string, number>;
  /** When the last staged class card showed. */
  cardAt?: number;
  /** A staged class card could show now. */
  cardOpen?: boolean;
  /** The announced example of a staged class while its other red members are held out of view. */
  held?(speciesId: string): number | undefined;
  spared?(id: number): boolean;
  shown?(c: Creature): boolean;
  /** Attacker species the stage threats want one of brought in ahead of the player, once per call. */
  callHunter?(): ReadonlyArray<string> | undefined;
  spawnCreature(species: SpeciesDef, x: number, y: number, r: number, groupId: number): Creature;
  despawn(c: Creature): void;
  newGroupId(): number;
}

function isGiant(def: SpeciesDef): boolean {
  return def.behavior === "hunt" || def.behavior === "vortex";
}

export function isHunter(def: SpeciesDef): boolean {
  return !def.hazard && def.spawnWeight > 0 && HUNTER_BEHAVIORS.has(def.behavior);
}

export function aliveCap(
  host: Pick<DirectorHost, "bossActive" | "capOf" | "hunterBias">,
  def: SpeciesDef,
): number {
  const cap = host.capOf?.(def) ?? (host.bossActive ? def.bossMaxAlive : undefined) ?? def.maxAlive;
  return (host.hunterBias ?? 0) > 0 && isHunter(def) ? Math.ceil(cap * HUNTING_SEASON_CAP) : cap;
}

const VARIANCE_MIN = 0.8;
const VARIANCE_MAX = 1.25;
const INTRO_SLACK = 0.12;
/** Seconds a stage's first school of a class has the screen to itself before another school of it comes. */
const FIRST_SCHOOL_ALONE = 12;
/**
 * A stage's debut examples: sized `lead` over their ratio for the growth before she sees them,
 * replaced once they fall `slack` under or stay unseen for `wait` seconds, and announced only
 * once the whole body is `inset` inside the view, below the top `hud` share of it (the score
 * and bars) and clear of the thumbs. Off restores the plain spawns.
 */
export const DEBUT = {
  on: true,
  lead: 1.025,
  slack: 0.05,
  wait: 8,
  inset: 8,
  hud: 0.2,
  read: 1.2,
  enter: 3,
  berth: 1,
  regroup: 0.75,
  stride: 0.4,
  release: 55,
  flee: 0.85,
  fleeRate: 6,
};
/** A first example's ratio of her size: a little ahead of her growth, never past its card's window. */
export function debutRatio(ratio: number): number {
  return Math.min(ratio * DEBUT.lead, ratio + DEBUT.slack);
}
/** Where a stage's prepared first example comes in: the view edge ahead of her, off her line. */
const DEBUT_AIM = { lean: 2, spread: 0.6, inboard: 0 };
const BRING_RED = 1.08;
const BRING_SHOULDER = [0.35, 0.9] as const;
const BRING_NEAR = [0.12, 0.35] as const;
/** The giants encounter: one unseen resident giant at a time is routed across the player's food route. */
export const GIANT_ROUTE = { on: true };
const GIANT_LOOK = 1;
const GIANT_GAP = 0.5;
const GIANT_GIVE_UP = 2.5;
const GIANT_REACH = 0.8;
const GIANT_LANE = 8;
const GIANT_LEAVE = 3;
/** A giant arming swells first and stays harmless for a fresh touch reaction plus the turn to escape. */
const GIANT_ARM_LEAD = 0.65;
const GIANT_AHEAD = 0.55;
const GIANT_SHOULDER = [0.25, 0.55] as const;
const BRING_AIM = 1.2;
/** A new native-recycle body: at most this far above her size and her edibility, in a band this wide below that. */
const NATIVE_ABOVE = { player: 1.1, edible: 1.07, band: 1.5 };
/** A first example is sized for her radius this many seconds ahead, from her growth over the last few seconds. */
const FIRST_LEAD = 0.4;
const FIRST_GROWTH_SPAN = 4;
const FIRST_RED = 1.02;
const FIRST_RETRY = 0.5;
/** A first example not announced within this many seconds is replaced by a fresh one. */
const FIRST_EXPIRE = 8;
/** A prepared example that has fallen this far under its class's first ratio as she grew is replaced. */
export const FIRST_SAG = 0.08;
/** Seconds between staged class cards. */
export const FIRST_GAP = 10;
/** After a card, its class's other red members stay out of view until the example's first tell resolves, at most this long. */
export const FIRST_HOLD = 5;
/** Seconds after a draft pick before a card may show, and after a card before a draft may open. */
export const CARD_AFTER_PICK = 3;
export const PICK_AFTER_CARD = 2;
/**
 * Seconds after a card its example keeps its readable place in view, body and mark inset, before it swims free:
 * the first .40 s of the read with a step's margin at 20 Hz and up.
 */
export const FIRST_SETTLE = 0.5;
/** Most members a staged school brings while she is still in the wave its class was introduced in. */
const FIRST_SCHOOL = 4;

function insideDish(x: number, y: number, lim: number): Vec2 {
  const d = len(x, y);
  return d > lim ? { x: (x / d) * lim, y: (y / d) * lim } : { x, y };
}

export function rimFoodSpot(
  rng: Rng,
  t: DirectorTuning,
  arenaR: number,
  x: number,
  y: number,
  r: number,
): Vec2 {
  const d = len(x, y);
  const room = arenaR - r - d;
  if (t.rimFoodKeep >= 1 || room >= t.rimFoodBand || d <= 0) {
    return { x, y };
  }
  const keep = lerp(t.rimFoodKeep, 1, clamp01(room / t.rimFoodBand));
  if (rng.next() < keep) {
    return { x, y };
  }
  const nd = Math.max(0, d - rng.range(t.rimFoodShiftMin, t.rimFoodShiftMax));
  return { x: (x / d) * nd, y: (y / d) * nd };
}

function introducible(host: DirectorHost, def: SpeciesDef, gap: number): boolean {
  const introduced = host.introduced;
  if (gap <= 0 || host.bossActive || !introduced || introduced.has(def.id)) {
    return true;
  }
  let last = Number.NEGATIVE_INFINITY;
  for (const at of introduced.values()) {
    last = Math.max(last, at);
  }
  if ((host.time ?? 0) - last < gap) {
    return false;
  }
  return !host.creatures.some(
    (c) =>
      c.alive &&
      c.species !== def &&
      gateOf(host.stage, c.species) > 0 &&
      !introduced.has(c.species.id),
  );
}

/** The staged introductions: each listed class debuts by its own prepared first example. Off replays the earlier staging. */
export const STAGED = { on: true };

/** A gated kind may not alert, pull or hurt by contact before its card. Off replays the entrances recorded before SYL-78. */
export const CARD_WAIT = { on: true };

/** A class's staged introduction on this stage, if it has one. */
export function firstOf(
  stage: StageDef,
  speciesId: string,
): { r: number; ratio: number } | undefined {
  return STAGED.on ? stage.director?.firsts?.[speciesId] : undefined;
}

/** The progress a class is gated at: its staged radius where it has one, otherwise its species gate. */
export function gateOf(stage: StageDef, def: SpeciesDef): number {
  const f = firstOf(stage, def.id);
  return f
    ? (f.r - stage.startRadius) / (stage.criticalRadius - stage.startRadius)
    : (def.minProgress ?? 0);
}

/** A red body of this class must not come into view yet: its card's example is still being read. */
function heldRed(host: DirectorHost, def: SpeciesDef, r: number): boolean {
  return r >= host.edibleR && host.held?.(def.id) !== undefined;
}

/** A class the stage introduces by its prepared first example, not yet announced. */
function awaitsDebut(host: DirectorHost, def: SpeciesDef): boolean {
  return firstOf(host.stage, def.id) !== undefined && !host.seenThreats.has(def.id);
}

function unlocked(
  host: DirectorHost,
  def: SpeciesDef,
  ladder: ReadonlyArray<SpeciesDef>,
  introGap: number,
  entrant = false,
): boolean {
  const gate = gateOf(host.stage, def);
  if (
    host.progress < gate ||
    (gate > 0 && host.graceHold) ||
    (!entrant && host.debutHeld?.(def.id)) ||
    (!entrant && host.cardHeld?.(def.id))
  ) {
    return false;
  }
  if (awaitsDebut(host, def)) {
    return false;
  }
  if (gate > 0 && !entrant && !introducible(host, def, introGap)) {
    return false;
  }
  if (gate <= 0 || host.progress >= gate + INTRO_SLACK) {
    return true;
  }
  return ladder.every((d) => {
    const g = gateOf(host.stage, d);
    return g <= 0 || g >= gate || host.seenThreats.has(d.id);
  });
}

export class Director {
  private spawnBudget = 0;
  private edgeBudget = 0;
  private cullTimer = 0;
  private recycleTimer = 0;
  private baseViewArea = 0;
  private merged: DirectorTuning | null = null;
  private readonly unseen = new Set<string>();
  /** Schooling classes whose first school has come. */
  private readonly schooled = new Set<string>();
  private readonly schooledAt = new Map<string, number>();
  private readonly placed = new Set<string>();
  private residentsPlaced = false;
  private readonly looks = new Map<string, number>();
  private readonly calm = new Map<number, number>();
  private readonly swell = new Map<number, number>();
  private route:
    | { id: number; x: number; y: number; side: number; at: number; away: boolean; leaveAt: number }
    | undefined;
  private readonly routeTries = new Map<string, number>();
  private lastRoute = Number.NEGATIVE_INFINITY;
  private readonly firsts = new Map<string, { id: number; at: number }>();
  private readonly withdrawn = new Set<number>();
  private readonly growth: Array<[number, number]> = [];
  private lastFirst = Number.NEGATIVE_INFINITY;
  readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  tuning(host: DirectorHost): DirectorTuning {
    if (!this.merged) {
      this.merged = { ...TUNING.director, ...host.stage.director };
    }
    return this.merged;
  }

  targetPopulation(host: DirectorHost): number {
    const t = this.tuning(host);
    const area = Math.max(1, host.view.w * host.view.h);
    if (this.baseViewArea === 0) {
      this.baseViewArea = area;
    }
    const scale = Math.pow(area / this.baseViewArea, t.populationAreaExp);
    let target = Math.min(t.maxPopulation, Math.round(t.basePopulation * Math.max(1, scale)));
    if (host.bossActive) {
      target = Math.round(target * t.bossPopulationScale);
    }
    return target;
  }

  largerShare(host: DirectorHost): number {
    const t = this.tuning(host);
    if (host.bossActive) {
      return 0.08;
    }
    return lerp(t.largerShareStart, t.largerShareEnd, clamp(host.progress, 0, 1));
  }

  populate(host: DirectorHost): void {
    const target = this.targetPopulation(host);
    let guard = 0;
    while (this.countPopulation(host) < target && guard++ < target * 3) {
      this.spawnOne(host, true);
    }
  }

  patrols(c: Creature): boolean {
    if (!GIANT_ROUTE.on) {
      return isGiant(c.species) && this.unseen.has(c.species.id);
    }
    const r = this.route;
    return isGiant(c.species) && r?.id === c.id && (this.unseen.has(c.species.id) || r.away);
  }

  /** A giant still under its unseen protection, or one routed or met before his look, cannot hurt on contact until 3 s after that look and clear of him. */
  harmless(c: Creature): boolean {
    return isGiant(c.species) && (this.guarded(c.species.id) || this.calm.has(c.id));
  }

  /** A harmless giant not yet swelling to arm: mouth turned away, rim dimmed, and no warning banked for it. */
  quiet(c: Creature): boolean {
    return this.harmless(c) && !this.swell.has(c.id);
  }

  /** A giant swelling to arm: still harmless, its rim back, until a fresh reaction has passed with room to escape. */
  arming(c: Creature): boolean {
    return this.swell.has(c.id);
  }

  /** An unseen resident giant, or the routed one, keeps its own speed whatever its size. */
  unscaled(c: Creature): boolean {
    return isGiant(c.species) && (this.unseen.has(c.species.id) || this.route?.id === c.id);
  }

  /** The routed giant is swimming clear of the player: it keeps doing so even while on screen. */
  yields(c: Creature): boolean {
    return this.route?.id === c.id && this.route.away;
  }

  /** Where the one routed giant is swimming: its crossing beside the player's line, or clear of him. */
  routeOf(c: Creature): Readonly<Vec2> | undefined {
    return this.route?.id === c.id ? this.route : undefined;
  }

  /** The crossing point the routed unseen giant swims to, beside the player's line ahead with a lane left open. */
  crossingOf(c: Creature): Readonly<Vec2> | undefined {
    return this.route?.id === c.id && !this.route.away ? this.route : undefined;
  }

  resident(speciesId: string): boolean {
    return this.placed.has(speciesId);
  }

  /** A resident giant keeps its unseen protection until the player has had a sustained look at its species. */
  guarded(speciesId: string): boolean {
    return this.placed.has(speciesId) && this.unseen.has(speciesId) && this.looks.has(speciesId);
  }

  dropResidents(): void {
    this.residentsPlaced = true;
    this.unseen.clear();
    this.placed.clear();
    this.looks.clear();
    this.calm.clear();
    this.swell.clear();
    this.route = undefined;
  }

  update(host: DirectorHost, dt: number, spawning: boolean): void {
    const t = this.tuning(host);
    if (!this.residentsPlaced && !host.bossActive) {
      this.residentsPlaced = true;
      this.placeResidents(host);
    }
    this.markSeen(host, dt);
    this.routeGiant(host);
    this.settleCalm(host);
    this.cullTimer -= dt;
    if (this.cullTimer <= 0) {
      this.cullTimer = 0.25;
      this.cull(host);
    }
    if (STAGED.on && host.stage.director?.firsts) {
      this.trackGrowth(host);
      this.keepHeldOut(host);
    }
    if (!spawning) {
      return;
    }
    if (STAGED.on && host.stage.director?.firsts) {
      this.prepareFirst(host);
    }
    const call = host.callHunter?.();
    if (call) {
      this.bringHunter(host, call);
    }
    this.recycleLarger(host, dt);
    this.prepareDebut(host);
    this.ensureEdibleNearby(host);
    const inView = host.bossActive ? t.inViewMin : this.countInView(host);
    if (inView < t.inViewMin) {
      this.edgeBudget += dt * t.edgeFillPerSecond;
      while (this.edgeBudget >= 1) {
        this.edgeBudget -= 1;
        this.spawnAtEdge(host);
      }
    } else {
      this.edgeBudget = 0;
    }
    const population = this.countPopulation(host);
    const target = this.targetPopulation(host);
    if (population >= target || inView > t.inViewMax) {
      this.spawnBudget = 0;
      return;
    }
    this.spawnBudget += dt * t.spawnPerSecond;
    while (this.spawnBudget >= 1 && this.countPopulation(host) < target) {
      this.spawnBudget -= 1;
      this.spawnOne(host, false);
    }
  }

  countPopulation(host: DirectorHost): number {
    let n = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species.spawnWeight > 0 && c.lifetime === Infinity) {
        n++;
      }
    }
    return n;
  }

  countInView(host: DirectorHost): number {
    const t = this.tuning(host);
    const v = host.view;
    const mote = host.stage.moteSpecies;
    let n = 0;
    for (const c of host.creatures) {
      if (!c.alive || c.species.spawnWeight <= 0 || c.species.id === mote) {
        continue;
      }
      if (c.r < host.playerR * t.cullSmallRatio) {
        continue;
      }
      if (c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h) {
        n++;
      }
    }
    return n;
  }

  private recycleLarger(host: DirectorHost, dt: number): void {
    const t = this.tuning(host);
    const n = t.nativeRecycle;
    const native = n !== null && host.progress >= n.from && host.progress < n.until;
    const species = native ? n.species : t.recycleSpecies;
    const season = native && (host.hunterBias ?? 0) > 0 ? HUNTING_SEASON_CAP : 1;
    if (
      !species ||
      host.bossActive ||
      host.graceR > 0 ||
      host.debutHeld?.(species) ||
      host.cardHeld?.(species)
    ) {
      return;
    }
    if (!native && host.progress < t.recycleFrom) {
      return;
    }
    this.recycleTimer -= dt;
    if (this.recycleTimer > 0) {
      return;
    }
    this.recycleTimer = native ? n.every / season : t.recycleEvery;
    const v = host.view;
    const gap = Math.min(v.w, v.h) * t.recycleGap;
    let red = 0;
    let far: Creature | undefined;
    let farD = 0;
    for (const c of host.creatures) {
      if (!c.alive || c.r < host.edibleR || c.species.spawnWeight <= 0 || c.lifetime !== Infinity) {
        continue;
      }
      const gx = Math.max(v.x - c.x - c.r, c.x - c.r - v.x - v.w, 0);
      const gy = Math.max(v.y - c.y - c.r, c.y - c.r - v.y - v.h, 0);
      if (gx === 0 && gy === 0) {
        if (!native || !n.ownRed || c.species.id === species) {
          red++;
        }
        continue;
      }
      const d = len(c.x - host.playerX, c.y - host.playerY);
      if (!c.noCull && c.species.id === species && len(gx, gy) > gap && d > farD) {
        farD = d;
        far = c;
      }
    }
    const def = speciesById(species);
    const redInView = native ? Math.ceil(n.redInView * season) : t.recycleRedInView;
    if (
      red >= redInView ||
      !def ||
      awaitsDebut(host, def) ||
      host.held?.(def.id) !== undefined ||
      !introducible(host, def, t.introGap)
    ) {
      return;
    }
    if (far) {
      this.spawnAtEdge(host, {
        def: far.species,
        r: far.r,
        from: far,
        aim: native ? n.place : undefined,
      });
      return;
    }
    const high = native
      ? Math.min(
          bodyRadius(def) * (n.maxScale ?? VARIANCE_MAX),
          Math.max(host.playerR * NATIVE_ABOVE.player, host.edibleR * NATIVE_ABOVE.edible),
        )
      : t.reserveMax;
    const low = Math.max(native ? high - NATIVE_ABOVE.band : t.reserveMin, host.edibleR * 1.02);
    if (high < low) {
      return;
    }
    const spent = native && n.ownRed ? this.farthestOutgrown(host, def, gap) : undefined;
    if (this.countAlive(host, def.id) < aliveCap(host, def) || spent) {
      this.spawnAtEdge(host, {
        def,
        r: this.rng.range(low, high),
        from: spent,
        aim: native ? n.place : undefined,
      });
    }
  }

  /** The farthest body of `def` she has outgrown, well off screen, to be brought back red at her size. */
  private farthestOutgrown(host: DirectorHost, def: SpeciesDef, gap: number): Creature | undefined {
    const v = host.view;
    let far: Creature | undefined;
    let farD = 0;
    for (const c of host.creatures) {
      if (!c.alive || c.species !== def || c.r >= host.edibleR || c.noCull) {
        continue;
      }
      const gx = Math.max(v.x - c.x - c.r, c.x - c.r - v.x - v.w, 0);
      const gy = Math.max(v.y - c.y - c.r, c.y - c.r - v.y - v.h, 0);
      const d = len(c.x - host.playerX, c.y - host.playerY);
      if (len(gx, gy) > gap && d > farD) {
        farD = d;
        far = c;
      }
    }
    return far;
  }

  /** Brings the next class the stage debuts in, at its final size, just off the view edge ahead of her and off her line, as soon as its card can follow. */
  private prepareDebut(host: DirectorHost): void {
    const debuts = DEBUT.on ? host.stage.debuts : undefined;
    if (!debuts || host.bossActive) {
      return;
    }
    const ladder = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .filter((def) => def.id !== host.stage.moteSpecies);
    for (const def of ladder) {
      const plan = debuts[def.id];
      const size = plan ? debutRatio(plan.ratio) * host.playerR : 0;
      if (
        plan &&
        size >= host.edibleR &&
        host.debutOpen?.(def.id) &&
        this.countAlive(host, def.id) < aliveCap(host, def) &&
        unlocked(host, def, ladder, this.tuning(host).introGap, true)
      ) {
        this.spawnAtEdge(host, { def, r: size, aim: DEBUT_AIM, entrant: true });
        return;
      }
    }
  }

  /** Brings the smallest still-red attacker in at the view edge ahead of the player, off a shoulder of his line, recycling the farthest one when the species is at its cap. */
  bringHunter(host: DirectorHost, ids: ReadonlyArray<string>): Creature | undefined {
    const t = this.tuning(host);
    if (host.bossActive || host.graceR > 0) {
      return undefined;
    }
    const ladder = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .filter((def) => def.id !== host.stage.moteSpecies);
    const low = host.edibleR * BRING_RED;
    const defs = ids
      .flatMap((id) => speciesById(id) ?? [])
      .filter(
        (def) =>
          def.spawnWeight > 0 &&
          bodyRadius(def) * VARIANCE_MAX > low &&
          host.held?.(def.id) === undefined &&
          !this.unseen.has(def.id) &&
          unlocked(host, def, ladder, t.introGap),
      )
      .sort((a, b) => bodyRadius(a) - bodyRadius(b));
    const def = defs[0];
    if (!def) {
      return undefined;
    }
    const b = bodyRadius(def);
    const r = clamp(b * this.rng.range(0.95, VARIANCE_MAX), low, b * VARIANCE_MAX);
    let from: Creature | undefined;
    if (this.countAlive(host, def.id) >= aliveCap(host, def)) {
      const v = host.view;
      let far = 0;
      for (const c of host.creatures) {
        if (!c.alive || c.species !== def || c.noCull || host.spared?.(c.id)) {
          continue;
        }
        const m = c.r + 40;
        if (c.x > v.x - m && c.x < v.x + v.w + m && c.y > v.y - m && c.y < v.y + v.h + m) {
          continue;
        }
        const dx = c.x - host.playerX;
        const dy = c.y - host.playerY;
        const d =
          len(dx, dy) -
          (dx * host.playerVX + dy * host.playerVY) / (len(host.playerVX, host.playerVY) || 1);
        if (d > far) {
          far = d;
          from = c;
        }
      }
      if (!from) {
        return undefined;
      }
    }
    const pos = this.aheadEdge(host, r, def.behavior === "vortex" ? BRING_NEAR : BRING_SHOULDER);
    if (!pos) {
      return undefined;
    }
    if (from) {
      host.despawn(from);
    }
    const c = this.placeGroup(host, def, r, pos.x, pos.y, pos.heading, def.params.speed);
    if (c) {
      c.recycled = true;
    }
    return c;
  }

  private aheadEdge(
    host: DirectorHost,
    r: number,
    span: readonly [number, number],
  ): { x: number; y: number; heading: number } | undefined {
    const sp = len(host.playerVX, host.playerVY);
    if (sp < 20) {
      return undefined;
    }
    const v = host.view;
    const ux = host.playerVX / sp;
    const uy = host.playerVY / sp;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const m = r + 6;
    for (let i = 0; i < 12; i++) {
      const lat = this.rng.sign() * this.rng.range(span[0], span[1]);
      let dx = ux - uy * lat;
      let dy = uy + ux * lat;
      const dl = len(dx, dy);
      dx /= dl;
      dy /= dl;
      const tx = dx > 0 ? (v.x + v.w + m - cx) / dx : dx < 0 ? (v.x - m - cx) / dx : Infinity;
      const ty = dy > 0 ? (v.y + v.h + m - cy) / dy : dy < 0 ? (v.y - m - cy) / dy : Infinity;
      const k = Math.min(tx, ty);
      const x = cx + dx * k;
      const y = cy + dy * k;
      if (len(x, y) > host.arenaR - r - 4 || this.onPlayerPath(host, x, y, r)) {
        continue;
      }
      const ax = host.playerX + host.playerVX * BRING_AIM - x;
      const ay = host.playerY + host.playerVY * BRING_AIM - y;
      return { x, y, heading: Math.atan2(ay, ax) + this.rng.range(-0.3, 0.3) };
    }
    return undefined;
  }

  private reserved(host: DirectorHost, def: SpeciesDef): number {
    const t = this.tuning(host);
    const late = host.progress >= t.recycleFrom && !host.bossActive;
    return t.reserveMax > 0 && late && def.id === t.recycleSpecies ? 1 : 0;
  }

  private rimTaper(host: DirectorHost): boolean {
    return !host.bossActive || this.tuning(host).rimFoodInBoss;
  }

  private introducing(host: DirectorHost, def: SpeciesDef): boolean {
    return (
      this.tuning(host).introGap > 0 &&
      !host.bossActive &&
      gateOf(host.stage, def) > 0 &&
      host.introduced !== undefined &&
      !host.introduced.has(def.id)
    );
  }

  private onPlayerPath(host: DirectorHost, x: number, y: number, r: number): boolean {
    const vx = host.playerVX;
    const vy = host.playerVY;
    const vv = vx * vx + vy * vy;
    const ahead = this.tuning(host).recycleClear;
    const u =
      vv > 0 ? clamp(((x - host.playerX) * vx + (y - host.playerY) * vy) / vv, 0, ahead) : 0;
    return len(host.playerX + vx * u - x, host.playerY + vy * u - y) < r + host.playerR * 2;
  }

  spawnAtEdge(
    host: DirectorHost,
    slot?: { def: SpeciesDef; r: number; from?: Creature; aim?: EdgeAim; entrant?: boolean },
  ): Creature | undefined {
    const choice =
      slot ??
      this.chooseSpecies(host, this.desiredRadius(host, this.rng.chance(this.largerShare(host))));
    if (!choice) {
      return undefined;
    }
    const { def, r } = choice;
    const dangerous = r >= host.edibleR;
    if (dangerous && host.graceR > 0 && HUNTER_BEHAVIORS.has(def.behavior) && !slot?.entrant) {
      return undefined;
    }
    const v = host.view;
    const m = r + 6;
    const sp = len(host.playerVX, host.playerVY);
    const ux = sp > 20 ? host.playerVX / sp : 0;
    const uy = sp > 20 ? host.playerVY / sp : 0;
    const aim = slot?.aim;
    const behind = dangerous && !slot?.from && !aim;
    const lean = aim ? aim.lean : behind ? -2 : 2;
    const target = aim ? this.edgeTarget(host, ux, uy, aim) : undefined;
    const along = (lo: number, span: number, at: number): number =>
      clamp(at + this.rng.range(-1, 1) * (aim?.spread ?? 0) * span, lo, lo + span);
    const blockAhead = dangerous && host.graceR > 0;
    const sideWeight = (span: number, dot: number): number =>
      blockAhead && dot > 0.3 ? 0 : span * (0.3 + Math.max(0, lean * dot));
    const sides = [
      { w: sideWeight(v.w, -uy), side: 0 },
      { w: sideWeight(v.h, ux), side: 1 },
      { w: sideWeight(v.w, uy), side: 2 },
      { w: sideWeight(v.h, -ux), side: 3 },
    ];
    for (let i = 0; i < 12; i++) {
      const side = this.rng.weighted(sides, (o) => o.w)?.side ?? 0;
      let x: number;
      let y: number;
      let inward: number;
      if (side === 0) {
        x = target ? along(v.x, v.w, target.x) : v.x + this.rng.next() * v.w;
        y = v.y - m;
        inward = Math.PI / 2;
      } else if (side === 1) {
        x = v.x + v.w + m;
        y = target ? along(v.y, v.h, target.y) : v.y + this.rng.next() * v.h;
        inward = Math.PI;
      } else if (side === 2) {
        x = target ? along(v.x, v.w, target.x) : v.x + this.rng.next() * v.w;
        y = v.y + v.h + m;
        inward = -Math.PI / 2;
      } else {
        x = v.x - m;
        y = target ? along(v.y, v.h, target.y) : v.y + this.rng.next() * v.h;
        inward = 0;
      }
      if (len(x, y) > host.arenaR - r - 4) {
        continue;
      }
      if (slot && this.onPlayerPath(host, x, y, r)) {
        continue;
      }
      if (!dangerous && this.rimTaper(host)) {
        const spot = rimFoodSpot(this.rng, this.tuning(host), host.arenaR, x, y, r);
        if (spot.x !== x || spot.y !== y) {
          const pad = r + 6;
          if (
            spot.x > v.x - pad &&
            spot.x < v.x + v.w + pad &&
            spot.y > v.y - pad &&
            spot.y < v.y + v.h + pad
          ) {
            continue;
          }
          x = spot.x;
          y = spot.y;
        }
      }
      const heading = behind
        ? inward + this.rng.sign() * this.rng.range(1.75, 2.1)
        : inward + this.rng.range(-0.7, 0.7);
      const speed = def.params.speed * this.rng.range(0.6, 1);
      if (slot?.from) {
        host.despawn(slot.from);
      }
      const placed = this.placeGroup(host, def, r, x, y, heading, speed, slot?.entrant);
      if (slot?.from && placed) {
        placed.recycled = true;
      }
      return placed;
    }
    return undefined;
  }

  /** The point her travel leaves the screen, moved inboard toward the arena's middle (straight inboard while she idles; nowhere idle at the middle). */
  private edgeTarget(
    host: DirectorHost,
    ux: number,
    uy: number,
    aim: EdgeAim,
  ): { x: number; y: number } | undefined {
    const v = host.view;
    const px = host.playerX;
    const py = host.playerY;
    const d = len(px, py);
    const ix = d > 0 ? -px / d : 0;
    const iy = d > 0 ? -py / d : 0;
    const dx = ux !== 0 || uy !== 0 ? ux : ix;
    const dy = ux !== 0 || uy !== 0 ? uy : iy;
    if (dx === 0 && dy === 0) {
      return undefined;
    }
    const tx = dx > 0 ? (v.x + v.w - px) / dx : dx < 0 ? (v.x - px) / dx : Infinity;
    const ty = dy > 0 ? (v.y + v.h - py) / dy : dy < 0 ? (v.y - py) / dy : Infinity;
    const t = Math.min(tx, ty);
    const shift = aim.inboard * Math.min(v.w, v.h);
    return { x: px + dx * t + ix * shift, y: py + dy * t + iy * shift };
  }

  /**
   * The cap on a schooling class's first school after its card (0 once it has come, or when the
   * stage sets none): the whole school enters together from off screen.
   */
  private firstSchool(host: DirectorHost, def: SpeciesDef): number {
    const cap = this.tuning(host).firstSchool ?? 0;
    if (
      cap <= 0 ||
      this.schooled.has(def.id) ||
      !host.stage.debuts?.[def.id] ||
      !host.seenThreats.has(def.id)
    ) {
      return 0;
    }
    return cap;
  }

  private touches(v: ViewRect, x: number, y: number, m: number): boolean {
    return x + m > v.x && x - m < v.x + v.w && y + m > v.y && y - m < v.y + v.h;
  }

  private placeGroup(
    host: DirectorHost,
    def: SpeciesDef,
    r: number,
    x: number,
    y: number,
    heading: number,
    speed: number,
    solo = false,
  ): Creature | undefined {
    let last: Creature | undefined;
    const school = def.behavior === "school" && !solo;
    const p = def.params;
    const first = school ? this.firstSchool(host, def) : 0;
    const came = this.schooledAt.get(def.id);
    if (school && came !== undefined && (host.time ?? 0) - came < FIRST_SCHOOL_ALONE) {
      return undefined;
    }
    let count = school ? this.rng.int(p.groupMin ?? 3, p.groupMax ?? 5) : 1;
    if (school && this.firstWave(host, def)) {
      count = Math.min(count, FIRST_SCHOOL);
    }
    let spread = r * 2.5;
    const spots: Array<Vec2> = [];
    if (first > 0) {
      count = Math.min(count, first);
      spread = r * 1.2;
      const v = host.view;
      const m = r * 1.08 + 6;
      for (let i = 0; i < count * 4 && spots.length < count; i++) {
        const a = this.rng.angle();
        const d = this.rng.range(0, spread);
        const sx = x + Math.cos(a) * d;
        const sy = y + Math.sin(a) * d;
        if (sx + m < v.x || sx - m > v.x + v.w || sy + m < v.y || sy - m > v.y + v.h) {
          spots.push({ x: sx, y: sy });
        }
      }
      if (spots.length < 2) {
        return undefined;
      }
      count = spots.length;
      this.schooled.add(def.id);
      this.schooledAt.set(def.id, host.time ?? 0);
    }
    const groupId = school ? host.newGroupId() : 0;
    const offView = (this.tuning(host).firstSchool ?? 0) > 0 && !this.touches(host.view, x, y, r);
    for (let i = 0; i < count; i++) {
      if (this.countAlive(host, def.id) >= aliveCap(host, def)) {
        break;
      }
      const a = this.rng.angle();
      const d = school ? this.rng.range(0, spread) : 0;
      const at = spots[i] ?? { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d };
      if (school && first <= 0 && offView && this.touches(host.view, at.x, at.y, r * 1.08 + 6)) {
        continue;
      }
      const cr = school ? r * this.rng.range(0.92, 1.08) : r;
      const v = host.view;
      if (
        school &&
        firstOf(host.stage, def.id) &&
        cr >= host.edibleR &&
        at.x + cr > v.x &&
        at.x - cr < v.x + v.w &&
        at.y + cr > v.y &&
        at.y - cr < v.y + v.h
      ) {
        continue;
      }
      const c = host.spawnCreature(def, at.x, at.y, cr, groupId);
      if (Number.isFinite(heading)) {
        c.heading = heading;
        c.vx = Math.cos(heading) * speed;
        c.vy = Math.sin(heading) * speed;
      }
      last = c;
    }
    return last;
  }

  /** She is still in the feed wave a staged class was introduced in. */
  private firstWave(host: DirectorHost, def: SpeciesDef): boolean {
    const f = firstOf(host.stage, def.id);
    if (!f) {
      return false;
    }
    const edges = host.stage.feedPace?.edges ?? [];
    const next = edges.find((e) => e > f.r) ?? Number.POSITIVE_INFINITY;
    return host.playerR < next;
  }

  /** A red body of a class not yet named, or no longer its example, swimming out of view. */
  withdrawing(c: Creature): boolean {
    return this.withdrawn.has(c.id);
  }

  /**
   * No red body of a staged class shows before its card but the example, and none but the example while the
   * card is read: red ones off screen are taken away, red ones in view swim out and are taken away once gone.
   */
  private keepHeldOut(host: DirectorHost): void {
    const v = host.view;
    for (const id of this.withdrawn) {
      const c = host.creatures.find((o) => o.id === id);
      if (!c?.alive) {
        this.withdrawn.delete(id);
        continue;
      }
      if (!(c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h)) {
        host.despawn(c);
        this.withdrawn.delete(id);
      }
    }
    for (const c of host.creatures) {
      if (!c.alive || c.r < host.edibleR || !awaitsDebut(host, c.species)) {
        continue;
      }
      const held = this.firsts.get(c.species.id);
      const shown =
        c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
      if (held?.id === c.id && (host.cardOpen !== false || !shown)) {
        continue;
      }
      if (shown) {
        this.withdrawn.add(c.id);
        if (held?.id === c.id) {
          this.firsts.delete(c.species.id);
        }
      }
    }
    if (!host.held) {
      return;
    }
    for (const c of host.creatures) {
      if (!c.alive || c.r < host.edibleR) {
        continue;
      }
      const ex = host.held(c.species.id);
      if (ex === undefined || ex === c.id) {
        continue;
      }
      if (!(c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h)) {
        host.despawn(c);
      }
    }
  }

  /** The body prepared as a staged class's first example, while it waits for its announcement. */
  preparedFirst(speciesId: string): number | undefined {
    return this.firsts.get(speciesId)?.id;
  }

  private trackGrowth(host: DirectorHost): void {
    const now = host.time ?? 0;
    const g = this.growth;
    const last = g.at(-1);
    if (!last || now - last[0] >= 0.25) {
      g.push([now, host.playerR]);
    }
    while (g.length > 2 && now - g[0][0] > FIRST_GROWTH_SPAN) {
      g.shift();
    }
  }

  private projectedR(host: DirectorHost): number {
    const g = this.growth;
    const first = g[0];
    const span = first ? (host.time ?? 0) - first[0] : 0;
    const rate = span > 0.5 ? Math.max(0, (host.playerR - first[1]) / span) : 0;
    return host.playerR + rate * FIRST_LEAD;
  }

  /**
   * The stage's next class, once her radius reaches its gate, gets one red example prepared just out of view
   * ahead of her, sized to its first ratio on her projected growth; another replaces it if it is lost or turns
   * to food before its announcement. A giant example arrives through the giants encounter, harmless until looked at.
   */
  private prepareFirst(host: DirectorHost): void {
    const now = host.time ?? 0;
    for (const [id, held] of this.firsts) {
      if (host.seenThreats.has(id)) {
        const c = host.creatures.find((o) => o.id === held.id);
        if (c) {
          c.noCull = false;
        }
        this.firsts.delete(id);
      }
    }
    if (host.bossActive || host.graceR > 0 || host.graceHold) {
      return;
    }
    const def = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .find((d) => awaitsDebut(host, d));
    const first = def && firstOf(host.stage, def.id);
    if (!def || !first || host.progress < gateOf(host.stage, def)) {
      return;
    }
    const held = this.firsts.get(def.id);
    if (held !== undefined) {
      const c = host.creatures.find((o) => o.id === held.id);
      const v = host.view;
      const reach = Math.max(v.w, v.h) * 1.5;
      if (
        c?.alive &&
        c.r >= host.edibleR * FIRST_RED &&
        c.r >= host.playerR * (first.ratio - FIRST_SAG) &&
        len(c.x - host.playerX, c.y - host.playerY) < reach &&
        now - held.at < FIRST_EXPIRE
      ) {
        return;
      }
      for (const o of host.creatures) {
        if (o.alive && o.species === def) {
          o.noCull = false;
          this.withdrawn.add(o.id);
        }
      }
      this.firsts.delete(def.id);
    }
    if (now - this.lastFirst < FIRST_RETRY || host.cardOpen === false) {
      return;
    }
    this.lastFirst = now;
    const r = Math.max(first.ratio * this.projectedR(host), host.edibleR * FIRST_RED);
    const giant = isGiant(def);
    const pos =
      this.aheadEdge(host, r, giant ? GIANT_SHOULDER : BRING_SHOULDER) ?? this.edgeToward(host, r);
    if (!pos) {
      return;
    }
    const c = this.placeFirst(host, def, r, pos.x, pos.y, pos.heading);
    if (!c) {
      return;
    }
    c.noCull = true;
    this.firsts.set(def.id, { id: c.id, at: now });
    if (giant) {
      this.placed.add(def.id);
      this.unseen.add(def.id);
      if (GIANT_ROUTE.on) {
        this.looks.set(def.id, 0);
      }
    }
  }

  /** A spot just off any edge of the view, heading at her: where a first example enters while she idles. */
  private edgeToward(
    host: DirectorHost,
    r: number,
  ): { x: number; y: number; heading: number } | undefined {
    const v = host.view;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const m = r + 6;
    for (let i = 0; i < 12; i++) {
      const a = this.rng.angle();
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const tx = dx !== 0 ? (v.w / 2 + m) / Math.abs(dx) : Infinity;
      const ty = dy !== 0 ? (v.h / 2 + m) / Math.abs(dy) : Infinity;
      const k = Math.min(tx, ty);
      const x = cx + dx * k;
      const y = cy + dy * k;
      if (len(x, y) > host.arenaR - r - 4) {
        continue;
      }
      return { x, y, heading: Math.atan2(host.playerY - y, host.playerX - x) };
    }
    return undefined;
  }

  private placeFirst(
    host: DirectorHost,
    def: SpeciesDef,
    r: number,
    x: number,
    y: number,
    heading: number,
  ): Creature | undefined {
    const c = host.spawnCreature(def, x, y, r, 0);
    c.heading = heading;
    c.vx = Math.cos(heading) * def.params.speed;
    c.vy = Math.sin(heading) * def.params.speed;
    return c;
  }

  private placeResidents(host: DirectorHost): void {
    const t = this.tuning(host);
    const slots: Array<{ def: SpeciesDef; giant: boolean; first: boolean }> = [];
    for (const [id, count] of Object.entries(t.residents)) {
      const def = speciesById(id);
      if (!def || awaitsDebut(host, def)) {
        continue;
      }
      const giant = isGiant(def);
      const have = this.countAlive(host, id);
      for (let n = have; n < count; n++) {
        slots.push({ def, giant, first: giant && n === have });
      }
    }
    slots.sort((a, b) => Number(b.first) - Number(a.first));
    const giants: Array<Vec2> = [];
    for (const { def, giant, first } of slots) {
      const r = bodyRadius(def) * this.rng.range(0.9, 1.1);
      const pos = this.residentSpot(host, r, giant, first, giants);
      if (!pos) {
        continue;
      }
      if (giant) {
        giants.push(pos);
      }
      const c = this.placeGroup(
        host,
        def,
        r,
        pos.x,
        pos.y,
        this.rng.angle(),
        def.params.speed * 0.6,
      );
      if (c) {
        this.unseen.add(def.id);
        if (gateOf(host.stage, def) > 0) {
          this.placed.add(def.id);
        }
        if (giant && GIANT_ROUTE.on) {
          this.looks.set(def.id, 0);
        }
      }
    }
  }

  private markSeen(host: DirectorHost, dt: number): void {
    if (this.unseen.size === 0 || !host.shown) {
      return;
    }
    const shown = new Set<string>();
    for (const c of host.creatures) {
      if (c.alive && this.unseen.has(c.species.id) && host.shown(c)) {
        shown.add(c.species.id);
      }
    }
    for (const id of this.unseen) {
      if (!this.looks.has(id)) {
        if (shown.has(id)) {
          this.unseen.delete(id);
        }
        continue;
      }
      const look = shown.has(id) ? (this.looks.get(id) ?? 0) + dt : 0;
      this.looks.set(id, look);
      if (look >= GIANT_LOOK) {
        this.unseen.delete(id);
        this.looks.delete(id);
        for (const c of host.creatures) {
          if (c.alive && c.species.id === id && (this.calm.get(c.id) ?? -1) < 0) {
            this.calm.set(c.id, host.time ?? 0);
          }
        }
      }
    }
  }

  private settleCalm(host: DirectorHost): void {
    const now = host.time ?? 0;
    for (const [id, at] of this.calm) {
      const c = host.creatures.find((o) => o.id === id);
      if (!c?.alive) {
        this.calm.delete(id);
        this.swell.delete(id);
        continue;
      }
      if (at < 0 || now - at < GIANT_LEAVE) {
        continue;
      }
      const dx = host.playerX - c.x;
      const dy = host.playerY - c.y;
      const d = len(dx, dy) || 1;
      const gap = d - c.r - host.playerR;
      const start = this.swell.get(id);
      if (start === undefined) {
        if (gap > 0) {
          this.swell.set(id, now);
        }
        continue;
      }
      const closing = ((c.vx - host.playerVX) * dx + (c.vy - host.playerVY) * dy) / d;
      const room = Math.max(host.playerR, Math.max(0, closing) * GIANT_ARM_LEAD);
      if (now - start >= GIANT_ARM_LEAD && gap >= room) {
        this.calm.delete(id);
        this.swell.delete(id);
      }
    }
  }

  private routeGiant(host: DirectorHost): void {
    const t = this.tuning(host);
    const now = host.time ?? 0;
    if (!t.patrolAccel || host.bossActive || host.graceR > 0 || host.graceHold) {
      this.route = undefined;
      return;
    }
    const sp = len(host.playerVX, host.playerVY);
    const r = this.route;
    if (r) {
      const c = host.creatures.find((o) => o.id === r.id);
      const seen = !this.unseen.has(c?.species.id ?? "");
      if (c?.alive && seen && r.leaveAt < 0) {
        r.leaveAt = now;
      }
      const gone = r.leaveAt >= 0 ? now - r.leaveAt > GIANT_LEAVE : now - r.at > GIANT_GIVE_UP;
      if (!c?.alive || gone) {
        this.route = undefined;
        this.lastRoute = now;
        return;
      }
      const gx = c.x - host.playerX;
      const gy = c.y - host.playerY;
      const gd = len(gx, gy) || 1;
      const v = host.view;
      const shown =
        c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
      r.away = r.leaveAt >= 0 || gd - c.r - host.playerR < host.playerR * GIANT_LANE;
      if (r.away) {
        const q = insideDish(
          c.x + (gx / gd) * c.r * 2,
          c.y + (gy / gd) * c.r * 2,
          host.arenaR - c.r - 8,
        );
        r.x = q.x;
        r.y = q.y;
      } else if (sp > 20 && !shown) {
        const q = this.crossing(host, c, r.side);
        r.x = q.x;
        r.y = q.y;
      }
      return;
    }
    if (now - this.lastRoute < GIANT_GAP || sp < 20) {
      return;
    }
    let pick: Creature | undefined;
    let near = Number.POSITIVE_INFINITY;
    for (const c of host.creatures) {
      if (!c.alive || !isGiant(c.species) || !this.looks.has(c.species.id)) {
        continue;
      }
      const d =
        len(c.x - host.playerX, c.y - host.playerY) +
        (this.routeTries.get(c.species.id) ?? 0) * 1e5;
      if (d < near) {
        near = d;
        pick = c;
      }
    }
    if (pick) {
      near = len(pick.x - host.playerX, pick.y - host.playerY);
      this.routeTries.set(pick.species.id, (this.routeTries.get(pick.species.id) ?? 0) + 1);
    }
    if (!pick) {
      return;
    }
    const v = host.view;
    const ahead = (pick.x - host.playerX) * host.playerVX + (pick.y - host.playerY) * host.playerVY;
    if (ahead <= 0 || near > Math.max(v.w, v.h) * GIANT_REACH) {
      pick = this.bringGiant(host, pick.species);
    }
    if (!pick) {
      return;
    }
    const nx = -host.playerVY / sp;
    const ny = host.playerVX / sp;
    const side = Math.sign((pick.x - host.playerX) * nx + (pick.y - host.playerY) * ny) || 1;
    const q = this.crossing(host, pick, side);
    this.route = { id: pick.id, x: q.x, y: q.y, side, at: now, away: false, leaveAt: -1 };
    if (!this.calm.has(pick.id)) {
      this.calm.set(pick.id, -1);
    }
  }

  private crossing(host: DirectorHost, c: Creature, side: number): Vec2 {
    const v = host.view;
    const sp = len(host.playerVX, host.playerVY) || 1;
    const ux = host.playerVX / sp;
    const uy = host.playerVY / sp;
    const along = (Math.abs(ux) * v.w + Math.abs(uy) * v.h) / 2;
    const across = (Math.abs(uy) * v.w + Math.abs(ux) * v.h) / 2;
    const lane = c.r + host.playerR * GIANT_LANE;
    const lat = Math.min(lane, Math.max(across - c.r * 0.5, c.r));
    const x = host.playerX + ux * along * GIANT_AHEAD - uy * side * lat;
    const y = host.playerY + uy * along * GIANT_AHEAD + ux * side * lat;
    return insideDish(x, y, host.arenaR - c.r - 8);
  }

  private bringGiant(host: DirectorHost, def: SpeciesDef): Creature | undefined {
    const v = host.view;
    let from: Creature | undefined;
    let far = -1;
    for (const c of host.creatures) {
      if (!c.alive || c.species !== def || host.spared?.(c.id)) {
        continue;
      }
      const m = c.r + 40;
      if (c.x > v.x - m && c.x < v.x + v.w + m && c.y > v.y - m && c.y < v.y + v.h + m) {
        continue;
      }
      const d = len(c.x - host.playerX, c.y - host.playerY);
      if (d > far) {
        far = d;
        from = c;
      }
    }
    if (!from) {
      return undefined;
    }
    const pos = this.aheadEdge(host, from.r, GIANT_SHOULDER);
    if (!pos) {
      return undefined;
    }
    const r = from.r;
    host.despawn(from);
    const c = this.placeGroup(host, def, r, pos.x, pos.y, pos.heading, def.params.speed);
    if (c) {
      c.recycled = true;
    }
    return c;
  }

  private residentSpot(
    host: DirectorHost,
    r: number,
    giant: boolean,
    first: boolean,
    giants: ReadonlyArray<Vec2>,
  ): Vec2 | undefined {
    const t = this.tuning(host);
    const v = host.view;
    const limit = host.arenaR - r - 4;
    const near = t.residentNear[0];
    const far = first ? t.residentNear[1] : t.residentFar;
    for (let i = 0; i < 80; i++) {
      const a = this.rng.angle();
      const d = this.rng.range(near, far);
      const x = host.playerX + Math.cos(a) * d;
      const y = host.playerY + Math.sin(a) * d;
      if (len(x, y) > limit) {
        continue;
      }
      if (x + r > v.x && x - r < v.x + v.w && y + r > v.y && y - r < v.y + v.h) {
        continue;
      }
      const apart = giant ? t.residentApart : r * 4;
      if (giants.some((g) => len(g.x - x, g.y - y) < apart)) {
        continue;
      }
      return { x, y };
    }
    return undefined;
  }

  private awayHeading(host: DirectorHost, x: number, y: number): number {
    return Math.atan2(y - host.playerY, x - host.playerX) + this.rng.range(-0.6, 0.6);
  }

  private countAlive(host: DirectorHost, speciesId: string): number {
    let n = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species.id === speciesId) {
        n++;
      }
    }
    return n;
  }

  chooseSpecies(host: DirectorHost, desiredR: number): { def: SpeciesDef; r: number } | undefined {
    const ladder = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .filter((def) => def.id !== host.stage.moteSpecies);
    const open = ladder.filter(
      (def) =>
        def.spawnWeight > 0 &&
        this.countAlive(host, def.id) < aliveCap(host, def) - this.reserved(host, def) &&
        unlocked(host, def, ladder, this.tuning(host).introGap),
    );
    if (open.length === 0) {
      return undefined;
    }
    const fits = open.filter((def) => {
      const b = bodyRadius(def);
      return desiredR >= b * VARIANCE_MIN && desiredR <= b * VARIANCE_MAX;
    });
    let def: SpeciesDef | undefined;
    if (fits.length > 0) {
      def = this.rng.weighted(fits, (d) => d.spawnWeight);
    } else {
      let best = Infinity;
      for (const d of open) {
        const b = bodyRadius(d);
        const diff = Math.abs(Math.log(desiredR / b));
        if (diff < best) {
          best = diff;
          def = d;
        }
      }
    }
    if (!def) {
      return undefined;
    }
    const b = bodyRadius(def);
    const variance = clamp(desiredR / b, VARIANCE_MIN, VARIANCE_MAX) * this.rng.range(0.97, 1.03);
    const r = b * clamp(variance, VARIANCE_MIN, VARIANCE_MAX);
    return heldRed(host, def, r) ? undefined : { def, r };
  }

  chooseHunter(host: DirectorHost): { def: SpeciesDef; r: number } | undefined {
    const ladder = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .filter((def) => def.id !== host.stage.moteSpecies);
    const hunters = ladder.filter(
      (def) =>
        isHunter(def) &&
        host.held?.(def.id) === undefined &&
        bodyRadius(def) * VARIANCE_MAX > host.edibleR * 1.02 &&
        this.countAlive(host, def.id) < aliveCap(host, def) - this.reserved(host, def) &&
        unlocked(host, def, ladder, this.tuning(host).introGap),
    );
    if (hunters.length === 0) {
      return undefined;
    }
    const def = this.rng.weighted(hunters, (d) => d.spawnWeight);
    if (!def) {
      return undefined;
    }
    const b = bodyRadius(def);
    const r = clamp(
      b * this.rng.range(VARIANCE_MIN, VARIANCE_MAX),
      host.edibleR * 1.02,
      b * VARIANCE_MAX,
    );
    return { def, r };
  }

  desiredRadius(host: DirectorHost, larger: boolean): number {
    const pr = host.playerR;
    if (larger) {
      const ratio = 1.1 + Math.pow(this.rng.next(), 1.5) * 1.9;
      return Math.max(host.edibleR * 1.02, pr * ratio);
    }
    const ratio = host.bossActive
      ? 0.15 + this.rng.next() * 0.22
      : 0.32 + Math.pow(this.rng.next(), 0.75) * 0.6;
    return Math.min(host.edibleR * 0.96, pr * ratio);
  }

  spawnOne(host: DirectorHost, initial: boolean): void {
    const t = this.tuning(host);
    const mote = speciesById(host.stage.moteSpecies);
    if (!mote) {
      return;
    }
    const moteR = bodyRadius(mote);
    const moteUseful = moteR >= host.playerR * 0.2;
    if (
      moteUseful &&
      this.rng.chance(t.moteShare) &&
      this.countAlive(host, mote.id) < mote.maxAlive
    ) {
      const pos = this.findSpawnPoint(host, moteR, initial, false);
      if (pos) {
        host.spawnCreature(mote, pos.x, pos.y, moteR * this.rng.range(0.85, 1.2), 0);
      }
      return;
    }
    const larger = this.rng.chance(this.largerShare(host));
    const hunter =
      larger && (host.hunterBias ?? 0) > 0 && this.rng.chance(host.hunterBias ?? 0)
        ? this.chooseHunter(host)
        : undefined;
    const choice = hunter ?? this.chooseSpecies(host, this.desiredRadius(host, larger));
    if (!choice) {
      return;
    }
    const debut = DEBUT.on && host.stage.debuts?.[choice.def.id] ? DEBUT_AIM : undefined;
    if (
      !initial &&
      this.introducing(host, choice.def) &&
      this.spawnAtEdge(host, { ...choice, aim: debut })
    ) {
      return;
    }
    const dangerous = choice.r >= host.edibleR;
    const def = choice.def;
    const hunterInGrace = dangerous && host.graceR > 0 && HUNTER_BEHAVIORS.has(def.behavior);
    const pos = this.findSpawnPoint(
      host,
      choice.r,
      initial,
      dangerous,
      hunterInGrace,
      !initial && !dangerous && this.rimTaper(host),
    );
    if (!pos) {
      return;
    }
    const heading =
      dangerous && host.graceR > 0 ? this.awayHeading(host, pos.x, pos.y) : Number.NaN;
    const speed = def.params.speed * 0.6;
    this.placeGroup(host, def, choice.r, pos.x, pos.y, heading, speed);
  }

  findSpawnPoint(
    host: DirectorHost,
    r: number,
    initial: boolean,
    dangerous: boolean,
    keepClear = false,
    rimTaper = false,
  ): { x: number; y: number } | undefined {
    const t = this.tuning(host);
    const v = host.view;
    const margin = r + 24;
    const limit = host.arenaR - r - 4;
    const screen = Math.max(v.w, v.h);
    const halfDiag = Math.hypot(v.w, v.h) / 2;
    const outer = screen * (t.cullDistanceScreens - 0.25);
    const inner = initial
      ? dangerous
        ? 170 + host.playerR * 6
        : 60 + host.playerR * 3
      : Math.min(halfDiag + margin, outer * 0.8);
    const clear = keepClear ? host.graceR + r + 60 : 0;
    for (let i = 0; i < 40; i++) {
      const a = this.rng.angle();
      const d = Math.sqrt(lerp(inner * inner, outer * outer, this.rng.next()));
      let x = host.playerX + Math.cos(a) * d;
      let y = host.playerY + Math.sin(a) * d;
      if (len(x, y) > limit || d < clear) {
        continue;
      }
      if (rimTaper) {
        const spot = rimFoodSpot(this.rng, t, host.arenaR, x, y, r);
        x = spot.x;
        y = spot.y;
      }
      if (!initial) {
        const inView =
          x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
        if (inView) {
          continue;
        }
      }
      return { x, y };
    }
    return undefined;
  }

  ensureEdibleNearby(host: DirectorHost): void {
    const t = this.tuning(host);
    const v = host.view;
    const reach = Math.max(v.w, v.h) * (t.guaranteeScreens / 2 + 0.25);
    let count = 0;
    for (const c of host.creatures) {
      if (!c.alive || c.species.hazard || c.r >= host.edibleR || c.species.id === "spill") {
        continue;
      }
      if (c.r < host.playerR * 0.15) {
        continue;
      }
      if (len(c.x - host.playerX, c.y - host.playerY) < reach) {
        count++;
      }
    }
    const release = host.stage.feedPace?.release;
    const want =
      release && !host.bossActive && host.playerR >= release.from
        ? release.edible
        : t.guaranteeEdible;
    let guard = 0;
    while (count < want && guard++ < 6) {
      const desired = this.desiredRadius(host, false);
      const choice = this.chooseSpecies(host, desired);
      let def: SpeciesDef;
      let r: number;
      if (choice && choice.r < host.edibleR) {
        def = choice.def;
        r = choice.r;
      } else {
        const mote = speciesById(host.stage.moteSpecies);
        if (!mote) {
          break;
        }
        def = mote;
        r = Math.min(bodyRadius(def), host.edibleR * 0.9);
      }
      const pos = this.findNearbyOffscreen(host, r, reach);
      if (!pos) {
        break;
      }
      host.spawnCreature(def, pos.x, pos.y, r, 0);
      count++;
    }
  }

  private findNearbyOffscreen(
    host: DirectorHost,
    r: number,
    reach: number,
  ): { x: number; y: number } | undefined {
    const v = host.view;
    const half = Math.hypot(v.w, v.h) / 2;
    const margin = r + 16;
    for (let i = 0; i < 40; i++) {
      const a = this.rng.angle();
      const d = this.rng.range(Math.min(half + margin, reach * 0.9), reach);
      const x = host.playerX + Math.cos(a) * d;
      const y = host.playerY + Math.sin(a) * d;
      if (len(x, y) > host.arenaR - r - 4) {
        continue;
      }
      const inView =
        x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
      if (inView) {
        continue;
      }
      return { x, y };
    }
    return undefined;
  }

  private cull(host: DirectorHost): void {
    const t = this.tuning(host);
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    let excess = this.countPopulation(host) - Math.round(this.targetPopulation(host) * 1.1);
    for (const c of host.creatures) {
      if (!c.alive || c.noCull || c.species.behavior === "spill" || host.spared?.(c.id)) {
        continue;
      }
      const margin = c.r + 40;
      const inView =
        c.x > v.x - margin &&
        c.x < v.x + v.w + margin &&
        c.y > v.y - margin &&
        c.y < v.y + v.h + margin;
      if (inView) {
        continue;
      }
      const d = len(c.x - host.playerX, c.y - host.playerY);
      const tooSmall = c.r < host.playerR * t.cullSmallRatio;
      const tooFar = d > screen * t.cullDistanceScreens;
      const stale = c.age > t.staleAge && d > screen * 0.9 && this.rng.chance(0.08);
      const over =
        excess > 0 && c.species.spawnWeight > 0 && c.lifetime === Infinity && d > screen * 0.9;
      if (tooSmall || tooFar || stale || over) {
        if (this.unseen.has(c.species.id) && this.countAlive(host, c.species.id) <= 1) {
          continue;
        }
        if (c.species.spawnWeight > 0 && c.lifetime === Infinity) {
          excess--;
        }
        host.despawn(c);
      }
    }
  }
}
