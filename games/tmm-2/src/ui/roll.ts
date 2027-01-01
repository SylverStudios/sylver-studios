/** A finger that has moved this far on something to press is moving the card, not pressing. Anywhere else it takes less. */
const SLIP = { press: 10, text: 3 };
/** How fast it glides to where it is going, and how far a flick carries it, in milliseconds. */
const GLIDE = 70;
const FLICK = 160;
/** A finger that has stood still for so many milliseconds before it lifts is no flick. */
const FRESH = 80;
/** A turn that begins with at least this much, in the browser's own pixels, is a notch of a mouse wheel. A trackpad begins with a few. */
const NOTCH = 40;
/** The wheel has to be still for so many milliseconds before it is asked again which of the two it is. */
const STILL = 150;
/** How many pixels a browser means by a line or a page, if it counts in those. */
const COUNTED = [1, 20, 400];

/** The finger that has it: what that came down on, where the card would be with it at the top, and how fast it goes. */
interface Hand {
  id: number;
  act: (() => void) | null;
  down: number;
  from: number;
  slid: boolean;
  y: number;
  ms: number;
  speed: number;
}

/** How far what is on a card has moved up, by a finger, the wheel, a key or an arrow. */
export class Roll {
  /** How far it can go. */
  last = 0;
  private now = 0;
  private goal: number | null = null;
  private hand: Hand | null = null;
  /** When the wheel last turned, and whether by notches. */
  private turned = -Infinity;
  private notched = false;

  get at(): number {
    return Math.round(this.now);
  }

  /** There may be more or less of it than before. It stays where it is, if it can. */
  fit(last: number): void {
    this.last = last;
    this.now = this.within(this.now);
    this.goal = this.goal === null ? null : this.within(this.goal);
  }

  /** Another card, from its top. */
  reset(): void {
    this.halt();
    this.now = 0;
  }

  /** Nothing moves it, and nobody holds it. */
  halt(): void {
    this.goal = null;
    this.hand = null;
  }

  by(pixels: number): void {
    this.to((this.goal ?? this.now) + pixels);
  }

  /**
   * Moves it as far as the browser would. A notch is a long way at once, so it glides there. A trackpad sends
   * many small steps and slows down by itself, so each counts at once, and a glide would only lag behind.
   * `size` is how many pixels of the game one of the browser's is.
   */
  wheel({ deltaY, deltaMode }: Pick<WheelEvent, "deltaY" | "deltaMode">, size: number, ms: number) {
    const pixels = deltaY * (COUNTED[deltaMode] ?? 1);
    if (pixels === 0) {
      return;
    }
    if (ms - this.turned > STILL) {
      this.notched = Math.abs(pixels) >= NOTCH;
    }
    this.turned = ms;
    if (this.notched) {
      this.by(pixels * size);
    } else {
      this.goal = null;
      this.now = this.within(this.now + pixels * size);
    }
  }

  to(at: number): void {
    this.goal = this.within(at);
  }

  /** `act` is what a press there would do. It does it as the finger lifts, unless that has moved the card. */
  grab(id: number, y: number, ms: number, act: (() => void) | null = null): void {
    if (this.hand === null) {
      this.goal = null;
      this.hand = { id, act, down: y, from: this.now + y, slid: false, y, ms, speed: 0 };
    }
  }

  drag(id: number, y: number, ms: number): void {
    const { hand } = this;
    if (hand?.id !== id) {
      return;
    }
    if (!hand.slid) {
      if (Math.abs(y - hand.down) <= (hand.act ? SLIP.press : SLIP.text)) {
        return;
      }
      hand.slid = true;
      hand.from = this.now + y;
    }
    if (ms > hand.ms) {
      hand.speed = (hand.y - y) / (ms - hand.ms);
      hand.y = y;
      hand.ms = ms;
    }
    this.now = this.within(hand.from - y);
  }

  lift(id: number, ms: number): void {
    const { hand } = this;
    if (hand?.id !== id) {
      return;
    }
    this.hand = null;
    if (!hand.slid) {
      hand.act?.();
    } else if (ms - hand.ms < FRESH) {
      this.by(hand.speed * FLICK);
    }
  }

  update(deltaMs: number): void {
    if (this.goal === null) {
      return;
    }
    this.now += (this.goal - this.now) * (1 - Math.exp(-deltaMs / GLIDE));
    if (Math.abs(this.goal - this.now) < 0.5) {
      this.now = this.goal;
      this.goal = null;
    }
  }

  private within(at: number): number {
    return Math.max(0, Math.min(this.last, at));
  }
}
