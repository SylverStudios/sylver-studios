/** What a press asked for is still worth hearing this long afterwards, if the sound was off when it came. */
export const SOON_MS = 1000;
/** Silence longer than this, and whatever was playing when it began is over. */
const LAPSE_MS = 1000;
const PRESSES = ["pointerdown", "touchend", "mouseup", "keydown"] as const;

/**
 * Whether anybody would hear a sound that starts now. The browser stops the clock of the sound while
 * the window is not in front, and the game goes on. Everything started meanwhile would wait for that
 * clock and then play at once, so nothing may be.
 */
export class Hearing {
  private readonly context: EventTarget & Pick<AudioContext, "state">;
  private pressed = -Infinity;
  private silent: number | null = null;
  private readonly listening = new AbortController();

  /** `back` hears that the sound is on again. Whatever began before `over` is over. Null after a mere hiccup. */
  constructor(
    context: EventTarget & Pick<AudioContext, "state">,
    back: (over: number | null) => void,
  ) {
    this.context = context;
    const { signal } = this.listening;
    this.silent = this.on ? null : performance.now();
    context.addEventListener(
      "statechange",
      () => {
        const now = performance.now();
        if (!this.on) {
          this.silent ??= now;
        } else if (this.silent !== null) {
          const over = now - this.silent > LAPSE_MS ? this.silent : null;
          this.silent = null;
          back(over);
        }
      },
      { signal },
    );
    for (const event of PRESSES) {
      window.addEventListener(event, () => (this.pressed = performance.now()), {
        signal,
        capture: true,
      });
    }
  }

  get on(): boolean {
    return this.context.state === "running";
  }

  /** The player has just pressed something, which starts the sound if anything can. */
  get soon(): boolean {
    return performance.now() - this.pressed < SOON_MS;
  }

  stop(): void {
    this.listening.abort();
  }
}
