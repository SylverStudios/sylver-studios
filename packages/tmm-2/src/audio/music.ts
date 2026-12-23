import type { EraId } from "../economy/eras.ts";

export interface EraMusic {
  /** Plays while you click. */
  work: string;
  /** Takes over once you have been idle a while. */
  idle: string;
}

/** What plays in each era. A track is `public/audio/<name>.mp3`, and is only loaded when its era comes. */
export const MUSIC: Readonly<Record<EraId, EraMusic>> = {
  "trust-fund-kid": { work: "music-march", idle: "music-lounge" },
  casinos: { work: "music-march", idle: "music-lounge" },
  apprentice: { work: "music-march", idle: "music-lounge" },
  "first-term": { work: "music-march", idle: "music-lounge" },
  exile: { work: "music-march", idle: "music-lounge" },
  "second-term": { work: "music-march", idle: "music-lounge" },
  "golden-age": { work: "music-march", idle: "music-lounge" },
};

export function tracksOf(era: EraId): ReadonlyArray<string> {
  const { work, idle } = MUSIC[era];
  return [...new Set([work, idle])];
}
