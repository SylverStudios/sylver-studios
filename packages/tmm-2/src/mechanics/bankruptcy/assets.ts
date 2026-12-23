import type { MechanicAssets } from "../assets.ts";

const assets: MechanicAssets = {
  sounds: ["bankruptcy/peel", "bankruptcy/stamp"],
  voice: {
    /** The best line in the game, and he really said it. */
    "bankruptcy/declared": { clips: ["never-bankrupt-b"], quietMs: 0, interrupts: true },
  },
};

export default assets;
