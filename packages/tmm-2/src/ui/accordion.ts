/**
 * His hands while he talks, palms facing each other, playing an accordion that is not there.
 *
 * Timed from footage of him: he does not sway. The hands snap apart, stay there for a beat, snap
 * together, and go to a different width every time.
 */

/**
 * How far apart his hands are goes from 0, nearly touching, to 3, past his shoulders. This is
 * nearest to how he holds them when he says nothing.
 */
const REST = 2;
/** From one width to the next. The whole way takes three. */
const STEP_MS = 45;
const HOLD = { least: 70, most: 330 };
/** The first squeeze comes at once, so that half a second of "You're fired" has all of it. */
const FIRST_HOLD_MS = 70;
/** Hands stay up this long after a line, in case another follows. */
const LINGER_MS = 160;

export class Accordion {
  private readonly random: () => number;
  private reach = REST;
  private target = REST;
  private up = false;
  private stepMs = 0;
  private holdMs = 0;
  private quietMs = 0;
  /** Times he has arrived somewhere since his hands came up. */
  private arrivals = 0;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** How far apart his hands are now, or null when he has put them down. */
  update(deltaMs: number, talking: boolean, calm: boolean): number | null {
    this.quietMs = talking ? 0 : this.quietMs + deltaMs;
    if (!this.up) {
      if (!talking) {
        return null;
      }
      this.up = true;
      this.reach = REST;
      this.target = calm ? REST : 0;
      this.stepMs = STEP_MS;
      this.arrivals = 0;
      return this.reach;
    }
    if (calm) {
      this.reach = REST;
      this.up = this.quietMs < LINGER_MS;
      return this.up ? this.reach : null;
    }
    // In and out once, however short the line, and then home.
    const finishing = this.quietMs >= LINGER_MS && this.arrivals >= 2;
    if (finishing) {
      if (this.reach === REST) {
        this.up = false;
        return null;
      }
      this.target = REST;
    }
    for (let left = deltaMs; left > 0;) {
      if (this.reach === this.target) {
        if (finishing) {
          break;
        }
        const wait = Math.min(left, this.holdMs);
        this.holdMs -= wait;
        left -= wait;
        if (this.holdMs <= 0) {
          this.target = this.next();
          this.stepMs = STEP_MS;
        }
      } else {
        const wait = Math.min(left, this.stepMs);
        this.stepMs -= wait;
        left -= wait;
        if (this.stepMs <= 0) {
          this.reach += Math.sign(this.target - this.reach);
          this.stepMs = STEP_MS;
          if (this.reach === this.target) {
            this.arrive();
          }
        }
      }
    }
    return this.reach;
  }

  private arrive(): void {
    this.arrivals += 1;
    this.holdMs =
      this.arrivals <= 2
        ? FIRST_HOLD_MS
        : HOLD.least + this.random() ** 2 * (HOLD.most - HOLD.least);
  }

  /** The other way, and usually as far as it goes. */
  private next(): number {
    const far = this.arrivals < 2 || this.random() < 0.65;
    if (this.reach >= 2) {
      return far ? 0 : 1;
    }
    return far ? 3 : 2;
  }
}
