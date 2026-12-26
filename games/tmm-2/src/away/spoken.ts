import { object, parse, picklist, record, string } from "valibot";
import type { Lines, VoiceMoment } from "../audio/voice.ts";
import list from "./spoken.json";

/**
 * What he says about it, where there is a recording that fits. The names are "thing/plaza-hotel", and
 * "outcome/plaza-hotel/1/0" for an answer and what came of it. What he says about his cronies is in
 * `src/mechanics/cabinet/assets.ts`.
 */
export const SPOKEN = parse(
  record(
    string(),
    object({
      /** The recording, in `public/audio/voice`. */
      clip: string(),
      /** The era it comes up in. It is fetched then, and not before. */
      era: picklist([
        "trust-fund-kid",
        "casinos",
        "apprentice",
        "first-term",
        "exile",
        "second-term",
      ]),
    }),
  ),
  list,
);

/** What to ask the audio for. Nothing, if he is to stay silent about it. */
export const spokenOn = (about: string): VoiceMoment | undefined =>
  about in SPOKEN ? `spoken/${about}` : undefined;

/** An outcome may cut off what he says about the thing itself. */
export const MOMENTS: Readonly<Record<`${string}/${string}`, Lines>> = Object.fromEntries(
  Object.entries(SPOKEN).map(([about, { clip, era }]) => [
    `spoken/${about}`,
    {
      clips: [clip],
      from: era,
      only: true,
      quietMs: 0,
      rank: about.startsWith("outcome/") ? "moment" : "remark",
      prompt: true,
    },
  ]),
);
