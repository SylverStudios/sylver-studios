import { SPECIES } from "./species.ts";
import type { Creature, SpeciesDef } from "./types.ts";

export const ANTIBODY = {
  speedFactor: 0.8,
  life: 2.6,
  /** Seconds a shot flies straight before it homes, then the last stretch over which its homing fades. */
  straight: 0.12,
  fade: 0.6,
  playerSizeRatio: 0.2,
  shooterSizeRatio: 0.3,
  minRadius: 5,
} as const;

export type SpawnFn = (species: SpeciesDef, x: number, y: number, r: number) => Creature;

export function antibodyRadius(shooterR: number, playerR: number): number {
  return Math.max(
    ANTIBODY.minRadius,
    Math.min(shooterR * ANTIBODY.shooterSizeRatio, playerR * ANTIBODY.playerSizeRatio),
  );
}

export function fireAntibody(
  spawn: SpawnFn,
  x: number,
  y: number,
  angle: number,
  speed: number,
  r: number,
  homing = 1,
  life: number = ANTIBODY.life,
  species: SpeciesDef = SPECIES.antibody,
): Creature {
  const a = spawn(species, x, y, r);
  a.heading = angle;
  a.vx = Math.cos(angle) * speed;
  a.vy = Math.sin(angle) * speed;
  a.timer2 = speed;
  a.turn = homing;
  a.lifetime = life;
  a.noCull = true;
  return a;
}
