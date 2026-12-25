import { readFileSync } from "node:fs";

/** States in the order his properties turn them gold. */
const GILDED =
  "Ohio,New York,Virginia,Maryland,Pennsylvania,New Jersey,Indiana,Massachusetts,Georgia,Delaware,District of Columbia,California,Florida,North Carolina,Hawaii,Connecticut,Illinois,Nevada,Arizona,Texas,New Mexico,Tennessee,Kentucky,Iowa,West Virginia,Alabama,South Carolina,Nebraska,Wyoming,Alaska,South Dakota,Wisconsin,Michigan,Montana,Kansas,Mississippi".split(
    ",",
  );
const ERAS = "trust-fund-kid,casinos,apprentice,first-term,exile,second-term,golden-age".split(",");
const LADDER = [
  ["tenement", "grand-hyatt"],
  ["casino", "shuttle"],
  ["golf", "licensed", "chicago"],
  ["dc-hotel", "wall", "rally"],
  ["mar-a-lago", "truth-social"],
  ["gold-card", "ballroom"],
];
/** A steady player's money on the way into each era, and how much of the map is his. */
const CASH = [40, 9e5, 9e8, 4e11, 6e15, 4e18, 9e21];
const GOLD = [0, 5, 11, 18, 26, 31, 36];

/** Every honor, long since announced, so that the ticker is left to the news. */
const HONORS = Object.fromEntries(
  JSON.parse(
    readFileSync(
      new URL("../src/mechanics/achievements/achievements.json", import.meta.url),
      "utf8",
    ),
  ).map(({ id }) => [id, 1]),
);

/** A game that has just reached an era, with nothing of that era's bought yet. */
export function reach(era, patch = {}) {
  const now = ERAS.indexOf(era);
  const owned = LADDER.slice(0, now).flatMap((ids, i) =>
    ids.map((id) => [id, { owned: 12 + (now - i) * 8, upgrades: Math.min(3, now - i) }]),
  );
  const { cash = CASH[now], mechanics = {}, properties = {}, ...rest } = patch;
  return {
    cash,
    lifetimeEarned: cash * 3,
    clicks: 200 * now,
    mintTier: now === 0 ? 0 : 9,
    era,
    seconds: 300 * now,
    eraStarts: ERAS.slice(0, now + 1).map((_, i) => 300 * i),
    gilded: GILDED.slice(0, GOLD[now]),
    ...rest,
    properties: { ...Object.fromEntries(owned), ...properties },
    mechanics: {
      visitors: { seed: 5, wait: 900 },
      heat: { news: 900 },
      achievements: { earned: HONORS },
      ...mechanics,
    },
  };
}
