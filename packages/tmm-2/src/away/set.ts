import { playWith } from "../economy/mechanics.ts";
import achievements from "../mechanics/achievements/model.ts";
import cabinet from "../mechanics/cabinet/model.ts";
import events from "../mechanics/events/model.ts";
import statistics from "../mechanics/statistics/model.ts";
import works from "./model.ts";

/** What this game is played with. The rows and the line replace the shop, Heat and starting over. */
playWith(cabinet, events, works, statistics, achievements);
