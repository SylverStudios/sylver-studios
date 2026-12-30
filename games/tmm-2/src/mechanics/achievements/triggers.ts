import { cronyOf, standing } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import type { EraId } from "../../economy/eras.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { frenzy, isBanned, posting } from "../posting/model.ts";
import { statistics } from "../statistics/model.ts";
import { visitors } from "../visitors/slot.ts";

/**
 * `when` is true for as long as the game shows it was done. `on` is true only at the moment
 * something happens.
 */
export type Trigger =
  | { when: (state: GameState) => boolean }
  | { on: (state: GameState, event: GameEvent) => boolean };

const FIFTEEN_MINUTES = 900;
const WITHDRAWALS = 295;
const VOTES = 11_780;
const CLAIMS = 30_573;
/** How many seconds count as no time at all in a job. */
const NO_TIME = 5;

const by = (era: EraId) => (state: GameState) => reached(state.era, era);
const caught = (id: string) => (state: GameState) => (visitors.of(state).caught[id] ?? 0) > 0;
const heard = (event: GameEvent, from: string, what: string): boolean =>
  event.type === "mechanic" && event.from === from && event.what === what;

export const TRIGGERS: ReadonlyMap<string, Trigger> = new Map<string, Trigger>(
  Object.entries({
    "self-made": { when: (state) => statistics.of(state).clicks >= WITHDRAWALS },
    "first-in-his-class": { on: (_, event) => heard(event, "statistics", "opened") },
    countersue: { when: ({ cronies }) => "roy-cohn" in cronies },
    "a-small-loan": { when: (state) => standing(state, "fred-trump") === "turned" },
    "john-barron": { on: (_, event) => event.type === "flip" && event.person === "john-barron" },
    "cheese-sandwiches": { on: (_, event) => event.type === "era" && event.era === "casinos" },
    "artistic-merit": { when: by("casinos") },
    "millionaire-at-eight": {
      when: ({ lifetimeEarned, seconds }) => lifetimeEarned >= 1e6 && seconds <= FIFTEEN_MINUTES,
    },
    "thirteen-cents": { when: caught("thirteen-cents") },
    "musty-carpet": { when: by("apprentice") },
    "not-an-orangutan": { when: caught("orangutan") },
    "with-a-squeegee": { when: by("first-term") },
    covfefe: { when: (state) => posting.of(state).nightPosts > 0 },
    "learned-it-from-a-tweet": {
      on: (state, event) => event.type === "fire" && frenzy(state) !== null,
    },
    "one-scaramucci": {
      on: (_, event) =>
        (event.type === "fire" || event.type === "flip") && event.person === "anthony-scaramucci",
    },
    hamberders: { when: caught("hamberders") },
    "fall-guy": {
      on: ({ era }, event) =>
        event.type === "mechanic" &&
        heard(event, "cronies", "jailed") &&
        event.who === "allen-weisselberg" &&
        era === "exile",
    },
    "in-the-mail": {
      on: (_, event) => event.type === "fire" && event.person === "rudy-giuliani",
    },
    landscaped: { when: by("exile") },
    petfinder: { when: isBanned },
    "beautiful-blue-eyes": { on: (_, { type }) => type === "asleep" },
    "shark-or-battery": {
      when: ({ effects }) => effects.some(({ id }) => id === "visitors-shark"),
    },
    "one-more-than-we-have": { when: (state) => statistics.of(state).clicks >= VOTES },
    "half-a-scaramucci": {
      on: (state, event) => event.type === "fire" && cronyOf(state, event.person).served <= NO_TIME,
    },
    "no-such-job": {
      on: (_, event) => event.type === "flip" && event.person === "kristi-noem",
    },
    claims: { when: (state) => statistics.of(state).clicks >= CLAIMS },
    "smallest-of-its-kind": { on: (_, event) => heard(event, "achievements", "moth") },
  }),
);
