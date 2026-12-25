import { clamp, len } from "../math.ts";

export interface ZoomKnot {
  body: number;
  zoom: number;
  past: number;
}

export interface CameraTuning {
  follow: boolean;
  viewW: number;
  viewH: number;
  knots: ReadonlyArray<ZoomKnot>;
  zoomEase: number;
  lag: number;
  lead: number;
  leadMax: number;
  leadDecay: number;
  velTau: number;
  dashLag: number;
  bias: number;
  biasEase: number;
  pastFade?: number;
  cueLead?: number;
  cueDrift?: number;
}

export const PAST_FADE = 24;

export interface CameraBounds {
  hw: number;
  hh: number;
}

export interface CameraTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
  body: number;
  dash: boolean;
}

export interface CameraFocus {
  x: number;
  y: number;
  margin: number;
}

export interface CameraStepOptions {
  focus?: ReadonlyArray<CameraFocus>;
  zoom?: number;
  noLead?: boolean;
}

export interface EdgePoint {
  x: number;
  y: number;
  a: number;
}

export interface EntryHit {
  x: number;
  y: number;
  u: number;
}

export interface ViewRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function knotAt(knots: ReadonlyArray<ZoomKnot>, body: number): ZoomKnot {
  const first = knots[0];
  const last = knots.at(-1);
  if (!first || !last) {
    return { body, zoom: 1, past: 0 };
  }
  if (body <= first.body) {
    return { ...first, body };
  }
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1];
    const b = knots[i];
    if (a && b && body <= b.body) {
      const u = (body - a.body) / Math.max(1e-6, b.body - a.body);
      return { body, zoom: a.zoom + (b.zoom - a.zoom) * u, past: a.past + (b.past - a.past) * u };
    }
  }
  return { ...last, body };
}

function ease(dt: number, tau: number): number {
  return tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);
}

export function axisLimit(arena: number, view: number, past: number, fade: number): number {
  const room = arena - view;
  if (room <= 0) {
    return 0;
  }
  return room + past * (fade > 0 ? Math.min(1, room / fade) : 1);
}

export class FollowCamera {
  readonly tuning: CameraTuning;
  x = 0;
  y = 0;
  zoom = 1;
  floor = 0;
  past = 0;
  private lx = 0;
  private ly = 0;
  private fvx = 0;
  private fvy = 0;
  private bx = 0;
  private by = 0;

  constructor(tuning: CameraTuning) {
    this.tuning = tuning;
  }

  get halfW(): number {
    return this.tuning.viewW / this.zoom / 2;
  }

  get halfH(): number {
    return this.tuning.viewH / this.zoom / 2;
  }

  zoomFor(body: number): number {
    if (!this.tuning.follow) {
      return Math.max(1, this.floor);
    }
    return Math.max(knotAt(this.tuning.knots, body).zoom, this.floor);
  }

  reset(target: CameraTarget, bounds: CameraBounds): void {
    this.zoom = this.zoomFor(target.body);
    this.past = this.tuning.follow ? knotAt(this.tuning.knots, target.body).past : 0;
    this.lx = 0;
    this.ly = 0;
    this.fvx = 0;
    this.fvy = 0;
    this.bx = 0;
    this.by = 0;
    this.x = this.tuning.follow ? target.x : 0;
    this.y = this.tuning.follow ? target.y : 0;
    this.clampTo(bounds);
  }

  step(dt: number, target: CameraTarget, bounds: CameraBounds, opts: CameraStepOptions = {}): void {
    const tu = this.tuning;
    const want = Math.max(opts.zoom ?? this.zoomFor(target.body), this.floor);
    this.zoom += (want - this.zoom) * ease(dt, tu.zoomEase);
    if (!tu.follow) {
      this.x = 0;
      this.y = 0;
      this.past = 0;
      return;
    }
    this.past += (knotAt(tu.knots, target.body).past - this.past) * ease(dt, tu.zoomEase);
    if (!target.dash) {
      const k = ease(dt, tu.velTau);
      this.fvx += (target.vx - this.fvx) * k;
      this.fvy += (target.vy - this.fvy) * k;
    }
    let tlx = 0;
    let tly = 0;
    if (!opts.noLead) {
      tlx = this.fvx * tu.lead;
      tly = this.fvy * tu.lead;
      const l = len(tlx, tly);
      if (l > tu.leadMax) {
        tlx *= tu.leadMax / l;
        tly *= tu.leadMax / l;
      }
    }
    const kl = ease(dt, opts.noLead ? tu.leadDecay * 0.5 : tu.leadDecay);
    this.lx += (tlx - this.lx) * kl;
    this.ly += (tly - this.ly) * kl;
    const ax = target.x + this.lx;
    const ay = target.y + this.ly;
    let nbx = 0;
    let nby = 0;
    const hw = this.halfW;
    const hh = this.halfH;
    const maxB = tu.bias * hw * 2;
    for (const f of opts.focus ?? []) {
      const ox = f.x - ax;
      const oy = f.y - ay;
      const ex = Math.abs(ox) - (hw - f.margin);
      const ey = Math.abs(oy) - (hh - f.margin);
      if (ex > 0 && ex > Math.abs(nbx)) {
        nbx = clamp(Math.sign(ox) * ex, -maxB, maxB);
      }
      if (ey > 0 && ey > Math.abs(nby)) {
        nby = clamp(Math.sign(oy) * ey, -maxB, maxB);
      }
    }
    const kb = ease(dt, tu.biasEase);
    this.bx += (nbx - this.bx) * kb;
    this.by += (nby - this.by) * kb;
    const gx = ax + this.bx;
    const gy = ay + this.by;
    const kf = ease(dt, tu.lag);
    this.x += (gx - this.x) * kf;
    this.y += (gy - this.y) * kf;
    const lim = tu.dashLag * Math.min(hw, hh) * 2;
    const dx = this.x - target.x;
    const dy = this.y - target.y;
    const d = len(dx, dy);
    const room = lim + len(this.lx + this.bx, this.ly + this.by);
    if (d > room) {
      this.x = target.x + (dx / d) * room;
      this.y = target.y + (dy / d) * room;
    }
    this.clampTo(bounds);
  }

  private clampTo(b: CameraBounds): void {
    const fade = this.tuning.pastFade ?? PAST_FADE;
    const lx = axisLimit(b.hw, this.halfW, this.past, fade);
    const ly = axisLimit(b.hh, this.halfH, this.past, fade);
    this.x = clamp(this.x, -lx, lx);
    this.y = clamp(this.y, -ly, ly);
  }

  rect(): ViewRect {
    const hw = this.halfW;
    const hh = this.halfH;
    return { x0: this.x - hw, y0: this.y - hh, x1: this.x + hw, y1: this.y + hh };
  }

  inside(x: number, y: number, margin = 0): boolean {
    return (
      Math.abs(x - this.x) <= this.halfW - margin && Math.abs(y - this.y) <= this.halfH - margin
    );
  }

  edgePoint(x: number, y: number, inset = 0): EdgePoint {
    const dx = x - this.x;
    const dy = y - this.y;
    const hw = this.halfW - inset;
    const hh = this.halfH - inset;
    const s = Math.min(
      Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Number.POSITIVE_INFINITY,
      Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Number.POSITIVE_INFINITY,
    );
    const k = Math.min(1, s);
    return { x: this.x + dx * k, y: this.y + dy * k, a: Math.atan2(dy, dx) };
  }
}

export function entryPoint(
  rect: ViewRect,
  x0: number,
  y0: number,
  dx: number,
  dy: number,
): EntryHit | null {
  let t0 = 0;
  let t1 = Number.POSITIVE_INFINITY;
  const axes: Array<[number, number, number, number]> = [
    [x0, dx, rect.x0, rect.x1],
    [y0, dy, rect.y0, rect.y1],
  ];
  for (const [p, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) {
        return null;
      }
      continue;
    }
    const a = (lo - p) / d;
    const b = (hi - p) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 > t1) {
    return null;
  }
  return { x: x0 + dx * t0, y: y0 + dy * t0, u: t0 };
}
