import type { PropertyId } from "../../economy/balance.ts";
import { DENOMINATIONS } from "../../economy/balance.ts";
import { person, stayOf } from "../../economy/cronies.ts";
import { cronyOf, standing } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import type { EraId } from "../../economy/eras.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { bankruptcy, HIS_FILINGS } from "../bankruptcy/model.ts";
import { visitors } from "../visitors/slot.ts";
import { goldenAge } from "../golden-age/model.ts";
import { isRunning, launches } from "../grift/model.ts";
import { heat, penaltyOf } from "../heat/model.ts";
import { frenzy, isBanned, posting } from "../posting/model.ts";
import { allTime, faced, statistics } from "../statistics/model.ts";
import { achievements } from "./slot.ts";

/**
 * `when` is true for as long as the game shows it was done, so an older save is given credit for it.
 * `on` is true only at the moment something happens.
 */
export type Trigger =
  | { when: (state: GameState) => boolean }
  | { on: (state: GameState, event: GameEvent) => boolean };

/** Trump Tower's floors, before he numbered them. */
const FLOORS = 58;
const EIGHT_MINUTES = 480;
const WITHDRAWALS = 295;
const VOTES = 11_780;
const CLAIMS = 30_573;
const CASES = 20;
/** Of the last casino, of the mug shot, of a chance to fire somebody, and of nothing at all. */
const SECONDS = { broke: 60, onSale: 90, noTime: 5, asleep: 8 };
const SPARE_CHANGE = 3;

const owns =
  (id: PropertyId) =>
  (state: GameState): boolean =>
    state.properties[id].owned > 0;
const by = (era: EraId) => (state: GameState) => reached(state.era, era);
const caught = (id: string) => (state: GameState) => (visitors.of(state).caught[id] ?? 0) > 0;
const launched = (id: string) => (state: GameState) => launches(state, id) > 0;
const named = (id: string) => (state: GameState) => goldenAge.of(state).named.includes(id);

const heard = (event: GameEvent, from: string, ...whats: ReadonlyArray<string>): boolean =>
  event.type === "mechanic" && event.from === from && whats.includes(event.what);

/** The case that Heat has just said something about. */
const lastCase = (state: GameState): string | undefined => heat.of(state).tried.at(-1);

/** How many times he has filed, counting the one he is in the middle of. */
const filings = (state: GameState): number => {
  const { filings: done, filing } = bankruptcy.of(state);
  return done + (filing ? 1 : 0);
};

const within = (state: GameState, since: number | null, seconds: number): boolean =>
  since !== null && state.seconds - since <= seconds;

const upgrades = (state: GameState): number =>
  Object.values(state.properties).reduce((sum, { upgrades: done }) => sum + done, 0);

export const TRIGGERS: ReadonlyMap<string, Trigger> = new Map<string, Trigger>(
  Object.entries({
    "self-made": { when: (state) => statistics.of(state).clicks >= WITHDRAWALS },
    "first-in-his-class": { on: (_, event) => heard(event, "statistics", "opened") },
    countersue: { when: ({ cronies }) => "roy-cohn" in cronies },
    "reduce-reuse-re-nail": { when: ({ properties }) => properties.tenement.upgrades > 0 },
    "a-small-loan": { when: (state) => standing(state, "fred-trump") === "chance" },
    "john-barron": { on: (_, event) => event.type === "walk" && event.person === "john-barron" },
    "city-money": { when: owns("grand-hyatt") },
    "cheese-sandwiches": {
      on: (state, event) =>
        event.type === "era" && event.era === "casinos" && upgrades(state) === 0,
    },
    "artistic-merit": { when: by("casinos") },
    "millionaire-at-eight": {
      when: ({ lifetimeEarned, seconds }) => lifetimeEarned >= 1e6 && seconds <= EIGHT_MINUTES,
    },

    "eighth-wonder": { when: owns("casino") },
    "nose-first": { when: owns("shuttle") },
    "thirteen-cents": { when: caught("thirteen-cents") },
    "floor-68": {
      when: ({ properties }) => Object.values(properties).some(({ owned }) => owned >= FLOORS),
    },
    "used-to-winning": { when: (state) => filings(state) > 0 },
    "the-analyst-was-right": {
      on: (state, event) =>
        heard(event, "bankruptcy", "declared") &&
        within(state, achievements.of(state).casinoAt, SECONDS.broke),
    },
    "six-times": { when: (state) => filings(state) >= HIS_FILINGS },

    "musty-carpet": { when: by("apprentice") },
    "not-his-building": { when: owns("licensed") },
    "goat-farmer": { when: owns("golf") },
    "force-majeure": { when: owns("chicago") },
    "almost-no-steaks": { when: launched("trump-steaks") },
    "not-an-orangutan": { when: caught("orangutan") },

    "with-a-squeegee": { when: by("first-term") },
    "fifty-dollars-a-cheer": { when: owns("rally") },
    "virtually-impenetrable": { when: owns("wall") },
    "own-landlord": { when: owns("dc-hotel") },
    covfefe: { when: (state) => posting.of(state).nightPosts > 0 },
    "learned-it-from-a-tweet": {
      on: (state, event) => event.type === "fire" && frenzy(state) !== null,
    },
    "one-scaramucci": {
      on: (_, event) =>
        (event.type === "fire" || event.type === "walk") && event.person === "anthony-scaramucci",
    },
    "perfect-call": { when: (state) => heat.of(state).tried.includes("impeachment-1") },
    "total-exoneration": { when: (state) => heat.of(state).buried > 0 },
    graduate: {
      on: (state, event) =>
        heard(event, "heat", "landed", "settled") && lastCase(state) === "trump-university",
    },
    "four-thousand-lawsuits": { when: (state) => faced(allTime(state)) >= CASES },
    hamberders: { when: caught("hamberders") },
    "fall-guy": {
      on: ({ era }, event) =>
        event.type === "walk" && event.person === "allen-weisselberg" && era === "exile",
    },
    "in-the-mail": {
      on: (_, event) => event.type === "fire" && event.person === "rudy-giuliani",
    },

    landscaped: { when: by("exile") },
    "boxes-on-the-stage": { when: owns("mar-a-lago") },
    petfinder: { when: isBanned },
    fundamentals: { when: owns("truth-social") },
    "never-surrender": {
      on: (state, event) =>
        heard(event, "grift", "launched") &&
        within(state, achievements.of(state).bookedAt, SECONDS.onSale),
    },
    "printed-in-hangzhou": { when: launched("bible") },
    "thirty-four": {
      on: (state, event) => heard(event, "heat", "landed") && lastCase(state) === "hush-money",
    },
    "ten-days-before": { when: (state) => heat.of(state).dropped > 0 },
    "beautiful-blue-eyes": { when: (state) => achievements.of(state).dozing >= SECONDS.asleep },
    "shark-or-battery": {
      when: ({ effects }) => effects.some(({ id }) => id === "visitors-shark"),
    },
    "one-more-than-we-have": { when: (state) => statistics.of(state).clicks >= VOTES },
    "a-dollar-in-damages": {
      on(state, event) {
        const id = heard(event, "heat", "landed") ? lastCase(state) : undefined;
        return id !== undefined && penaltyOf(id) === "judgment" && state.cash <= SPARE_CHANGE;
      },
    },

    "ten-percent-on-penguins": { when: caught("penguins") },
    "sold-at-the-top": {
      when: (state) => launches(state, "meme-coin") > 0 && !isRunning(state, "meme-coin"),
    },
    "one-approved": { when: owns("gold-card") },
    "stupid-escalator": { when: caught("un-escalator") },
    "half-a-scaramucci": {
      on(state, event) {
        if (event.type !== "fire") {
          return false;
        }
        const late = cronyOf(state, event.person).served - stayOf(person(event.person), state.era);
        return late >= 0 && late <= SECONDS.noTime;
      },
    },
    "seventeen-seventy-six": {
      on: (state, event) => heard(event, "heat", "settled") && reached(state.era, "second-term"),
    },
    "biggest-fan": { when: owns("ballroom") },
    "no-such-job": {
      on: (_, event) => event.type === "walk" && event.person === "kristi-noem",
    },

    "my-name-is-on-it": { when: (state) => goldenAge.of(state).named.length > 0 },
    "two-dollars-and-forty-four-cents": {
      when: ({ mintTier }) =>
        mintTier >= DENOMINATIONS.findIndex(({ id }) => id === "trump-dollar"),
    },
    "a-fifth-head": { when: named("rushmore") },
    claims: { when: (state) => statistics.of(state).clicks >= CLAIMS },
    "not-heaven-bound": { when: (state) => goldenAge.of(state).won !== null },
    again: { when: (state) => bankruptcy.of(state).runs.some(({ finished }) => finished) },
    "smallest-of-its-kind": { on: (_, event) => heard(event, "achievements", "moth") },
  }),
);
