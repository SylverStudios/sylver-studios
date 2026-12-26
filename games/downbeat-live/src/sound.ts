import { createBells, pitch } from "./bells.ts";
import type { Bells } from "./bells.ts";
import type {
  CoreEvent,
  CreatePercussion,
  Key,
  KitId,
  Percussion,
  Seat,
  View,
} from "./contract.ts";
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
  audition(key: Key, seat?: Seat): void;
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
  let bells: Bells | null = null;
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

  const at = (beat: number) => transport.when(beat);

  /** The bot tank's strokes are known ahead, so they are struck on the beat like the partners'. */
  function swing(view: View, from: number, to: number) {
    for (const bar of view.bars) {
      for (const note of bar.notes) {
        if (note.plan === "hit" && note.beat >= from && note.beat < to) {
          const { id, step, key, voice, move, beat } = note;
          const stroke = { seq: -1, beat, bar: bar.index, actor: "tank", target: "boss" } as const;
          const how = { grade: "good", offset: 0, sounds: beat, lands: beat } as const;
          const what = { note: id, step, key, voice, move, mode: bar.mode };
          kit?.event({ ...stroke, ...how, ...what, type: "armed" }, at(beat), view);
        }
      }
    }
  }

  /** A person's healer is heard through her bells; the rest of what she does the kit knows. */
  function healer(event: CoreEvent, view: View) {
    if (!bells) {
      return false;
    }
    const bar = view.bars.find(({ index }) => index === event.bar);
    if (event.type === "armed") {
      const note = bar?.parts.healer.find(({ id }) => id === event.note);
      const combo = bar?.healer?.combo;
      if (note && (combo === "mend" || combo === "ward" || combo === "dome")) {
        const loud = event.grade === "perfect" ? 1 : 0.8;
        bells.ring(at(event.sounds), pitch(view.form, bar, note.tone ?? 0), combo, loud);
      }
    } else if (event.type === "guard") {
      bells.hum(at(event.beat), event.held ? pitch(view.form, bar, 0) : null);
    } else if (event.type === "stray") {
      bells.thud(at(event.beat));
    } else if (event.type === "clean" || event.type === "solo") {
      for (let i = 0; i < 3; i++) {
        bells.ring(at(event.beat) + i * 0.05, pitch(view.form, bar, i + 1), "mend", 0.45);
      }
    } else {
      return false;
    }
    return true;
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
      bells?.stop();
      bells = createBells(context, mixer(context));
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
      kit.pump({ from, to, when: at, view });
      if (!view.players.includes("tank")) {
        swing(view, from, to);
      }
      cursor = to;
    },
    event(event, view) {
      if (event.actor !== "healer" || !view.healer || !healer(event, view)) {
        kit?.event(event, at(event.type === "armed" ? event.sounds : event.beat), view);
      }
    },
    audition(key, seat = "tank") {
      const now = transport.context?.currentTime;
      if (now === undefined) {
        return;
      }
      if (seat === "healer") {
        bells?.ring(now, 76, key === "guard" ? "ward" : "mend");
      } else {
        kit?.audition(key, now);
      }
    },
    tick(beat, n, of) {
      kit?.tick(transport.when(beat), n, of);
    },
    stop() {
      kit?.stop();
      bells?.stop();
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
