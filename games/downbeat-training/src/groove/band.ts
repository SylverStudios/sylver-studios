/**
 * The band behind the player: what a song plays on each sixteenth. Drums are always there; bass, chords
 * and melody are layers that come and go. No DOM and no sound, so it can be read and tested.
 */

export interface Chord {
  root: number;
  /** The notes of the chord, lowest first. The player's own noises are tuned to these. */
  pad: Array<number>;
  /** Four notes the melody is written in. */
  tune: Array<number>;
}

/** Sixteen steps to a bar; a digit is how loud, 1 to 9. */
export interface Line {
  voice: string;
  grid: string;
  /** How loud against the others. */
  level: number;
  /** The voice's soft take, for drums. */
  soft?: boolean;
}

export interface Song {
  /** One a bar, round and round. */
  chords: Array<Chord>;
  drums: Array<Line>;
  /** Plays the root of the bar's chord. */
  bass: Line;
  /** A voice held for the whole bar, and short chords on top of it. */
  harmony: { pad: { voice: string; level: number }; stabs: Line };
  /** A bar of sixteen steps for each chord: a digit picks a note of `tune`. */
  melody: { voice: string; level: number; bars: Array<string> };
}

export interface BandNote {
  /** 0 is the drums, then bass, chords and melody. */
  layer: 0 | 1 | 2 | 3;
  voice: string;
  /** 0 for a drum. */
  midi: number;
  level: number;
  soft?: boolean;
  /** Beats it rings for, where it is cut short. */
  beats?: number;
}

const wrap = (at: number, length: number) => ((at % length) + length) % length;

/** The chord under a half beat. */
export const chordOf = (song: Song, tick: number) =>
  song.chords[wrap(Math.floor(tick / 8), song.chords.length)];

/** Everything that starts on a sixteenth, counted from the first downbeat. */
export function notesAt(song: Song, sixteenth: number): Array<BandNote> {
  const slot = wrap(sixteenth, 16);
  const bar = Math.floor(sixteenth / 16);
  const chord = song.chords[wrap(bar, song.chords.length)];
  const loud = (line: Line) => (Number(line.grid[slot]) || 0) / 9;
  const notes: Array<BandNote> = [];
  for (const line of song.drums) {
    const digit = loud(line);
    if (digit) {
      const { voice, soft } = line;
      notes.push({ layer: 0, voice, midi: 0, level: digit * line.level, soft });
    }
  }
  const bass = loud(song.bass);
  if (bass) {
    const level = bass * song.bass.level;
    notes.push({ layer: 1, voice: song.bass.voice, midi: chord.root, level, beats: 1.5 });
  }
  const { pad, stabs } = song.harmony;
  if (slot === 0) {
    for (const midi of chord.pad) {
      notes.push({ layer: 2, voice: pad.voice, midi, level: pad.level, beats: 4 });
    }
  }
  const stab = loud(stabs);
  if (stab) {
    for (const midi of chord.pad) {
      const level = stab * stabs.level;
      notes.push({ layer: 2, voice: stabs.voice, midi, level, beats: 0.5 });
    }
  }
  const { voice, level, bars } = song.melody;
  const step = bars[wrap(bar, bars.length)][slot];
  if (step !== "." && step !== undefined) {
    notes.push({ layer: 3, voice, midi: chord.tune[Number(step)], level, beats: 1 });
  }
  return notes;
}

/** Every voice and note a song uses, for rendering ahead of time. */
export function notesOf(song: Song) {
  const found = new Map<string, BandNote>();
  for (
    let sixteenth = 0;
    sixteenth < 16 * song.chords.length * song.melody.bars.length;
    sixteenth++
  ) {
    for (const note of notesAt(song, sixteenth)) {
      found.set(`${note.voice} ${note.midi} ${note.soft ?? false}`, note);
    }
  }
  return [...found.values()];
}
