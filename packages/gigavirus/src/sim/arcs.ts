import { len, wrapAngle } from "./math.ts";
import type { Creature } from "./types.ts";

export const ArcShape = { Line: 0, Spoke: 1, Ring: 2 } as const;
export type ArcShape = (typeof ArcShape)[keyof typeof ArcShape];

export const ArcPhase = { Charge: 0, Fire: 1, Fade: 2, Done: 3 } as const;
export type ArcPhase = (typeof ArcPhase)[keyof typeof ArcPhase];

export interface Arc {
  id: number;
  shape: ArcShape;
  owner: number;
  immune: number;
  aId: number;
  bId: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  angle: number;
  spin: number;
  inner: number;
  outer: number;
  radius: number;
  closeSpeed: number;
  minRadius: number;
  gapAngle: number;
  gapHalf: number;
  phase: ArcPhase;
  t: number;
  age: number;
  charge: number;
  fire: number;
  fade: number;
  width: number;
  shrink: number;
  residue: number;
  seed: number;
  harmless: boolean;
  hits: Array<number>;
  hitPlayer: boolean;
  read: number;
}

export type ArcSpec = Partial<
  Omit<Arc, "id" | "phase" | "t" | "age" | "hits" | "hitPlayer" | "read">
> & {
  shape: ArcShape;
  charge: number;
  fire: number;
};

export interface ArcPlayer {
  x: number;
  y: number;
  r: number;
  alive: boolean;
}

export interface ArcAlly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface ArcHost {
  player: ArcPlayer;
  creatures: ReadonlyArray<Creature>;
  allies: ReadonlyArray<ArcAlly>;
  creatureById(id: number): Creature | undefined;
  arcImmune(c: Creature): boolean;
  hurtPlayer(fromX: number, fromY: number, arc: Arc): boolean;
  readable?(x: number, y: number): boolean;
  budget?: number;
  onCreatureHit(c: Creature, arc: Arc, x: number, y: number): void;
  onFire?(arc: Arc): void;
  onFireEnd?(arc: Arc): void;
}

export const ARC_HITBOX = {
  player: 0.78,
  creature: 0.85,
  allyKick: 260,
} as const;

export interface ArcContact {
  d: number;
  x: number;
  y: number;
}

const scratch: ArcContact = { d: 0, x: 0, y: 0 };

function segment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  x: number,
  y: number,
  out: ArcContact,
): ArcContact {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((x - ax) * vx + (y - ay) * vy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out.x = ax + vx * t;
  out.y = ay + vy * t;
  out.d = len(x - out.x, y - out.y);
  return out;
}

export function spokeEnds(arc: Arc): void {
  const c = Math.cos(arc.angle);
  const s = Math.sin(arc.angle);
  arc.ax = arc.cx + c * arc.inner;
  arc.ay = arc.cy + s * arc.inner;
  arc.bx = arc.cx + c * arc.outer;
  arc.by = arc.cy + s * arc.outer;
}

export function inRingGap(arc: Arc, angle: number): boolean {
  return Math.abs(wrapAngle(angle - arc.gapAngle)) < arc.gapHalf;
}

export function arcContact(arc: Arc, x: number, y: number, out: ArcContact = scratch): ArcContact {
  if (arc.shape !== ArcShape.Ring) {
    return segment(arc.ax, arc.ay, arc.bx, arc.by, x, y, out);
  }
  const dx = x - arc.cx;
  const dy = y - arc.cy;
  const d = len(dx, dy);
  const a = Math.atan2(dy, dx);
  const diff = wrapAngle(a - arc.gapAngle);
  if (Math.abs(diff) < arc.gapHalf) {
    const edge = arc.gapAngle + (diff < 0 ? -arc.gapHalf : arc.gapHalf);
    out.x = arc.cx + Math.cos(edge) * arc.radius;
    out.y = arc.cy + Math.sin(edge) * arc.radius;
    out.d = len(x - out.x, y - out.y);
    return out;
  }
  const k = d > 0 ? arc.radius / d : 0;
  out.x = arc.cx + dx * k;
  out.y = arc.cy + dy * k;
  out.d = Math.abs(d - arc.radius);
  return out;
}

export function arcTouches(arc: Arc, x: number, y: number, r: number): ArcContact | null {
  const hit = arcContact(arc, x, y);
  return hit.d < arc.width + r ? hit : null;
}

export class ArcField {
  readonly arcs: Array<Arc> = [];
  private nextId = 1;

  add(spec: ArcSpec): Arc {
    const arc: Arc = {
      id: this.nextId++,
      owner: 0,
      immune: 0,
      aId: 0,
      bId: 0,
      ax: 0,
      ay: 0,
      bx: 0,
      by: 0,
      cx: 0,
      cy: 0,
      angle: 0,
      spin: 0,
      inner: 0,
      outer: 0,
      radius: 0,
      closeSpeed: 0,
      minRadius: 0,
      gapAngle: 0,
      gapHalf: 0,
      fade: 0.2,
      width: 6,
      shrink: 0.25,
      residue: 0,
      seed: 0,
      harmless: false,
      ...spec,
      phase: ArcPhase.Charge,
      t: 0,
      age: 0,
      hits: [],
      hitPlayer: false,
      read: -1,
    };
    if (arc.shape === ArcShape.Spoke) {
      spokeEnds(arc);
    }
    this.arcs.push(arc);
    return arc;
  }

  get(id: number): Arc | undefined {
    return this.arcs.find((a) => a.id === id);
  }

  isActive(id: number): boolean {
    const a = this.get(id);
    return a !== undefined && a.phase !== ArcPhase.Done;
  }

  busy(creatureId: number): boolean {
    for (const a of this.arcs) {
      if (a.phase !== ArcPhase.Done && (a.aId === creatureId || a.bId === creatureId)) {
        return true;
      }
    }
    return false;
  }

  countOwned(owner: number): number {
    let n = 0;
    for (const a of this.arcs) {
      if (a.owner === owner && a.phase !== ArcPhase.Done) {
        n++;
      }
    }
    return n;
  }

  cancelOwned(owner: number, chargingOnly: boolean): void {
    for (const a of this.arcs) {
      if (a.owner === owner && (!chargingOnly || a.phase === ArcPhase.Charge)) {
        a.phase = ArcPhase.Done;
      }
    }
  }

  clear(): void {
    this.arcs.length = 0;
  }

  recue(): void {
    for (const a of this.arcs) {
      a.read = -1;
    }
  }

  warned(host: ArcHost, arc: Arc): boolean {
    if (host.budget === undefined) {
      return true;
    }
    return arc.read >= 0 && arc.age - arc.read >= host.budget - 1e-9;
  }

  update(host: ArcHost, dt: number): void {
    for (const arc of this.arcs) {
      if (arc.phase === ArcPhase.Done) {
        continue;
      }
      arc.t += dt;
      arc.age += dt;
      if (!this.track(host, arc)) {
        arc.phase = arc.phase === ArcPhase.Charge ? ArcPhase.Done : ArcPhase.Fade;
        arc.t = 0;
        continue;
      }
      if (arc.shape === ArcShape.Spoke) {
        arc.angle += arc.spin * dt;
        spokeEnds(arc);
      }
      this.watch(host, arc);
      switch (arc.phase) {
        case ArcPhase.Charge:
          if (arc.t >= arc.charge) {
            arc.phase = ArcPhase.Fire;
            arc.t = 0;
            host.onFire?.(arc);
            this.collide(host, arc);
          }
          break;
        case ArcPhase.Fire: {
          if (arc.shape === ArcShape.Ring) {
            arc.radius = Math.max(arc.minRadius, arc.radius - arc.closeSpeed * dt);
          }
          const closed = arc.shape === ArcShape.Ring && arc.radius <= arc.minRadius;
          if (arc.t >= arc.fire || closed) {
            arc.phase = ArcPhase.Fade;
            arc.t = 0;
            host.onFireEnd?.(arc);
          } else {
            this.collide(host, arc);
          }
          break;
        }
        default:
          if (arc.t >= arc.fade) {
            arc.phase = ArcPhase.Done;
          }
          break;
      }
    }
    let w = 0;
    for (const arc of this.arcs) {
      if (arc.phase !== ArcPhase.Done) {
        this.arcs[w++] = arc;
      }
    }
    this.arcs.length = w;
  }

  private track(host: ArcHost, arc: Arc): boolean {
    if (arc.shape !== ArcShape.Line || (arc.aId === 0 && arc.bId === 0)) {
      return true;
    }
    const a = arc.aId ? host.creatureById(arc.aId) : undefined;
    const b = arc.bId ? host.creatureById(arc.bId) : undefined;
    if ((arc.aId && (!a || !a.alive)) || (arc.bId && (!b || !b.alive))) {
      return arc.phase !== ArcPhase.Charge && arc.phase !== ArcPhase.Fire;
    }
    const ax = a ? a.x : arc.ax;
    const ay = a ? a.y : arc.ay;
    const bx = b ? b.x : arc.bx;
    const by = b ? b.y : arc.by;
    const dx = bx - ax;
    const dy = by - ay;
    const d = len(dx, dy) || 1;
    const ra = a ? a.r * 0.62 : 0;
    const rb = b ? b.r * 0.62 : 0;
    arc.ax = ax + (dx / d) * ra;
    arc.ay = ay + (dy / d) * ra;
    arc.bx = bx - (dx / d) * rb;
    arc.by = by - (dy / d) * rb;
    return true;
  }

  private watch(host: ArcHost, arc: Arc): void {
    if (!host.readable) {
      return;
    }
    const p = host.player;
    const near = arcContact(arc, p.x, p.y);
    if (!host.readable(near.x, near.y)) {
      arc.read = -1;
    } else if (arc.read < 0) {
      arc.read = arc.age;
    }
  }

  private collide(host: ArcHost, arc: Arc): void {
    const p = host.player;
    if (p.alive && !arc.hitPlayer && !arc.harmless) {
      const hit = arcTouches(arc, p.x, p.y, p.r * ARC_HITBOX.player);
      if (hit && this.warned(host, arc) && host.hurtPlayer(hit.x, hit.y, arc)) {
        arc.hitPlayer = true;
      }
    }
    for (const c of host.creatures) {
      if (
        !c.alive ||
        c.species.hazard ||
        c.id === arc.aId ||
        c.id === arc.bId ||
        c.id === arc.immune ||
        arc.hits.includes(c.id) ||
        host.arcImmune(c)
      ) {
        continue;
      }
      const hit = arcTouches(arc, c.x, c.y, c.r * ARC_HITBOX.creature);
      if (hit) {
        arc.hits.push(c.id);
        host.onCreatureHit(c, arc, hit.x, hit.y);
      }
    }
    for (const ally of host.allies) {
      const hit = arcTouches(arc, ally.x, ally.y, ally.r);
      if (hit) {
        const dx = ally.x - hit.x;
        const dy = ally.y - hit.y;
        const d = len(dx, dy) || 1;
        ally.vx = (dx / d) * ARC_HITBOX.allyKick;
        ally.vy = (dy / d) * ARC_HITBOX.allyKick;
      }
    }
  }
}
