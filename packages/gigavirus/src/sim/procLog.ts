import type { VirionState } from "./mutationState.ts";
import type { Creature } from "./types.ts";

/**
 * Proc bookkeeping, logged and not enforced: which card each mutation effect came from, how many
 * links it sits from the player's own action, and what the proposed chain rules would have said.
 * Nothing here feeds back into the sim; it only counts, so a run plays identically with it off.
 */

/** Who started a chain: the player's own meal or press, a helper's meal, or a timer-driven effect. */
export type ProcRoot = "player" | "helper" | "passive";

/** Where one effect came from. Depth 0 is the player's action; each derived effect adds one. */
export interface Prov {
  card: string;
  depth: number;
  root: ProcRoot;
}

export type Tally = Record<string, number>;

/** The rules the log measures against; none of them are enforced yet. */
export const PROC_RULES = {
  /** Generations allowed after the root action. */
  depthCap: 3,
  /** A meal at least this fraction of the player's pre-meal radius is big. */
  bigMeal: 0.6,
  /** Trailing window for the secondary-shrink cap, in sim seconds. */
  shrinkWindowS: 1,
  /** Share of a body's window-start mass that secondary effects may remove inside one window. */
  shrinkCapMass: 0.25,
} as const;

/** Effects that fire on their own clock, not on a player action. */
const PASSIVE: ReadonlySet<string> = new Set(["nova", "aura"]);

interface Meal {
  prov?: Prov;
  root: ProcRoot;
  depth: number;
  firstPounce: boolean;
  big: boolean;
}

interface Window {
  t0: number;
  mass0: number;
  lost: number;
  over: boolean;
}

export interface ProcSnapshot {
  cards: Record<string, Tally>;
  meals: Tally;
  depth: Tally;
  shadow: Tally;
}

function bump(t: Tally, key: string, n = 1): void {
  t[key] = (t[key] ?? 0) + n;
}

export class ProcLog {
  private readonly cards = new Map<string, Tally>();
  private readonly meals: Tally = {};
  private readonly depth: Tally = {};
  private readonly shadow: Tally = {};
  /** The last effect that shrank each body, so a later meal of it knows its parent. */
  private readonly marks = new Map<number, Prov>();
  private readonly virions = new WeakMap<VirionState, Prov>();
  private readonly windows = new Map<number, Window>();
  private meal: Meal | undefined;
  private hitBy: Prov | undefined;
  private pounceDash = -1;

  constructor(readonly enabled = true) {}

  private card(id: string): Tally {
    let t = this.cards.get(id);
    if (!t) {
      t = {};
      this.cards.set(id, t);
    }
    return t;
  }

  /** A meal starts resolving; `dash` is the run's DASH count, so one DASH's first pounce is known. */
  beginMeal(
    c: Creature,
    helper: boolean,
    pulled: boolean,
    pounce: boolean,
    dash: number,
    preR: number,
  ): void {
    if (!this.enabled) {
      return;
    }
    const prov = this.marks.get(c.id);
    const root: ProcRoot = helper ? "helper" : "player";
    const firstPounce = pounce && this.pounceDash !== dash;
    if (firstPounce) {
      this.pounceDash = dash;
    }
    const big = c.r >= PROC_RULES.bigMeal * preR;
    this.meal = { prov, root, depth: prov ? prov.depth : 0, firstPounce, big };
    bump(this.meals, root);
    if (pulled) {
      bump(this.meals, "pulled");
    }
    if (pounce) {
      bump(this.meals, "pounce");
    }
    if (firstPounce) {
      bump(this.meals, "firstPounce");
    }
    if (big && !helper) {
      bump(this.meals, "big");
    }
    if (prov) {
      bump(this.meals, `from:${prov.card}`);
      bump(this.card(prov.card), "meals");
    }
  }

  endMeal(): void {
    this.meal = undefined;
  }

  /** Chain Lysis rolled on the meal now resolving; logs what the proposed rule would have done. */
  chainRoll(fired: boolean): void {
    const m = this.meal;
    if (!this.enabled || !m) {
      return;
    }
    const t = this.card("chain");
    bump(t, "rolls");
    if (fired) {
      bump(t, "fired");
    }
    let rule: string;
    if (m.root !== "player") {
      rule = "ruleNoHelper";
    } else if (m.prov?.card === "chain") {
      rule = "ruleNoKid";
    } else if (!m.firstPounce && !m.big) {
      rule = "ruleNotEligible";
    } else {
      rule = m.firstPounce ? "ruleFirstPounce" : "ruleBig";
    }
    bump(t, rule);
    if (fired && (rule === "ruleFirstPounce" || rule === "ruleBig")) {
      bump(t, "ruleFired");
    }
    if (fired && m.depth + 1 > PROC_RULES.depthCap) {
      bump(this.shadow, "overDepth");
    }
  }

  /** Singularity's meal counter advanced on the meal now resolving. */
  singularityCharge(): void {
    const m = this.meal;
    if (!this.enabled || !m) {
      return;
    }
    const t = this.card("singularity");
    bump(t, "charge");
    if (m.root !== "player") {
      bump(t, "chargeHelper");
    }
  }

  /** Singularity pulled `count` bodies. */
  pull(count: number): void {
    if (!this.enabled) {
      return;
    }
    const t = this.card("singularity");
    bump(t, "pulls");
    bump(t, "pulled", count);
  }

  /** Chain Lysis launched these virions from the meal now resolving. */
  burst(launched: ReadonlyArray<VirionState>): void {
    if (!this.enabled) {
      return;
    }
    const m = this.meal;
    const prov: Prov = { card: "chain", depth: (m?.depth ?? 0) + 1, root: m?.root ?? "player" };
    for (const v of launched) {
      this.virions.set(v, prov);
    }
    bump(this.card("chain"), "virions", launched.length);
    bump(this.depth, `chain:${prov.depth}`);
  }

  /** A virion is about to strike; the shrink that follows inherits its parentage. */
  virionHit(v: VirionState): void {
    if (this.enabled) {
      this.hitBy = this.virions.get(v);
    }
  }

  /** A body lost mass to a mutation effect (`massBefore` and `massAfter` are r²). */
  shrink(c: Creature, source: string, massBefore: number, massAfter: number, time: number): void {
    if (!this.enabled) {
      return;
    }
    const prov: Prov =
      source === "chain" && this.hitBy
        ? this.hitBy
        : { card: source, depth: 1, root: PASSIVE.has(source) ? "passive" : "player" };
    this.hitBy = undefined;
    this.marks.set(c.id, prov);
    const t = this.card(source);
    bump(t, "hits");
    bump(this.depth, `d${prov.depth}`);
    if (prov.depth > PROC_RULES.depthCap) {
      bump(this.shadow, "overDepth");
    }
    this.window(c.id, massBefore, massAfter, time);
  }

  /** Toxin Aura drained a body this frame; only its parentage is kept, not every frame's tick. */
  drain(c: Creature, massBefore: number, massAfter: number, time: number): void {
    if (!this.enabled) {
      return;
    }
    if (this.marks.get(c.id)?.card !== "aura") {
      this.marks.set(c.id, { card: "aura", depth: 1, root: "passive" });
      bump(this.card("aura"), "bodies");
    }
    this.window(c.id, massBefore, massAfter, time);
  }

  private window(id: number, massBefore: number, massAfter: number, time: number): void {
    let w = this.windows.get(id);
    if (!w || time - w.t0 > PROC_RULES.shrinkWindowS) {
      w = { t0: time, mass0: massBefore, lost: 0, over: false };
      this.windows.set(id, w);
    }
    w.lost += Math.max(0, massBefore - massAfter);
    if (!w.over && w.lost > PROC_RULES.shrinkCapMass * w.mass0) {
      w.over = true;
      bump(this.shadow, "overShrink");
    }
  }

  /** A body left play; its marks go with it. */
  forget(id: number): void {
    this.marks.delete(id);
    this.windows.delete(id);
  }

  snapshot(): ProcSnapshot {
    return {
      cards: Object.fromEntries([...this.cards].map(([k, v]) => [k, { ...v }])),
      meals: { ...this.meals },
      depth: { ...this.depth },
      shadow: { ...this.shadow },
    };
  }
}
