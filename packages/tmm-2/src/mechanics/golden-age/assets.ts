import type { MechanicAssets } from "../assets.ts";
import deals from "./deals.json";

const assets: MechanicAssets = {
  images: [
    "golden-age/nameplate",
    /** For an achievement. */
    "golden-age/flag",
    ...deals.flatMap(({ id }) => [`golden-age/${id}` as const, `golden-age/${id}-stamp` as const]),
  ],
  sounds: ["golden-age/mount", "golden-age/strike", "golden-age/brand", "golden-age/gild"],
  voice: {
    "golden-age/gulf": { clips: ["gulf-of-trump"], quietMs: 0, interrupts: true },
    "golden-age/named": {
      clips: ["my-name-is-on-it", "24-karat-gold"],
      quietMs: 30_000,
      inOrder: true,
    },
    /** Over a picture of Mount Rushmore. */
    "golden-age/rushmore": { clips: ["better-than-lincoln"], quietMs: 0, interrupts: true },
  },
};

export default assets;
