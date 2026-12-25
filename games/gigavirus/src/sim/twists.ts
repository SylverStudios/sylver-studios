import { CortexArena } from "./cortex/arena.ts";
import type { SimEvent } from "./events.ts";
import type { RunModifiers } from "./meta/modifiers.ts";
import type { Rng } from "./rng.ts";
import { createCurrent } from "./vein.ts";
import type { Creature, SpeciesDef, StagePhase, ViewRect, ViewZone } from "./types.ts";

export interface Vec2 {
  x: number;
  y: number;
}

export interface TwistHost {
  rng: Rng;
  arenaR: number;
  time: number;
  phase: StagePhase;
  player: { x: number; y: number; vx: number; vy: number; r: number; alive: boolean };
  edibleR: number;
  view: ViewRect;
  zones: ReadonlyArray<ViewZone>;
  reversal: number;
  creatures: ReadonlyArray<Creature>;
  spawnCreature(species: SpeciesDef, x: number, y: number, r: number, groupId: number): Creature;
  despawn(c: Creature): void;
  countAlive(speciesId: string): number;
  newGroupId(): number;
  emit(event: SimEvent): void;
  playerBody: TwistBody;
  allies: ReadonlyArray<TwistBody>;
  topSpeed: number;
  creatureById(id: number): Creature | undefined;
  shrinkCreature(c: Creature, frac: number, source: string): void;
  hurtPlayer(fromX: number, fromY: number, arcId?: number): boolean;
  /** An arc's collision check on her: her clearance outside its damage boundary, and whether a safety veto marks it. */
  arcSample?(arcId: number, gap: number, vetoed: boolean): void;
  mods?: RunModifiers;
  /** Species whose first sight has been announced, and when the last one was. */
  debuted?: ReadonlySet<string>;
  debutAt?: number;
}

export interface TwistBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface StageTwist {
  init?(host: TwistHost): void;
  update(host: TwistHost, dt: number): void;
  recue?(time: number): void;
  flowAt?(x: number, y: number, time: number, out: Vec2): void;
  botSteer?(player: { x: number; y: number; r: number }, out: Vec2): void;
  /** Whether an off-screen creature of a species not yet introduced stops holding the debut ladder. */
  waivesIntro?(c: Creature): boolean;
  /** Whether a first sight of this creature is announced ahead of others waiting in view. */
  debutsFirst?(c: Creature): boolean;
}

export type TwistFactory = (arenaR: number) => StageTwist;

export const TWISTS: ReadonlyMap<string, TwistFactory> = new Map<string, TwistFactory>([
  ["current", createCurrent],
  ["cortex", () => new CortexArena()],
]);
