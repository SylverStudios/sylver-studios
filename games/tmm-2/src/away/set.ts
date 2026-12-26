import { playWith } from "../economy/mechanics.ts";
import achievementsAssets from "../mechanics/achievements/assets.ts";
import achievements from "../mechanics/achievements/model.ts";
import { loadOnly } from "../mechanics/assets.ts";
import bankruptcyAssets from "../mechanics/bankruptcy/assets.ts";
import cabinetAssets from "../mechanics/cabinet/assets.ts";
import cabinet from "../mechanics/cabinet/model.ts";
import postingAssets from "../mechanics/posting/assets.ts";
import posting from "../mechanics/posting/model.ts";
import visitorsAssets from "../mechanics/visitors/assets.ts";
import visitors from "../mechanics/visitors/model.ts";
import statistics from "../mechanics/statistics/model.ts";
import { playtest } from "../playtest.ts";
import works from "./model.ts";
import reading from "./receipts.ts";
import { MOMENTS } from "./spoken.ts";

/** What this game is played with. The rows and the line replace the shop, Heat and starting over. The book hears of everything last. */
playWith(
  cabinet,
  visitors,
  posting,
  works,
  statistics,
  achievements,
  reading,
  ...(PLAYTEST ? [playtest] : []),
);
/** The files they need. A card opens and closes with the sounds of a trial, and some end in bankruptcy. Gold peels, and the press takes pictures. */
loadOnly(cabinetAssets, visitorsAssets, postingAssets, achievementsAssets, bankruptcyAssets, {
  voice: MOMENTS,
  sounds: ["heat/trial", "heat/gavel", "bankruptcy/peel", "away/shutter"],
});
