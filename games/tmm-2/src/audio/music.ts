import type { EraId } from "../economy/eras.ts";
import { PARTS } from "./build.ts";
import type { PartName } from "./build.ts";

export interface EraMusic {
  /** Always plays. */
  calm: string;
  /** What clicking adds to it, and how many bars each lasts. A whole number of them fits in `calm`. */
  parts: Readonly<Record<PartName, { file: string; bars: number }>> | null;
}

const score = (era: string, drums: number, bass: number, tune: number): EraMusic => ({
  calm: `music-${era}-idle`,
  parts: {
    drums: { file: `music-${era}-drums`, bars: drums },
    bass: { file: `music-${era}-bass`, bars: bass },
    tune: { file: `music-${era}-tune`, bars: tune },
  },
});

/** What plays in each era. A track is `public/audio/<name>.mp3`, and is only loaded when its era comes. */
export const MUSIC: Readonly<Record<EraId, EraMusic>> = {
  "trust-fund-kid": score("trust-fund", 8, 8, 8),
  casinos: score("casinos", 4, 4, 20),
  apprentice: score("apprentice", 4, 4, 8),
  "first-term": score("first-term", 4, 20, 20),
  exile: score("exile", 4, 20, 20),
  "second-term": score("second-term", 4, 4, 20),
  // Nobody gets to it yet, and it has only its calm loop.
  "golden-age": { calm: "music-golden-age-idle", parts: null },
};

export interface Tempo {
  bpm: number;
  /** Semitones above C, where the motif starts. The score climbs with him, and sags in exile. */
  key: number;
  /** How many four-beat bars the calm loop lasts before it repeats. */
  bars: number;
  /** How many seconds after each beat of the count the calm loop really strikes it. */
  late: number;
}

export const TEMPO: Readonly<Record<EraId, Tempo>> = {
  "trust-fund-kid": { bpm: 124, key: 0, bars: 24, late: 0.018 },
  casinos: { bpm: 116.5409, key: 1, bars: 20, late: -0.002 },
  apprentice: { bpm: 107.7564, key: 2, bars: 16, late: 0.025 },
  "first-term": { bpm: 120.1099, key: 3, bars: 20, late: 0.002 },
  exile: { bpm: 89.0899, key: -2, bars: 20, late: 0.031 },
  "second-term": { bpm: 132.002, key: 3, bars: 20, late: 0.045 },
  "golden-age": { bpm: 139.8512, key: 4, bars: 24, late: 0.013 },
};

/**
 * Percussion that plays on top of any era. It has no key, so it is sped up or slowed to fit. `late`
 * is how far behind its own count it strikes, as in `Tempo`.
 */
export const LAYERS = {
  frenzy: { file: "layer-frenzy", bpm: 124, bars: 16, late: 0.027 },
  heat: { file: "layer-heat", bpm: 124, bars: 12, late: 0.03 },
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
  const { calm, parts } = MUSIC[era];
  return [calm, ...(parts ? PARTS.map((name) => parts[name].file) : [])];
}

/** How long to wait so that something starts on the next bar line. */
export function untilNextBar(seek: number, bpm: number): number {
  const bar = barSeconds(bpm);
  return bar - (seek % bar);
}
