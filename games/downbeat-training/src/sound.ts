/**
 * The training room's sound: the environment's song, played on the main game's synthesized kit, and the
 * player's own voices from `instruments.ts`. Nothing is loaded: every voice is rendered in code.
 *
 * The song's drums are always heard. Bass, chords and melody each have their own volume, set on a bar
 * line, so a layer comes and goes without anything being scheduled differently.
 */
import type { Transport } from "../../downbeat-live/src/transport.ts";
import { COMBOS, SOUNDS, STRIKES } from "./combos.ts";
import type { GameEvent } from "./engine.ts";
import { chordOf, notesAt, notesOf } from "./groove/band.ts";
import type { Song } from "./groove/band.ts";
import { INSTRUMENTS } from "./groove/instruments.ts";
import type { Cue } from "./groove/intro.ts";
import { createVoicing, noteFor, parts } from "./groove/voicing.ts";
import type { Voicing } from "./groove/voicing.ts";
import { LAYERS } from "./groove/rewards.ts";
import { renderVoice, VOICES } from "./kit.js";

/** How far ahead of the sound card the groove is scheduled. */
const AHEAD_BEATS = 0.35;
/** A combo's bell follows its last hit by this much, in seconds. */
const AFTER = 0.09;
/** The count-in's sticks. */
const STICKS = 0.55;
/** How quickly a layer comes and goes, in seconds. */
const FADE_IN = 0.012;
const FADE_OUT = 0.08;

/** Every spec the player can set off. Throws on a voice that does not exist. */
export function needed() {
  const all = [
    ...COMBOS.flatMap((combo) => combo.sound),
    ...Object.values(STRIKES).map((strike) => strike.sound),
    ...Object.values(SOUNDS),
  ];
  all.forEach(parts);
  return all;
}

interface Play {
  at: number;
  level: number;
  stopAt?: number;
  midi?: number;
  /** The drum's soft take. */
  soft?: boolean;
  /** 0 for the drums, then the layers. */
  layer?: number;
}

/** Lets the page breathe between renders. */
const rest = () =>
  new Promise((resolve) => {
    setTimeout(resolve);
  });

export function createSound(transport: Transport, first: Song) {
  let song = first;
  /** Layers asked for. */
  let level = 0;
  let master: GainNode | null = null;
  /** The volume of each layer over the drums. */
  let buses: Array<GainNode> = [];
  let voicing: Voicing | null = null;
  let muted = false;
  let cursor = 0;
  /** The intro's notes, each played when the groove reaches it. */
  let cues: Array<Cue> = [];
  let played = 0;
  const buffers = new Map<string, AudioBuffer>();
  const live = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>();

  function buffer(context: BaseAudioContext, name: string, midi: number, soft = false) {
    const id = `${name} ${midi} ${soft}`;
    let made = buffers.get(id);
    if (!made) {
      const voice = VOICES[name];
      const rate = voice.rate ?? context.sampleRate;
      const data = renderVoice(name, rate, soft ? 0 : voice.layers.length - 1, 0, midi);
      made = context.createBuffer(data.length, data[0].length, rate);
      for (const [channel, values] of data.entries()) {
        made.copyToChannel(new Float32Array(values), channel);
      }
      buffers.set(id, made);
    }
    return made;
  }

  function mixer(context: BaseAudioContext) {
    if (!master) {
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 14;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.09;
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(limiter).connect(context.destination);
      buses = Array.from({ length: LAYERS }, (_, i) => {
        const bus = context.createGain();
        bus.gain.value = i < level ? 1 : 0;
        bus.connect(master!);
        return bus;
      });
    }
    return master;
  }

  function players() {
    const { context } = transport;
    if (!context) {
      return null;
    }
    voicing ??= createVoicing(context, mixer(context));
    return voicing;
  }

  function drum(name: string, { at, level: loud, stopAt, midi = 0, soft, layer = 0 }: Play) {
    const { context } = transport;
    if (!context) {
      return;
    }
    const start = Math.max(context.currentTime, at);
    const source = context.createBufferSource();
    source.buffer = buffer(context, name, midi, soft);
    const gain = context.createGain();
    gain.gain.value = loud;
    const out = mixer(context);
    source.connect(gain).connect(layer ? buses[layer - 1] : out);
    source.start(start);
    const voice = { source, gain };
    live.add(voice);
    played++;
    source.onended = () => {
      live.delete(voice);
      gain.disconnect();
    };
    if (stopAt) {
      gain.gain.setTargetAtTime(0, stopAt, 0.03);
      source.stop(stopAt + 0.2);
    }
  }

  /** One sixteenth of the song. Every layer is played; the buses say which are heard. */
  function groove(beat: number) {
    const at = transport.when(beat);
    if (beat < 0) {
      if (Number.isInteger(beat)) {
        drum("sticks", { at, level: STICKS * (0.8 + (beat + 4) * 0.2) });
      }
      return;
    }
    for (const note of notesAt(song, Math.round(beat * 4))) {
      const { voice, midi, soft, layer } = note;
      const stopAt = note.beats ? transport.when(beat + note.beats) : undefined;
      drum(voice, { at, level: note.level, midi, soft, layer, stopAt });
    }
  }

  /** A player's sound on a half beat, in the key of that bar. */
  function play(
    spec: string,
    {
      at,
      level,
      tick = 0,
      held,
    }: { at?: number; level?: number; tick?: number; held?: boolean } = {},
  ) {
    players()?.play(spec, { at, level, tick, held, chord: chordOf(song, tick).pad });
  }

  return {
    get muted() {
      return muted;
    },
    /** How many sounds have been started, for tests. */
    get played() {
      return played + (voicing?.played ?? 0);
    },
    setMuted(value: boolean) {
      muted = value;
      const { context } = transport;
      if (master && context) {
        master.gain.setTargetAtTime(muted ? 0 : 0.8, context.currentTime, 0.01);
      }
    },
    /** Renders every voice, a few at a time, so the first press is not late. */
    /** The song to play from the next run on. */
    use(next: Song) {
      song = next;
    },
    /** Layers asked for, for tests. */
    get level() {
      return level;
    },
    /** How many layers are heard from a beat on: a bar line. */
    setLevel(next: number, beat: number) {
      const { context } = transport;
      if (context) {
        const when = transport.when(beat);
        for (const [i, bus] of buses.entries()) {
          const on = i < next;
          if (on !== i < level) {
            bus.gain.setTargetAtTime(on ? 1 : 0, when, on ? FADE_IN : FADE_OUT);
          }
        }
      }
      level = next;
    },
    async warm() {
      const { context } = transport;
      const player = players();
      if (!context || !player) {
        return;
      }
      for (const { voice, midi, soft } of [
        { voice: "sticks", midi: 0, soft: false },
        ...notesOf(song),
      ]) {
        buffer(context, voice, midi, soft);
        await rest();
      }
      const wanted = new Map<string, { name: string; midi: number }>();
      for (const { name, tune } of needed().flatMap(parts)) {
        const notes = INSTRUMENTS.get(name)!.pitched
          ? Array.from({ length: 8 * song.chords.length }, (_, tick) =>
              noteFor(name, chordOf(song, tick).pad, tick, tune),
            )
          : [69];
        for (const midi of notes) {
          wanted.set(`${name} ${midi}`, { name, midi });
        }
      }
      for (const { name, midi } of wanted.values()) {
        player.warm(name, midi);
        await rest();
      }
    },
    start(beat: number, intro: Array<Cue> = []) {
      cursor = beat;
      cues = intro;
      level = 0;
      const { context } = transport;
      if (context) {
        for (const bus of buses) {
          bus.gain.cancelScheduledValues(0);
          bus.gain.value = 0;
        }
      }
    },
    pump() {
      const edge = transport.edge();
      // After a stall, skip what was missed instead of playing it all at once.
      cursor = Math.max(cursor, Math.ceil((edge - 0.1) * 4) / 4);
      for (; cursor < edge + AHEAD_BEATS; cursor += 0.25) {
        groove(cursor);
        for (const cue of cues) {
          if (cue.beat === cursor) {
            play(cue.sound, { at: transport.when(cursor), tick: Math.round(cursor * 2) });
          }
        }
      }
    },
    play,
    /**
     * What an event sounds like. `at` holds a press that came a moment early to its beat, and `mix` is
     * the bonus a combo was finished with.
     */
    answer(event: GameEvent, at?: number, mix = 0) {
      if (event.type === "press") {
        const { tick, button } = event;
        const level = event.kind === "scramble" ? 0.5 : 1;
        play(event.sound, { at, level, tick, held: button === "F" });
      } else if (event.type === "combo") {
        const now = transport.context?.currentTime ?? 0;
        const tick = event.start + event.length - 2;
        const after = Math.max(at ?? 0, now) + AFTER;
        // A set-up combo has its own sound in place of the usual one.
        play(event.from ? SOUNDS.link : SOUNDS[event.size], { at: after, tick });
        if (mix > 0) {
          play([SOUNDS.mix1, SOUNDS.mix2, SOUNDS.mix3][mix - 1], {
            at: after + AFTER,
            tick,
            level: 0.8,
          });
        }
      } else if (event.type === "release" && event.button === "F") {
        voicing?.release();
      }
    },
    stop() {
      const { context } = transport;
      if (context) {
        for (const { source, gain } of live) {
          gain.gain.setTargetAtTime(0, context.currentTime, 0.03);
          source.stop(context.currentTime + 0.2);
        }
      }
      voicing?.stop();
      level = 0;
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
