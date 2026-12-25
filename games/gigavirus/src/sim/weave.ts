/**
 * Weave: a verified close pass is a Frenzy streak step (a new streak at 1, or +1 and a fresh window), at most twice
 * between personal meals. It is not a meal.
 *
 * A pass is counted only against geometry the game itself uses to land the attack, so the clearance is the
 * real distance to that attack's damage boundary:
 * - `shot`: a fired projectile body (Colony pollen, a Dish fan's needles, the Macrophage's drops and nets, Vein and
 *   Macrophage antibodies) flying at her when the pass opens. Its damage boundary is the body contact the sim lands.
 * - `lunge`: a Vein lunger's committed DASH at her, the body contact the sim lands.
 * - `arc`: a live arc that can hurt her now (warned for her), cast at her: a Warden spoke or ring (gaps included) or
 *   a feed link aimed across her route. Its damage boundary is the arc's own contact test.
 * - `engulf` / `reach`: the Macrophage's committed rush body and Reach arm, settled only by the boss's own verdict
 *   that the attack missed clean.
 * Idle bodies, sparks, bait lines, lines aimed at a rim rider and anything uncommitted never count. A pass counts
 * only when it ends on the exit side: past the band and no longer closing (or, for the Macrophage, on her clean-miss
 * verdict), with no touch, no hit while it was open, no invulnerability (a hit's grace or a DASH's), and her swimming at weaving pace inside the band.
 * Arcs are read at their own collision checks. One that runs its whole fire with her close but never inside its
 * boundary ends her pass there, on that verdict; one cancelled, faded early or touched (even harmlessly) never counts,
 * nor does any other threat that vanishes mid-pass, or anything she only stood beside.
 */

export type WeaveKind = "shot" | "lunge" | "arc" | "engulf" | "reach";

export type WeaveReject =
  | "uncommitted"
  | "touched"
  | "hit"
  | "immune"
  | "verdict"
  | "lost"
  | "still"
  | "capped"
  | "threatUsed"
  | "attackUsed";

/** One threat's clearance this tick, measured on the geometry its attack lands with. */
export interface WeaveProbe {
  /** Unique per threat: a creature id, or a namespaced arc or boss attack key. */
  threat: string;
  /** The attack it belongs to: one bridge per attack. */
  attack: string;
  kind: WeaveKind;
  /** Distance outside the damage boundary (negative inside). */
  clearance: number;
  /** Whether the attack was cast at her. */
  committed: boolean;
  /** Settled by the attacker's own verdict instead of by separation. */
  verdict: boolean;
  /** Sampled on the attack's own collision frame instead of the step's: her immunity and pace inside the band. */
  immune?: boolean;
  moving?: boolean;
  x: number;
  y: number;
}

export interface WeavePass {
  threat: string;
  attack: string;
  kind: WeaveKind;
  minClear: number;
  /** The clearance last tick: the pass ends on the exit side once it is past the band and not closing. */
  last: number;
  touched: boolean;
  immune: boolean;
  /** She swam at weaving pace at some point inside the band. */
  moved: boolean;
  hit: boolean;
  x: number;
  y: number;
}

export interface WeaveSettle {
  pass: WeavePass;
  /** Undefined when the pass is a verified graze. */
  reject?: WeaveReject;
}

export class WeaveTracker {
  private readonly open = new Map<string, WeavePass>();
  private readonly uncommitted = new Set<string>();

  /**
   * Opens, updates and settles passes. `band` is the clearance that counts as close; `immune` while nothing could
   * land on her (a hit's grace, a DASH's own invulnerability); `moving` while she swims fast enough to be weaving
   * rather than standing in the way.
   */
  step(
    probes: ReadonlyArray<WeaveProbe>,
    band: number,
    immune: boolean,
    moving: boolean,
    out: Array<WeaveSettle>,
  ): void {
    const seen = new Set<string>();
    for (const q of probes) {
      seen.add(q.threat);
      let pass = this.open.get(q.threat);
      if (!pass) {
        if (q.clearance > band) {
          continue;
        }
        if (!q.committed) {
          if (q.clearance > 0 && !this.uncommitted.has(q.threat)) {
            this.uncommitted.add(q.threat);
            out.push({ pass: this.fresh(q), reject: "uncommitted" });
          }
          continue;
        }
        pass = this.fresh(q);
        this.open.set(q.threat, pass);
      }
      if (q.clearance < pass.minClear) {
        pass.minClear = q.clearance;
        pass.x = q.x;
        pass.y = q.y;
      }
      if (q.clearance <= 0) {
        pass.touched = true;
      }
      if ((q.immune ?? immune) && q.clearance <= band) {
        pass.immune = true;
      }
      if ((q.moving ?? moving) && q.clearance <= band) {
        pass.moved = true;
      }
      const closing = q.clearance < pass.last;
      pass.last = q.clearance;
      if (!q.verdict && q.clearance > band && !closing) {
        this.open.delete(q.threat);
        out.push(this.settle(pass));
      }
    }
    for (const [key, pass] of this.open) {
      if (!seen.has(key)) {
        this.open.delete(key);
        out.push({ pass, reject: "lost" });
      }
    }
  }

  /** The attacker's own verdict on a verdict-settled attack: only a clean miss can count. */
  verdict(threat: string, clean: boolean, out: Array<WeaveSettle>): void {
    const pass = this.open.get(threat);
    if (!pass) {
      return;
    }
    this.open.delete(threat);
    out.push(clean ? this.settle(pass) : { pass, reject: "verdict" });
  }

  /** She was hit: nothing open while it landed counts. */
  hit(): void {
    for (const pass of this.open.values()) {
      pass.hit = true;
    }
  }

  clear(): void {
    this.open.clear();
  }

  /** Whether any pass is still open. */
  get pending(): boolean {
    return this.open.size > 0;
  }

  /** Whether a pass with this threat is open: its probe must be reported every step until it settles. */
  isOpen(threat: string): boolean {
    return this.open.has(threat);
  }

  private fresh(q: WeaveProbe): WeavePass {
    return {
      threat: q.threat,
      attack: q.attack,
      kind: q.kind,
      minClear: q.clearance,
      last: q.clearance,
      touched: q.clearance <= 0,
      immune: false,
      moved: false,
      hit: false,
      x: q.x,
      y: q.y,
    };
  }

  private settle(pass: WeavePass): WeaveSettle {
    if (pass.hit) {
      return { pass, reject: "hit" };
    }
    if (pass.touched) {
      return { pass, reject: "touched" };
    }
    if (pass.immune) {
      return { pass, reject: "immune" };
    }
    if (!pass.moved) {
      return { pass, reject: "still" };
    }
    return { pass };
  }
}
