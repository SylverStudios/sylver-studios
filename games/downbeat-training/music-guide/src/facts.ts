/** What the page says about the music, read from the game's own song, rules and sounds. */
import { PERFECT, WINDOW } from "../../src/engine.ts";
import { DUMMY } from "../../src/environments/dummy.ts";
import { LANTERN } from "../../src/environments/lantern.ts";
import type { Chord, Song } from "../../src/groove/band.ts";
import { INSTRUMENTS, render } from "../../src/groove/instruments.ts";
import { FULL, layersFor } from "../../src/groove/rewards.ts";
import { noteFor, parts } from "../../src/groove/voicing.ts";

export const YARD = DUMMY.song;
export const NIGHT = LANTERN.song;
export const TEMPOS = DUMMY.tempos;
export const NIGHT_TEMPOS = LANTERN.tempos;
export const TIMING = { window: WINDOW, perfect: PERFECT };

const NAMES = ["C", "C#", "D", "E♭", "E", "F", "F#", "G", "A♭", "A", "B♭", "B"];
export const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

export const chordName = ({ root, pad }: Chord) =>
  NAMES[root % 12] + (pad.some((midi) => midi % 12 === (root + 3) % 12) ? "m" : "");

/** The bars after which the whole song comes round. */
export const loopBars = (song: Song) => {
  let bars = song.chords.length;
  while (bars % song.melody.bars.length) {
    bars += song.chords.length;
  }
  return bars;
};

export const BARS = loopBars(YARD);
export const barSeconds = (bpm: number) => 240 / bpm;
export const loopSeconds = (bpm: number) => BARS * barSeconds(bpm);

/** The groove that brings each layer in: bass, chords, melody. */
export const RUNGS = Array.from({ length: FULL }, (_, i) => i + 1).filter(
  (groove) => layersFor(groove) > layersFor(groove - 1),
);
export { FULL };

export interface Range {
  low: number;
  high: number;
}
const range = (notes: Array<number>): Range => ({
  low: Math.min(...notes),
  high: Math.max(...notes),
});

/** What the song itself occupies, layer by layer. */
export function songRanges(song: Song) {
  const tune = song.melody.bars.flatMap((bar, i) =>
    Array.from(bar)
      .filter((step) => step !== ".")
      .map((step) => song.chords[i % song.chords.length].tune[Number(step)]),
  );
  return {
    bass: range(song.chords.map(({ root }) => root)),
    chords: range(song.chords.flatMap(({ pad }) => pad)),
    melody: range(tune),
  };
}

/** What one of the player's sounds takes up: how long, and its notes or its strongest pitch. */
export function specInfo(spec: string, song: Song) {
  const voices = parts(spec);
  const tuned = voices.filter(({ name }) => INSTRUMENTS.get(name)!.pitched);
  const notes = tuned.flatMap(({ name, tune }) =>
    song.chords.flatMap(({ pad }) =>
      Array.from({ length: 8 }, (_, tick) => noteFor(name, pad, tick, tune)),
    ),
  );
  return {
    seconds: Math.max(...voices.map(({ name }) => INSTRUMENTS.get(name)!.length)),
    range: notes.length > 0 ? range(notes) : null,
    hz: notes.length > 0 ? null : strongest(voices[0].name),
  };
}

/** The strongest frequency of a player sound that has no set pitch, by trying them all. */
export function strongest(voice: string) {
  const rate = 24_000;
  const samples = render(voice, rate, 0);
  let best = { hz: 0, power: 0 };
  for (let hz = 60; hz < 8000; hz *= 1.02) {
    const turn = 2 * Math.cos((2 * Math.PI * hz) / rate);
    let one = 0;
    let two = 0;
    for (const sample of samples) {
      const now = sample + turn * one - two;
      two = one;
      one = now;
    }
    const power = one * one + two * two - turn * one * two;
    if (power > best.power) {
      best = { hz, power };
    }
  }
  return Math.round(best.hz / 10) * 10;
}
