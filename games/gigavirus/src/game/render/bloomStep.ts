import { SlowWatch } from "../telemetry/display.ts";

/** A single stall counts for at most this long, so one hitch cannot pass for five slow seconds. */
const MAX_FRAME_MS = 250;

/**
 * The one-way step down to the quarter-size bloom blur: after SLOW_WINDOW_MS of focused,
 * visible gameplay whose raw frame rate stayed under SLOW_FPS, every Play scene for the
 * rest of the page uses the quarter blur. Menus, pauses, drafts and hidden or unfocused
 * pages restart the measurement; frames where the sim does not step (hitstop) are skipped.
 */
export class BloomStep {
  private readonly watch = new SlowWatch();
  stepped = false;

  /** One frame: whether it is gameplay or a menu, and its raw interval. Returns the window that tripped the step, once. */
  frame(rawMs: number, gameplay: boolean): { rawFps: number; s: number } | null {
    if (this.stepped) {
      return null;
    }
    if (!gameplay) {
      this.watch.reset();
      return null;
    }
    const slow = this.watch.frame(Math.min(rawMs, MAX_FRAME_MS), 0, true, true);
    if (!slow) {
      return null;
    }
    this.stepped = true;
    return { rawFps: slow.rawFps, s: slow.s };
  }
}

export const bloomStep = new BloomStep();
