import type { BandBias, HeldKeep } from "./camera/frame.ts";
import type { Rng } from "./rng.ts";
import type { HitCredit, SimEvent } from "./events.ts";
import type { ExitRules, ExitWorld } from "./exitTest.ts";
import type { RunModifiers } from "./meta/modifiers.ts";
import type { StageTwist, Vec2 } from "./twists.ts";
import type { Creature, SpeciesDef, ViewRect, ViewZone } from "./types.ts";
import type { VeinExitPath, VeinRoute } from "./veinExit.ts";

export interface BossHost {
  rng: Rng;
  arenaR: number;
  time: number;
  playerX: number;
  playerY: number;
  playerR: number;
  playerVX: number;
  playerVY: number;
  /** Where the swimmer comes to rest if it lets go of the stick now. */
  playerStopX: number;
  playerStopY: number;
  playerTopSpeed: number;
  playerBaseSpeed: number;
  playerSwimSpeed: number;
  playerAlive: boolean;
  /** The swimmer is holding its stick now, not letting it go. */
  playerHeld?: boolean;
  /** Seconds the swimmer is still invulnerable after a hit. */
  playerInvuln?: number;
  edibleR: number;
  view: ViewRect;
  /** The short side, in world units, of the follow camera's own view before it frames a boss. */
  viewBase?: number;
  zones: ReadonlyArray<ViewZone>;
  reversal: number;
  /** The swimmer steers by touch, so her reaction is the slower touch one. */
  touch?: boolean;
  fadeShots: boolean;
  /** `by`, when set, names the boss whose attack struck, for the hit record. */
  hurt(fromX: number, fromY: number, source: string, by?: number): boolean;
  /**
   * A contact by `by` (or a limb of it) from (fromX, fromY), judged like a body touch: held
   * back if the boss's own cue is too young, credited to it, ignored while she cannot be hit.
   */
  strike?(by: Creature, fromX: number, fromY: number): boolean;
  spawnCreature(species: SpeciesDef, x: number, y: number, r: number, groupId: number): Creature;
  creatureById(id: number): Creature | undefined;
  countAlive(speciesId: string): number;
  forEachCreature(fn: (c: Creature) => void): void;
  despawn(c: Creature): void;
  shed(c: Creature, area: number, maxCount: number): void;
  emit(event: SimEvent): void;
  twist: StageTwist | null;
  mods?: RunModifiers;
  feastPrey?(id: number): boolean;
  /** Grows the swimmer by `area` (r²) at once, as a boss's direct payment. */
  growPlayer?(area: number): void;
  flowAt?(x: number, y: number, out: Vec2): Vec2;
  /**
   * The shared exit test with this settled path in place of the boss's own body, for a
   * swimmer who has already had `since` seconds to read it.
   */
  exitClear?(path: VeinExitPath, since: number): boolean;
  /** How many of a route's points, in order, an ordinary no-DASH swimmer takes and gets clear of. */
  routeTaken?(route: VeinRoute, path: VeinExitPath): number;
  /**
   * The shared exit test against a world the boss describes itself, for a swimmer who has
   * already had `since` seconds to read it.
   */
  /** With `still`, the swimmer is taken as letting go now: at rest where it coasts to, no stick held. */
  exitWorld?(
    world: ExitWorld,
    rules: Omit<ExitRules, "reactLeft">,
    since: number,
    still?: boolean,
  ): boolean;
  /** The planned swim through a world the boss describes, for a swimmer who has already had `since` seconds to read it. */
  rideWorld?(
    world: ExitWorld,
    plan: (x: number, y: number, t: number, out: Vec2) => void,
    rules: Pick<ExitRules, "end" | "clearance" | "unboosted">,
    since: number,
  ): boolean;
}

export function bossHaste(host: BossHost): number {
  return host.mods?.creatureSpeedMult ?? 1;
}

export interface BossParts {
  left: number;
  total: number;
}

export interface ApexBoss {
  readonly id: number;
  readonly kind?: string;
  readonly feeds?: boolean;
  feed?(host: BossHost, area: number): void;
  partGain?(part: Creature): number;
  allowHit?(c: Creature, host: BossHost): boolean;
  /** The warning this boss credited for a contact it let land, for the hit record. */
  credit?(c: Creature, host: BossHost): HitCredit;
  /** Attacks it chose not to start or finish, by reason, for the fight record. */
  vetoes?(): Readonly<Record<string, number>>;
  owns?(id: number): boolean;
  intangible?(c: Creature): boolean;
  /** A room body that does the swimmer no harm while this boss is fought. */
  harmlessBody?(c: Creature): boolean;
  /** Her body's contact is judged after every bite of the same step, so a bite that outgrows her wins. */
  bodyAfterBites?: boolean;
  recue?(time: number): void;
  meterSpan?(): number;
  /** Her radius before anything grew her this fight: the bar reads size above it as bonus. */
  meterBase?(): number;
  viewShort?(): number;
  /**
   * While she duels, the camera rests this far (ox, oy) from the swimmer at `k` of its own zoom,
   * so both whole bodies stay in the usable view; with (x, y) it holds still there instead.
   */
  duelFrame?(): {
    ox: number;
    oy: number;
    k: number;
    x?: number;
    y?: number;
    keep?: HeldKeep;
  } | null;
  /** The usable box the camera keeps the swimmer's whole disk inside through her fight, if she sets one. */
  keepFrame?(): HeldKeep | null;
  /** Outside her cues, the body the free camera would rather keep below the HUD band, when both fit. */
  bandBias?(): BandBias | null;
  update(host: BossHost, dt: number): void;
  onPartEaten(host: BossHost, part: Creature): void;
  /** The swimmer grew mid-step, after this boss moved: what it keeps clear of her stays clear at her new size. */
  playerGrew?(host: BossHost): void;
  partsLeft(host: BossHost): number;
  totalParts(): number;
  stateName(): string;
  /**
   * Weave: the committed attack she could graze now, measured on the geometry that lands it, and its key (the same
   * cast its `bossRush` verdict names). Null outside a committed attack.
   */
  weaveProbe?(host: BossHost): BossWeaveProbe | null;
}

export interface BossWeaveProbe {
  key: string;
  kind: "engulf" | "reach";
  clearance: number;
  x: number;
  y: number;
}

export interface BossDef {
  species: string;
  title: string;
  subtitle: string;
  radius: number;
  barColor: number;
  labelColor: number;
  partColor: number;
  partEmptyColor: number;
  cue?: string;
  devourCue?: string;
  feast?: boolean;
  create(host: BossHost, x: number, y: number): ApexBoss;
}
