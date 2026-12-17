import type { SimEvent } from "../../sim/events.ts";
import { underControl } from "../../sim/threatGate.ts";
import type { ViewZone } from "../../sim/types.ts";
import type { EventFields } from "./schema.ts";
import type { Emit, TrackedSim } from "./tracker.ts";

/** How long after its last release an attack can still be credited with a hit by its actor. */
export const ATTACK_WINDOW = 2;
/** Repeat releases this close together are one volley, not a new attack. */
const VOLLEY_GAP = 1;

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
  target?: string;
  lock?: number;
  reason?: string;
}

export interface AttackLink {
  id: number;
  kind: string;
  tellS: number | null;
  readMs: number | null;
}

/** A tell that really ran before its release; a release with no tell has none to measure. */
function told(a: Attack): a is Attack & { rel: number } {
  return a.rel !== null && a.rel > a.start;
}

/**
 * Follows every attack from its tell to its release or cancel, and for a short
 * window after release, then emits one `attack` record per attack. A hit is
 * credited to an attack only when it is proven: the attacker's own body touched
 * the player inside that window. Projectile hits stay unlinked until the sim
 * names the attack that fired them.
 */
export class AttackLedger {
  private readonly emit: Emit;
  private live: Array<Attack> = [];
  private no = 0;

  constructor(emit: Emit) {
    this.emit = emit;
  }

  reset(): void {
    this.live = [];
    this.no = 0;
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
        } else if (!this.telling(e.id, e.kind)) {
          this.start(sim, e.id, e.kind);
        }
        break;
      case "enemyWindup":
        this.start(sim, e.id, e.kind);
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
        this.start(sim, e.id, e.kind);
        break;
      case "enemyLunge":
        this.release(sim, e.id, "lunge");
        break;
      case "bossSurge":
        this.release(sim, e.id, "surge");
        break;
      case "bossBud":
        this.release(sim, e.id, "bud");
        break;
      case "antibodyFire":
        this.release(sim, e.id, "volley");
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
      const c = sim.creatureById(a.id);
      if (c?.alive) {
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
      }
      if (a.rel !== null && sim.time - a.last > ATTACK_WINDOW) {
        this.resolve(sim, a, a.hit ? "hit" : "nohit");
      }
    }
  }

  /** The released attack whose own actor made this contact, if any. */
  link(byId: number, now: number): AttackLink | null {
    let found: Attack | undefined;
    for (const a of this.live) {
      if (byId > 0 && a.id === byId && a.rel !== null && now - a.last <= ATTACK_WINDOW) {
        found = a;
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
    };
  }

  /** Emits whatever is still open, for the end of a stage. */
  closeAll(sim: TrackedSim): void {
    for (const a of this.live) {
      this.resolve(sim, a, a.hit ? "hit" : "end");
    }
  }

  /** The actor's attack of this kind that is still in its tell. */
  private telling(id: number, kind: string): Attack | undefined {
    return this.live.find((a) => a.id === id && a.rel === null && a.kind === kind);
  }

  private start(sim: TrackedSim, id: number, kind: string, target?: string): void {
    const prev = this.telling(id, kind);
    if (prev) {
      this.resolve(sim, prev, "restart");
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
      target,
    });
  }

  /** A release ends the actor's tell of the same kind, or its generic "charge" wind-up. */
  private release(sim: TrackedSim, id: number, kind: string): void {
    const a = this.telling(id, kind) ?? this.telling(id, "charge");
    if (a) {
      a.rel = sim.time;
      a.last = sim.time;
      a.kind = kind;
      return;
    }
    const recent = this.live.find(
      (x) => x.id === id && x.rel !== null && x.kind === kind && sim.time - x.last <= VOLLEY_GAP,
    );
    if (recent) {
      recent.last = sim.time;
      return;
    }
    this.start(sim, id, kind);
    this.release(sim, id, kind);
  }

  private cancel(sim: TrackedSim, id: number, kind?: string, reason?: string): void {
    for (const a of this.live) {
      if (a.id === id && a.rel === null && (kind === undefined || a.kind === kind)) {
        a.reason = reason;
        this.resolve(sim, a, "cancel");
      }
    }
  }

  private resolve(sim: TrackedSim, a: Attack, out: string): void {
    this.live = this.live.filter((x) => x !== a);
    const record: EventFields["attack"] = {
      id: a.no,
      actor: a.actor,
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
    if (a.lock !== undefined) {
      record.lock = a.lock;
    }
    if (a.reason !== undefined) {
      record.reason = a.reason;
    }
    this.emit("attack", record);
  }
}
