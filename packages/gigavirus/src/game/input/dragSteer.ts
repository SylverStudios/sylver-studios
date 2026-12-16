import { len } from "../../sim/math.ts";
import type { C3DragLog } from "../../sim/proto/colony3.ts";

export const DRAG_LEASH = 48;
export const DRAG_FULL = 40;

export interface DragFrame {
  active: boolean;
  fingerX: number;
  fingerY: number;
  dpr: number;
  cssPerWorld: number;
  playerX: number;
  playerY: number;
  carry?: boolean;
  toWorld: (dx: number, dy: number) => { x: number; y: number };
}

export interface DragMove {
  x: number;
  y: number;
}

export function emptyDragLog(gain: number): C3DragLog {
  return { gain, grabs: 0, activeT: 0, leashT: 0, offset: 0 };
}

export class DragSteer {
  ox = 0;
  oy = 0;
  active = false;
  readonly log: C3DragLog;
  private fx = 0;
  private fy = 0;
  private px = 0;
  private py = 0;
  private offSum = 0;

  constructor(readonly gain: number) {
    this.log = emptyDragLog(gain);
  }

  update(dt: number, f: DragFrame): DragMove {
    if (!f.active) {
      this.active = false;
      this.ox = 0;
      this.oy = 0;
      return { x: 0, y: 0 };
    }
    if (!this.active) {
      this.active = true;
      this.ox = 0;
      this.oy = 0;
      this.fx = f.fingerX;
      this.fy = f.fingerY;
      this.px = f.playerX;
      this.py = f.playerY;
      this.log.grabs++;
    }
    const scale = Math.max(1e-6, f.cssPerWorld);
    const w = f.toWorld((f.fingerX - this.fx) / f.dpr, (f.fingerY - this.fy) / f.dpr);
    this.fx = f.fingerX;
    this.fy = f.fingerY;
    const keep = f.carry ? 0 : 1;
    this.ox += (w.x * this.gain) / scale - keep * (f.playerX - this.px);
    this.oy += (w.y * this.gain) / scale - keep * (f.playerY - this.py);
    this.px = f.playerX;
    this.py = f.playerY;
    const leash = DRAG_LEASH / scale;
    const d = len(this.ox, this.oy);
    if (d > leash) {
      this.ox *= leash / d;
      this.oy *= leash / d;
      this.log.leashT += dt;
    }
    this.log.activeT += dt;
    const css = Math.min(DRAG_LEASH, d * scale);
    this.offSum += css * dt;
    this.log.offset = Math.round((this.offSum / Math.max(1e-6, this.log.activeT)) * 10) / 10;
    const full = DRAG_FULL / scale;
    const k = Math.min(1, len(this.ox, this.oy) / full) / Math.max(1e-6, len(this.ox, this.oy));
    return d < 1e-6 ? { x: 0, y: 0 } : { x: this.ox * k, y: this.oy * k };
  }
}
