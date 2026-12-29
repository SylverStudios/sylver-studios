import type { MechanicAssets } from "../assets.ts";

/** The last things he says, one after another. */
const LAST_CLIPS = ["try-to-get-to-heaven", "not-doing-well", "totem-pole"];

const assets: MechanicAssets = {
  voice: {
    "golden-age/gulf": {
      clips: ["gulf-of-trump", "gulf-beautiful-name", "gulf-of-america"],
      from: "golden-age",
      quietMs: 0,
      inOrder: true,
      rank: "moment",
    },
    "golden-age/named": {
      clips: ["my-name-is-on-it", "24-karat-gold", "much-more-humble", "nobody-ever-seen"],
      from: "golden-age",
      quietMs: 30_000,
      inOrder: true,
    },
    /** Over a picture of Mount Rushmore. */
    "golden-age/rushmore": {
      clips: ["better-than-lincoln"],
      from: "golden-age",
      quietMs: 0,
      rank: "showpiece",
    },
    ...Object.fromEntries(
      LAST_CLIPS.map((clip, i) => [
        `golden-age/last-words-${i}`,
        { clips: [clip], from: "golden-age", quietMs: 0, rank: "showpiece" } as const,
      ]),
    ),
  },
};

export default assets;
