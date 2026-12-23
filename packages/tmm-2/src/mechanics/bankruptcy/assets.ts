import type { MechanicAssets } from "../assets.ts";

const assets: MechanicAssets = {
  sounds: ["bankruptcy/peel", "bankruptcy/stamp"],
  voice: {
    /** The first is the best line in the game, and he really said it. */
    "bankruptcy/declared": {
      clips: ["never-bankrupt-b", "laws-of-this-country", "great-job-for-my-company"],
      from: "casinos",
      quietMs: 0,
      inOrder: true,
      rank: "showpiece",
    },
  },
};

export default assets;
