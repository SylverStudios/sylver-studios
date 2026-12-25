import type { MechanicAssets } from "../assets.ts";

/** Everything else in the gallery is a picture that something else in the game already loads. */
const assets: MechanicAssets = {
  images: [
    "achievements/dollar",
    "achievements/loan",
    "achievements/moth",
    "achievements/penny",
    "achievements/sandwich",
    "achievements/stopwatch",
    "achievements/trump-dollar",
  ],
  sheets: { "achievements/icons": { frameWidth: 28, frameHeight: 28 } },
  sounds: ["achievements/unlock"],
};

export default assets;
