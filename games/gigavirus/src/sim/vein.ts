import { clamp, len } from "./math.ts";
import { SPECIES, bodyRadius } from "./species.ts";
import type { StageTwist, TwistHost, Vec2 } from "./twists.ts";

export const CURRENT = {
  peak: 58,
  bandCenter: 0.6,
  bandHalfWidth: 0.34,
  background: 0.14,
  wallLayer: 0.06,
  meander: 0.2,
  meanderLobes: 3,
  meanderSpeed: 0.3,
  streamCheck: 0.45,
  streamTarget: 11,
  streamLength: [3, 6] as const,
  streamSpacing: 2.6,
  streamReachScreens: 1.6,
  lanes: [0.45, 0.6, 0.75] as const,
  laneHalfWidth: 12,
} as const;

export function currentProfile(rho: number): number {
  const c = CURRENT;
  const u = (rho - c.bandCenter) / c.bandHalfWidth;
  const band = Math.abs(u) < 1 ? (1 - u * u) * (1 - u * u) : 0;
  const wall = clamp((1 - rho) / c.wallLayer, 0, 1);
  const core = clamp(rho / 0.12, 0, 1);
  return (band + c.background * core) * wall;
}

export function currentAt(x: number, y: number, time: number, arenaR: number, out: Vec2): Vec2 {
  const d = len(x, y);
  if (d < 1e-3) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const c = CURRENT;
  const rho = d / arenaR;
  const s = currentProfile(rho) * c.peak;
  const th = Math.atan2(y, x);
  const radial = s * c.meander * Math.sin(c.meanderLobes * th - c.meanderSpeed * time);
  const nx = x / d;
  const ny = y / d;
  out.x = -ny * s + nx * radial;
  out.y = nx * s + ny * radial;
  return out;
}

export function laneRadius(rho: number, theta: number, time: number, arenaR: number): number {
  const c = CURRENT;
  const wave = Math.cos(c.meanderLobes * theta - c.meanderSpeed * time);
  return rho * arenaR * Math.exp(-(c.meander / c.meanderLobes) * wave);
}

class Current implements StageTwist {
  private readonly arenaR: number;
  private checkTimer = 0.2;

  constructor(arenaR: number) {
    this.arenaR = arenaR;
  }

  flowAt(x: number, y: number, time: number, out: Vec2): void {
    currentAt(x, y, time, this.arenaR, out);
  }

  update(host: TwistHost, dt: number): void {
    if (host.phase !== "feed" && host.phase !== "critical" && host.phase !== "boss") {
      return;
    }
    this.checkTimer -= dt;
    if (this.checkTimer > 0) {
      return;
    }
    this.checkTimer = CURRENT.streamCheck;
    this.feedStreams(host);
  }

  private feedStreams(host: TwistHost): void {
    const def = SPECIES.redcell;
    const body = bodyRadius(def);
    const p = host.player;
    if (body * 1.25 < p.r * 0.32 || host.phase === "critical") {
      return;
    }
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    const reach = screen * CURRENT.streamReachScreens;
    let near = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species === def && len(c.x - p.x, c.y - p.y) < reach) {
        near++;
      }
    }
    const target = host.phase === "boss" ? CURRENT.streamTarget / 2 : CURRENT.streamTarget;
    if (near >= target || host.countAlive(def.id) >= def.maxAlive) {
      return;
    }
    const R = this.arenaR;
    const pa = Math.atan2(p.y, p.x);
    const margin = body * 1.5 + 24;
    for (let i = 0; i < 16; i++) {
      const rho = CURRENT.bandCenter + host.rng.range(-0.55, 0.55) * CURRENT.bandHalfWidth;
      const ringR = rho * R;
      const arc = host.rng.range(0.6, 1.4) * (screen * 0.75 + margin);
      const a = pa - arc / Math.max(ringR, 1);
      const x = Math.cos(a) * ringR;
      const y = Math.sin(a) * ringR;
      const inView =
        x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
      if (inView || len(x - p.x, y - p.y) > reach) {
        continue;
      }
      this.spawnTrain(host, ringR, a);
      return;
    }
  }

  private spawnTrain(host: TwistHost, ringR: number, a0: number): void {
    const def = SPECIES.redcell;
    const body = bodyRadius(def);
    const n = host.rng.int(CURRENT.streamLength[0], CURRENT.streamLength[1]);
    for (let i = 0; i < n; i++) {
      if (host.countAlive(def.id) >= def.maxAlive) {
        break;
      }
      const r = body * host.rng.range(0.82, 1.22);
      const a = a0 - (i * body * CURRENT.streamSpacing) / ringR + host.rng.range(-0.004, 0.004);
      const rr = ringR + host.rng.range(-1, 1) * body * 1.4;
      const c = host.spawnCreature(def, Math.cos(a) * rr, Math.sin(a) * rr, r, 0);
      c.heading = host.rng.angle();
    }
  }
}

export function createCurrent(arenaR: number): StageTwist {
  return new Current(arenaR);
}
