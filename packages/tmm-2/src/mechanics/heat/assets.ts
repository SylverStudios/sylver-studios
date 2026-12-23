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
        voice ? [[`heat/${id}`, { clips: [voice], quietMs: 0, interrupts: true }]] : [],
      ),
    ),
    "heat/fake-news": { clips: ["youre-fake-news-b"], quietMs: 0, interrupts: true },
    "heat/trial": {
      clips: ["did-nothing-wrong", "its-a-hoax", "very-innocent-man", "its-a-disgrace"],
      quietMs: 0,
      inOrder: true,
      interrupts: true,
    },
    "heat/landed": { clips: ["very-sad", "its-a-disgrace", "no-responsibility"], quietMs: 0 },
    "heat/escaped": {
      clips: ["never-lose", "tired-of-winning", "fought-back", "smart-person"],
      quietMs: 0,
      inOrder: true,
    },
  },
};

export default assets;
