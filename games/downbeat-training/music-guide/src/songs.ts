/** The game's songs, cut down to the layers being heard or moved along to where a block starts. */
import type { Song } from "../../src/groove/band.ts";
import { YARD } from "./facts.ts";

/** Drums, bass, chords, melody. */
export type Mask = [boolean, boolean, boolean, boolean];
export const mask = (on: (layer: 0 | 1 | 2 | 3) => boolean): Mask => [on(0), on(1), on(2), on(3)];
export const ALL: Mask = [true, true, true, true];
export const DRUMS: Mask = [true, false, false, false];
/** The first `level` layers over the drums, which is how the game brings them in. */
export const upTo = (level: number): Mask => [true, level >= 1, level >= 2, level >= 3];

const REST = "................";

export function only(song: Song, [drums, bass, chords, melody]: Mask): Song {
  const { pad, stabs } = song.harmony;
  return {
    // The chords stay whatever is heard: the player's notes are tuned to them.
    chords: song.chords,
    drums: drums ? song.drums : [],
    bass: bass ? song.bass : { ...song.bass, grid: REST },
    harmony: chords ? song.harmony : { pad: { ...pad, level: 0 }, stabs: { ...stabs, grid: REST } },
    melody: melody ? song.melody : { ...song.melody, bars: [REST] },
  };
}

/** The same song with its first chord on bar `from`. */
export function startingAt(song: Song, from: number): Song {
  const turned = <T>(list: Array<T>) =>
    list.map((_, i) => list[(((i - from) % list.length) + list.length) % list.length]);
  return {
    ...song,
    chords: turned(song.chords),
    melody: { ...song.melody, bars: turned(song.melody.bars) },
  };
}

/** Sticks alone: the game's count, and the soft ticks that hold a place for music not yet written. */
export const sticks = (grid: string, level: number): Song =>
  only({ ...YARD, drums: [{ voice: "sticks", grid, level }] }, DRUMS);
