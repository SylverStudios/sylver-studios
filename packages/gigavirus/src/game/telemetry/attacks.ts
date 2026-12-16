import type { SimEvent } from "../../sim/events.ts";
import { underControl } from "../../sim/threatGate.ts";
import type { ViewZone } from "../../sim/types.ts";
import type { Emit, TrackedSim } from "./tracker.ts";

/** How long after its release an attack can still be credited with a hit. */
export const ATTACK_WINDOW = 2;
/** Repeat releases this close together are one volley, not a new attack. */
const VOLLEY_GAP = 1;
/** Attacks that hit through projectiles rather than the attacker's own body. */
const PROJECTILE_KINDS: ReadonlySet<string> = new Set(["fan", "pollen", "volley"]);

interface Attack {
  seq: number;
  id: number;
  actor: string;
  kind: string;
  start: number;
  rel: number | null;
  readMs: number;
  covMs: number;
  gap: number;
  hit: boolean;
}

export interface AttackLink {
  seq: number;
  kind: string;
  warn: number;
  seen: boolean;
}

/**
 * Follows every attack from its tell to its release or cancel, and for a short
 * window after release, then emits one `attack` record per attack. Hits look up
 * the attack they belong to here.
 */
export class AttackLedger {
  private readonly emit: Emit;
  private live: Array<Attack> = [];
  private seq = 0;

  constructor(emit: Emit) {
    this.emit = emit;
  }

  reset(): void {
    this.live = [];
    this.seq = 0;
  }

  onEvent(e: SimEvent, sim: TrackedSim): void {
    switch (e.type) {
      case "dishTell":
        this.start(sim, e.id, e.kind);
        break;
      case "dishFire":
        this.release(sim, e.id, e.kind);
        break;
      case "tellCancel":
        this.cancel(sim, e.id);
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
        if (c.x >= v.x && c.x <= v.x + v.w && c.y >= v.y && c.y <= v.y + v.h) {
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
      if (a.rel !== null && sim.time - a.rel > ATTACK_WINDOW) {
        this.resolve(sim, a, a.hit ? "hit" : "dodged");
      }
    }
  }

  /** The attack a hit belongs to: the attacker's own, or for a projectile the latest volley. */
  link(byId: number, projectile: boolean, now: number): AttackLink | null {
    let found: Attack | undefined;
    for (const a of this.live) {
      if (byId > 0 && a.id === byId) {
        found = a;
      }
    }
    if (!found && projectile) {
      for (const a of this.live) {
        if (a.rel !== null && PROJECTILE_KINDS.has(a.kind) && now - a.rel <= ATTACK_WINDOW) {
          found = a;
        }
      }
    }
    if (!found) {
      return null;
    }
    found.hit = true;
    return {
      seq: found.seq,
      kind: found.kind,
      warn: now - found.start,
      seen: found.readMs + found.covMs > 0,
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

  private start(sim: TrackedSim, id: number, kind: string): void {
    const prev = this.telling(id, kind);
    if (prev) {
      this.resolve(sim, prev, "restart");
    }
    const c = sim.creatureById(id);
    const a: Attack = {
      seq: ++this.seq,
      id,
      actor: c?.species.id ?? "unknown",
      kind,
      start: sim.time,
      rel: null,
      readMs: 0,
      covMs: 0,
      gap: Number.POSITIVE_INFINITY,
      hit: false,
    };
    this.live.push(a);
  }

  /** A release ends the actor's tell of the same kind, or its generic "charge" wind-up. */
  private release(sim: TrackedSim, id: number, kind: string): void {
    const a = this.telling(id, kind) ?? this.telling(id, "charge");
    if (a) {
      a.rel = sim.time;
      a.kind = kind;
      return;
    }
    const recent = this.live.find(
      (x) => x.id === id && x.rel !== null && x.kind === kind && sim.time - x.rel <= VOLLEY_GAP,
    );
    if (recent) {
      recent.rel = sim.time;
      return;
    }
    this.start(sim, id, kind);
    this.release(sim, id, kind);
  }

  private cancel(sim: TrackedSim, id: number, kind?: string): void {
    for (const a of this.live) {
      if (a.id === id && a.rel === null && (kind === undefined || a.kind === kind)) {
        this.resolve(sim, a, "cancel");
      }
    }
  }

  private resolve(sim: TrackedSim, a: Attack, out: string): void {
    this.live = this.live.filter((x) => x !== a);
    this.emit("attack", {
      seq: a.seq,
      actor: a.actor,
      kind: a.kind,
      start: a.start,
      rel: a.rel,
      end: sim.time,
      out,
      readMs: a.readMs,
      covMs: a.covMs,
      gap: Number.isFinite(a.gap) ? a.gap : null,
    });
  }
}
