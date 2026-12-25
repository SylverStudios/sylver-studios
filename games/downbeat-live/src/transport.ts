/**
 * The one clock. A beat is "heard" when its sound leaves the speaker, so the clock is the
 * audio device's output position, minus the player's own calibration offset.
 */
export interface Transport {
  readonly context: AudioContext | null;
  readonly offset: number;
  /** Opens the device early, silent, to learn its sample rate. */
  prime(): void;
  /** Must be called from a user gesture. Resolves whether or not sound is available. */
  unlock(): Promise<void>;
  running(): boolean;
  setOffset(ms: number): void;
  /** Make `beat` heard `lead` ms from now. */
  begin(beat: number, bpm: number, lead: number): void;
  /** The beat heard at a performance.now() time. */
  heard(at: number): number;
  /** AudioContext seconds at which a beat must be scheduled. Never in the past. */
  when(beat: number): number;
  /** The beat the sound card is about to receive. */
  edge(): number;
  /** Refresh the audio to screen clock mapping. Once per frame. */
  sync(): void;
}

const SNAP = 0.045;
const EASE = 0.06;

export function createTransport(): Transport {
  let context: AudioContext | null = null;
  let origin = 0;
  let secondsPerBeat = 0.75;
  let offset = 0;
  /** Heard context time minus performance time, in seconds. */
  let shift = 0;
  let synced = false;

  const running = () => context?.state === "running";

  function sample() {
    if (!context || !running()) {
      return 0;
    }
    const now = performance.now() / 1000;
    const stamp = context.getOutputTimestamp?.();
    if (stamp?.performanceTime && stamp.contextTime) {
      const heard = stamp.contextTime + now - stamp.performanceTime / 1000;
      const lag = context.currentTime - heard;
      if (lag > -0.05 && lag < 0.8) {
        return Math.min(heard, context.currentTime) - now;
      }
    }
    return context.currentTime - (context.outputLatency || context.baseLatency || 0) - now;
  }

  function sync() {
    const fresh = sample();
    shift = !synced || Math.abs(fresh - shift) > SNAP ? fresh : shift + (fresh - shift) * EASE;
    synced = true;
  }

  const contextNow = () => (running() && context ? context.currentTime : performance.now() / 1000);

  return {
    get context() {
      return context;
    },
    get offset() {
      return offset;
    },
    running,
    prime() {
      try {
        context ??= new AudioContext({ latencyHint: "interactive" });
      } catch {
        context = null;
      }
    },
    async unlock() {
      try {
        context ??= new AudioContext({ latencyHint: "interactive" });
        if (context.state !== "running") {
          await Promise.race([
            context.resume(),
            new Promise((resolve) => {
              setTimeout(resolve, 900);
            }),
          ]);
        }
      } catch {
        context = null;
      }
      synced = false;
      sync();
    },
    setOffset(ms) {
      offset = ms;
    },
    begin(beat, bpm, lead) {
      secondsPerBeat = 60 / bpm;
      synced = false;
      sync();
      origin = contextNow() + lead / 1000 - beat * secondsPerBeat;
    },
    heard(at) {
      return (at / 1000 + shift - offset / 1000 - origin) / secondsPerBeat;
    },
    when(beat) {
      return Math.max(contextNow(), origin + beat * secondsPerBeat);
    },
    edge() {
      return (contextNow() - origin) / secondsPerBeat;
    },
    sync,
  };
}
