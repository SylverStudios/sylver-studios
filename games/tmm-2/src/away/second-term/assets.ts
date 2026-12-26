import type { MechanicAssets } from "../../mechanics/assets.ts";

const says = (...clips: ReadonlyArray<string>) => ({
  from: "second-term" as const,
  clips,
  quietMs: 0,
  rank: "moment" as const,
  prompt: true,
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
    "second-term/lee",
    "second-term/crown-case",
    "second-term/crown",
    "second-term/crown-gift",
    "second-term/infantino",
    "second-term/trophy",
    "second-term/medal",
    "second-term/fifa-gift",
    "second-term/cook",
    "second-term/plaque",
    "second-term/apple-gift",
    "second-term/aliyev",
    "second-term/rug",
    "second-term/rug-gift",
    "second-term/suit",
    "second-term/check",
    "second-term/checks-gift",
  ],
  voice: {
    "second-term/jet": says("stupid-person-plane"),
    "second-term/nobel": says("norway-stain"),
    "second-term/gold-bar": says("real-gold"),
    "second-term/apple": says("24-karat-gold"),
    "second-term/fifa": says("screwed-by-norway"),
    "second-term/checks": says("hell-of-a-lot"),
  },
};

export default assets;
