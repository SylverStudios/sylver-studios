import { clamp01, len, lerp } from "./math.ts";
import { isApex, isBossPart } from "./species.ts";
import type { Creature } from "./types.ts";

/**
 * The feast: when a boss arrives, the creatures left in the dish become food she
 * competes for. Food the player could eat turns and drifts toward her; she eats
 * whatever touches her body and grows by what she eats. Bosses opt in.
 */
export const FEAST = {
  headStart: 1.5,
  drift: 0.08,
  flow: [0.15, 0.4] as const,
  ramp: 8,
  steer: 3,
  credit: 1.5,
  contact: 0.9,
  playerBite: 0.9,
} as const;

export interface FeastSteer {
  ax: number;
  ay: number;
  cap: number;
}

export interface FeastMeal {
  prey: Creature;
  credit: number;
  edible: boolean;
}

export function feastPrey(c: Creature): boolean {
  const s = c.species;
  return (
    c.alive &&
    !s.hazard &&
    !isBossPart(s) &&
    !isApex(s) &&
    s.id !== "spill" &&
    s.behavior !== "spill" &&
    c.parentId === 0
  );
}

export class Feast {
  private readonly prey = new Set<number>();
  readonly start: number;
  readonly plain: number;
  readonly conv: number;
  readonly mass: number;
  readonly count: number;
  open = true;

  constructor(creatures: Iterable<Creature>, time: number, plain: number, conv: number) {
    this.start = time;
    this.plain = plain;
    this.conv = conv;
    let mass = 0;
    for (const c of creatures) {
      if (feastPrey(c)) {
        this.prey.add(c.id);
        c.noCull = true;
        mass += c.r * c.r;
      }
    }
    this.mass = mass;
    this.count = this.prey.size;
  }

  has(id: number): boolean {
    return this.prey.has(id);
  }

  left(): number {
    return this.prey.size;
  }

  speed(time: number): number {
    const t = time - this.start;
    if (t < FEAST.headStart) {
      return FEAST.drift * this.plain;
    }
    const u = clamp01((t - FEAST.headStart) / FEAST.ramp);
    return lerp(FEAST.flow[0], FEAST.flow[1], u) * this.plain;
  }

  steer(c: Creature, boss: Creature, time: number, edibleR: number, out: FeastSteer): boolean {
    if (!this.open || c.r >= edibleR || !this.prey.has(c.id)) {
      return false;
    }
    const dx = boss.x - c.x;
    const dy = boss.y - c.y;
    const d = len(dx, dy) || 1;
    const sp = this.speed(time);
    out.ax = ((dx / d) * sp - c.vx) * FEAST.steer;
    out.ay = ((dy / d) * sp - c.vy) * FEAST.steer;
    out.cap = sp;
    return true;
  }

  /**
   * Prey touching her body this step, once the head start is over, minus any the player
   * is biting at the same moment.
   */
  meals(
    time: number,
    boss: Creature,
    byId: (id: number) => Creature | undefined,
    player: { x: number; y: number; r: number; alive: boolean },
    edibleR: number,
  ): Array<FeastMeal> {
    const out: Array<FeastMeal> = [];
    if (time < this.start + FEAST.headStart) {
      return out;
    }
    for (const id of this.prey) {
      const c = byId(id);
      if (!c || !c.alive) {
        this.prey.delete(id);
        continue;
      }
      if (!this.open || c.r >= boss.r) {
        continue;
      }
      if (len(c.x - boss.x, c.y - boss.y) >= boss.r + c.r * FEAST.contact) {
        continue;
      }
      const edible = c.r < edibleR;
      if (
        edible &&
        player.alive &&
        len(c.x - player.x, c.y - player.y) < player.r + c.r * FEAST.playerBite
      ) {
        continue;
      }
      this.prey.delete(id);
      out.push({ prey: c, credit: FEAST.credit * this.conv * c.r * c.r, edible });
    }
    return out;
  }
}
