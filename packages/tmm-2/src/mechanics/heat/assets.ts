import type { MechanicAssets } from "../assets.ts";
import cases from "./cases.json";
import { PICTURES } from "./pictures.ts";

const pictures = new Set(["heat/gavel", ...Object.values(PICTURES)]);

/** Imports no rules: these files load before the economy does. */
const assets: MechanicAssets = {
  images: [
    "heat/court",
    ...[...pictures].filter((key): key is `heat/${string}` => key.startsWith("heat/")),
  ],
  sounds: ["heat/news", "heat/trial", "heat/gavel", "heat/shout", "heat/lawyers", "heat/delay"],
  voice: {
    ...Object.fromEntries(
      cases.flatMap(({ id, voice }) =>
        voice ? [[`heat/${id}`, { clips: [voice], quietMs: 0, rank: "moment" }]] : [],
      ),
    ),
    "heat/fake-news": {
      clips: [
        "very-fake-news",
        "cnn-is-fake-news",
        "thats-enough",
        "terrible-reporter",
        "quiet-disrespectful",
        "talk-to-the-president",
        "rude-terrible-person",
        "what-a-stupid-question",
        "lot-of-stupid-questions",
        "nasty-question",
        "enemy-of-the-people",
        "put-down-the-mic",
        "fake-news-deal",
        "disgrace-will-never-make-it",
      ],
      eras: { "second-term": ["sick-person"] },
      quietMs: 0,
      rank: "moment",
    },
    "heat/trial": {
      clips: [
        "did-nothing-wrong",
        "single-greatest-witch-hunt",
        "its-a-hoax",
        "how-ridiculous",
        "no-quid-pro-quo",
        "by-thinking-about-it",
        "very-innocent-man",
        "its-a-disgrace",
      ],
      quietMs: 0,
      rank: "moment",
    },
    "heat/landed": { clips: ["very-sad", "its-a-disgrace", "no-responsibility", "how-ridiculous"], quietMs: 0 },
    "heat/escaped": {
      clips: [
        "fought-back",
        "smart-person",
        "winning-temperament",
        "chosen-one",
        "tired-of-winning",
      ],
      quietMs: 0,
    },
  },
};

export default assets;
