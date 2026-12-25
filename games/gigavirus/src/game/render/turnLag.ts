import { clamp, wrapAngle } from "../../sim/math.ts";

const AXIS_FOLLOW = 0.08;
const AXIS_LAG_CAP = (12 * Math.PI) / 180;
const TIP_FOLLOW = 0.14;
const SNAP = Math.PI / 2;

function wrapAxis(a: number): number {
  return a - Math.PI * Math.round(a / Math.PI);
}

function follow(lag: number, turn: number, dt: number, settle: number, snap: boolean): number {
  const k = 3 / settle;
  const decay = Math.exp(-k * dt);
  const swept = snap || dt <= 0 ? decay : (1 - decay) / (k * dt);
  return lag * decay + turn * swept;
}

export class TurnLag {
  axis = 0;
  tip = 0;

  update(change: number, dt: number): void {
    const turn = wrapAngle(change);
    const snap = Math.abs(turn) >= SNAP;
    this.axis = wrapAxis(follow(this.axis, wrapAxis(turn), dt, AXIS_FOLLOW, snap));
    this.tip = wrapAngle(follow(this.tip, turn, dt, TIP_FOLLOW, snap));
  }

  axisLag(): number {
    return clamp(this.axis, -AXIS_LAG_CAP, AXIS_LAG_CAP);
  }
}
