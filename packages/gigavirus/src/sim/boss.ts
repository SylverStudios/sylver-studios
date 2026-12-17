import type { Rng } from "./rng.ts";
import type { SimEvent } from "./events.ts";
import type { RunModifiers } from "./meta/modifiers.ts";
import type { StageTwist } from "./twists.ts";
import type { Creature, SpeciesDef, ViewRect, ViewZone } from "./types.ts";

export interface BossHost {
  rng: Rng;
  arenaR: number;
  time: number;
  playerX: number;
  playerY: number;
  playerR: number;
  playerVX: number;
  playerVY: number;
  playerTopSpeed: number;
  playerBaseSpeed: number;
  playerSwimSpeed: number;
  playerAlive: boolean;
  edibleR: number;
  view: ViewRect;
  zones: ReadonlyArray<ViewZone>;
  reversal: number;
  fadeShots: boolean;
  hurt(fromX: number, fromY: number, source: string): boolean;
  spawnCreature(species: SpeciesDef, x: number, y: number, r: number, groupId: number): Creature;
  creatureById(id: number): Creature | undefined;
  countAlive(speciesId: string): number;
  forEachCreature(fn: (c: Creature) => void): void;
  despawn(c: Creature): void;
  shed(c: Creature, area: number, maxCount: number): void;
  emit(event: SimEvent): void;
  twist: StageTwist | null;
  mods?: RunModifiers;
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
  readonly feast?: boolean;
  feed?(host: BossHost, area: number): void;
  feastOpen?(host: BossHost): boolean;
  feastFloor?(host: BossHost, reach: number): void;
  partGain?(part: Creature): number;
  allowHit?(c: Creature, host: BossHost): boolean;
  owns?(id: number): boolean;
  intangible?(c: Creature): boolean;
  recue?(time: number): void;
  meterSpan?(): number;
  viewShort?(): number;
  update(host: BossHost, dt: number): void;
  onPartEaten(host: BossHost, part: Creature): void;
  partsLeft(host: BossHost): number;
  totalParts(): number;
  stateName(): string;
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
  create(host: BossHost, x: number, y: number): ApexBoss;
}
