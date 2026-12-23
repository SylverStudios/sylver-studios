import type { MechanicAssets } from "../assets.ts";

const says = (...clips: ReadonlyArray<string>) => ({ clips, quietMs: 0, rank: "moment" as const });

const assets: MechanicAssets = {
  sounds: [
    "cabinet/cell",
    "cabinet/medal",
    "cabinet/stiffed",
    "cabinet/collapse",
    "cabinet/sendoff",
  ],
  voice: {
    "cabinet/children": {
      clips: ["very-proud-of-family", "beautiful-thing", "dating-ivanka"],
      quietMs: 8000,
    },
    "cabinet/roy": says("roy-tough-guy", "smart-person"),
    "cabinet/ivana": says("right-thing-ivana", "unbelievable-job"),
    "cabinet/ivana-out": says("wife-to-work", "wish-her-well"),
    "cabinet/allen-out": says("very-innocent-man"),
    "cabinet/cohen-out": says("weak-person", "one-of-many-lawyers"),
    "cabinet/pence": says("hope-mike-right-thing", "fantastic-job"),
    "cabinet/pence-out": says("very-sad", "weak-person"),
    "cabinet/bannon": says("bannon-came-late", "well-see-bannon"),
    "cabinet/bannon-out": says("well-see-bannon", "bannon-came-late"),
    "cabinet/mooch-out": says("showboat"),
    "cabinet/rudy": says("facts-straight", "best-people"),
    "cabinet/rudy-out": says("rudy-dont-know", "dont-have-the-money"),
    "cabinet/powell": says("fraud-on-public", "never-concede"),
    "cabinet/powell-out": says("one-of-many-lawyers", "its-a-hoax"),
    "cabinet/lindell-out": says("no-longer-pillow-man", "very-sad"),
    "cabinet/elon": says("a-star-is-born", "nk-technology"),
    "cabinet/elon-out": says(
      "elon-monster",
      "elon-great-relationship",
      "misses-the-place",
      "elon-very-disappointed",
    ),
    "cabinet/noem": says("noem-good-job", "unbelievable-job"),
    "cabinet/vance": says("jd-kissing-my-ass", "fantastic-job"),
    "cabinet/vance-out": says("no-but-hes-capable", "unbelievable-job"),
    "cabinet/thanks": says("unbelievable-job", "fantastic-job"),
  },
};

export default assets;
