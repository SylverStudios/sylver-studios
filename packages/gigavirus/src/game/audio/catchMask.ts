import type { PlayHandle } from "./audio.ts";

export const CATCH_MASK_S = 0.4;
const KEEP_S = 2;

export class CatchMask {
  private chargeAt = Number.NEGATIVE_INFINITY;
  private readonly live: Array<{ at: number; handle: PlayHandle }> = [];

  reset(): void {
    this.chargeAt = Number.NEGATIVE_INFINITY;
    this.live.length = 0;
  }

  charge(time: number): void {
    this.chargeAt = time;
    for (const c of this.live) {
      c.handle.stop();
    }
    this.live.length = 0;
  }

  play(time: number, start: () => PlayHandle | null): void {
    if (time - this.chargeAt < CATCH_MASK_S) {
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
}
