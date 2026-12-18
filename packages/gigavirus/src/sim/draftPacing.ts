import type { Sim } from "./sim.ts";

/** Seconds of controllable play owed between returning from a level-up draft and the next one opening. */
export const DRAFT_SPACING = 3;

/**
 * Banks earned levels so back-to-back menus never stack. Levels stay queued in `sim.pendingLevels` (FIFO, none
 * lost) and offers are rolled when a menu opens. The floor only holds during `feed`: from critical mass on, every
 * queued pick resolves before the boss arrives.
 */
export class DraftPacer {
  private owed = 0;

  /** The player is back in control after a regular pick. */
  returned(): void {
    this.owed = DRAFT_SPACING;
  }

  /** Advance by sim seconds of controllable play; pass 0 while paused, frozen, drafting or in a cinematic. */
  tick(dt: number): void {
    this.owed = Math.max(0, this.owed - dt);
  }

  /** A queued level waits only because of the floor. */
  holding(sim: Sim): boolean {
    return sim.pendingLevels > 0 && sim.phase === "feed" && this.owed > 0;
  }

  ready(sim: Sim): boolean {
    return sim.pendingLevels > 0 && !this.holding(sim) && !sim.draftWaitsForCard();
  }

  /** How long class cards keep away for drafts: always while one is open, else the floor left. */
  quiet(drafting: boolean): number {
    return drafting ? Number.POSITIVE_INFINITY : this.owed;
  }

  reset(): void {
    this.owed = 0;
  }
}
