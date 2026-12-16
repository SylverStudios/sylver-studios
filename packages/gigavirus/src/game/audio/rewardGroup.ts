import type { SimEvent } from "../../sim/events.ts";
import type { PlayHandle } from "./audio.ts";

export const REWARD_QUIET_S = 0.4;
const KEEP_S = 3;

export function isWindUp(e: SimEvent): boolean {
  if (e.type === "colonyAttack") {
    return e.phase === "tell" || e.phase === "charge";
  }
  if (e.type === "bossTelegraph") {
    return e.kind === "surge";
  }
  return e.type === "bossEdible" && e.edible;
}

export function fanBurst(e: SimEvent): boolean {
  return e.type === "colonyAttack" && e.kind === "fan" && e.phase === "fire";
}

export class RewardGroup {
  private onsetAt = Number.NEGATIVE_INFINITY;
  private readonly live: Array<{ at: number; handle: PlayHandle }> = [];

  reset(): void {
    this.cut();
    this.onsetAt = Number.NEGATIVE_INFINITY;
  }

  onset(time: number): void {
    this.onsetAt = time;
    this.cut();
  }

  play(time: number, start: () => PlayHandle | null): void {
    if (time - this.onsetAt < REWARD_QUIET_S) {
      return;
    }
    while (this.live.length > 0 && time - this.live[0].at > KEEP_S) {
      this.live.shift();
    }
    const handle = start();
    if (handle) {
      this.live.push({ at: time, handle });
    }
  }

  private cut(): void {
    for (const v of this.live) {
      v.handle.stop();
    }
    this.live.length = 0;
  }
}
