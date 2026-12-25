import { object, parse, picklist, record, string } from "valibot";
import type { Lines, VoiceMoment } from "../audio/voice.ts";
import list from "./spoken.json";

const line = object({
  /** The recording, in `public/audio/voice`. */
  clip: string(),
  /** Exactly what he says in it, which is the caption. */
  words: string(),
  /** When he said it. */
  date: string(),
  /** The first era it can come up in, so that nothing is fetched before. */
  era: picklist(["trust-fund-kid", "casinos", "apprentice", "first-term", "exile"]),
});

const LINES = parse(record(string(), line), list);

/**
 * What he says about it, if there is a recording that fits. The names are "thing/plaza-hotel",
 * "outcome/plaza-hotel/1/0" for an answer and what came of it, "hired/fred-trump" and
 * "fired/fred-trump".
 */
export const spokenOn = (about: string): (typeof LINES)[string] | undefined => LINES[about];

/** What to ask the audio for, or null if he has nothing to say. */
export const momentOf = (about: string): VoiceMoment | null =>
  about in LINES ? `spoken/${about}` : null;

/** An outcome or a goodbye may cut off what he said about the thing itself. */
export const MOMENTS: Readonly<Record<`${string}/${string}`, Lines>> = Object.fromEntries(
  Object.entries(LINES).map(([about, { clip, era }]) => [
    `spoken/${about}`,
    {
      clips: [clip],
      from: era,
      quietMs: 0,
      rank: /^(outcome|fired)/.test(about) ? "moment" : "remark",
      prompt: true,
    } satisfies Lines,
  ]),
);
