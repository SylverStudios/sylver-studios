import type { CoreEvent, CreatePercussion, KitId, Percussion, View } from "./contract.ts";
import type { Transport } from "./transport.ts";

/** How far ahead of the sound card the kit is asked to schedule. */
const AHEAD_MS = 150;
const LEVEL = 0.8;
/** Most of a frame that may go to rendering drums while a menu is open. */
const WARM_MS = 7;

type Prepare = (kit: KitId, sampleRate: number) => Generator<number>;

export interface Sound {
  readonly muted: boolean;
  /** The last node before the speakers, for measurement. */
  readonly output: AudioNode | null;
  /** Render a few more of a kit's drums. True when there is nothing left to do. */
  warm(kit: KitId): boolean;
  load(view: View, seed: number): void;
  start(beat: number): void;
  pump(view: View): void;
  event(event: CoreEvent, view: View): void;
  audition(key: "q" | "w"): void;
  tick(beat: number, n: number, of: number): void;
  stop(): void;
  setMuted(muted: boolean): void;
}

export function createSound(
  transport: Transport,
  { createPercussion, prepare }: { createPercussion: CreatePercussion; prepare: Prepare },
): Sound {
  let master: GainNode | null = null;
  let kit: Percussion | null = null;
  let loaded = "";
  let cursor = 0;
  let muted = false;
  const warming = new Map<KitId, Generator<number>>();

  function mixer(context: AudioContext) {
    if (!master) {
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 4;
      limiter.ratio.value = 16;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.09;
      master = context.createGain();
      master.gain.value = muted ? 0 : LEVEL;
      master.connect(limiter).connect(context.destination);
    }
    return master;
  }

  return {
    get muted() {
      return muted;
    },
    get output() {
      return master;
    },
    warm(id) {
      const { context } = transport;
      if (!context) {
        return true;
      }
      const work = warming.get(id) ?? prepare(id, context.sampleRate);
      warming.set(id, work);
      const until = performance.now() + WARM_MS;
      while (performance.now() < until) {
        if (work.next().done) {
          return true;
        }
      }
      return false;
    },
    load(view, seed) {
      const { context } = transport;
      const wanted = `${view.kit} ${view.boss} ${view.bpm} ${seed}`;
      if (!context || !transport.running() || wanted === loaded) {
        return;
      }
      kit?.destroy();
      const { kit: id, boss, bpm } = view;
      kit = createPercussion({ context, destination: mixer(context), kit: id, boss, bpm, seed });
      loaded = wanted;
    },
    start(beat) {
      cursor = beat;
      kit?.start(beat);
    },
    pump(view) {
      const edge = transport.edge();
      const to = edge + AHEAD_MS / view.beatMs;
      const from = Math.max(cursor, edge - 0.05);
      if (!kit || to <= from) {
        return;
      }
      kit.pump({ from, to, when: (beat) => transport.when(beat), view });
      cursor = to;
    },
    event(event, view) {
      kit?.event(event, transport.when(event.type === "armed" ? event.sounds : event.beat), view);
    },
    audition(key) {
      if (transport.context) {
        kit?.audition(key, transport.context.currentTime);
      }
    },
    tick(beat, n, of) {
      kit?.tick(transport.when(beat), n, of);
    },
    stop() {
      kit?.stop();
    },
    setMuted(value) {
      muted = value;
      const { context } = transport;
      if (master && context) {
        master.gain.setTargetAtTime(muted ? 0 : LEVEL, context.currentTime, 0.01);
      }
    },
  };
}
