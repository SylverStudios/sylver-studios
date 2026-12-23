import type { MechanicAssets } from "../assets.ts";
import { PITCHES } from "./pitches.ts";
import products from "./products.json";

/** Imports no rules: these files load before the economy does. */
const assets: MechanicAssets = {
  images: products.flatMap(({ id }) => [`grift/${id}` as const, `grift/${id}-small` as const]),
  sounds: ["grift/launch", "grift/collapse"],
  voice: {
    ...PITCHES,
    "grift/pitch": {
      clips: [
        "going-to-like-it-a-lot",
        "dominos-idea",
        "even-better-one",
        "very-very-profitable",
        "beautiful-thing",
        "nobody-ever-seen",
      ],
      from: "apprentice",
      quietMs: 0,
      rank: "moment",
    },
    "grift/collapsed": {
      clips: ["no-responsibility", "so-sad", "very-sad", "airline-i-sold", "its-a-disgrace"],
      from: "apprentice",
      quietMs: 6000,
    },
  },
};

export default assets;
