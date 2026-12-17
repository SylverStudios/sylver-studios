import type { Steer } from "./behaviors.ts";
import type { HitCredit } from "./events.ts";
import { len } from "./math.ts";
import { clearOfControls, CommitSlots, inView, ThreatGate, underControl } from "./threatGate.ts";
import type {
  CoverNumbers,
  RailSource,
  Sight,
  StageThreats,
  ThreatHost,
  ThreatReader,
} from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, HunterSlots } from "./types.ts";
import {
  cancelVeinTell,
  VEIN_LOCK,
  veinAttack,
  veinCommitted,
  veinTelling,
} from "./veinBehaviors.ts";
import { veinExitClear, veinReact, veinTell } from "./veinExit.ts";
import { VeinLanes } from "./veinLanes.ts";

export const VEIN_THREAT = {
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  seenBefore: 0.25,
  railScreens: 0.9,
  railClose: 0.1,
  railHorizon: 1.25,
  /** Volley groups reserved at their tell plus groups with a shot still alive; one per shooter. */
  volleys: 3,
  cancelRest: 0.6,
  readInset: 8,
  /** Unresolved reads by the player's size band: tells and pursuits in progress. */
  reads: [1, 2, 2, 2, 3],
  readEdges: [15, 22.5, 32.5, 47.5],
  /** Two attacks released this close together must share one swim response. */
  pairGap: VEIN_LOCK,
  /** Timing slack on that gap: a release lands up to one frame after its timer runs out. */
  pairSlack: 1 / 60,
  /** After a failed exit proof, the same body waits this long before it asks again. */
  proofRetry: 0.1,
} as const;

export const VEIN_SLOTS: HunterSlots = {
  huntersEarly: 2,
  huntersLate: 3,
  huntersLateAt: 0.25,
  alertGap: 0.3,
};

const COVER: CoverNumbers = { reach: 2, slack: 0.5, step: 0.05 };

export interface VeinThreatMetrics {
  heldBack: number;
  starts: number;
  cancelled: number;
  /** Close pairs proven at commitment, and those refused. */
  paired: number;
  pairRefused: number;
  /** Close pairs re-proven at a lock, and tells retimed there because the proof failed. */
  lockProofs: number;
  retimed: number;
}

/** A volley group: reserved at its tell, live from release until its last shot is gone. */
interface VolleyGroup {
  start: number;
  firedAt: number | undefined;
  shots: Set<number>;
}

interface Partner {
  c: Creature | undefined;
  start: number;
  telling: boolean;
}

const FLOW_A: Vec2 = { x: 0, y: 0 };
const FLOW_B: Vec2 = { x: 0, y: 0 };

export class VeinThreats implements StageThreats, ThreatReader {
  readonly metrics: VeinThreatMetrics = {
    heldBack: 0,
    starts: 0,
    cancelled: 0,
    paired: 0,
    pairRefused: 0,
    lockProofs: 0,
    retimed: 0,
  };
  readonly gate: ThreatGate = new ThreatGate(
    {
      visible: VEIN_THREAT.visibleBudget,
      edge: VEIN_THREAT.edgeBudget,
      bornAge: -1,
      heldGap: VEIN_THREAT.heldGap,
    },
    this.metrics,
  );
  readonly lanes = new VeinLanes();
  private readonly slots = new CommitSlots(VEIN_SLOTS);
  private readonly tells = new Map<number, number>();
  private readonly full = new Map<number, number>();
  private readonly groups = new Map<number, VolleyGroup>();
  private readonly released = new Map<number, number>();
  private readonly retryAt = new Map<number, number>();
  private recuedAt = Number.NEGATIVE_INFINITY;

  get budget(): number {
    return this.gate.budget;
  }

  get hidden(): number {
    return this.gate.hidden;
  }

  update(host: ThreatHost, _dt: number): void {
    this.gate.update(host, this);
    this.trackFull(host);
    this.trackGroups(host);
    this.watchTells(host);
    this.lanes.update(host);
  }

  guide(c: Creature, host: ThreatHost, out: Steer): void {
    this.lanes.guide(c, host, out);
  }

  tracked(c: Creature, host: ThreatHost): boolean {
    return c.species.hazard || (c.r >= host.edibleR && c.species.spawnWeight > 0);
  }

  sight(c: Creature, host: ThreatHost): Sight {
    const v = host.view;
    if (c.x < v.x || c.x > v.x + v.w || c.y < v.y || c.y > v.y + v.h) {
      return "hidden";
    }
    return underControl(v, host.zones, c.x, c.y) ? "covered" : "seen";
  }

  railed(c: Creature, host: ThreatHost): boolean {
    const v = host.view;
    const ex = Math.max(v.x - c.x, 0, c.x - (v.x + v.w));
    const ey = Math.max(v.y - c.y, 0, c.y - (v.y + v.h));
    const out = len(ex, ey) - c.r;
    if (out > Math.max(v.w, v.h) * VEIN_THREAT.railScreens) {
      return false;
    }
    const p = host.player;
    const fp = host.flowAt(p.x, p.y, FLOW_A);
    const closing = this.closing(c, host, p.vx + fp.x, p.vy + fp.y);
    return (
      closing >= host.topSpeed * VEIN_THREAT.railClose && out < closing * VEIN_THREAT.railHorizon
    );
  }

  incoming(_c: Creature, _host: ThreatHost): boolean {
    return true;
  }

  allowHit(c: Creature, host: ThreatHost): boolean {
    return this.gate.allowHit(c, host, this);
  }

  credit(c: Creature, host: ThreatHost): HitCredit {
    return this.gate.credit(c, host);
  }

  admitAlert(c: Creature, host: ThreatHost): boolean {
    const t = host.time;
    if (!this.slots.ready(t)) {
      return false;
    }
    if ((c.species.minProgress ?? 0) > 0 && host.debuted && !host.debuted.has(c.species.id)) {
      return false;
    }
    const since = this.full.get(c.id);
    if (since === undefined || t - since < VEIN_THREAT.seenBefore || !this.fullySeen(c, host)) {
      return false;
    }
    const p = c.species.params;
    if (!clearOfControls(c, p.alertTime ?? p.windup ?? 0.75, host, COVER)) {
      return false;
    }
    const shooter = c.species.behavior === "shooter";
    if (shooter && (this.groups.size >= VEIN_THREAT.volleys || this.groups.has(c.id))) {
      return false;
    }
    if (!this.slots.room(this.live(host), host.progress)) {
      return false;
    }
    if (this.openReads(host) >= VEIN_THREAT.reads[VeinThreats.band(host.player.r)]) {
      return false;
    }
    if (t < (this.retryAt.get(c.id) ?? Number.NEGATIVE_INFINITY)) {
      return false;
    }
    if (this.partners(c.id, t + veinTell(c), host).length > 0) {
      if (!veinExitClear(host, veinReact(host), c)) {
        this.metrics.pairRefused++;
        this.retryAt.set(c.id, t + VEIN_THREAT.proofRetry);
        return false;
      }
      this.metrics.paired++;
    }
    this.slots.take(t);
    this.tells.set(c.id, t);
    if (shooter) {
      this.groups.set(c.id, { start: t, firedAt: undefined, shots: new Set() });
    }
    this.metrics.starts++;
    return true;
  }

  /**
   * As a tell enters its last .40 s: a lunge or volley freezes its aim there, a pursuit's
   * alert keeps tracking. When another body's attack lands
   * within the pair gap of this one, both must still be beatable by one swim response
   * from the newest cue; if not, the newest tell is retimed (cancelled to come again).
   */
  lockTell(c: Creature, host: ThreatHost): boolean {
    const start = this.tells.get(c.id);
    if (start === undefined) {
      return true;
    }
    const t = host.time;
    const release = t + Math.max(0, c.timer);
    for (;;) {
      const close = this.partners(c.id, release, host);
      if (close.length === 0) {
        break;
      }
      this.metrics.lockProofs++;
      const newest = Math.max(start, ...close.map((q) => q.start));
      if (veinExitClear(host, Math.max(0, veinReact(host) - (t - newest)))) {
        break;
      }
      let latest: Partner | undefined;
      for (const q of close) {
        if (q.telling && q.c && q.start > start && (!latest || q.start > latest.start)) {
          latest = q;
        }
      }
      this.metrics.retimed++;
      if (!latest?.c) {
        this.cancel(c, host, "blocked");
        return false;
      }
      this.cancel(latest.c, host, "blocked");
    }
    host.emit({ type: "attackLock", id: c.id });
    return true;
  }

  railSources(host: ThreatHost): Array<RailSource> {
    return this.gate.railSources(host, this, (c) => (c.species.hazard ? "volley" : "mother"));
  }

  recue(time: number): void {
    this.gate.recue(time);
    this.recuedAt = time;
    this.full.clear();
  }

  updateBudgets(reversal: number): void {
    this.gate.updateBudgets(reversal);
  }

  forget(id: number): void {
    this.lanes.forget(id);
    this.gate.forget(id);
    this.tells.delete(id);
    this.released.delete(id);
    this.retryAt.delete(id);
    this.full.delete(id);
    if (this.groups.get(id)?.firedAt === undefined) {
      this.groups.delete(id);
    }
  }

  private static band(r: number): number {
    let n = 0;
    while (n < VEIN_THREAT.readEdges.length && r >= VEIN_THREAT.readEdges[n]) {
      n++;
    }
    return n;
  }

  /** Tells not yet released, and pursuits still running. */
  private openReads(host: ThreatHost): number {
    let n = 0;
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      const a = c?.alive ? veinAttack(c) : undefined;
      if (a && (a.telling || a.kind === "chase")) {
        n++;
      }
    }
    return n;
  }

  /** Other bodies' attacks whose release lands within the pair gap of `release`. */
  private partners(id: number, release: number, host: ThreatHost): Array<Partner> {
    const t = host.time;
    const out: Array<Partner> = [];
    for (const [oid, start] of this.tells) {
      const o = oid === id ? undefined : host.byId(oid);
      const a = o?.alive ? veinAttack(o) : undefined;
      if (!a) {
        continue;
      }
      const at = a.telling ? t + a.left : (this.released.get(oid) ?? t);
      if (Math.abs(at - release) < VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack) {
        out.push({ c: o, start, telling: a.telling });
      }
    }
    for (const [oid, g] of this.groups) {
      if (
        oid !== id &&
        g.firedAt !== undefined &&
        Math.abs(g.firedAt - release) < VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack
      ) {
        out.push({ c: undefined, start: g.start, telling: false });
      }
    }
    return out;
  }

  private closing(c: Creature, host: ThreatHost, pvx: number, pvy: number): number {
    const p = host.player;
    const fc = host.flowAt(c.x, c.y, FLOW_B);
    const k = c.species.flowFactor ?? 1;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    return ((c.vx + fc.x * k - pvx) * dx + (c.vy + fc.y * k - pvy) * dy) / d;
  }

  releaseTell(c: Creature, host: ThreatHost): boolean {
    if (this.unread(c, host, this.tells.get(c.id))) {
      this.cancel(c, host);
      return false;
    }
    this.released.set(c.id, host.time);
    const g = this.groups.get(c.id);
    if (g && g.firedAt === undefined) {
      g.firedAt = host.time;
    }
    return true;
  }

  private fullySeen(c: Creature, host: ThreatHost): boolean {
    return (
      inView(host.view, c.x, c.y, c.r, VEIN_THREAT.readInset) &&
      !underControl(host.view, host.zones, c.x, c.y, c.r)
    );
  }

  private readable(c: Creature, host: ThreatHost): boolean {
    return inView(host.view, c.x, c.y, 0, VEIN_THREAT.readInset) && this.sight(c, host) === "seen";
  }

  private unread(c: Creature, host: ThreatHost, start: number | undefined): boolean {
    return (
      start === undefined ||
      start <= this.recuedAt ||
      !host.active ||
      !host.player.alive ||
      c.stun > 0 ||
      c.r < host.edibleR ||
      !this.readable(c, host)
    );
  }

  private cancel(c: Creature, host: ThreatHost, reason?: "blocked"): void {
    if (cancelVeinTell(c, VEIN_THREAT.cancelRest)) {
      this.metrics.cancelled++;
      host.emit(
        reason ? { type: "tellCancel", id: c.id, reason } : { type: "tellCancel", id: c.id },
      );
    }
    this.tells.delete(c.id);
    this.unreserve(c.id);
  }

  private abandon(c: Creature, host: ThreatHost): void {
    c.telegraph = 0;
    c.telegraphKind = 0;
    c.alert = 0;
    this.metrics.cancelled++;
    host.emit({ type: "tellCancel", id: c.id });
    this.unreserve(c.id);
  }

  private unreserve(id: number): void {
    if (this.groups.get(id)?.firedAt === undefined) {
      this.groups.delete(id);
    }
  }

  private trackFull(host: ThreatHost): void {
    const t = host.time;
    for (const c of host.creatures) {
      if (!c.alive || c.species.hazard || !this.tracked(c, host)) {
        this.full.delete(c.id);
        continue;
      }
      if (this.fullySeen(c, host)) {
        if (!this.full.has(c.id)) {
          this.full.set(c.id, t);
        }
      } else {
        this.full.delete(c.id);
      }
    }
  }

  private trackGroups(host: ThreatHost): void {
    for (const c of host.creatures) {
      if (!c.alive || !c.species.hazard || c.parentId === 0) {
        continue;
      }
      if (this.gate.ownerOf(c.id) === undefined) {
        this.gate.adopt(c.id, c.parentId, this.tells.get(c.parentId));
      }
      const g = this.groups.get(c.parentId);
      if (g?.firedAt !== undefined) {
        g.shots.add(c.id);
      }
    }
    for (const [id, g] of this.groups) {
      if (g.firedAt === undefined) {
        continue;
      }
      for (const s of g.shots) {
        if (!host.byId(s)?.alive) {
          g.shots.delete(s);
        }
      }
      if (g.shots.size === 0 && host.time > g.firedAt) {
        this.groups.delete(id);
      }
    }
  }

  private watchTells(host: ThreatHost): void {
    for (const [id, start] of this.tells) {
      const c = host.byId(id);
      if (!c || !c.alive) {
        this.tells.delete(id);
        this.released.delete(id);
        this.unreserve(id);
        continue;
      }
      if (veinTelling(c)) {
        if (this.unread(c, host, start)) {
          this.cancel(c, host);
        }
      } else if (veinCommitted(c) || this.groups.get(id)?.firedAt !== undefined) {
        if (!this.released.has(id)) {
          this.released.set(id, host.time);
        }
      } else {
        if (!this.released.delete(id)) {
          this.abandon(c, host);
        }
        this.tells.delete(id);
      }
    }
  }

  private live(host: ThreatHost): number {
    let n = 0;
    for (const g of this.groups.values()) {
      if (g.firedAt !== undefined) {
        n++;
      }
    }
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      if (c?.alive && c.r >= host.edibleR && veinCommitted(c)) {
        n++;
      }
    }
    return n;
  }
}
