import { ARC_INSET } from "../../sim/arcs.ts";
import { HUNT_CHASE } from "../../sim/behaviors.ts";
import type { SimEvent } from "../../sim/events.ts";
import { underControl } from "../../sim/threatGate.ts";
import type { ViewZone } from "../../sim/types.ts";
import type { EventFields } from "./schema.ts";
import type { Emit, TrackedSim } from "./tracker.ts";

/**
 * How long after its last release an attack can still be credited with a hit by its actor's own
 * body; a chase counts from when its hunter stops chasing. A shot the release fired is credited
 * to it for its whole flight, and the attack's record closes this long after its last shot is gone.
 */
export const ATTACK_WINDOW = 2;

/** Repeat releases this close together are one volley, not a new attack. */
const VOLLEY_GAP = 1;

/** A Cortex link: one record per charged bolt between two nodes, never per end or spark. */
interface Bolt {
  arc: number;
  a: number;
  b: number;
  width: number;
  live: boolean;
  seg: number;
  bait?: "zap" | "flip" | "eat";
  lured: boolean;
  baited: Array<number>;
}

const BAIT_RANK = { zap: 0, flip: 1, eat: 2 } as const;

interface Attack {
  no: number;
  id: number;
  actor: string;
  kind: string;
  start: number;
  /** First release; null while the attack is still in its tell. */
  rel: number | null;
  /** Latest release of a volley, which the credit window runs from. */
  last: number;
  readMs: number;
  covMs: number;
  gap: number;
  hit: boolean;
  cast?: number;
  target?: string;
  lock?: number;
  reason?: string;
  /** A hunter's chase: when it stopped chasing, null while it still is. */
  stop?: number | null;
  /** Shots this attack released (hazards its actor parented), by creature id. */
  shots?: Array<number>;
  /** The last time any of its shots was still flying. */
  shotAt?: number;
  /** Arcs this cast laid, held open until the boss says the cast is over. */
  arcs?: Array<number>;
  bolt?: Bolt;
}

export interface AttackLink {
  id: number;
  kind: string;
  tellS: number | null;
  readMs: number | null;
  cast?: number;
}

/** A tell that really ran before its release; a release with no tell has none to measure. */
function told(a: Attack): a is Attack & { rel: number } {
  return a.rel !== null && a.rel > a.start;
}

/**
 * Follows every attack from its tell to its release or cancel, and for a short
 * window after release, then emits one `attack` record per attack. A hit is
 * credited to an attack only when it is proven: the attacker's own body touched
 * the player inside that window, or a shot that release fired (a fan's needles, a
 * B-cell's antibodies) did, or a shot the sim names as parented by that attacker
 * did while its attack was open.
 */
export class AttackLedger {
  private readonly emit: Emit;
  private live: Array<Attack> = [];
  private no = 0;
  /** Which release fired each live shot, so two releases by one parent stay apart. */
  private readonly shotOf = new Map<number, number>();
  /** Each numbering actor's newest cast. */
  private readonly casts = new Map<number, number>();
  /** Which cast laid each live boss arc. */
  private readonly arcOf = new Map<number, number>();

  constructor(emit: Emit) {
    this.emit = emit;
  }

  reset(): void {
    this.live = [];
    this.no = 0;
    this.shotOf.clear();
    this.arcOf.clear();
  }

  onEvent(e: SimEvent, sim: TrackedSim): void {
    switch (e.type) {
      case "dishTell":
        this.start(sim, e.id, e.kind, e.target);
        break;
      case "dishFire":
        this.release(sim, e.id, e.kind);
        break;
      case "attackLock": {
        const a = this.live.find((x) => x.id === e.id && x.rel === null);
        if (a) {
          a.lock = sim.time;
        }
        break;
      }
      case "tellCancel":
        this.cancel(sim, e.id, undefined, e.reason);
        break;
      case "colonyAttack":
        if (e.phase === "fire") {
          this.release(sim, e.id, e.kind);
        } else if (e.phase === "cancel") {
          this.cancel(sim, e.id, e.kind);
        } else if (e.phase === "end") {
          this.ended(sim, e.id, e.kind, "nohit");
        } else if (!this.telling(e.id, e.kind)) {
          this.start(sim, e.id, e.kind);
        }
        break;
      case "enemyWindup":
        this.start(sim, e.id, e.kind, undefined, e.cast);
        break;
      case "alert": {
        const behavior = sim.creatureById(e.id)?.species.behavior;
        if (behavior === "hunt" || behavior === "alertChase") {
          this.start(sim, e.id, "chase");
        }
        break;
      }
      case "huntChase":
        this.release(sim, e.id, "chase");
        break;
      case "bossTelegraph":
        this.start(sim, e.id, e.attack ?? e.kind, undefined, e.cast);
        break;
      case "bossCast":
        this.bossCast(sim, e);
        break;
      case "enemyLunge":
        this.release(sim, e.id, "lunge");
        break;
      case "damReach":
        this.release(sim, e.id, "dam");
        break;
      case "bossSurge":
        this.release(sim, e.id, e.kind ?? "surge", "lunge", e.cast);
        break;
      case "bossRush":
        this.casts.set(e.id, e.cast);
        this.ended(sim, e.id, e.kind ?? "engulf", e.out === "whiff" ? "nohit" : e.out);
        break;
      case "antibodyFire":
        this.release(sim, e.id, e.kind ?? "volley", e.kind ?? "volley", e.cast);
        break;
      case "linkTell":
        this.tellBolt(sim, e);
        break;
      case "linkFire": {
        const a = this.bolt(e.arc);
        if (a && a.rel === null) {
          a.rel = sim.time;
          a.last = sim.time;
        }
        break;
      }
      case "linkEnd": {
        const a = this.bolt(e.arc);
        if (a?.bolt) {
          a.bolt.live = false;
        }
        break;
      }
      case "linkCancel": {
        const a = this.bolt(e.arc);
        if (a && a.rel === null) {
          this.resolve(sim, a, "cancel");
        }
        break;
      }
      case "linkBait": {
        const b = this.bolt(e.arc)?.bolt;
        if (b) {
          b.baited.push(e.id);
          b.lured ||= e.lured;
          this.bait(b, e.edible ? "flip" : "zap");
        }
        break;
      }
      case "eat":
        for (const a of this.live) {
          if (a.bolt?.baited.includes(e.id)) {
            this.bait(a.bolt, "eat");
          }
        }
        break;
      default:
        break;
    }
  }

  frame(sim: TrackedSim, dt: number, zones: ReadonlyArray<ViewZone>): void {
    if (this.live.length === 0) {
      return;
    }
    const p = sim.player;
    const v = sim.view;
    const ms = dt * 1000;
    for (const a of this.live) {
      if (a.bolt) {
        this.watchBolt(sim, a, a.bolt, ms, zones);
        if (a.rel !== null && sim.time - a.last > ATTACK_WINDOW) {
          this.resolve(sim, a, a.hit ? "hit" : "nohit");
        }
        continue;
      }
      if (a.arcs) {
        a.last = sim.time;
      }
      const c = sim.creatureById(a.id);
      if (c?.alive) {
        if (
          a.rel !== null &&
          a.kind === "chase" &&
          c.species.behavior === "hunt" &&
          typeof a.stop !== "number"
        ) {
          if (c.mode === HUNT_CHASE) {
            a.last = sim.time;
            a.stop = null;
          } else {
            a.stop = sim.time;
          }
        }
        if (a.rel === null && c.x >= v.x && c.x <= v.x + v.w && c.y >= v.y && c.y <= v.y + v.h) {
          if (underControl(v, zones, c.x, c.y)) {
            a.covMs += ms;
          } else {
            a.readMs += ms;
          }
        }
        a.gap = Math.min(a.gap, Math.hypot(c.x - p.x, c.y - p.y) - c.r - p.r);
      } else if (a.rel === null) {
        this.resolve(sim, a, "gone");
        continue;
      } else if (a.stop === null) {
        a.stop = sim.time;
      }
      if (a.shots?.some((id) => sim.creatureById(id)?.alive)) {
        a.shotAt = sim.time;
      }
      if (a.rel !== null && sim.time - Math.max(a.last, a.shotAt ?? a.last) > ATTACK_WINDOW) {
        this.resolve(sim, a, a.hit ? "hit" : "nohit");
      }
    }
  }

  /**
   * The released attack whose own actor (or, for a bolt, whose own arc) made this contact, or
   * the release that fired this shot, or else the open attack of the shot's parent, if any.
   */
  /** The newest cast number this actor told, rushed or opened a set with, if it numbers its casts. */
  castBy(actorId: number): number | undefined {
    return actorId > 0 ? this.casts.get(actorId) : undefined;
  }

  link(byId: number, now: number, arcId?: number, parentId?: number): AttackLink | null {
    const open = (a: Attack): boolean => a.rel !== null && now - a.last <= ATTACK_WINDOW;
    let found: Attack | undefined;
    for (const a of this.live) {
      if (!open(a)) {
        continue;
      }
      const own =
        arcId === undefined ? !a.bolt && byId > 0 && a.id === byId : a.bolt?.arc === arcId;
      if (own) {
        found = a;
      }
    }
    const cast = arcId === undefined ? undefined : this.arcOf.get(arcId);
    if (!found && cast !== undefined) {
      found = this.live.find((a) => a.no === cast);
    }
    const shot = this.shotOf.get(byId);
    if (!found && shot !== undefined) {
      found = this.live.find((a) => a.no === shot);
    }
    if (!found && parentId !== undefined && parentId > 0 && parentId !== byId) {
      for (const a of this.live) {
        if (open(a) && !a.bolt && a.id === parentId) {
          found = a;
        }
      }
    }
    if (!found) {
      return null;
    }
    found.hit = true;
    return {
      id: found.no,
      kind: found.kind,
      tellS: told(found) ? found.rel - found.start : null,
      readMs: told(found) ? found.readMs : null,
      ...(found.cast === undefined ? null : { cast: found.cast }),
    };
  }

  /** The released attack of this actor still inside its window, without crediting it with a hit. */
  openBy(actorId: number, now: number): number | null {
    let found: number | null = null;
    for (const a of this.live) {
      if (!a.bolt && a.id === actorId && a.rel !== null && now - a.last <= ATTACK_WINDOW) {
        found = a.no;
      }
    }
    return found;
  }

  /** Emits whatever is still open, for the end of a stage. */
  closeAll(sim: TrackedSim): void {
    for (const a of this.live) {
      this.resolve(sim, a, a.hit ? "hit" : "end");
    }
  }

  /** The actor's attack of this kind that is still in its tell. */
  private telling(id: number, kind: string): Attack | undefined {
    return this.live.find((a) => !a.bolt && a.id === id && a.rel === null && a.kind === kind);
  }

  private bolt(arc: number): Attack | undefined {
    return this.live.find((a) => a.bolt?.arc === arc);
  }

  private bait(b: Bolt, outcome: "zap" | "flip" | "eat"): void {
    if (b.bait === undefined || BAIT_RANK[outcome] > BAIT_RANK[b.bait]) {
      b.bait = outcome;
    }
  }

  private tellBolt(sim: TrackedSim, e: Extract<SimEvent, { type: "linkTell" }>): void {
    this.live.push({
      no: ++this.no,
      id: e.actor,
      actor: sim.creatureById(e.actor)?.species.id ?? "unknown",
      kind: e.harmless ? "preview" : "link",
      start: sim.time,
      rel: null,
      last: sim.time,
      readMs: 0,
      covMs: 0,
      gap: Number.POSITIVE_INFINITY,
      hit: false,
      target: e.target,
      bolt: {
        arc: e.arc,
        a: e.a,
        b: e.b,
        width: e.width,
        live: true,
        seg: 0,
        lured: false,
        baited: [],
      },
    });
  }

  /** Tell read and closest approach measured on the bolt itself: the point nearest the player. */
  private watchBolt(
    sim: TrackedSim,
    a: Attack,
    b: Bolt,
    ms: number,
    zones: ReadonlyArray<ViewZone>,
  ): void {
    const na = sim.creatureById(b.a);
    const nb = sim.creatureById(b.b);
    if (!b.live || !na?.alive || !nb?.alive) {
      return;
    }
    const p = sim.player;
    const v = sim.view;
    const dx = nb.x - na.x;
    const dy = nb.y - na.y;
    const d = Math.hypot(dx, dy) || 1;
    const ax = na.x + (dx / d) * na.r * ARC_INSET;
    const ay = na.y + (dy / d) * na.r * ARC_INSET;
    const bx = nb.x - (dx / d) * nb.r * ARC_INSET;
    const by = nb.y - (dy / d) * nb.r * ARC_INSET;
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    const u = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - ax) * vx + (p.y - ay) * vy) / l2)) : 0;
    const x = ax + vx * u;
    const y = ay + vy * u;
    if (a.rel === null && x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h) {
      if (underControl(v, zones, x, y)) {
        a.covMs += ms;
      } else {
        a.readMs += ms;
      }
    }
    const gap = Math.hypot(p.x - x, p.y - y) - b.width - p.r;
    if (gap < a.gap) {
      a.gap = gap;
      b.seg = u;
    }
  }

  /** A boss's arc cast: told, then released with the arcs it laid, which stay its own until it ends. */
  private bossCast(sim: TrackedSim, e: Extract<SimEvent, { type: "bossCast" }>): void {
    if (e.phase === "tell") {
      this.start(sim, e.id, e.kind, undefined, e.cast);
    } else if (e.phase === "cancel") {
      this.cancel(sim, e.id, e.from ?? e.kind, e.reason);
    } else if (e.phase === "fire") {
      this.release(sim, e.id, e.kind, e.from ?? e.kind, e.cast);
      const a = this.live.find(
        (x) => !x.bolt && x.id === e.id && x.cast === e.cast && x.rel !== null,
      );
      if (a) {
        a.arcs = e.arcs ?? [];
        for (const arc of a.arcs) {
          this.arcOf.set(arc, a.no);
        }
      }
    } else {
      for (const a of this.live) {
        if (!a.bolt && a.id === e.id && a.cast === e.cast && a.arcs) {
          a.last = sim.time;
          a.arcs = undefined;
        }
      }
    }
  }

  private start(sim: TrackedSim, id: number, kind: string, target?: string, cast?: number): void {
    const prev = this.telling(id, kind);
    if (prev) {
      this.resolve(sim, prev, "restart");
    }
    if (cast !== undefined) {
      this.casts.set(id, cast);
    }
    const c = sim.creatureById(id);
    this.live.push({
      no: ++this.no,
      id,
      actor: c?.species.id ?? "unknown",
      kind,
      start: sim.time,
      rel: null,
      last: sim.time,
      readMs: 0,
      covMs: 0,
      gap: Number.POSITIVE_INFINITY,
      hit: false,
      cast,
      target,
    });
  }

  /** A release ends the actor's tell of the same kind (or the kind its tell is called), or its generic "charge" wind-up. */
  private release(sim: TrackedSim, id: number, kind: string, tell = kind, cast?: number): void {
    const a = this.telling(id, kind) ?? this.telling(id, tell) ?? this.telling(id, "charge");
    if (a) {
      a.rel = sim.time;
      a.last = sim.time;
      a.kind = kind;
      a.cast ??= cast;
      this.claimShots(sim, a);
      return;
    }
    const recent = this.live.find(
      (x) =>
        !x.bolt &&
        x.id === id &&
        x.rel !== null &&
        x.kind === kind &&
        sim.time - x.last <= VOLLEY_GAP,
    );
    if (recent) {
      recent.last = sim.time;
      recent.stop = undefined;
      this.claimShots(sim, recent);
      return;
    }
    this.start(sim, id, kind);
    this.release(sim, id, kind);
  }

  /** A released attack the sim says is over stops claiming its actor's later body contacts. */
  private ended(sim: TrackedSim, id: number, kind: string, out: string): void {
    for (const a of this.live) {
      if (!a.bolt && a.id === id && a.rel !== null && a.kind === kind) {
        this.resolve(sim, a, a.hit ? "hit" : out);
      }
    }
  }

  /** The shots this release just fired: live hazards its actor parents that no earlier release claimed. */
  private claimShots(sim: TrackedSim, a: Attack): void {
    for (const c of sim.creatures) {
      if (c.alive && c.species.hazard && c.parentId === a.id && !this.shotOf.has(c.id)) {
        this.shotOf.set(c.id, a.no);
        (a.shots ??= []).push(c.id);
      }
    }
  }

  private cancel(sim: TrackedSim, id: number, kind?: string, reason?: string): void {
    for (const a of this.live) {
      if (!a.bolt && a.id === id && a.rel === null && (kind === undefined || a.kind === kind)) {
        a.reason = reason;
        this.resolve(sim, a, "cancel");
      }
    }
  }

  private resolve(sim: TrackedSim, a: Attack, out: string): void {
    this.live = this.live.filter((x) => x !== a);
    for (const id of a.shots ?? []) {
      this.shotOf.delete(id);
    }
    for (const [arc, no] of this.arcOf) {
      if (no === a.no) {
        this.arcOf.delete(arc);
      }
    }
    const record: EventFields["attack"] = {
      id: a.no,
      actor: a.actor,
      ...(a.bolt ? null : { actorId: a.id }),
      kind: a.kind,
      start: a.start,
      rel: a.rel,
      end: sim.time,
      out,
      readMs: told(a) ? a.readMs : null,
      covMs: told(a) ? a.covMs : null,
      gap: Number.isFinite(a.gap) ? a.gap : null,
    };
    if (a.target !== undefined) {
      record.target = a.target;
    }
    if (a.cast !== undefined) {
      record.cast = a.cast;
    }
    if (a.lock !== undefined) {
      record.lock = a.lock;
    }
    if (a.reason !== undefined) {
      record.reason = a.reason;
    }
    if (a.stop !== undefined) {
      record.stop = a.stop;
    }
    if (a.bolt) {
      record.seg = Number.isFinite(a.gap) ? a.bolt.seg : null;
      if (a.bolt.bait !== undefined) {
        record.bait = a.bolt.bait;
        record.lured = a.bolt.lured;
      }
    }
    this.emit("attack", record);
  }
}
