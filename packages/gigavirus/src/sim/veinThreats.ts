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
import { cancelVeinTell, veinCommitted, veinTelling } from "./veinBehaviors.ts";
import { VeinLanes } from "./veinLanes.ts";

export const VEIN_THREAT = {
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  seenBefore: 0.25,
  railScreens: 0.9,
  railClose: 0.1,
  railHorizon: 1.25,
  volleys: 1,
  cancelRest: 0.6,
  readInset: 8,
} as const;

export const VEIN_SLOTS: HunterSlots = {
  huntersEarly: 1,
  huntersLate: 2,
  huntersLateAt: 0.45,
  alertGap: 1.4,
};

const COVER: CoverNumbers = { reach: 2, slack: 0.5, step: 0.05 };

export interface VeinThreatMetrics {
  heldBack: number;
  starts: number;
  cancelled: number;
}

const FLOW_A: Vec2 = { x: 0, y: 0 };
const FLOW_B: Vec2 = { x: 0, y: 0 };

export class VeinThreats implements StageThreats, ThreatReader {
  readonly metrics: VeinThreatMetrics = { heldBack: 0, starts: 0, cancelled: 0 };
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
  private readonly volleys = new Set<number>();
  private readonly released = new Set<number>();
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
    this.adoptShots(host);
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
    if (c.species.behavior === "shooter" && this.volleys.size >= VEIN_THREAT.volleys) {
      return false;
    }
    if (!this.slots.room(this.live(host), host.progress)) {
      return false;
    }
    this.slots.take(t);
    this.tells.set(c.id, t);
    this.metrics.starts++;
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
    this.full.delete(id);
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
    if (!this.unread(c, host, this.tells.get(c.id))) {
      return true;
    }
    this.cancel(c, host);
    return false;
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

  private cancel(c: Creature, host: ThreatHost): void {
    if (cancelVeinTell(c, VEIN_THREAT.cancelRest)) {
      this.metrics.cancelled++;
      host.emit({ type: "tellCancel", id: c.id });
    }
    this.tells.delete(c.id);
  }

  private abandon(c: Creature, host: ThreatHost): void {
    c.telegraph = 0;
    c.telegraphKind = 0;
    c.alert = 0;
    this.metrics.cancelled++;
    host.emit({ type: "tellCancel", id: c.id });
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

  private adoptShots(host: ThreatHost): void {
    this.volleys.clear();
    for (const c of host.creatures) {
      if (!c.alive || !c.species.hazard || c.parentId === 0) {
        continue;
      }
      if (this.gate.ownerOf(c.id) === undefined) {
        this.gate.adopt(c.id, c.parentId, this.tells.get(c.parentId));
      }
      this.volleys.add(c.parentId);
    }
  }

  private watchTells(host: ThreatHost): void {
    for (const [id, start] of this.tells) {
      const c = host.byId(id);
      if (!c || !c.alive) {
        this.tells.delete(id);
        this.released.delete(id);
        continue;
      }
      if (veinTelling(c)) {
        if (this.unread(c, host, start)) {
          this.cancel(c, host);
        }
      } else if (veinCommitted(c) || this.volleys.has(id)) {
        this.released.add(id);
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
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      if (c?.alive && c.r >= host.edibleR && (veinCommitted(c) || this.volleys.has(id))) {
        n++;
      }
    }
    return n;
  }
}
