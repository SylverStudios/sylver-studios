import type { Steer } from "./behaviors.ts";
import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { huntersAllowed } from "./dishPressure.ts";
import type { HitCredit, SimEvent } from "./events.ts";
import { len } from "./math.ts";
import type { PlayerBody } from "./player.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, HunterSlots, SpeciesDef, ViewRect, ViewZone } from "./types.ts";

export interface ThreatPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alive: boolean;
  lunge?: number;
  dash?: boolean;
  /** The stick she is holding now, which a reaction keeps until it ends. */
  moveX?: number;
  moveY?: number;
  flowX?: number;
  flowY?: number;
}

export interface ThreatHost {
  time: number;
  view: ViewRect;
  zones: ReadonlyArray<ViewZone>;
  arenaR: number;
  player: ThreatPlayer;
  edibleR: number;
  topSpeed: number;
  /** The base top speed hostile pursuits and antibodies are scaled from, and the run's creature speed. */
  baseTop?: number;
  creatureSpeed?: number;
  /** How many seconds each unit of a hazard's `lifetime` lasts this run (Resistance 5 stretches it). */
  hazardLife?: number;
  /** Area she gains per unit area of an ordinary meal now, before Frenzy. */
  mealGain?: number;
  reversal: number;
  progress: number;
  graceR: number;
  active: boolean;
  armed: boolean;
  touch?: boolean;
  bossOwns(id: number): boolean;
  debuted?: ReadonlySet<string>;
  /** Whether a class's first tell may start now, clear of the last announcement. */
  firstTellClear?(speciesId: string): boolean;
  unannounced?(speciesId: string): boolean;
  /** When a staged class was announced, for the beat before its first attack. */
  debutAt?(speciesId: string): number | undefined;
  /** The announced example of a staged class while its first read is still owed to it. */
  firstExample?(speciesId: string): number | undefined;
  /** A body that must not threaten yet: no attack, alert or pull is admitted for it. */
  calm?(c: Creature): boolean;
  /** A body that has shown no danger yet: no warning is banked while it stays quiet. */
  quiet?(c: Creature): boolean;
  /** A swimmer drawn nowhere until its callout; the gate banks no warning for it. */
  veiled?(c: Creature): boolean;
  creatures: ReadonlyArray<Creature>;
  byId(id: number): Creature | undefined;
  spawn(def: SpeciesDef, x: number, y: number, r: number): Creature;
  emit(e: SimEvent): void;
  flowAt(x: number, y: number, out: Vec2): Vec2;
  steer?(body: PlayerBody, moveX: number, moveY: number, dt: number): void;
}

export type Sight = "seen" | "covered" | "hidden";

export interface ThreatReader {
  tracked(c: Creature, host: ThreatHost): boolean;
  sight(c: Creature, host: ThreatHost): Sight;
  railed(c: Creature, host: ThreatHost): boolean;
  incoming(c: Creature, host: ThreatHost): boolean;
}

export type RailKind = "mother" | "volley" | "sweep";

export interface RailSource {
  id: number;
  x: number;
  y: number;
  kind: RailKind;
  heading: number;
}

export interface GateNumbers {
  visible: number;
  edge: number;
  bornAge: number;
  heldGap: number;
}

export interface CoverNumbers {
  reach: number;
  slack: number;
  step: number;
}

export interface StageThreats {
  readonly gate: ThreatGate;
  update(host: ThreatHost, dt: number): void;
  allowHit(c: Creature, host: ThreatHost): boolean;
  admitAlert?(c: Creature, host: ThreatHost): boolean;
  lockTell?(c: Creature, host: ThreatHost): boolean;
  holdLock?(c: Creature, host: ThreatHost): boolean;
  releaseTell?(c: Creature, host: ThreatHost): boolean;
  credit?(c: Creature, host: ThreatHost): HitCredit;
  guide?(c: Creature, host: ThreatHost, out: Steer): void;
  railSources(host: ThreatHost): Array<RailSource>;
  recue(time: number): void;
  updateBudgets(reversal: number): void;
  forget(id: number): void;
}

export function inView(v: ViewRect, x: number, y: number, r: number, inset = 0): boolean {
  return (
    x - r > v.x + inset &&
    x + r < v.x + v.w - inset &&
    y - r > v.y + inset &&
    y + r < v.y + v.h - inset
  );
}

export function touchesView(v: ViewRect, x: number, y: number, r: number): boolean {
  return x + r > v.x && x - r < v.x + v.w && y + r > v.y && y - r < v.y + v.h;
}

export function underControl(
  v: ViewRect,
  zones: ReadonlyArray<ViewZone>,
  x: number,
  y: number,
  r = 0,
): boolean {
  return zones.some((z) => len(x - v.x - z.x * v.w, y - v.y - z.y * v.h) < z.r * v.w + r);
}

export function clearOfControls(
  c: Creature,
  tell: number,
  host: ThreatHost,
  n: CoverNumbers,
): boolean {
  if (host.zones.length === 0) {
    return true;
  }
  const v = host.view;
  const p = host.player;
  const sp = len(p.vx, p.vy);
  const k = sp > host.topSpeed ? host.topSpeed / sp : 1;
  const steps = Math.ceil(tell / n.step);
  for (let i = 0; i <= steps; i++) {
    const tau = (tell * i) / steps;
    const x = c.x - p.vx * k * tau;
    const y = c.y - p.vy * k * tau;
    const keep = c.r * n.reach + n.slack * host.topSpeed * tau;
    for (const z of host.zones) {
      if (len(x - v.x - z.x * v.w, y - v.y - z.y * v.h) < z.r * v.w + keep) {
        return false;
      }
    }
  }
  return true;
}

export class ThreatGate {
  readonly cue = new CueClock();
  private readonly bodyAt = new Map<number, number>();
  private readonly railS = new Map<number, number>();
  private readonly streakAt = new Map<number, number>();
  private readonly onRail = new Set<number>();
  private lastT = Number.NEGATIVE_INFINITY;
  readonly seen = new Set<number>();
  readonly born = new Set<number>();
  private readonly heldAt = new Map<number, number>();
  private readonly owner = new Map<number, number>();
  private resumedAt = Number.NEGATIVE_INFINITY;
  readonly numbers: GateNumbers;
  private readonly counts: { heldBack: number };
  budget: number;
  hidden: number;

  constructor(numbers: GateNumbers, counts: { heldBack: number }) {
    this.numbers = numbers;
    this.counts = counts;
    this.budget = numbers.visible;
    this.hidden = numbers.edge;
  }

  get resumed(): number {
    return this.resumedAt;
  }

  update(host: ThreatHost, reader: ThreatReader): void {
    const t = host.time;
    for (const c of host.creatures) {
      if (!c.alive) {
        continue;
      }
      if (!this.watches(c, host, reader)) {
        this.cue.forget(c.id);
        this.seen.delete(c.id);
        this.born.delete(c.id);
        this.unstreak(c.id);
        continue;
      }
      const sight = reader.sight(c, host);
      if (sight === "seen") {
        if (c.age <= this.numbers.bornAge && !this.owner.has(c.id) && !this.seen.has(c.id)) {
          this.born.add(c.id);
        }
        this.seen.add(c.id);
        this.cue.update(c.id, t, true);
        this.streak(c.id, t, false);
      } else {
        this.born.delete(c.id);
        const railed = sight === "hidden" && reader.railed(c, host);
        this.cue.update(c.id, t, railed);
        if (railed) {
          this.streak(c.id, t, true);
        } else {
          this.unstreak(c.id);
        }
      }
      if (c.recycled && this.warned(c, t)) {
        c.recycled = false;
      }
    }
    this.lastT = t;
  }

  private streak(id: number, t: number, railed: boolean): void {
    const rail = this.railS.get(id);
    if (rail === undefined) {
      this.railS.set(id, 0);
      this.streakAt.set(id, t);
    } else if (this.onRail.has(id)) {
      this.railS.set(id, rail + t - this.lastT);
    }
    if (railed) {
      this.onRail.add(id);
      this.bodyAt.delete(id);
    } else {
      this.onRail.delete(id);
      if (!this.bodyAt.has(id)) {
        this.bodyAt.set(id, t);
      }
    }
  }

  private unstreak(id: number): void {
    this.bodyAt.delete(id);
    this.railS.delete(id);
    this.streakAt.delete(id);
    this.onRail.delete(id);
  }

  credit(c: Creature, host: ThreatHost): HitCredit {
    const t = host.time;
    const seen = this.seen.has(c.id);
    const body = this.bodyAt.get(c.id);
    const age = this.cue.age(c.id, t);
    const owner = this.owner.get(c.id);
    const observed = t - (this.streakAt.get(c.id) ?? t);
    return {
      attackId: owner ?? 0,
      cue: seen ? "visible" : "edge",
      creditMs: Math.round(age * 1000),
      needMs: Math.round((seen ? this.budget : this.hidden) * 1000),
      visibleMs: body === undefined ? 0 : Math.round((t - body) * 1000),
      railMs: Math.round((this.railS.get(c.id) ?? 0) * 1000),
      inheritMs: owner === undefined ? 0 : Math.round(Math.max(0, age - observed) * 1000),
      reversalS: host.reversal,
    };
  }

  private watches(c: Creature, host: ThreatHost, reader: ThreatReader): boolean {
    return reader.tracked(c, host) && !host.bossOwns(c.id);
  }

  warned(c: Creature, t: number): boolean {
    return this.cue.age(c.id, t) >= (this.seen.has(c.id) ? this.budget : this.hidden);
  }

  age(id: number, t: number): number {
    return this.cue.age(id, t);
  }

  allowHit(c: Creature, host: ThreatHost, reader: ThreatReader): boolean {
    if (!host.armed) {
      return true;
    }
    const t = host.time;
    if (this.warned(c, t) || (!c.recycled && (this.born.has(c.id) || !reader.incoming(c, host)))) {
      return true;
    }
    return this.hold(c, host);
  }

  hold(c: Creature, host: ThreatHost): false {
    const t = host.time;
    const last = this.heldAt.get(c.id);
    if (last === undefined || t - last > this.numbers.heldGap) {
      this.counts.heldBack++;
      host.emit({ type: "heldBack", id: c.id, x: c.x, y: c.y, species: c.species.id });
    }
    this.heldAt.set(c.id, t);
    return false;
  }

  adopt(child: number, parent: number, since?: number): void {
    if (since !== undefined) {
      this.cue.start(child, Math.max(since, this.resumedAt));
      this.seen.add(child);
    }
    this.owner.set(child, parent);
  }

  ownerOf(id: number): number | undefined {
    return this.owner.get(id);
  }

  railSources(
    host: ThreatHost,
    reader: ThreatReader,
    kindOf: (c: Creature) => RailKind,
  ): Array<RailSource> {
    const out: Array<RailSource> = [];
    for (const c of host.creatures) {
      if (!c.alive || reader.sight(c, host) !== "hidden" || !this.watches(c, host, reader)) {
        continue;
      }
      if (!reader.railed(c, host)) {
        continue;
      }
      out.push({ id: c.id, x: c.x, y: c.y, kind: kindOf(c), heading: c.heading });
    }
    return out;
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.heldAt.clear();
    this.born.clear();
    this.bodyAt.clear();
    this.railS.clear();
    this.streakAt.clear();
    this.onRail.clear();
  }

  updateBudgets(reversal: number): void {
    this.budget = Math.max(this.numbers.visible, reactionBudget(reversal));
    this.hidden = Math.max(this.numbers.edge, hiddenBudget(reversal));
  }

  forget(id: number): void {
    this.cue.forget(id);
    this.unstreak(id);
    this.seen.delete(id);
    this.born.delete(id);
    this.heldAt.delete(id);
    this.owner.delete(id);
  }
}

export class CommitSlots {
  private readonly slots: HunterSlots;
  private last = Number.NEGATIVE_INFINITY;

  constructor(slots: HunterSlots) {
    this.slots = slots;
  }

  ready(t: number): boolean {
    return t - this.last >= this.slots.alertGap;
  }

  room(live: number, progress: number): boolean {
    return live < huntersAllowed(this.slots, progress);
  }

  take(t: number): void {
    this.last = t;
  }
}
