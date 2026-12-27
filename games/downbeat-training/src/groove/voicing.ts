/**
 * Plays the player's sounds on a sound card: takes turns so repeats differ, and tunes the pitched ones
 * to the chord of the bar. It needs only an AudioContext and somewhere to send the sound.
 */
import { INSTRUMENTS, random, render } from "./instruments.ts";

/** Different takes of each voice. The same one never sounds twice running. */
const TAKES = 4;
/** When a spec names a voice again, as two arrows do, the next one follows this much later. */
const STRUM = 0.07;
/** The melody a bar's presses play: which step of the chord each half beat is given. */
const MELODY = [0, 2, 1, 2, 2, 3, 3, 1];
/** Where each pitched voice sits, in semitones from the chord's own notes. */
const REGISTER = new Map([
  ["pluck", 0],
  ["draw", -12],
  ["tink", 12],
  ["bell", 12],
]);

export interface Part {
  name: string;
  /** Steps up the chord for a pitched voice; the speed for the others. */
  tune: number;
  delay: number;
}

/** "knock+tink@2" as its voices. */
export function parts(spec: string): Array<Part> {
  const seen = new Map<string, number>();
  return spec
    .split("+")
    .filter(Boolean)
    .map((part) => {
      const [name, tune] = part.split("@");
      const instrument = INSTRUMENTS.get(name);
      if (!instrument) {
        throw new Error(`There is no voice called "${name}"`);
      }
      const again = seen.get(name) ?? 0;
      seen.set(name, again + 1);
      return { name, tune: Number(tune ?? (instrument.pitched ? 0 : 1)), delay: again * STRUM };
    });
}

/**
 * The MIDI note a pitched voice plays on a half beat (`tick`), `steps` further up the chord. `chord` is
 * the bar's notes, lowest first, as the backing has them.
 */
export function noteFor(name: string, chord: Array<number>, tick: number, steps: number) {
  const step = MELODY[((tick % 8) + 8) % 8] + steps;
  const note = chord[((step % 3) + 3) % 3] + 12 * Math.floor(step / 3);
  return note + (REGISTER.get(name) ?? 0);
}

interface Sounding {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export interface Note {
  /** AudioContext seconds. Now, if left out or already past. */
  at?: number;
  level?: number;
  /** The bar's chord and the half beat, for pitched voices. */
  chord: Array<number>;
  tick: number;
  /** A set note for the pitched voices, instead of one from the chord. */
  midi?: number;
  /** A held voice rings until `release()`. */
  held?: boolean;
}

export function createVoicing(context: BaseAudioContext, destination: AudioNode, seed = 1) {
  const buffers = new Map<string, AudioBuffer>();
  const turns = new Map<string, number>();
  const live = new Set<Sounding>();
  let held: Array<Sounding> = [];
  let played = 0;
  const rand = random(seed);

  function buffer(name: string, take: number, midi: number) {
    const id = `${name} ${take} ${midi}`;
    let made = buffers.get(id);
    if (!made) {
      const samples = render(name, context.sampleRate, take, 440 * 2 ** ((midi - 69) / 12));
      made = context.createBuffer(1, samples.length, context.sampleRate);
      made.copyToChannel(samples, 0);
      buffers.set(id, made);
    }
    return made;
  }

  function fade({ source, gain }: Sounding, at: number) {
    gain.gain.setTargetAtTime(0, at, 0.02);
    source.stop(at + 0.12);
  }

  return {
    get played() {
      return played;
    },
    /** Renders a voice's takes ahead of time, so its first press is not late. */
    warm(name: string, midi: number) {
      for (let take = 0; take < TAKES; take++) {
        buffer(name, take, midi);
      }
    },
    play(spec: string, { at = 0, level = 1, chord, tick, midi, held: keep = false }: Note) {
      const start = Math.max(context.currentTime, at);
      for (const { name, tune, delay } of parts(spec)) {
        const { pitched } = INSTRUMENTS.get(name)!;
        const last = turns.get(name) ?? 0;
        const take = (last + 1 + Math.floor(rand() * (TAKES - 1))) % TAKES;
        turns.set(name, take);
        const source = context.createBufferSource();
        const note = pitched ? (midi ?? noteFor(name, chord, tick, tune)) : 69;
        source.buffer = buffer(name, take, note);
        // A hair of difference each time. Tuned voices keep their pitch.
        source.playbackRate.value = pitched ? 1 : tune * (0.985 + rand() * 0.03);
        const gain = context.createGain();
        gain.gain.value = level * (0.9 + rand() * 0.2);
        source.connect(gain).connect(destination);
        source.start(start + delay);
        const sounding = { source, gain };
        live.add(sounding);
        played++;
        source.onended = () => {
          live.delete(sounding);
          gain.disconnect();
        };
        if (keep && name === "draw") {
          held.push(sounding);
        }
      }
    },
    release() {
      for (const sounding of held) {
        fade(sounding, context.currentTime);
      }
      held = [];
    },
    stop() {
      for (const sounding of live) {
        fade(sounding, context.currentTime);
      }
      held = [];
    },
  };
}
export type Voicing = ReturnType<typeof createVoicing>;
