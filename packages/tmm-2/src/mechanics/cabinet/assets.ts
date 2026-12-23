import type { MechanicAssets } from "../assets.ts";

const assets: MechanicAssets = {
  sounds: [
    "cabinet/cell",
    "cabinet/medal",
    "cabinet/stiffed",
    "cabinet/collapse",
    "cabinet/sendoff",
  ],
  voice: {
    "cabinet/children": { clips: ["beautiful-thing"], quietMs: 8000 },
    "cabinet/fell": { clips: ["very-innocent-man"], quietMs: 0 },
    "cabinet/sad": { clips: ["very-sad"], quietMs: 0 },
    "cabinet/showboat": { clips: ["showboat"], quietMs: 0 },
    "cabinet/stiffed": { clips: ["dont-have-the-money"], quietMs: 0 },
    "cabinet/hoax": { clips: ["its-a-hoax"], quietMs: 0 },
    "cabinet/elon": { clips: ["a-star-is-born"], quietMs: 0 },
    "cabinet/thanks": { clips: ["unbelievable-job"], quietMs: 0 },
  },
};

export default assets;
