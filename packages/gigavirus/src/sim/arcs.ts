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
  /** False until the arc has been drawn for a frame: its clocks start after the frame it appears in. */
  shown: boolean;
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
  /** A boss's bait line: it never touches the swimmer and only this creature crosses it. */
  bait: number;
  hits: Array<number>;
  hitPlayer: boolean;
  /** While firing: whether a touch would hurt her now (her warning is due on the side she is on). */
  armedForPlayer: boolean;
  /** Her clearance outside the arc's damage boundary at its last collision check (negative inside). */
  playerGap: number;
  /** She was inside its damage boundary at some collision check, whether or not it hurt her. */
  touchedPlayer: boolean;
  /** It ran its whole fire (or closed): not cancelled, faded early or cut by a touch. */
  fireDone: boolean;
  read: number;
  readA: number;
  readB: number;
  near: number;
  bearing: number;
}

export type ArcSpec = Partial<
  Omit<
    Arc,
    | "id"
    | "phase"
    | "shown"
    | "t"
    | "age"
    | "hits"
    | "hitPlayer"
    | "armedForPlayer"
    | "playerGap"
    | "touchedPlayer"
    | "fireDone"
    | "read"
    | "readA"
    | "readB"
    | "near"
    | "bearing"
  >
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

export const ARC_INSET = 0.62;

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

const UNSEEN = 2;
const JUMP = Math.PI / 2;

function ringSide(arc: Arc, angle: number): number {
  const diff = wrapAngle(angle - arc.gapAngle);
  if (Math.abs(diff) >= arc.gapHalf) {
    return 0;
  }
  return diff < 0 ? -1 : 1;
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
      bait: 0,
      ...spec,
      phase: ArcPhase.Charge,
      shown: false,
      t: 0,
      age: 0,
      hits: [],
      hitPlayer: false,
      armedForPlayer: false,
      playerGap: Number.POSITIVE_INFINITY,
      touchedPlayer: false,
      fireDone: false,
      read: -1,
      readA: -1,
      readB: -1,
      near: UNSEEN,
      bearing: 0,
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

  /** Every live arc of `owner`, charging or firing, fades out from now and hurts no one. */
  fadeOwned(owner: number): void {
    for (const a of this.arcs) {
      if (a.owner === owner && (a.phase === ArcPhase.Charge || a.phase === ArcPhase.Fire)) {
        a.phase = ArcPhase.Fade;
        a.t = 0;
      }
    }
  }

  clear(): void {
    this.arcs.length = 0;
  }

  recue(): void {
    for (const a of this.arcs) {
      a.read = -1;
      a.readA = -1;
      a.readB = -1;
      a.near = UNSEEN;
    }
  }

  warned(host: ArcHost, arc: Arc, read: number = arc.read): boolean {
    if (host.budget === undefined) {
      return true;
    }
    return read >= 0 && arc.age - read >= host.budget - 1e-9;
  }

  update(host: ArcHost, dt: number): void {
    for (const arc of this.arcs) {
      if (arc.phase === ArcPhase.Done) {
        continue;
      }
      const step = arc.shown ? dt : 0;
      arc.shown = true;
      arc.t += step;
      arc.age += step;
      if (!this.track(host, arc)) {
        arc.phase = arc.phase === ArcPhase.Charge ? ArcPhase.Done : ArcPhase.Fade;
        arc.t = 0;
        continue;
      }
      if (arc.shape === ArcShape.Spoke) {
        arc.angle += arc.spin * step;
        spokeEnds(arc);
      }
      if (arc.shape === ArcShape.Ring && arc.phase === ArcPhase.Fire) {
        arc.radius = Math.max(arc.minRadius, arc.radius - arc.closeSpeed * step);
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
          const closed = arc.shape === ArcShape.Ring && arc.radius <= arc.minRadius;
          if (arc.t >= arc.fire || closed) {
            arc.phase = ArcPhase.Fade;
            arc.t = 0;
            arc.fireDone = true;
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
    const ra = a ? a.r * ARC_INSET : 0;
    const rb = b ? b.r * ARC_INSET : 0;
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
    let side = 0;
    let jump = false;
    if (arc.shape === ArcShape.Ring) {
      if (arc.gapHalf > 0) {
        arc.readA = this.lip(host, arc, -1, arc.readA);
        arc.readB = this.lip(host, arc, 1, arc.readB);
      }
      const bearing = Math.atan2(p.y - arc.cy, p.x - arc.cx);
      side = ringSide(arc, bearing);
      jump =
        arc.near !== UNSEEN &&
        (Math.abs(wrapAngle(bearing - arc.bearing)) > JUMP ||
          (side !== 0 && arc.near !== 0 && side !== arc.near));
      arc.bearing = bearing;
      arc.near = side;
    }
    const near = arcContact(arc, p.x, p.y);
    if (!host.readable(near.x, near.y)) {
      arc.read = -1;
    } else if (jump) {
      arc.read = side < 0 ? arc.readA : side > 0 ? arc.readB : arc.age;
    } else if (arc.read < 0) {
      arc.read = arc.age;
    }
  }

  private lip(host: ArcHost, arc: Arc, side: number, read: number): number {
    const a = arc.gapAngle + side * arc.gapHalf;
    const x = arc.cx + Math.cos(a) * arc.radius;
    const y = arc.cy + Math.sin(a) * arc.radius;
    if (!host.readable!(x, y)) {
      return -1;
    }
    return read < 0 ? arc.age : read;
  }

  private contactRead(arc: Arc, x: number, y: number): number {
    if (arc.shape !== ArcShape.Ring || arc.gapHalf <= 0) {
      return arc.read;
    }
    const side = ringSide(arc, Math.atan2(y - arc.cy, x - arc.cx));
    return side < 0 ? arc.readA : side > 0 ? arc.readB : arc.read;
  }

  private collide(host: ArcHost, arc: Arc): void {
    const p = host.player;
    if (p.alive && !arc.harmless && arc.bait === 0) {
      arc.playerGap = arcContact(arc, p.x, p.y).d - arc.width - p.r * ARC_HITBOX.player;
      arc.touchedPlayer ||= arc.playerGap <= 0;
    }
    arc.armedForPlayer =
      p.alive &&
      !arc.harmless &&
      arc.bait === 0 &&
      this.warned(host, arc, this.contactRead(arc, p.x, p.y));
    if (p.alive && !arc.hitPlayer && !arc.harmless && arc.bait === 0) {
      const hit = arcTouches(arc, p.x, p.y, p.r * ARC_HITBOX.player);
      if (
        hit &&
        this.warned(host, arc, this.contactRead(arc, p.x, p.y)) &&
        host.hurtPlayer(hit.x, hit.y, arc)
      ) {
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
        (arc.bait !== 0 && c.id !== arc.bait) ||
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
