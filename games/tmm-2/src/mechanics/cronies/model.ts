import { object } from "valibot";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";

/** Their place in the save and on the screen. The hiring and firing is in `economy.ts`. */
export const cronies = defineSlot("cronies", {}, object({}));

export default defineMechanic(cronies, { unlock: "trust-fund-kid" });
