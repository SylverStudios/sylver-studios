import { playWith } from "../economy/mechanics.ts";
import achievements from "../mechanics/achievements/model.ts";
import cabinet from "../mechanics/cabinet/model.ts";
import visitors from "../mechanics/visitors/model.ts";
import statistics from "../mechanics/statistics/model.ts";
import works from "./model.ts";

/** What this game is played with. The rows and the line replace the shop, Heat and starting over. */
playWith(cabinet, visitors, works, statistics, achievements);
