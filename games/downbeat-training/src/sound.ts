/**
 * The groove and every noise, from the main game's synthesized drum kit. Nothing is loaded: each
 * voice is rendered once into a buffer.
 */
import type { Transport } from "../../downbeat-live/src/transport.ts";
import { COMBOS, SOUNDS, STRIKES } from "./combos.ts";
import type { Hero } from "./combos.ts";
import { BACKING, FORMS, renderVoice, VOICES } from "./kit.js";

/** How far ahead of the sound card the groove is scheduled. */
const AHEAD_BEATS = 0.35;
const CHORDS = FORMS[24][1].chords;
const PITCHED = new Set(["pluck", "chime", "choir", "bass"]);
const LEVELS = new Map(
  Object.entries({
    sword: 0.9,
    heavy: 1,
    shield: 0.85,
    guard: 0.75,
    tomHigh: 0.7,
    tomMid: 0.75,
    tomFloor: 0.85,
    sticks: 0.55,
    thud: 0.5,
    arrow: 0.8,
    pluck: 0.6,
    choir: 0.14,
    bell: 0.3,
    crash: 0.45,
    odaiko: 0.6,
    impact: 0.45,
    // The groove's own loudness.
    hat: 0.2,
    hatOpen: 0.13,
    bass: 0.32,
    shime: 0.22,
    kane: 0.09,
    shout: 0.22,
  }),
);
const GROOVES = { tank: BACKING.shield.attack, archer: BACKING.mace.attack };

/** "shield+pluck@64" as its voices. */
export function parts(spec: string) {
  return spec.split("+").map((part) => {
    const [name, tune] = part.split("@");
    const pitched = PITCHED.has(name);
    return {
      name,
      midi: pitched ? Number(tune ?? 64) : 0,
      rate: pitched || !tune ? 1 : Number(tune),
    };
  });
}

/** Every voice and note the game can ask for. */
export function needed() {
  const specs = [
    ...COMBOS.flatMap((combo) => combo.sound),
    ...Object.values(STRIKES).map((strike) => strike.sound),
    ...Object.values(SOUNDS),
    ...Object.values(GROOVES).flatMap((groove) =>
      groove.filter(({ voice }) => voice !== "bass").map(({ voice }) => voice),
    ),
    ...CHORDS.flatMap((chord) => [
      `bass@${chord.root}`,
      ...chord.pad.map((midi) => `choir@${midi}`),
    ]),
    "sticks",
  ];
  const all = new Map(
    specs.flatMap(parts).map(({ name, midi }) => [`${name} ${midi}`, { name, midi }]),
  );
  for (const { name } of all.values()) {
    if (!Object.hasOwn(VOICES, name)) {
      throw new Error(`There is no voice called "${name}"`);
    }
  }
  return [...all.values()];
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}
export interface Play {
  at?: number;
  level?: number;
  stopAt?: number;
  /** Ring on until the button comes up. */
  held?: boolean;
}

export function createSound(transport: Transport) {
  let master: GainNode | null = null;
  let muted = false;
  let cursor = 0;
  let played = 0;
  const rendered = new Map<string, Array<Float32Array>>();
  const buffers = new Map<string, AudioBuffer>();
  const live = new Set<Voice>();
  let holding: Array<Voice> = [];

  function samples(name: string, midi: number, sampleRate: number) {
    const rate = VOICES[name].rate ?? sampleRate;
    const id = `${name} ${midi}`;
    let data = rendered.get(id);
    if (!data) {
      const layers = VOICES[name].layers.length;
      data = renderVoice(name, rate, layers - 1, 0, midi);
      rendered.set(id, data);
    }
    return { rate, data };
  }

  function buffer(context: AudioContext, name: string, midi: number) {
    const id = `${name} ${midi}`;
    let made = buffers.get(id);
    if (!made) {
      const { rate, data } = samples(name, midi, context.sampleRate);
      made = context.createBuffer(data.length, data[0].length, rate);
      for (const [channel, values] of data.entries()) {
        made.copyToChannel(new Float32Array(values), channel);
      }
      buffers.set(id, made);
    }
    return made;
  }

  function mixer(context: AudioContext) {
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

  function fade({ source, gain }: Voice, at: number) {
    gain.gain.setTargetAtTime(0, at, 0.03);
    source.stop(at + 0.2);
  }

  function play(spec: string, { at, level = 1, stopAt, held = false }: Play = {}) {
    const { context } = transport;
    if (!context) {
      return;
    }
    const start = Math.max(context.currentTime, at ?? 0);
    for (const { name, midi, rate } of parts(spec)) {
      const source = context.createBufferSource();
      source.buffer = buffer(context, name, midi);
      source.playbackRate.value = rate;
      const gain = context.createGain();
      gain.gain.value = (LEVELS.get(name) ?? 0.5) * level;
      source.connect(gain).connect(mixer(context));
      source.start(start);
      const voice = { source, gain };
      live.add(voice);
      played++;
      source.onended = () => {
        live.delete(voice);
        gain.disconnect();
      };
      if (held && name === "choir") {
        holding.push(voice);
      }
      if (stopAt) {
        fade(voice, stopAt);
      }
    }
  }

  /** One sixteenth of the groove. `tier` adds layers as combos chain. */
  function groove(hero: Hero, beat: number, tier: number) {
    const at = transport.when(beat);
    if (beat < 0) {
      if (Number.isInteger(beat)) {
        play("sticks", { at, level: 0.8 + (beat + 4) * 0.2 });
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
      const spec = layer.voice === "bass" ? `bass@${chord.root}` : layer.voice;
      play(spec, { at, level: digit / 9 });
    }
    if (slot === 0) {
      const stopAt = transport.when(beat + 4);
      for (const midi of chord.pad) {
        play(`choir@${midi}`, { at, level: 0.3, stopAt });
      }
    }
  }

  return {
    get muted() {
      return muted;
    },
    /** How many sounds have been started, for tests. */
    get played() {
      return played;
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
      if (!context) {
        return;
      }
      for (const { name, midi } of needed()) {
        buffer(context, name, midi);
        await new Promise((resolve) => {
          setTimeout(resolve);
        });
      }
    },
    start(beat: number) {
      cursor = beat;
    },
    pump(hero: Hero, tier: number) {
      const edge = transport.edge();
      // After a stall, skip what was missed instead of playing it all at once.
      cursor = Math.max(cursor, Math.ceil((edge - 0.1) * 4) / 4);
      for (; cursor < edge + AHEAD_BEATS; cursor += 0.25) {
        groove(hero, cursor, tier);
      }
    },
    play,
    /** The held button came up. */
    release() {
      const { context } = transport;
      if (context) {
        for (const voice of holding) {
          fade(voice, context.currentTime);
        }
      }
      holding = [];
    },
    stop() {
      const { context } = transport;
      if (context) {
        for (const voice of live) {
          fade(voice, context.currentTime);
        }
      }
      holding = [];
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
