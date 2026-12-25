import type { Rect } from "../layout.ts";

/** Who gives way to whom. A higher one cuts in on a lower one. */
export const RANK = { chatter: 0, deed: 1, alarm: 2, court: 3 } as const;
export type Rank = keyof typeof RANK;

/** One card or banner that wants to be read. */
export interface Turn {
  /** Only the newest of a kind waits. */
  kind: string;
  /** `chatter` comments on things, `deed` is what the player just did, `alarm` needs dealing with. */
  rank: Rank;
  show: () => void;
  hide: () => void;
  /** How long it stays up. Infinity until `done`. */
  lasts: number;
  /** Cuts in on its equals too, for a line that is said at this very moment. */
  now?: boolean;
  /** How long it is still worth reading. 0 means now or never, Infinity that it must be read. */
  fresh?: number;
  /** While true, its time does not run out. */
  held?: () => boolean;
  /** Where it is on screen, so that nothing under it answers for it. */
  bounds?: () => Rect;
}

interface Waiting {
  turn: Turn;
  waited: number;
}

/** Everything gets at least this long before an equal takes its place. */
const LEAST_MS = 1600;
const FRESH_MS = 9000;
/** One is away before the next one comes. */
const GAP_MS = 170;

const isMust = ({ fresh }: Turn): boolean => fresh === Infinity;

/** Lets one card or banner be up at a time. The others wait for it, or are forgotten. */
export class Floor {
  /** While the game is covered, nothing goes up. What must be read waits. */
  closed = false;
  private holder: Turn | null = null;
  private age = 0;
  private gap = 0;
  private waiting: Array<Waiting> = [];

  get kind(): string | null {
    return this.holder?.kind ?? null;
  }

  get bounds(): Rect | null {
    return this.holder?.bounds?.() ?? null;
  }

  /** Puts it up, or in the queue. True if it went up at once. */
  ask(turn: Turn): boolean {
    if (!this.closed && this.yields(turn)) {
      this.waiting = this.waiting.filter(
        (each) => each.turn.kind !== turn.kind || (isMust(each.turn) && !isMust(turn)),
      );
      this.give(turn);
      return true;
    }
    if (turn.fresh !== 0) {
      this.queue({ turn, waited: 0 });
    }
    return false;
  }

  /** It is finished with, whether it was up or waiting. */
  done(kind: string): void {
    this.waiting = this.waiting.filter(({ turn }) => turn.kind !== kind);
    if (this.holder?.kind === kind) {
      this.take();
    }
  }

  /** Clears the room for something bigger. What must be read comes back afterwards. */
  clear(): void {
    const { holder } = this;
    if (holder) {
      this.take();
      this.waiting.unshift({ turn: holder, waited: 0 });
    }
    this.waiting = this.waiting.filter(({ turn }) => isMust(turn));
  }

  update(deltaMs: number): void {
    if (this.closed) {
      return;
    }
    this.age += deltaMs;
    this.gap = Math.max(0, this.gap - deltaMs);
    if (this.holder && this.age >= this.holder.lasts && !this.holder.held?.()) {
      this.take();
    }
    for (const entry of this.waiting) {
      entry.waited += deltaMs;
    }
    this.waiting = this.waiting.filter(({ turn, waited }) => waited <= (turn.fresh ?? FRESH_MS));
    const next = this.waiting.reduce<Waiting | null>(
      (best, each) => (best && RANK[best.turn.rank] >= RANK[each.turn.rank] ? best : each),
      null,
    );
    if (next && this.gap === 0 && this.yields(next.turn)) {
      this.waiting = this.waiting.filter((each) => each !== next);
      this.give(next.turn);
    }
  }

  private yields(turn: Turn): boolean {
    const { holder } = this;
    if (!holder) {
      return true;
    }
    const over = RANK[turn.rank] - RANK[holder.rank];
    return over > 0 || (over === 0 && (turn.now === true || this.age >= LEAST_MS));
  }

  private give(turn: Turn): void {
    const { holder, age } = this;
    if (holder) {
      holder.hide();
      const outranked = RANK[turn.rank] > RANK[holder.rank] && age < LEAST_MS;
      const unread = isMust(holder) && age < holder.lasts / 2;
      if (holder.kind !== turn.kind && (outranked || unread)) {
        this.queue({ turn: holder, waited: 0 });
      }
    }
    this.holder = turn;
    this.age = 0;
    turn.show();
  }

  private take(): void {
    const { holder } = this;
    this.holder = null;
    this.gap = GAP_MS;
    holder?.hide();
  }

  private queue(entry: Waiting): void {
    const { kind, fresh } = entry.turn;
    this.waiting = this.waiting.filter(
      ({ turn }) => turn.kind !== kind || (turn.fresh === Infinity && fresh !== Infinity),
    );
    this.waiting.push(entry);
  }
}
