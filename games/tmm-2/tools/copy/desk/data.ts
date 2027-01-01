import changelog from "../../../src/content/changelog.json";
import { PEOPLE } from "../../../src/economy/cronies.ts";
import { ACHIEVEMENTS } from "../../../src/mechanics/achievements/list.ts";
import posts from "../../../src/mechanics/posting/posts.json";
import { FIGHTS, JUDGES, TRIBUTES_GIVEN } from "../../../src/mechanics/second-term/facts.ts";
import facts from "../../../src/mechanics/statistics/facts.json";
import { VISITORS } from "../../../src/mechanics/visitors/visitors.ts";
import { BUFFS } from "../../../src/mechanics/works/buffs.ts";
import { CASES, DILEMMAS } from "../../../src/mechanics/works/dilemmas.ts";
import { THINGS } from "../../../src/mechanics/works/things.ts";
import { UPGRADES } from "../../../src/mechanics/works/upgrades.ts";
import { PIECES } from "./given-pieces.ts";
import type { Edits } from "./hook.ts";

/** What the game has read out of each file, and what each thing in it goes by. */
interface Lists {
  readonly [kind: string]: readonly [list: ReadonlyArray<object>, by: string];
}
const LISTS: Lists = {
  things: [THINGS, "id"],
  upgrades: [UPGRADES, "thing"],
  cards: [DILEMMAS, "thing"],
  cases: [CASES, "thing"],
  buffs: [BUFFS, "id"],
  tributes: [TRIBUTES_GIVEN, "id"],
  fights: [FIGHTS, "state"],
  judges: [JUDGES, "id"],
  visitors: [VISITORS, "id"],
  achievements: [ACHIEVEMENTS, "id"],
  facts: [facts, "id"],
  posts: [posts, "posted"],
  changelog: [changelog, "version"],
  cronies: [PEOPLE, "id"],
};

const inside = (from: unknown): ReadonlyMap<string, unknown> =>
  new Map(typeof from === "object" && from !== null ? Object.entries(from) : []);

/** What it is part of, and what it is called there. */
function placeOf(id: string): readonly [owner: object, name: string] | null {
  const [kind = "", which, ...path] = id.split("/");
  const [list, by] = LISTS[kind] ?? [[], ""];
  let owner: unknown = list.find((each) => inside(each).get(by) === which);
  const name = path.pop();
  for (const step of path) {
    owner = inside(owner).get(step);
  }
  return typeof owner === "object" && owner !== null && name !== undefined ? [owner, name] : null;
}

const originals = new Map<string, unknown>();

const LOCKED = new Set(PIECES.flatMap(({ id, lock }) => (lock === undefined ? [] : [id])));

/** Whether the game would say something else if this were edited. It takes no edit of what is locked in the code, or of the quotes in some of the files. */
export const canChange = (id: string): boolean =>
  id.startsWith("code/") ? !LOCKED.has(id) : placeOf(id) !== null;

/** Puts what he has written into what the game has read, and back what he has taken back. */
export function rewrite(edits: Edits): void {
  for (const [id, was] of originals) {
    const place = id in edits ? null : placeOf(id);
    if (place) {
      Reflect.set(...place, was);
      originals.delete(id);
    }
  }
  for (const [id, text] of Object.entries(edits)) {
    const place = placeOf(id);
    if (place) {
      if (!originals.has(id)) {
        originals.set(id, inside(place[0]).get(place[1]));
      }
      Reflect.set(...place, text);
    }
  }
}
