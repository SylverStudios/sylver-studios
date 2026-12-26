/**
 * The band and the boss come from the percussion kit. What the players themselves set off is played
 * with the training room's voices, so that it sits inside the groove and leaves the warnings clear.
 */
import { INSTRUMENTS } from "../../downbeat-training/src/groove/instruments.ts";
import type { Cue } from "../../downbeat-training/src/groove/intro.ts";
import { createVoicing, parts } from "../../downbeat-training/src/groove/voicing.ts";
import type { Voicing } from "../../downbeat-training/src/groove/voicing.ts";
import { createBells, pitch } from "./bells.ts";
import type { Bells } from "./bells.ts";
import type {
  CoreEvent,
  CreatePercussion,
  Key,
  KitId,
  Percussion,
  PlayerSound,
  Seat,
  View,
} from "./contract.ts";
import { FORMS, HOME } from "./percussion/charts.js";
import type { Transport } from "./transport.ts";

/** How far ahead of the sound card the kit is asked to schedule. */
const AHEAD_MS = 150;
const LEVEL = 0.8;
/** Most of a frame that may go to rendering drums while a menu is open. */
const WARM_MS = 7;
/** What each of the tank's strokes sounds like: attack, shield up and bang stay apart. */
const STROKES = new Map(
  Object.entries({
    sword: "drum+tink",
    heavy: "knock+tink@3",
    guard: "plate",
    shield: "knock+tink@2",
    tomHigh: "drum@1.4",
    tomMid: "drum@1.15",
    tomFloor: "drum@0.8+knock",
    don: "drum",
    ko: "drum@1.3+tink",
    ka: "knock@1.4",
    block: "plate+knock@0.8",
  }),
);
/** The same three as each weapon opens them, for the menu and the intro. */
const INPUTS: Record<KitId, Record<Key, string>> = {
  shield: { guard: "guard", light: "sword", heavy: "heavy" },
  mace: { guard: "block", light: "don", heavy: "ko" },
};
/** The bot archer plays behind the players, and her own bells ring a little over them. */
const ARCHER = 0.45;
const BELL = 1.4;
/** A wrong press is softer than anything that lands. */
const MISS = 0.75;
/** The nock's wood tap comes this long before the string, in seconds. */
const NOCK = 0.08;

type Prepare = (kit: KitId, sampleRate: number) => Generator<number>;

export interface Sound {
  readonly muted: boolean;
  /** The last node before the speakers, for measurement. */
  readonly output: AudioNode | null;
  /** Render a few more of a kit's drums. True when there is nothing left to do. */
  warm(kit: KitId): boolean;
  load(view: View, seed: number): void;
  /** `intro` is the pattern to play on the way to the count, its sounds saying "seat input". */
  start(beat: number, intro?: Array<Cue>): void;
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
  let voicing: Voicing | null = null;
  let weapon: KitId = "shield";
  let cues: Array<Cue> = [];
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

  /** A player's sound, in the key of the bar it falls in. */
  function play(spec: string, when: number, level = 1, view?: View, midi?: number) {
    const bar = view?.bars.find(({ start }) => view.beat >= start && view.beat < start + 4);
    const chord =
      !view || !bar || bar.step4 === 4 ? HOME : FORMS[view.form][bar.phrase].chords[bar.step4];
    const tick = Math.max(0, Math.round((view?.beat ?? 0) * 2));
    voicing?.play(spec, { at: when, level, midi, tick, chord: chord.pad });
  }

  /** What the percussion kit hands over because a player set it off. */
  function player(sound: PlayerSound, when: number, view: View) {
    if (sound.type === "stroke") {
      play(STROKES.get(sound.voice) ?? "", when, sound.level, view);
    } else if (sound.type === "wild") {
      play("thud", when, MISS, view);
    } else if (sound.type === "block") {
      play(sound.by === "healer" ? "bell@3" : "plate+tink@2", when, 1, view);
    } else if (sound.type === "clean") {
      // A moment after the last stroke, and no crash of cymbals.
      play(sound.combo === "solo" ? "shimmer+bell@0+bell@2" : "bell@2", when + 0.09, 1, view);
    } else if (sound.type === "stack") {
      play(`bell@${sound.now}`, when + 0.09, 0.6, view);
    } else {
      const level = (0.5 + 0.5 * sound.accent) * ARCHER;
      play("tap", when - NOCK, level * 0.7, view);
      play("pluck+bow", when, level, view, sound.midi);
    }
  }

  /** One of a player's inputs by itself. */
  function sample(seat: Seat, key: Key, when: number) {
    if (seat === "healer") {
      play(key === "guard" ? "pluck" : "bell", when, 0.9, undefined, key === "guard" ? 64 : 76);
    } else {
      play(STROKES.get(INPUTS[weapon][key]) ?? "", when);
    }
  }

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
        const midi = pitch(view.form, bar, note.tone ?? 0);
        // Her ward is plucked, lower; the others ring.
        if (combo === "ward") {
          play("pluck", at(event.sounds), loud, view, midi - 12);
        } else {
          play("bell", at(event.sounds), loud * BELL, view, midi);
        }
      }
    } else if (event.type === "guard") {
      bells.hum(at(event.beat), event.held ? pitch(view.form, bar, 0) : null);
    } else if (event.type === "stray") {
      play("thud", at(event.beat), MISS, view);
    } else if (event.type === "clean" || event.type === "solo") {
      for (let i = 0; i < 2; i++) {
        play("bell", at(event.beat) + 0.09 + i * 0.07, 0.6, view, pitch(view.form, bar, i + 1));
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
      voicing ??= createVoicing(context, mixer(context));
      const { kit: id, boss, bpm } = view;
      weapon = id;
      // Rendered now, so that no first press is late.
      for (const { name } of [...STROKES.values(), "thud+tap+bow"].flatMap(parts)) {
        if (!INSTRUMENTS.get(name)!.pitched) {
          voicing.warm(name, 69);
        }
      }
      // The kit asks while it is handling the event or the beat this view is for.
      let seen = view;
      const made = createPercussion({
        context,
        destination: mixer(context),
        kit: id,
        boss,
        bpm,
        seed,
        player: (sound, when) => player(sound, when, seen),
      });
      kit = {
        ...made,
        pump(window) {
          seen = window.view;
          made.pump(window);
        },
        event(event, when, now) {
          seen = now;
          made.event(event, when, now);
        },
      };
      loaded = wanted;
    },
    start(beat, intro = []) {
      cursor = beat;
      cues = intro;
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
      for (const cue of cues) {
        if (cue.beat >= from && cue.beat < to) {
          const [who, input] = cue.sound.split(" ");
          const key = input === "guard" || input === "heavy" ? input : "light";
          sample(who === "healer" ? "healer" : "tank", key, at(cue.beat));
        }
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
      sample(seat, key, now);
    },
    tick(beat, n, of) {
      kit?.tick(transport.when(beat), n, of);
    },
    stop() {
      kit?.stop();
      bells?.stop();
      voicing?.stop();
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
