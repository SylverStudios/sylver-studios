import type { MechanicAssets } from "../assets.ts";

const assets: MechanicAssets = {
  images: ["posting/avatar"],
  sounds: ["posting/type", "posting/ready", "posting/slam", "posting/frenzy", "posting/over"],
  voice: {
    "posting/tweeted": {
      clips: [
        "best-words",
        "win-so-much",
        "nobody-ever-seen",
        "cant-stand-winning",
        "tired-of-winning",
        "billions-debate",
      ],
      quietMs: 0,
      inOrder: true,
    },
    "posting/truthed": {
      clips: [
        "winning-like-nobody",
        "did-nothing-wrong",
        "billions-x3",
        "its-a-disgrace",
        "cant-stand-winning",
        "rigged-trial",
      ],
      quietMs: 0,
      inOrder: true,
    },
  },
};

export default assets;
