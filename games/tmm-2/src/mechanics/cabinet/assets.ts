import type { EraId } from "../../economy/eras.ts";
import type { MechanicAssets } from "../assets.ts";

const says = (from: EraId, ...clips: ReadonlyArray<string>) => ({
  from,
  clips,
  quietMs: 0,
  rank: "moment" as const,
});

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
      from: "apprentice",
      clips: ["very-proud-of-family", "beautiful-thing", "dating-ivanka"],
      quietMs: 8000,
    },
    "cabinet/roy": says("trust-fund-kid", "roy-tough-guy", "smart-person"),
    "cabinet/ivana": says("casinos", "right-thing-ivana", "unbelievable-job"),
    "cabinet/ivana-out": says("casinos", "wife-to-work", "wish-her-well"),
    "cabinet/allen-out": says("casinos", "very-innocent-man"),
    "cabinet/cohen-out": says("apprentice", "weak-person", "one-of-many-lawyers"),
    "cabinet/pence": says("first-term", "hope-mike-right-thing", "fantastic-job"),
    "cabinet/pence-out": says("first-term", "very-sad", "weak-person"),
    "cabinet/bannon": says("first-term", "bannon-came-late", "well-see-bannon"),
    "cabinet/bannon-out": says("first-term", "well-see-bannon", "bannon-came-late"),
    "cabinet/mooch-out": says("first-term", "showboat"),
    "cabinet/rudy": says("first-term", "facts-straight", "best-people"),
    "cabinet/rudy-out": says("first-term", "rudy-dont-know", "dont-have-the-money"),
    "cabinet/powell": says("exile", "fraud-on-public", "never-concede"),
    "cabinet/powell-out": says("exile", "one-of-many-lawyers", "its-a-hoax"),
    "cabinet/lindell-out": says("exile", "no-longer-pillow-man", "very-sad"),
    "cabinet/elon": says("second-term", "a-star-is-born", "nk-technology"),
    "cabinet/elon-out": says(
      "second-term",
      "elon-monster",
      "elon-great-relationship",
      "misses-the-place",
      "elon-very-disappointed",
    ),
    "cabinet/noem": says("second-term", "noem-good-job", "unbelievable-job"),
    "cabinet/vance": says("golden-age", "jd-kissing-my-ass", "fantastic-job"),
    "cabinet/vance-out": says("golden-age", "no-but-hes-capable", "unbelievable-job"),
    "cabinet/thanks": says("second-term", "unbelievable-job", "fantastic-job"),
  },
};

export default assets;
