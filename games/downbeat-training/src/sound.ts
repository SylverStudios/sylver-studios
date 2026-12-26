/**
 * The training room's sound: the groove, from the main game's synthesized drum kit, and the player's
 * own voices from `instruments.ts`. Nothing is loaded: every voice is rendered in code.
 */
import type { Transport } from "../../downbeat-live/src/transport.ts";
import { COMBOS, SOUNDS, STRIKES } from "./combos.ts";
import type { Hero } from "./combos.ts";
import type { GameEvent } from "./engine.ts";
import { INSTRUMENTS } from "./groove/instruments.ts";
import type { Cue } from "./groove/intro.ts";
import { createVoicing, noteFor, parts } from "./groove/voicing.ts";
import type { Voicing } from "./groove/voicing.ts";
import { BACKING, FORMS, renderVoice, VOICES } from "./kit.js";

/** How far ahead of the sound card the groove is scheduled. */
const AHEAD_BEATS = 0.35;
/** A combo's bell follows its last hit by this much, in seconds. */
const AFTER = 0.09;
const CHORDS = FORMS[24][1].chords;
/** The groove's own loudness. */
const LEVELS = new Map(
  Object.entries({
    sticks: 0.55,
    hat: 0.2,
    hatOpen: 0.13,
    bass: 0.32,
    choir: 0.14,
    shime: 0.22,
    kane: 0.09,
    shout: 0.22,
  }),
);
const GROOVES = { tank: BACKING.shield.attack, archer: BACKING.mace.attack };

/** The chord under a half beat: one a bar, four bars round. */
export const chordAt = (tick: number) =>
  CHORDS[((Math.floor(tick / 8) % CHORDS.length) + CHORDS.length) % CHORDS.length];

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

/** The groove's voices, with the note of the pitched ones. */
function backing() {
  return [
    { name: "sticks", midi: 0 },
    ...Object.values(GROOVES).flatMap((groove) =>
      groove.filter(({ voice }) => voice !== "bass").map(({ voice }) => ({ name: voice, midi: 0 })),
    ),
    ...CHORDS.flatMap(({ root, pad }) => [
      { name: "bass", midi: root },
      ...pad.map((midi) => ({ name: "choir", midi })),
    ]),
  ];
}

export interface Groove {
  at: number;
  level: number;
  stopAt?: number;
  midi?: number;
}

/** Lets the page breathe between renders. */
const rest = () =>
  new Promise((resolve) => {
    setTimeout(resolve);
  });

export function createSound(transport: Transport) {
  let master: GainNode | null = null;
  let voicing: Voicing | null = null;
  let muted = false;
  let cursor = 0;
  /** The intro's notes, each played when the groove reaches it. */
  let cues: Array<Cue> = [];
  let played = 0;
  const buffers = new Map<string, AudioBuffer>();
  const live = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>();

  function buffer(context: BaseAudioContext, name: string, midi: number) {
    const id = `${name} ${midi}`;
    let made = buffers.get(id);
    if (!made) {
      const voice = VOICES[name];
      const rate = voice.rate ?? context.sampleRate;
      const data = renderVoice(name, rate, voice.layers.length - 1, 0, midi);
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

  function drum(name: string, { at, level, stopAt, midi = 0 }: Groove) {
    const { context } = transport;
    if (!context) {
      return;
    }
    const start = Math.max(context.currentTime, at);
    const source = context.createBufferSource();
    source.buffer = buffer(context, name, midi);
    const gain = context.createGain();
    gain.gain.value = (LEVELS.get(name) ?? 0.2) * level;
    source.connect(gain).connect(mixer(context));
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

  /** One sixteenth of the groove. `tier` adds layers as combos chain. */
  function groove(hero: Hero, beat: number, tier: number) {
    const at = transport.when(beat);
    if (beat < 0) {
      if (Number.isInteger(beat)) {
        drum("sticks", { at, level: 0.8 + (beat + 4) * 0.2 });
      }
      return;
    }
    const slot = Math.round(beat * 4) % 16;
    const bar = Math.floor(beat / 4) % 4;
    const chord = CHORDS[bar];
    for (const layer of GROOVES[hero]) {
      const digit = Number(layer.grid[slot]) || 0;
      if (!digit || tier < (layer.tier ?? 0) || (layer.bar ?? bar) !== bar) {
        continue;
      }
      const midi = layer.voice === "bass" ? chord.root : 0;
      drum(layer.voice, { at, level: digit / 9, midi });
    }
    if (slot === 0) {
      const stopAt = transport.when(beat + 4);
      for (const midi of chord.pad) {
        drum("choir", { at, level: 0.3, stopAt, midi });
      }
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
    players()?.play(spec, { at, level, tick, held, chord: chordAt(tick).pad });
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
    async warm() {
      const { context } = transport;
      const player = players();
      if (!context || !player) {
        return;
      }
      for (const { name, midi } of backing()) {
        buffer(context, name, midi);
        await rest();
      }
      const wanted = new Map<string, { name: string; midi: number }>();
      for (const { name, tune } of needed().flatMap(parts)) {
        const notes = INSTRUMENTS.get(name)!.pitched
          ? Array.from({ length: 32 }, (_, tick) => noteFor(name, chordAt(tick).pad, tick, tune))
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
    },
    pump(hero: Hero, tier: number) {
      const edge = transport.edge();
      // After a stall, skip what was missed instead of playing it all at once.
      cursor = Math.max(cursor, Math.ceil((edge - 0.1) * 4) / 4);
      for (; cursor < edge + AHEAD_BEATS; cursor += 0.25) {
        groove(hero, cursor, tier);
        for (const cue of cues) {
          if (cue.beat === cursor) {
            play(cue.sound, { at: transport.when(cursor), tick: Math.round(cursor * 2) });
          }
        }
      }
    },
    play,
    /** What an event sounds like. `at` holds a press that came a moment early to its beat. */
    answer(event: GameEvent, at?: number) {
      if (event.type === "press") {
        const { tick, button } = event;
        const level = event.kind === "scramble" ? 0.5 : 1;
        play(event.sound, { at, level, tick, held: button === "F" });
      } else if (event.type === "combo") {
        const now = transport.context?.currentTime ?? 0;
        const tick = event.start + event.length - 2;
        play(SOUNDS[event.size], { at: Math.max(at ?? 0, now) + AFTER, tick });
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
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
