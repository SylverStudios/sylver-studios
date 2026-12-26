import { array, number, object, optional, parse, string } from "valibot";
import { UPGRADE } from "./balance.ts";
import list from "./upgrades.json";

/** Something real about one thing of his, which makes that thing pay more. Each thing has one at most. */
const def = object({
  thing: string(),
  /** Short enough for a shop button. */
  name: string(),
  text: string(),
  date: string(),
  source: string(),
  second_source: optional(string()),
  /** How often he has to have put money in, if it is not what the rest of them take. */
  needs: optional(number(), UPGRADE.needs),
});

export const UPGRADES = parse(array(def), list);
export type Upgrade = (typeof UPGRADES)[number];

export const upgradeFor = (thing: string): Upgrade | undefined =>
  UPGRADES.find((each) => each.thing === thing);
