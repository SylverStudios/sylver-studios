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
      clips: ["beautiful-thing", "nobody-ever-seen", "massive-huge", "best-words"],
      quietMs: 0,
      inOrder: true,
    },
    "grift/collapsed": {
      clips: ["no-responsibility", "so-sad", "wish-her-well", "very-sad"],
      quietMs: 6000,
      inOrder: true,
    },
  },
};

export default assets;
