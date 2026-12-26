export const REACT_FLOOR = 1;
export const REACT_BASE = 0.55;
export const HIDDEN_AIMED = 1.25;
/** How far ahead of the swimmer, in seconds of its velocity, the follow camera looks. */
export const CAMERA_LEAD = 0.18;

export function reactionBudget(reversal: number): number {
  return Math.max(REACT_FLOOR, REACT_BASE + reversal);
}

export function hiddenBudget(reversal: number): number {
  return Math.max(HIDDEN_AIMED, reactionBudget(reversal));
}

export interface CueHit {
  t: number;
  src: string;
  cue: number;
  need: number;
}

export class CueClock {
  private readonly since = new Map<number, number>();

  update(id: number, t: number, cued: boolean): void {
    if (!cued) {
      this.since.delete(id);
    } else if (!this.since.has(id)) {
      this.since.set(id, t);
    }
  }

  start(id: number, t: number): void {
    const s = this.since.get(id);
    if (s === undefined || t < s) {
      this.since.set(id, t);
    }
  }

  age(id: number, t: number): number {
    const s = this.since.get(id);
    return s === undefined ? 0 : t - s;
  }

  forget(id: number): void {
    this.since.delete(id);
  }

  clear(): void {
    this.since.clear();
  }
}
