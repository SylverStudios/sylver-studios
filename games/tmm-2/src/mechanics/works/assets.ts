import type { MechanicAssets } from "../assets.ts";
import { MOMENTS } from "./spoken.ts";

const assets: MechanicAssets = {
  /** A card opens and closes with the sounds of a trial, some answers end in bankruptcy, and gold peels off the map. */
  sounds: ["works/trial", "works/gavel", "works/stamp", "works/peel"],
  voice: {
    ...MOMENTS,
    /** The first is the best line in the game, and he really said it. */
    "works/bankrupt": {
      clips: ["never-bankrupt-b", "laws-of-this-country", "great-job-for-my-company"],
      from: "casinos",
      quietMs: 0,
      inOrder: true,
      rank: "showpiece",
    },
  },
};

export default assets;
