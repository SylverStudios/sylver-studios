import type { Steer } from "./behaviors.ts";
import { clamp, len } from "./math.ts";
import { SPECIES } from "./species.ts";
import { touchesView } from "./threatGate.ts";
import type { ThreatHost } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature } from "./types.ts";
import { veinCommitted, veinRecovering, veinTelling } from "./veinBehaviors.ts";

export const VEIN_LANES = {
  rimReach: 120,
  rollReach: 1000,
  rollLead: 1.3,
  rollInset: 12,
  rollSpeed: 74,
  sentryFrom: 0.27,
  sentryInset: 15,
  sentryDrift: 19,
  sentryRadial: 22,
  sentryCap: 30,
  sentryTurns: [0, 0.55, -0.55, 1.1, -1.1, 1.65, -1.65],
  sentryHidden: 60,
  sentryReach: 1.35,
  steer: 3,
} as const;

const FLOW: Vec2 = { x: 0, y: 0 };

export class VeinLanes {
  private roller = 0;
  private sentry = 0;
  private readonly met = new Set<number>();

  get rollerId(): number {
    return this.roller;
  }

  get sentryId(): number {
    return this.sentry;
  }

  update(host: ThreatHost): void {
    const keeper = host.byId(this.sentry);
    if (keeper && (!keeper.alive || !host.active || keeper.r < host.edibleR)) {
      keeper.noCull = false;
      this.sentry = 0;
    } else if (!keeper) {
      this.sentry = 0;
    }
    for (const c of host.creatures) {
      if (c.alive && c.species === SPECIES.monocyte && !this.met.has(c.id)) {
        this.met.add(c.id);
        if (this.sentry === 0 && host.active && host.progress >= VEIN_LANES.sentryFrom) {
          this.station(c, host);
        }
      }
    }
    this.roller = this.pickRoller(host);
  }

  guide(c: Creature, host: ThreatHost, out: Steer): void {
    if (!host.active || c.r < host.edibleR) {
      return;
    }
    if (c.id === this.sentry) {
      if (!veinCommitted(c)) {
        this.hold(c, host, out);
      }
    } else if (c.id === this.roller && !veinTelling(c) && !veinCommitted(c) && !veinRecovering(c)) {
      this.roll(c, host, out);
    }
  }

  forget(id: number): void {
    this.met.delete(id);
    if (id === this.sentry) {
      this.sentry = 0;
    }
    if (id === this.roller) {
      this.roller = 0;
    }
  }

  private station(c: Creature, host: ThreatHost): void {
    const v = host.view;
    const p = host.player;
    if (
      c.r < host.edibleR ||
      c.age > 0.1 ||
      touchesView(v, c.x, c.y, c.r + VEIN_LANES.sentryHidden)
    ) {
      return;
    }
    const a0 = Math.atan2(c.y, c.x);
    const d = host.arenaR - c.r - VEIN_LANES.sentryInset;
    const near = host.topSpeed * VEIN_LANES.sentryReach + p.r + c.r;
    for (const turn of VEIN_LANES.sentryTurns) {
      const x = d * Math.cos(a0 + turn);
      const y = d * Math.sin(a0 + turn);
      if (touchesView(v, x, y, c.r + VEIN_LANES.sentryHidden) || len(x - p.x, y - p.y) < near) {
        continue;
      }
      c.x = x;
      c.y = y;
      c.vx = 0;
      c.vy = 0;
      c.noCull = true;
      this.sentry = c.id;
      return;
    }
  }

  private pickRoller(host: ThreatHost): number {
    const p = host.player;
    const R = host.arenaR;
    if (!host.active || host.graceR > 0 || R - len(p.x, p.y) - p.r > VEIN_LANES.rimReach) {
      return 0;
    }
    const fits = (c: Creature | undefined): c is Creature =>
      c !== undefined &&
      c.alive &&
      c.species === SPECIES.neutrophil &&
      c.r >= host.edibleR &&
      len(c.x - p.x, c.y - p.y) < VEIN_LANES.rollReach;
    if (fits(host.byId(this.roller))) {
      return this.roller;
    }
    let best = 0;
    let bestD = Number.POSITIVE_INFINITY;
    for (const c of host.creatures) {
      if (!fits(c) || veinTelling(c) || veinCommitted(c)) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = c.id;
      }
    }
    return best;
  }

  private roll(c: Creature, host: ThreatHost, out: Steer): void {
    const p = host.player;
    const R = host.arenaR;
    const pr = len(p.x, p.y) || 1;
    const f = host.flowAt(p.x, p.y, FLOW);
    const lap = (p.x * (p.vy + f.y) - p.y * (p.vx + f.x)) / pr;
    const lead = Math.atan2(p.y, p.x) + (lap * VEIN_LANES.rollLead) / R;
    const d = len(c.x, c.y) || 1;
    const nx = c.x / d;
    const ny = c.y / d;
    const off = R - d - c.r - VEIN_LANES.rollInset;
    let ux = nx;
    let uy = ny;
    if (off < VEIN_LANES.rollInset * 2) {
      const turn = lead - Math.atan2(c.y, c.x);
      const along = clamp((Math.atan2(Math.sin(turn), Math.cos(turn)) * R) / 30, -1, 1);
      const radial = clamp(off / 20, -1, 1);
      ux = -ny * along + nx * radial;
      uy = nx * along + ny * radial;
    }
    const n = len(ux, uy) || 1;
    out.ax = ((ux / n) * VEIN_LANES.rollSpeed - c.vx) * VEIN_LANES.steer;
    out.ay = ((uy / n) * VEIN_LANES.rollSpeed - c.vy) * VEIN_LANES.steer;
    out.cap = VEIN_LANES.rollSpeed;
  }

  private hold(c: Creature, host: ThreatHost, out: Steer): void {
    const d = len(c.x, c.y) || 1;
    const gap = host.arenaR - d - c.r;
    const vr = clamp(
      (gap - VEIN_LANES.sentryInset) * 1.1,
      -VEIN_LANES.sentryRadial,
      VEIN_LANES.sentryRadial,
    );
    const drift = VEIN_LANES.sentryDrift;
    out.ax = ((c.x * vr + c.y * drift) / d - c.vx) * VEIN_LANES.steer;
    out.ay = ((c.y * vr - c.x * drift) / d - c.vy) * VEIN_LANES.steer;
    out.cap = VEIN_LANES.sentryCap;
  }
}
