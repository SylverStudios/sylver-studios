import { len } from "../math.ts";
import { ThreatGate, underControl } from "../threatGate.ts";
import type { RailSource, Sight, StageThreats, ThreatHost, ThreatReader } from "../threatGate.ts";
import type { HitCredit } from "../events.ts";
import type { Creature } from "../types.ts";

export const CORTEX_THREAT = {
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  railScreens: 0.9,
  railClose: 0.1,
  railHorizon: 1.25,
} as const;

export class CortexThreats implements StageThreats, ThreatReader {
  readonly metrics = { heldBack: 0 };
  readonly gate: ThreatGate = new ThreatGate(
    {
      visible: CORTEX_THREAT.visibleBudget,
      edge: CORTEX_THREAT.edgeBudget,
      bornAge: -1,
      heldGap: CORTEX_THREAT.heldGap,
    },
    this.metrics,
  );

  get budget(): number {
    return this.gate.budget;
  }

  get hidden(): number {
    return this.gate.hidden;
  }

  update(host: ThreatHost, _dt: number): void {
    this.gate.update(host, this);
  }

  tracked(c: Creature, host: ThreatHost): boolean {
    return c.species.hazard || c.r >= host.edibleR;
  }

  sight(c: Creature, host: ThreatHost): Sight {
    const v = host.view;
    const p = host.player;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    const x = c.x + (dx / d) * c.r;
    const y = c.y + (dy / d) * c.r;
    if (x < v.x || x > v.x + v.w || y < v.y || y > v.y + v.h) {
      return "hidden";
    }
    return underControl(v, host.zones, x, y) ? "covered" : "seen";
  }

  railed(c: Creature, host: ThreatHost): boolean {
    const v = host.view;
    const ex = Math.max(v.x - c.x, 0, c.x - (v.x + v.w));
    const ey = Math.max(v.y - c.y, 0, c.y - (v.y + v.h));
    const out = len(ex, ey) - c.r;
    if (out > Math.max(v.w, v.h) * CORTEX_THREAT.railScreens) {
      return false;
    }
    const p = host.player;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    const closing = ((c.vx - p.vx) * dx + (c.vy - p.vy) * dy) / d;
    return (
      closing >= host.topSpeed * CORTEX_THREAT.railClose &&
      out < closing * CORTEX_THREAT.railHorizon
    );
  }

  incoming(_c: Creature, _host: ThreatHost): boolean {
    return true;
  }

  allowHit(c: Creature, host: ThreatHost): boolean {
    return this.gate.allowHit(c, host, this);
  }

  credit(c: Creature, host: ThreatHost): HitCredit {
    const seen = this.gate.seen.has(c.id);
    return {
      attackId: 0,
      cue: seen ? "visible" : "edge",
      creditMs: Math.round(this.gate.age(c.id, host.time) * 1000),
      needMs: Math.round((seen ? this.gate.budget : this.gate.hidden) * 1000),
      reversalS: host.reversal,
    };
  }

  railSources(host: ThreatHost): Array<RailSource> {
    return this.gate.railSources(host, this, (c) => (c.species.hazard ? "volley" : "mother"));
  }

  recue(time: number): void {
    this.gate.recue(time);
  }

  updateBudgets(reversal: number): void {
    this.gate.updateBudgets(reversal);
  }

  forget(id: number): void {
    this.gate.forget(id);
  }
}
