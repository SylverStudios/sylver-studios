import type { Box } from "./fitPlan.ts";

export interface Released<G, S, X> {
  growth: Array<G>;
  score: S | null;
  toasts: Array<X>;
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * The class card owns its band from the moment it shows until its fade-out ends. While it does, growth banners
 * queue in the order they came (one per family, latest value), score celebrations coalesce into the latest one,
 * toasts that would touch the card wait, and a centre callout that would touch it drops just under it. On close
 * everything held comes back for the HUD to play.
 */
export class CardBand<G, S, X> {
  private card: Box | null = null;
  private gap = 0;
  private held: Array<{ key: string; item: G }> = [];
  private latest: S | null = null;
  private waiting: Array<X> = [];

  get isOpen(): boolean {
    return this.card !== null;
  }

  open(card: Box, gap: number): void {
    this.card = card;
    this.gap = gap;
  }

  /** A growth banner already on screen when the card opens leaves at once and plays first afterwards. */
  yieldGrowth(key: string, item: G): void {
    if (!this.held.some((g) => g.key === key)) {
      this.held.unshift({ key, item });
    }
  }

  /** A score celebration already on screen when the card opens leaves at once unless a newer one comes. */
  yieldScore(item: S): void {
    this.latest ??= item;
  }

  /** True when the growth banner may show now; otherwise it waits its turn. */
  growth(key: string, item: G): boolean {
    if (!this.card) {
      return true;
    }
    this.held = this.held.filter((g) => g.key !== key);
    this.held.push({ key, item });
    return false;
  }

  /** True when the score celebration may show now; otherwise it becomes the one that plays later. */
  score(item: S): boolean {
    if (!this.card) {
      return true;
    }
    this.latest = item;
    return false;
  }

  /** True when the toast may show now; it waits when it has no clear place (null) or would touch the card. */
  toast(rect: Box | null, item: X): boolean {
    if (!this.card || (rect && !hits(rect, this.card))) {
      return true;
    }
    this.waiting.push(item);
    return false;
  }

  /** How far down a centre callout moves to clear the card (0 when it already does). */
  centre(rect: Box): number {
    const card = this.card;
    return card && hits(rect, card) ? card.y + card.h + this.gap - rect.y : 0;
  }

  close(): Released<G, S, X> {
    const out = { growth: this.held.map((g) => g.item), score: this.latest, toasts: this.waiting };
    this.card = null;
    this.held = [];
    this.latest = null;
    this.waiting = [];
    return out;
  }
}
