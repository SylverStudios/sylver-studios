export interface DuckShape {
  readonly onset: number;
  readonly brief: number;
  readonly settle: number;
  readonly hold: number;
  readonly ease: number;
  readonly holdDb: number;
  readonly stackedDb: number;
  readonly loneGapDb: number;
  readonly stack: number;
}

export const DUCK: DuckShape = {
  onset: 0.005,
  brief: 0.25,
  settle: 0.08,
  hold: 0.12,
  ease: 0.08,
  holdDb: 8,
  stackedDb: 14,
  loneGapDb: 4,
  stack: 2,
};

export interface GainPoint {
  t: number;
  g: number;
}

export function dbGain(db: number): number {
  return Math.pow(10, -db / 20);
}

interface Owner {
  start: number;
  release: number;
  depthDb: number | undefined;
  stacked: boolean;
  from: GainPoint;
  cut: boolean;
}

const EPS = 1e-9;

function valueAt(points: ReadonlyArray<GainPoint>, t: number): number {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || t < first.t || t >= last.t) {
    return 1;
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (t <= b.t) {
      return b.t - a.t <= EPS ? b.g : a.g + ((b.g - a.g) * (t - a.t)) / (b.t - a.t);
    }
  }
  return 1;
}

export class RewardDuck {
  private readonly shape: DuckShape;
  private readonly owners = new Map<number, Owner>();
  private readonly rewards: Array<{ start: number; end: number }> = [];
  private next = 1;

  constructor(shape: DuckShape = DUCK) {
    this.shape = shape;
  }

  get owned(): number {
    return this.owners.size;
  }

  warn(start: number, release: number, now: number, depthDb?: number): number {
    const id = this.next++;
    this.owners.set(id, {
      start,
      release,
      depthDb,
      stacked: this.sounding(now) >= this.shape.stack,
      from: { t: start - this.shape.onset, g: 1 },
      cut: false,
    });
    return id;
  }

  reward(start: number, end: number, now: number): boolean {
    this.rewards.push({ start, end });
    if (this.sounding(now) < this.shape.stack) {
      return false;
    }
    let deepened = false;
    for (const o of this.owners.values()) {
      if (o.cut || o.stacked || now >= o.start + this.shape.brief) {
        continue;
      }
      if (now > o.from.t) {
        o.from = { t: now, g: valueAt(this.points(o), now) };
      }
      o.stacked = true;
      deepened = true;
    }
    return deepened;
  }

  cancel(id: number, now: number): void {
    const o = this.owners.get(id);
    if (!o || o.cut) {
      return;
    }
    if (now <= o.start - this.shape.onset) {
      this.owners.delete(id);
      return;
    }
    o.from = { t: now, g: valueAt(this.points(o), now) };
    o.cut = true;
  }

  gainAt(t: number): number {
    let g = 1;
    for (const o of this.owners.values()) {
      g = Math.min(g, valueAt(this.points(o), t));
    }
    return g;
  }

  schedule(now: number): Array<GainPoint> {
    for (const [id, o] of this.owners) {
      const end = this.points(o).at(-1);
      if (!end || end.t <= now) {
        this.owners.delete(id);
      }
    }
    const curves = [...this.owners.values()].map((o) => this.points(o));
    const times = new Set<number>([now]);
    for (const c of curves) {
      for (const p of c) {
        if (p.t > now) {
          times.add(p.t);
        }
      }
    }
    const sorted = [...times].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      const t0 = sorted[i - 1];
      const t1 = sorted[i];
      for (let a = 0; a < curves.length; a++) {
        for (let b = a + 1; b < curves.length; b++) {
          const d0 = valueAt(curves[a], t0) - valueAt(curves[b], t0);
          const d1 = valueAt(curves[a], t1) - valueAt(curves[b], t1);
          if (d0 * d1 < 0) {
            times.add(t0 + ((t1 - t0) * d0) / (d0 - d1));
          }
        }
      }
    }
    const out: Array<GainPoint> = [];
    for (const t of [...times].sort((a, b) => a - b)) {
      const g = this.gainAt(t);
      const a = out.at(-2);
      const b = out.at(-1);
      if (a && b && Math.abs(a.g + ((g - a.g) * (b.t - a.t)) / (t - a.t) - b.g) < 1e-9) {
        out.pop();
      }
      out.push({ t, g });
    }
    return out;
  }

  private sounding(now: number): number {
    for (let i = this.rewards.length - 1; i >= 0; i--) {
      if (this.rewards[i].end <= now) {
        this.rewards.splice(i, 1);
      }
    }
    return this.rewards.filter((r) => r.start <= now + EPS).length;
  }

  private points(o: Owner): Array<GainPoint> {
    const s = this.shape;
    if (o.cut) {
      return [o.from, { t: o.from.t + s.ease, g: 1 }];
    }
    const stackedDb = o.depthDb ?? s.stackedDb;
    const deep = dbGain(o.stacked ? stackedDb : Math.max(s.holdDb, stackedDb - s.loneGapDb));
    const hold = Math.max(deep, dbGain(s.holdDb));
    const deepEnd = o.start + s.brief;
    const rel = o.release + s.hold;
    const level: Array<GainPoint> = [];
    if (rel <= deepEnd) {
      level.push({ t: rel, g: deep });
    } else if (rel <= deepEnd + s.settle) {
      level.push(
        { t: deepEnd, g: deep },
        { t: rel, g: deep + ((hold - deep) * (rel - deepEnd)) / s.settle },
      );
    } else {
      level.push({ t: deepEnd, g: deep }, { t: deepEnd + s.settle, g: hold }, { t: rel, g: hold });
    }
    level.push({ t: (level.at(-1)?.t ?? rel) + s.ease, g: 1 });
    const reach = o.from.t + s.onset;
    const at = reach < level[0].t ? deep : valueAt(level, reach);
    return [o.from, { t: reach, g: at }, ...level.filter((p) => p.t > reach)];
  }
}
