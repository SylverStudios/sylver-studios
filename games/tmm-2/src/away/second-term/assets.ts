import type { MechanicAssets } from "../../mechanics/assets.ts";

const says = (...clips: ReadonlyArray<string>) => ({
  from: "second-term" as const,
  clips,
  quietMs: 0,
  rank: "moment" as const,
});

const assets: MechanicAssets = {
  images: [
    "second-term/jet",
    "second-term/jet-gold",
    "second-term/jet-gift",
    "second-term/machado",
    "second-term/nobel-gift",
    "second-term/banker",
    "second-term/trolley",
    "second-term/gold-bar-gift",
  ],
  voice: {
    "second-term/jet": says("stupid-person-plane"),
    "second-term/nobel": says("norway-stain"),
    "second-term/gold-bar": says("real-gold"),
  },
};

export default assets;
