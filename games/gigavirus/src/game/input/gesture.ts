export interface PressPoint {
  id: number;
  x: number;
  y: number;
}

export class PressGate {
  private pointer = -1;
  private startX = 0;
  private startY = 0;
  private readonly slop: number;

  constructor(slop: number) {
    this.slop = slop;
  }

  get pressed(): boolean {
    return this.pointer >= 0;
  }

  down(p: PressPoint, armed: boolean): boolean {
    if (!armed) {
      this.pointer = -1;
      return false;
    }
    this.pointer = p.id;
    this.startX = p.x;
    this.startY = p.y;
    return true;
  }

  move(p: PressPoint): void {
    if (p.id === this.pointer && Math.hypot(p.x - this.startX, p.y - this.startY) > this.slop) {
      this.pointer = -1;
    }
  }

  out(id: number): void {
    if (id === this.pointer) {
      this.pointer = -1;
    }
  }

  up(id: number): boolean {
    const fire = id === this.pointer && id >= 0;
    if (id === this.pointer) {
      this.pointer = -1;
    }
    return fire;
  }

  cancel(): void {
    this.pointer = -1;
  }
}

export interface RetapTuning {
  windowMs: number;
  radius: number;
  minHoldMs: number;
}

export class RetapDetector {
  private liftAt = Number.NEGATIVE_INFINITY;
  private liftX = 0;
  private liftY = 0;
  private downAt = Number.NEGATIVE_INFINITY;
  private readonly tuning: RetapTuning;

  constructor(tuning: RetapTuning) {
    this.tuning = tuning;
  }

  lift(now: number, x: number, y: number): void {
    if (now - this.downAt < this.tuning.minHoldMs) {
      this.liftAt = Number.NEGATIVE_INFINITY;
      return;
    }
    this.liftAt = now;
    this.liftX = x;
    this.liftY = y;
  }

  retouch(now: number, x: number, y: number): boolean {
    const t = this.tuning;
    const hit =
      now - this.liftAt <= t.windowMs && Math.hypot(x - this.liftX, y - this.liftY) <= t.radius;
    this.liftAt = Number.NEGATIVE_INFINITY;
    this.downAt = now;
    return hit;
  }

  reset(): void {
    this.liftAt = Number.NEGATIVE_INFINITY;
  }
}

export const RETAP: RetapTuning = { windowMs: 180, radius: 40, minHoldMs: 150 };
