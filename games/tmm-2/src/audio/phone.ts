/** Safari's say in what kind of sound a page makes. TypeScript does not know of it yet. */
declare global {
  interface Navigator {
    readonly audioSession?: { type: string };
  }
}

/** What a phone takes for a press. It lets sound start inside one of these, and often nowhere else. */
const PRESSES = ["touchend", "mouseup", "keydown"] as const;

/**
 * Keeps the game sounding on a phone, and silent while nobody is looking at it. Phaser starts the
 * sound at the first press, but gives up for good if the phone refuses that once, and after a blur
 * waits for a focus that may never come. So every press starts it again if it has stopped.
 *
 * An iPhone set to silent mutes a game but not a film. Calling this "playback" makes it a film. That
 * also stops whatever else the phone was playing, so it is only claimed while there is something to hear.
 */
export function keepSounding(
  context: EventTarget & Pick<AudioContext, "state" | "resume" | "suspend">,
  audible: () => boolean,
): () => void {
  const listening = new AbortController();
  const { signal } = listening;

  const claim = (): void => {
    if (navigator.audioSession) {
      navigator.audioSession.type = audible() && !document.hidden ? "playback" : "auto";
    }
  };
  const press = (): void => {
    claim();
    if (context.state !== "running") {
      // Refused during a phone call, say. The next press asks again.
      context.resume().catch(() => {});
    }
  };
  /** A film plays on behind a locked screen. Phaser starts the sound again when the page is back. */
  const hush = (): void => {
    if (document.hidden && context.state === "running") {
      context.suspend().catch(() => {});
    }
  };

  for (const event of PRESSES) {
    window.addEventListener(event, press, { signal });
  }
  document.addEventListener("visibilitychange", hush, { signal });
  document.addEventListener("visibilitychange", claim, { signal });
  // Phaser waits a moment before it starts the sound again, and the page may be hidden by then.
  context.addEventListener("statechange", hush, { signal });
  claim();
  return () => listening.abort();
}
