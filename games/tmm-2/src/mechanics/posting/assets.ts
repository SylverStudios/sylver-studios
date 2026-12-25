import type { MechanicAssets } from "../assets.ts";

const assets: MechanicAssets = {
  images: ["posting/avatar"],
  sounds: ["posting/type", "posting/ready", "posting/slam", "posting/frenzy", "posting/over"],
  voice: {
    "posting/tweeted": {
      from: "first-term",
      clips: [
        "best-words",
        "win-so-much",
        "nobody-ever-seen",
        "cant-stand-winning",
        "tired-of-winning",
        "billions-debate",
        "let-them-talk",
        "made-up-story",
        "very-fake-news",
        "chosen-one",
      ],
      quietMs: 0,
      rank: "moment",
    },
    "posting/truthed": {
      from: "exile",
      clips: [
        "winning-like-nobody",
        "did-nothing-wrong",
        "billions-x3",
        "its-a-disgrace",
        "cant-stand-winning",
        "rigged-trial",
        "fraud-on-public",
        "never-concede",
        "your-retribution",
        "enemy-of-the-people",
      ],
      quietMs: 0,
      rank: "moment",
    },
    /** In the small hours, when it pays double. */
    "posting/at-night": {
      from: "first-term",
      clips: ["speaking-with-myself", "consultant-is-myself", "very-good-brain"],
      quietMs: 0,
      rank: "moment",
    },
  },
};

export default assets;
