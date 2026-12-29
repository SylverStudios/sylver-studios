import type { Rect } from "../layout.ts";

/** A card that has to be answered before the game goes on. */
export interface Card {
  show: () => void;
  hide: () => void;
  /** Where it is on screen, so that nothing under it answers for it. */
  bounds: () => Rect;
}

/** Nothing comes back sooner than this after a card has gone. */
const GAP_MS = 170;

/** Where a card stands, one at a time. While something bigger covers the game it waits, and then it comes back. */
export class Floor {
  /** While the game is covered, nothing goes up. */
  closed = false;
  private up: Card | null = null;
  private waiting: Card | null = null;
  private gap = 0;

  get taken(): boolean {
    return this.up !== null;
  }

  get bounds(): Rect | null {
    return this.up?.bounds() ?? null;
  }

  /** Puts it up in place of any other, or as soon as the game is no longer covered. */
  ask(card: Card): void {
    if (this.closed) {
      this.waiting = card;
      return;
    }
    this.waiting = null;
    this.up?.hide();
    this.up = card;
    card.show();
  }

  /** It is finished with, whether it was up or waiting. */
  done(): void {
    this.waiting = null;
    this.take();
  }

  /** Clears the room for something bigger. The card comes back afterward. */
  clear(): void {
    this.waiting = this.up ?? this.waiting;
    this.take();
  }

  update(deltaMs: number): void {
    if (this.closed) {
      return;
    }
    this.gap = Math.max(0, this.gap - deltaMs);
    if (this.waiting && !this.up && this.gap === 0) {
      this.ask(this.waiting);
    }
  }

  private take(): void {
    const { up } = this;
    if (up) {
      this.up = null;
      this.gap = GAP_MS;
      up.hide();
    }
  }
}
