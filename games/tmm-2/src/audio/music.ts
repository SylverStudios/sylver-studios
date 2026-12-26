import type { EraId } from "../economy/eras.ts";

export interface EraMusic {
  /** Plays while you click. */
  work: string;
  /** Takes over once you have been idle a while. */
  idle: string;
}

/** What plays in each era. A track is `public/audio/<name>.mp3`, and is only loaded when its era comes. */
export const MUSIC: Readonly<Record<EraId, EraMusic>> = {
  "trust-fund-kid": { work: "music-trust-fund-work", idle: "music-trust-fund-idle" },
  casinos: { work: "music-casinos-work", idle: "music-casinos-idle" },
  apprentice: { work: "music-apprentice-work", idle: "music-apprentice-idle" },
  "first-term": { work: "music-first-term-work", idle: "music-first-term-idle" },
  exile: { work: "music-exile-work", idle: "music-exile-idle" },
  "second-term": { work: "music-second-term-work", idle: "music-second-term-idle" },
  "golden-age": { work: "music-golden-age-work", idle: "music-golden-age-idle" },
};

export interface Tempo {
  bpm: number;
  /** Semitones above C, where the motif starts. The score climbs with him, and sags in exile. */
  key: number;
  /** How many four-beat bars each track lasts before it repeats. */
  bars: { work: number; idle: number };
}

/** Both tracks of an era share a tempo and a key, so one can fade into the other at any moment. */
export const TEMPO: Readonly<Record<EraId, Tempo>> = {
  "trust-fund-kid": { bpm: 124, key: 0, bars: { work: 34, idle: 24 } },
  casinos: { bpm: 116.5409, key: 1, bars: { work: 20, idle: 20 } },
  apprentice: { bpm: 107.7564, key: 2, bars: { work: 16, idle: 16 } },
  "first-term": { bpm: 120.1099, key: 3, bars: { work: 20, idle: 20 } },
  exile: { bpm: 89.0899, key: -2, bars: { work: 20, idle: 20 } },
  "second-term": { bpm: 132.002, key: 3, bars: { work: 20, idle: 20 } },
  "golden-age": { bpm: 139.8512, key: 4, bars: { work: 24, idle: 24 } },
};

/** Percussion that plays on top of any era. It has no key, so it is sped up or slowed to fit. */
export const LAYERS = {
  frenzy: { file: "layer-frenzy", bpm: 124, bars: 16 },
  heat: { file: "layer-heat", bpm: 124, bars: 12 },
} as const;
export type LayerName = keyof typeof LAYERS;

/** Music that plays once, alone. */
export const STINGS = {
  era: "sting-era",
  bankruptcy: "sting-bankruptcy",
  ending: "sting-ending",
} as const;
export type StingName = keyof typeof STINGS;

/** Every loop has this much of itself wrapped round each end, so that encoding cannot spoil the join. */
export const LOOP_LEAD = 0.25;

export const barSeconds = (bpm: number): number => 240 / bpm;

export function tracksOf(era: EraId): ReadonlyArray<string> {
  const { work, idle } = MUSIC[era];
  return [...new Set([work, idle])];
}

/** How long to wait so that something starts on the next bar line. */
export function untilNextBar(seek: number, bpm: number): number {
  const bar = barSeconds(bpm);
  return bar - (seek % bar);
}
