import type { Steer } from "../behaviors.ts";
import { reactionBudget } from "../camera/reaction.ts";
import { len } from "../math.ts";
import { ThreatGate, touchesView, underControl } from "../threatGate.ts";
import { TUNING } from "../tuning.ts";
import type { RailSource, Sight, StageThreats, ThreatHost, ThreatReader } from "../threatGate.ts";
import type { HitCredit } from "../events.ts";
import type { Rng } from "../rng.ts";
import type { Creature } from "../types.ts";
import { CortexAim } from "./aim.ts";
import type { AimArena } from "./aim.ts";

export const CORTEX_THREAT = {
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  railScreens: 0.9,
  railClose: 0.1,
  railHorizon: 1.25,
  sparkLive: [0.6, 1.2],
} as const;

export interface SparkArm {
  build: number;
  live: boolean;
}

export function cortexBudget(reversal: number): number {
  return Math.max(CORTEX_THREAT.visibleBudget, reactionBudget(reversal));
}

const CORTEX = new WeakMap<StageThreats, CortexThreats>();

export function cortexThreatsOf(threats: StageThreats | null): CortexThreats | null {
  return (threats && CORTEX.get(threats)) ?? null;
}

function isSpark(c: Creature): boolean {
  return c.species.id === "spark";
}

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
  private readonly live = new Set<number>();
  private readonly pressed = new Set<number>();
  readonly aim: CortexAim;

  constructor(rng?: Rng) {
    CORTEX.set(this, this);
    this.aim = new CortexAim(rng);
  }

  attach(arena: AimArena): void {
    this.aim.attach(arena);
  }

  get budget(): number {
    return this.gate.budget;
  }

  get hidden(): number {
    return this.gate.hidden;
  }

  update(host: ThreatHost, dt: number): void {
    this.gate.update(host, this);
    this.aim.update(host, this.gate, dt);
    const p = host.player;
    const t = host.time;
    for (const c of host.creatures) {
      if (!c.alive || !isSpark(c)) {
        continue;
      }
      const reach = (p.r + c.r) * TUNING.capsid.damageHitboxScale;
      if (!p.alive || len(c.x - p.x, c.y - p.y) >= reach) {
        this.pressed.delete(c.id);
      } else if (!this.live.has(c.id)) {
        this.pressed.add(c.id);
      }
      if (this.gate.warned(c, t) && !this.pressed.has(c.id)) {
        this.live.add(c.id);
      } else {
        this.live.delete(c.id);
      }
    }
  }

  guide(c: Creature, host: ThreatHost, out: Steer): void {
    this.aim.guide(c, host, out);
  }

  /** A Cortex microglia chases only from r20, on a read and a tempo slot the aim grants it. */
  admitAlert(c: Creature, host: ThreatHost): boolean {
    return c.species.behavior !== "hunt" || this.aim.admitChase(c, host, this.gate);
  }

  sparkArm(c: Creature, t: number): SparkArm | undefined {
    if (!isSpark(c)) {
      return undefined;
    }
    return {
      build: Math.min(1, this.gate.age(c.id, t) / this.gate.budget),
      live: this.live.has(c.id),
    };
  }

  /**
   * A veiled swimmer is tracked only once it is in view, the step its callout lands (or it is taken back), so its
   * warning clock never runs on the hidden rail.
   */
  tracked(c: Creature, host: ThreatHost): boolean {
    if (!c.species.hazard && c.r < host.edibleR) {
      return false;
    }
    return host.veiled?.(c) !== true || touchesView(host.view, c.x, c.y, c.r);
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
    if (isSpark(c)) {
      return false;
    }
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
    if (host.armed && this.pressed.has(c.id)) {
      return this.gate.hold(c, host);
    }
    return this.gate.allowHit(c, host, this);
  }

  credit(c: Creature, host: ThreatHost): HitCredit {
    return this.gate.credit(c, host);
  }

  railSources(host: ThreatHost): Array<RailSource> {
    return this.gate.railSources(host, this, (c) => (c.species.hazard ? "volley" : "mother"));
  }

  recue(time: number): void {
    this.gate.recue(time);
    this.live.clear();
    this.aim.recue();
  }

  updateBudgets(reversal: number): void {
    this.gate.updateBudgets(reversal);
  }

  forget(id: number): void {
    this.aim.forget(id);
    this.gate.forget(id);
    this.live.delete(id);
    this.pressed.delete(id);
  }
}
