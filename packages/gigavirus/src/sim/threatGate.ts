import type { Steer } from "./behaviors.ts";
import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { huntersAllowed } from "./dishPressure.ts";
import type { HitCredit, SimEvent } from "./events.ts";
import { len } from "./math.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, HunterSlots, SpeciesDef, ViewRect, ViewZone } from "./types.ts";

export interface ThreatPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alive: boolean;
}

export interface ThreatHost {
  time: number;
  view: ViewRect;
  zones: ReadonlyArray<ViewZone>;
  arenaR: number;
  player: ThreatPlayer;
  edibleR: number;
  topSpeed: number;
  reversal: number;
  progress: number;
  graceR: number;
  active: boolean;
  armed: boolean;
  bossOwns(id: number): boolean;
  debuted?: ReadonlySet<string>;
  creatures: ReadonlyArray<Creature>;
  byId(id: number): Creature | undefined;
  spawn(def: SpeciesDef, x: number, y: number, r: number): Creature;
  emit(e: SimEvent): void;
  flowAt(x: number, y: number, out: Vec2): Vec2;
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

export const RAIL_CREDIT = {
  cap: 0.35,
  gap: 24 / 390,
} as const;

export interface CueCredit {
  cue: "visible" | "edge";
  creditMs: number;
  needMs: number;
  visibleMs: number;
  railMs: number;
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

export function railPoint(v: ViewRect, x: number, y: number): Vec2 {
  const cx = v.x + v.w / 2;
  const cy = v.y + v.h / 2;
  const dx = x - cx;
  const dy = y - cy;
  const kx = Math.abs(dx) > 1e-6 ? v.w / 2 / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ky = Math.abs(dy) > 1e-6 ? v.h / 2 / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const k = Math.min(kx, ky, 1);
  return { x: cx + dx * k, y: cy + dy * k };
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
  private readonly leadAt = new Map<number, number>();
  private readonly clear = new Set<number>();
  private readonly marks: Array<{ id: number; x: number; y: number }> = [];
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
    this.markClear(host, reader);
    for (const c of host.creatures) {
      if (!c.alive) {
        continue;
      }
      if (!this.watches(c, host, reader)) {
        this.drop(c.id);
        this.born.delete(c.id);
        continue;
      }
      const sight = reader.sight(c, host);
      if (sight === "seen") {
        if (c.age <= this.numbers.bornAge && !this.owner.has(c.id) && !this.seen.has(c.id)) {
          this.born.add(c.id);
        }
        this.seen.add(c.id);
        this.cue.update(c.id, t, true);
        this.resume(this.bodyAt, c.id, t);
        this.resume(this.leadAt, c.id, t);
      } else {
        this.born.delete(c.id);
        const railed = sight === "hidden" && reader.railed(c, host);
        if (!railed) {
          this.drop(c.id);
        } else {
          this.cue.update(c.id, t, true);
          this.bodyAt.set(c.id, Number.POSITIVE_INFINITY);
          if (this.clear.has(c.id)) {
            this.resume(this.leadAt, c.id, t);
          } else {
            this.leadAt.set(c.id, Number.POSITIVE_INFINITY);
          }
        }
      }
      if (c.recycled && this.warned(c, t)) {
        c.recycled = false;
      }
    }
  }

  private markClear(host: ThreatHost, reader: ThreatReader): void {
    const v = host.view;
    const marks = this.marks;
    marks.length = 0;
    this.clear.clear();
    for (const c of host.creatures) {
      if (
        c.alive &&
        this.watches(c, host, reader) &&
        reader.sight(c, host) === "hidden" &&
        reader.railed(c, host)
      ) {
        const m = railPoint(v, c.x, c.y);
        marks.push({ id: c.id, x: m.x, y: m.y });
      }
    }
    const gap = RAIL_CREDIT.gap * Math.min(v.w, v.h);
    for (const a of marks) {
      if (
        !underControl(v, host.zones, a.x, a.y) &&
        !marks.some((b) => b !== a && len(b.x - a.x, b.y - a.y) < gap)
      ) {
        this.clear.add(a.id);
      }
    }
  }

  private resume(at: Map<number, number>, id: number, t: number): void {
    if (at.get(id) === Number.POSITIVE_INFINITY) {
      at.set(id, t);
    }
  }

  private drop(id: number): void {
    this.cue.forget(id);
    this.bodyAt.delete(id);
    this.leadAt.delete(id);
    this.seen.delete(id);
  }

  private since(at: Map<number, number>, id: number, t: number): number {
    const s = at.get(id);
    return s === undefined ? this.cue.age(id, t) : Math.max(0, t - s);
  }

  visibleAge(id: number, t: number): number {
    return this.since(this.bodyAt, id, t);
  }

  leadAge(id: number, t: number): number {
    return this.since(this.leadAt, id, t);
  }

  railCredit(): number {
    return RAIL_CREDIT.cap;
  }

  credited(id: number, t: number): number {
    return Math.min(this.leadAge(id, t), this.visibleAge(id, t) + this.railCredit());
  }

  credit(c: Creature, t: number): CueCredit {
    if (!this.seen.has(c.id)) {
      const edge = this.cue.age(c.id, t);
      return {
        cue: "edge",
        creditMs: Math.round(edge * 1000),
        needMs: Math.round(this.hidden * 1000),
        visibleMs: 0,
        railMs: Math.round(edge * 1000),
      };
    }
    const body = this.visibleAge(c.id, t);
    return {
      cue: "visible",
      creditMs: Math.round(this.credited(c.id, t) * 1000),
      needMs: Math.round(this.budget * 1000),
      visibleMs: Math.round(body * 1000),
      railMs: Math.round((this.leadAge(c.id, t) - body) * 1000),
    };
  }

  private watches(c: Creature, host: ThreatHost, reader: ThreatReader): boolean {
    return reader.tracked(c, host) && !host.bossOwns(c.id);
  }

  warned(c: Creature, t: number): boolean {
    if (!this.seen.has(c.id)) {
      return this.cue.age(c.id, t) >= this.hidden;
    }
    return this.credited(c.id, t) >= this.budget;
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
    this.bodyAt.clear();
    this.leadAt.clear();
    this.seen.clear();
    this.heldAt.clear();
    this.born.clear();
  }

  updateBudgets(reversal: number): void {
    this.budget = Math.max(this.numbers.visible, reactionBudget(reversal));
    this.hidden = Math.max(this.numbers.edge, hiddenBudget(reversal));
  }

  forget(id: number): void {
    this.drop(id);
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
