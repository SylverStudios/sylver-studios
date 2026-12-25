import type { VirionState } from "./mutationState.ts";
import type { Creature } from "./types.ts";

/**
 * Proc bookkeeping, logged and not enforced: which card each mutation effect came from, how many
 * links it sits from the player's own action, and what the proposed chain rules would have said.
 * Nothing here feeds back into the sim; it only counts, so a run plays identically with it off.
 */

/** Who started a chain: the player's own meal or press, a helper's meal, or a timer-driven effect. */
/** The parts of a creature the log reads. */
export type ProcBody = Pick<Creature, "id" | "r">;

export type ProcRoot = "player" | "helper" | "passive";

/** Where one effect came from. Depth 0 is the player's action; each derived effect adds one. */
export interface Prov {
  card: string;
  depth: number;
  root: ProcRoot;
}

/**
 * Everything that has ever shrunk one body: its first root, every card family and root that
 * touched it, and the deepest link. A later effect adds to the history and never replaces it.
 */
export interface Ancestry {
  firstRoot: ProcRoot;
  roots: Set<ProcRoot>;
  families: Set<string>;
  depth: number;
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
  /** Share of a body's mass at the start of the trailing window that secondary effects may remove. */
  shrinkCapMass: 0.25,
} as const;

/** Effects that fire on their own clock, not on a player action. */
const PASSIVE: ReadonlySet<string> = new Set(["aura"]);

/**
 * A true trailing window of mass lost by one body: every loss inside the last `windowS` of sim
 * time counts, measured against the body's mass just before the oldest of them.
 */
export class TrailingLoss {
  private readonly losses: Array<{ t: number; before: number; lost: number }> = [];

  constructor(private readonly windowS: number) {}

  /** Records a loss at `t` and returns the share of window-start mass lost in the trailing window. */
  add(t: number, before: number, after: number): number {
    this.losses.push({ t, before, lost: Math.max(0, before - after) });
    this.prune(t);
    const start = this.losses[0].before;
    return start > 0 ? this.sum() / start : 0;
  }

  /** Mass a body of mass `mass` may still lose at `t` before the window holds `cap` of its start mass. */
  room(t: number, mass: number, cap: number): number {
    this.prune(t);
    const start = this.losses.length > 0 ? this.losses[0].before : mass;
    return Math.max(0, cap * start - this.sum());
  }

  private prune(t: number): void {
    while (this.losses.length > 0 && t - this.losses[0].t > this.windowS) {
      this.losses.shift();
    }
  }

  private sum(): number {
    let s = 0;
    for (const l of this.losses) {
      s += l.lost;
    }
    return s;
  }
}

interface Meal {
  ancestry?: Ancestry;
  root: ProcRoot;
  depth: number;
  firstPounce: boolean;
  big: boolean;
}

interface Body {
  window: TrailingLoss;
  over: boolean;
}

/** One phase's tallies. */
interface Book {
  cards: Map<string, Tally>;
  chainRule: Tally;
  meals: Tally;
  depth: Tally;
  shadow: Tally;
}

export interface ProcSnapshot {
  cards: Record<string, Tally>;
  /** Each Chain roll classified by the proposed rule (noHelper, noKid, notEligible, firstPounce, big), and the rule-eligible rolls that won. */
  chainRule: Tally;
  meals: Tally;
  depth: Tally;
  shadow: Tally;
}

function bump(t: Tally, key: string, n = 1): void {
  t[key] = (t[key] ?? 0) + n;
}

function mealsOf(b: Book): Tally {
  return b.meals;
}

function chainRuleOf(b: Book): Tally {
  return b.chainRule;
}

function newBook(): Book {
  return { cards: new Map(), chainRule: {}, meals: {}, depth: {}, shadow: {} };
}

function snap(b: Book): ProcSnapshot {
  return {
    cards: Object.fromEntries([...b.cards].map(([k, v]) => [k, { ...v }])),
    chainRule: { ...b.chainRule },
    meals: { ...b.meals },
    depth: { ...b.depth },
    shadow: { ...b.shadow },
  };
}

export class ProcLog {
  private readonly all = newBook();
  private readonly feedBook = newBook();
  /** True while the stage is in its feed; the sim sets it each step. */
  feed = true;
  private readonly ancestry = new Map<number, Ancestry>();
  private readonly bodies = new Map<number, Body>();
  private readonly virions = new WeakMap<VirionState, Prov>();
  private meal: Meal | undefined;
  private hitBy: Prov | undefined;
  private pounceDash = -1;

  constructor(readonly enabled = true) {}

  private bump(key: (b: Book) => Tally, k: string, n = 1): void {
    bump(key(this.all), k, n);
    if (this.feed) {
      bump(key(this.feedBook), k, n);
    }
  }

  private cardBump(card: string, k: string, n = 1): void {
    for (const b of this.feed ? [this.all, this.feedBook] : [this.all]) {
      let t = b.cards.get(card);
      if (!t) {
        t = {};
        b.cards.set(card, t);
      }
      bump(t, k, n);
    }
  }

  /** What has shrunk a body so far, if anything. */
  ancestryOf(id: number): Ancestry | undefined {
    return this.ancestry.get(id);
  }

  /** A meal starts resolving; `dash` is the run's DASH count, so one DASH's first pounce is known. */
  beginMeal(
    c: ProcBody,
    helper: boolean,
    pulled: boolean,
    pounce: boolean,
    dash: number,
    preR: number,
  ): void {
    if (!this.enabled) {
      return;
    }
    const ancestry = this.ancestry.get(c.id);
    const root: ProcRoot = helper ? "helper" : "player";
    const firstPounce = pounce && this.pounceDash !== dash;
    if (firstPounce) {
      this.pounceDash = dash;
    }
    const big = c.r >= PROC_RULES.bigMeal * preR;
    this.meal = { ancestry, root, depth: ancestry ? ancestry.depth : 0, firstPounce, big };
    this.bump(mealsOf, root);
    if (pulled) {
      this.bump(mealsOf, "pulled");
    }
    if (pounce) {
      this.bump(mealsOf, "pounce");
    }
    if (firstPounce) {
      this.bump(mealsOf, "firstPounce");
    }
    if (big && !helper) {
      this.bump(mealsOf, "big");
    }
    if (ancestry) {
      for (const family of ancestry.families) {
        this.bump(mealsOf, `from:${family}`);
        this.cardBump(family, "meals");
      }
    }
  }

  endMeal(): void {
    this.meal = undefined;
  }

  /** Chain Lysis rolled on the meal now resolving: `won` is the roll; the burst reports itself. */
  chainRoll(won: boolean): void {
    const m = this.meal;
    if (!this.enabled || !m) {
      return;
    }
    let rule: string;
    if (m.root !== "player") {
      rule = "noHelper";
    } else if (m.ancestry?.families.has("chain")) {
      rule = "noKid";
    } else if (!m.firstPounce && !m.big) {
      rule = "notEligible";
    } else {
      rule = m.firstPounce ? "firstPounce" : "big";
    }
    this.cardBump("chain", "rolls");
    this.bump(chainRuleOf, rule);
    if (won) {
      this.cardBump("chain", "won");
      if (rule === "firstPounce" || rule === "big") {
        this.bump(chainRuleOf, "won");
      }
    }
  }

  /** A won Chain roll launched nothing: `reason` names what stopped it. */
  burstBlocked(reason: string): void {
    if (this.enabled) {
      this.cardBump("chain", `blocked:${reason}`);
    }
  }

  /** Outgrowth Rush primed toward a cell: one your own growth turned edible, or one a shrink did. */
  rushPrime(assisted: boolean): void {
    if (this.enabled) {
      this.cardBump("rush", assisted ? "primeAssisted" : "primeNatural");
    }
  }

  /** Phagocyte Pup claimed a newly edible cell, from a shrink or from your own outgrowth. */
  pupClaim(shrunk: boolean): void {
    if (this.enabled) {
      this.cardBump("pup", "claims");
      this.cardBump("pup", shrunk ? "claimsShrunk" : "claimsGrew");
    }
  }

  /** First-sight trial: the pup marked a remembered flip on first sight; then the pup ate it, or you did (an assist). */
  pupSight(): void {
    if (this.enabled) {
      this.cardBump("pup", "sight");
    }
  }

  pupSightEat(): void {
    if (this.enabled) {
      this.cardBump("pup", "sightEats");
    }
  }

  pupSightAssist(): void {
    if (this.enabled) {
      this.cardBump("pup", "sightAssists");
    }
  }

  /** The pup went for its claim after your head start. */
  pupGo(): void {
    if (this.enabled) {
      this.cardBump("pup", "go");
    }
  }

  /** The pup ate its claim. */
  pupEat(): void {
    if (this.enabled) {
      this.cardBump("pup", "eats");
    }
  }

  /** A claim the pup lost: you ate it, it was gone or no longer safe, or a newer claim replaced it. */
  pupLost(reason: "player" | "gone" | "unsafe" | "replaced"): void {
    if (this.enabled) {
      this.cardBump("pup", `lost:${reason}`);
    }
  }

  /** The unpaid spring toward a DASH's first bite. */
  pupSpring(): void {
    if (this.enabled) {
      this.cardBump("pup", "springs");
    }
  }

  /** Spotter: you bit the mark inside your head start and the meal paid the pup's bonus. */
  pupSpot(gain: number): void {
    if (this.enabled) {
      this.cardBump("pup", "spots");
      this.cardBump("pup", "spotGain", gain);
    }
  }

  /** The scrap trial paid the pup's scrap. */
  pupScrap(gain: number): void {
    if (this.enabled) {
      this.cardBump("pup", "scraps");
      this.cardBump("pup", "scrapGain", gain);
    }
  }

  /** Hive: a trip sent (with or without a pounce), its catches, why it turned back, and whether it paid or was aborted. */
  hive(k: string, n = 1): void {
    if (this.enabled) {
      this.cardBump("hive", k, n);
    }
  }

  /**
   * Lysogeny: a host planted (or declined as unsafe), ripened (on or off screen), opened (ripe and swum clear, on or
   * off screen), cashed (with the seconds from ripening and from opening, and your distance in radii at ripening),
   * settled at a phase boundary, or lost on death.
   */
  lysogeny(k: string, n = 1): void {
    if (this.enabled) {
      this.cardBump("lysogeny", k, n);
    }
  }

  /**
   * Weave: passes verified or rejected (and why), by kind; bridges earned, unused, used to hold a streak, and how
   * each hold ended (kept by a meal or another refresh, or lost at the cap) with the seconds it held.
   */
  weave(k: string, n = 1): void {
    if (this.enabled) {
      this.cardBump("weave", k, n);
    }
  }

  /** Budding: a bud left at a DASH's takeoff, a cell it caught, its paid return, or a bud lost with what it carried. */
  bud(k: "spawns" | "catches" | "returns" | "lost", n = 1): void {
    if (this.enabled) {
      this.cardBump("budding", k, n);
    }
  }

  /** Lytic Payload rippled from a big meal and flipped this many cells. */
  payloadRipple(flipped: number): void {
    if (this.enabled) {
      this.cardBump("payload", "ripple");
      this.cardBump("payload", "flipped", flipped);
    }
  }

  /** Singularity's meal counter advanced on the meal now resolving. */
  /** A meal a Chain virion turned edible: it does not charge the next Singularity. */
  singularityChainSkip(): void {
    if (this.enabled) {
      this.cardBump("singularity", "chainSkip");
    }
  }

  /** A meal a Chain virion hit that its hit did not turn edible (already edible, or still too big): it does not charge the next Singularity either. */
  singularityChainHit(): void {
    if (this.enabled) {
      this.cardBump("singularity", "chainHit");
    }
  }

  singularityCharge(): void {
    const m = this.meal;
    if (!this.enabled || !m) {
      return;
    }
    this.cardBump("singularity", "charge");
    if (m.root !== "player") {
      this.cardBump("singularity", "chargeHelper");
    }
  }

  /** Singularity pulled `count` bodies. */
  pull(count: number): void {
    if (!this.enabled) {
      return;
    }
    this.cardBump("singularity", "pulls");
    this.cardBump("singularity", "pulled", count);
  }

  /** Chain Lysis launched these virions (`wanted` before the live cap) from the meal now resolving. */
  burst(launched: ReadonlyArray<VirionState>, wanted: number): void {
    if (!this.enabled) {
      return;
    }
    const m = this.meal;
    const prov: Prov = { card: "chain", depth: (m?.depth ?? 0) + 1, root: m?.root ?? "player" };
    for (const v of launched) {
      this.virions.set(v, prov);
    }
    this.cardBump("chain", "launched");
    this.cardBump("chain", "virions", launched.length);
    if (launched.length < wanted) {
      this.cardBump("chain", "trimmed:maxLive");
    }
    this.bump((b) => b.depth, `chain:${prov.depth}`);
    if (prov.depth > PROC_RULES.depthCap) {
      this.bump((b) => b.shadow, "overDepth");
    }
  }

  /** A virion is about to strike; the shrink that follows inherits its parentage. */
  virionHit(v: VirionState): void {
    if (this.enabled) {
      this.hitBy = this.virions.get(v);
    }
  }

  private mark(id: number, prov: Prov): void {
    const a = this.ancestry.get(id);
    if (!a) {
      this.ancestry.set(id, {
        firstRoot: prov.root,
        roots: new Set([prov.root]),
        families: new Set([prov.card]),
        depth: prov.depth,
      });
      return;
    }
    a.roots.add(prov.root);
    a.families.add(prov.card);
    a.depth = Math.max(a.depth, prov.depth);
  }

  /** A body lost mass to a mutation effect (`massBefore` and `massAfter` are r²). */
  shrink(c: ProcBody, source: string, massBefore: number, massAfter: number, time: number): void {
    if (!this.enabled) {
      return;
    }
    const prov: Prov =
      source === "chain" && this.hitBy
        ? this.hitBy
        : { card: source, depth: 1, root: PASSIVE.has(source) ? "passive" : "player" };
    this.hitBy = undefined;
    this.mark(c.id, prov);
    this.cardBump(source, "hits");
    this.bump((b) => b.depth, `d${prov.depth}`);
    if (prov.depth > PROC_RULES.depthCap) {
      this.bump((b) => b.shadow, "overDepth");
    }
    this.window(c.id, massBefore, massAfter, time);
  }

  /** Toxin Aura drained a body this frame. */
  drain(c: ProcBody, massBefore: number, massAfter: number, time: number): void {
    if (!this.enabled) {
      return;
    }
    if (!this.ancestry.get(c.id)?.families.has("aura")) {
      this.cardBump("aura", "bodies");
    }
    this.mark(c.id, { card: "aura", depth: 1, root: "passive" });
    this.window(c.id, massBefore, massAfter, time);
  }

  private window(id: number, massBefore: number, massAfter: number, time: number): void {
    let b = this.bodies.get(id);
    if (!b) {
      b = { window: new TrailingLoss(PROC_RULES.shrinkWindowS), over: false };
      this.bodies.set(id, b);
    }
    const share = b.window.add(time, massBefore, massAfter);
    if (share > PROC_RULES.shrinkCapMass) {
      if (!b.over) {
        b.over = true;
        this.bump((k) => k.shadow, "overShrink");
      }
    } else {
      b.over = false;
    }
  }

  /** A body left play; its history goes with it. */
  forget(id: number): void {
    this.ancestry.delete(id);
    this.bodies.delete(id);
  }

  /** The whole stage so far. */
  snapshot(): ProcSnapshot {
    return snap(this.all);
  }

  /** The feed phase only. */
  feedSnapshot(): ProcSnapshot {
    return snap(this.feedBook);
  }
}
