import { clamp01, len, lerp } from "./math.ts";
import { isApex, isBossPart } from "./species.ts";
import type { Creature } from "./types.ts";

/**
 * The feast: the creatures left in the dish when the stage goes critical become food the
 * boss competes for. From critical the director spares them its cull and replaces nothing.
 * When she arrives, food the player could eat turns and drifts toward her; she eats
 * whatever touches her body and grows by what she eats. Bosses opt in.
 */
export const FEAST = {
  headStart: 1.5,
  drift: 0.08,
  flow: [0.3, 0.55] as const,
  ramp: 6,
  steer: 3,
  credit: 1.5,
  contact: 0.9,
  playerBite: 0.9,
  growGap: 0.5,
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

/** Leftovers that count as the room: living cells that swim, not hazards, parts or spill. */
export function feastPrey(c: Creature): boolean {
  const s = c.species;
  return (
    c.alive &&
    !s.hazard &&
    !isBossPart(s) &&
    !isApex(s) &&
    s.id !== "spill" &&
    s.behavior !== "spill" &&
    c.parentId === 0 &&
    c.lifetime === Infinity &&
    s.params.speed > 0
  );
}

export class Feast {
  private readonly prey = new Set<number>();
  start = Number.POSITIVE_INFINITY;
  plain = 0;
  conv = 0;
  owing = 0;
  open = true;

  constructor(creatures: Iterable<Creature>) {
    for (const c of creatures) {
      if (feastPrey(c)) {
        this.prey.add(c.id);
      }
    }
  }

  /** The boss is here: the head start runs from now, credit is fixed at the entry conversion. */
  arrive(time: number, plain: number, conv: number): void {
    this.start = time;
    this.plain = plain;
    this.conv = conv;
  }

  get arrived(): boolean {
    return this.start < Number.POSITIVE_INFINITY;
  }

  has(id: number): boolean {
    return this.prey.has(id);
  }

  left(): number {
    return this.prey.size;
  }

  close(): void {
    this.open = false;
    this.owing = 0;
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
    if (!this.open || !this.arrived || c.r >= edibleR || c.telegraph > 0 || !this.prey.has(c.id)) {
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
    for (const id of this.prey) {
      const c = byId(id);
      if (!c || !c.alive) {
        this.prey.delete(id);
      }
    }
    if (!this.open || time < this.start + FEAST.headStart) {
      return out;
    }
    for (const id of this.prey) {
      const c = byId(id);
      if (!c || c.r >= boss.r) {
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

  /**
   * Area she may take on now: all she is owed, unless growing would bring her skin within
   * half a player radius of the swimmer; then it waits.
   */
  growth(boss: Creature, player: { x: number; y: number; r: number }): number {
    if (!this.open || this.owing <= 0) {
      return 0;
    }
    const r = Math.sqrt(boss.r * boss.r + this.owing);
    const gap = len(player.x - boss.x, player.y - boss.y) - boss.r - player.r;
    if (gap - (r - boss.r) < player.r * FEAST.growGap) {
      return 0;
    }
    const area = this.owing;
    this.owing = 0;
    return area;
  }
}
