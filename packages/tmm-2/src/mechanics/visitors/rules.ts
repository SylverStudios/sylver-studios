import { addEffect, click, member } from "../../economy/economy.ts";
import type { EffectTarget, GameState } from "../../economy/economy.ts";
import type { Modifier } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import { gild } from "../../economy/territory.ts";
import { visitors, WALL } from "./slot.ts";

export interface Press {
  state: GameState;
  /** Counting this one. */
  hits: number;
  choice: number;
  hour: number;
  /** How far across it is, from 0 to 1. */
  progress: number;
  /** From 0 to 1, the same for as long as this one is on screen. */
  luck: number;
  takings: (seconds: number) => number;
}

export interface Outcome {
  /** The game after it, before any money moves. Unchanged, unless given. */
  state?: GameState;
  /** Shouted over it, in capitals. */
  words: string;
  /** Negative when the joke is that it costs you. */
  pay?: number;
  good?: boolean;
  /** It is still there to be pressed again. */
  more?: boolean;
}

export interface Rule {
  /** How long it takes to cross. */
  seconds: number;
  /** What it does to income while it is there. */
  during?: Modifier;
  /** Two buttons under it, instead of pressing the thing itself. */
  options?: readonly [string, string];
  /** What someone sensible picks. The first, unless given. */
  sensible?: number;
  /** Several things to press, each once. `choice` says which. */
  targets?: number;
  /** Pays for as long as it is held. */
  held?: boolean;
  press: (press: Press) => Outcome;
  /** For the ones that do something when they get away. */
  miss?: (missed: Pick<Press, "state" | "hits" | "takings">) => Outcome | null;
}

/** A timed multiplier named after its visitor, so the screen can say where it came from. */
const boost = (
  state: GameState,
  id: string,
  target: EffectTarget,
  multiplier: number,
  secondsLeft: number,
): GameState => addEffect(state, { id: `visitors-${id}`, target, multiplier, secondsLeft });

/** For Heat, which listens for "cooled" and "heated". */
const heat = (state: GameState, what: "cooled" | "heated", amount: number): GameState =>
  emit(state, { type: "mechanic", from: "visitors", what, amount });

const clicks = (state: GameState, times: number): GameState => {
  let clicked = state;
  for (let i = 0; i < times; i++) {
    clicked = click(clicked);
  }
  return clicked;
};

/** Up on the wall, where it helps for the rest of the run. */
const hang = ({ state, takings }: Press, words: string): Outcome => {
  const { wall } = visitors.of(state);
  return wall < WALL.most
    ? { state: visitors.put(state, { wall: wall + 1 }), words: `${words} EVERYTHING +2%` }
    : { words: "NO ROOM ON THE WALL. SOLD", pay: takings(60) };
};

const seated = (state: GameState): Array<string> => state.seats.filter((id) => id !== null);

const CHECK = 0.13;
/** Half of $7.25, rounded his way. */
const HALF_HOUR_OF_WORK = 3.63;
const FLIGHTS = { real: 58, numbered: 68 };
const LAWSUIT = { most: 5e6, back: 20 };
const BURGERS = [
  { until: 0.4, count: "300", seconds: 25 },
  { until: 0.72, count: "1,000", seconds: 80 },
  { until: 1, count: "OVER 1,000", seconds: 90 },
];
export const burgers = (progress: number): (typeof BURGERS)[number] =>
  BURGERS.find(({ until }) => progress < until) ?? BURGERS.at(-1)!;
export const FLUSHES = 15;
const TRASH = 8;
const CANS = 15;
const BLADES = 4;
const SWATS = 3;
const HELD = 16;
export const CARDS = ["PERSON", "WOMAN", "MAN", "CAMERA", "TV"];
export const PENGUINS = 5;
const NIGHT_ENDS = 5;

/** Taken out of what you have, so it never wipes anyone out. */
const bite = ({ state, takings }: Pick<Press, "state" | "takings">, seconds: number): number =>
  -Math.min(state.cash * 0.05, takings(seconds));

const golf = (takings: Press["takings"]): Outcome => ({
  words: "IT WENT IN. IT ALWAYS GOES IN.",
  pay: takings(50),
});

const RULES_BY_ID = {
  "thirteen-cents": {
    seconds: 11,
    press: () => ({ words: "YOU CASHED IT", pay: CHECK }),
  },
  "short-fingers": {
    seconds: 11,
    press: ({ state }) => ({
      state: boost(state, "short-fingers", "click", 4, 15),
      words: "CLICKS X4! LOOK AT THOSE HANDS",
    }),
  },
  pizza: {
    seconds: 13,
    options: ["POINT FIRST", "CRUST FIRST"],
    sensible: 1,
    press: ({ choice, takings }) =>
      choice === 1
        ? { words: "CRUST FIRST! SCANDALOUS", pay: takings(75) }
        : { words: "LIKE A NORMAL PERSON", pay: takings(15) },
  },
  "home-alone": {
    seconds: 11,
    press: ({ state }) => ({
      state: boost(state, "home-alone", "property", 3, 30),
      words: "PROPERTY X3! A STAR IS BORN",
    }),
  },
  "sixty-eight": {
    seconds: 11,
    press: ({ state }) => ({
      state: boost(state, "sixty-eight", "all", FLIGHTS.numbered / FLIGHTS.real, 120),
      words: "TEN FLOORS THAT ARE NOT THERE",
    }),
  },
  "john-barron": {
    seconds: 9,
    press: () => ({ words: "IT IS YOU. THE NEXT STORY PAYS DOUBLE" }),
  },
  escalator: {
    seconds: 11,
    press: ({ takings }) => ({ words: "THOUSANDS!", pay: takings(100) }),
  },
  eagle: {
    seconds: 5.5,
    press: ({ takings }) => ({ words: "SWATTED!", pay: takings(70) }),
    miss: ({ state }) => ({
      state: boost(state, "eagle", "click", 0.5, 12),
      words: "IT GOT THE HAIR. CLICKS X0.5",
      good: false,
    }),
  },
  windmill: {
    seconds: 16,
    during: { target: "all", multiplier: 0.75 },
    press: ({ hits, takings }) =>
      hits < BLADES
        ? { words: "", more: true }
        : { words: "NO MORE WIND. THE BIRDS THANK YOU", pay: takings(60) },
  },
  served: {
    seconds: 13,
    press: ({ state, hits, takings }) =>
      hits < SWATS
        ? { words: "", more: true }
        : { state: heat(state, "cooled", 1), words: "NOT SERVED!", pay: takings(60) },
    miss: (missed) => ({
      state: heat(missed.state, "heated", 1),
      words: "YOU HAVE BEEN SERVED",
      pay: bite(missed, 30),
      good: false,
    }),
  },
  "time-cover": {
    seconds: 11,
    press: (pressed) => hang(pressed, "HUNG FOR GOOD."),
  },
  "golf-ball": {
    seconds: 10,
    press: ({ takings }) => golf(takings),
    miss: ({ takings }) => golf(takings),
  },
  orangutan: {
    seconds: 11,
    press: ({ state, takings }) => {
      const debt = Math.min(LAWSUIT.most, takings(240));
      const lent = { ...state, cash: state.cash + debt };
      return {
        state: visitors.put(lent, { debt: visitors.of(state).debt + debt, due: LAWSUIT.back }),
        words: "PAID! FOR NOW. SPEND IT QUICKLY",
      };
    },
  },
  covfefe: {
    seconds: 14,
    press: ({ luck, takings }) => ({ words: "COVFEFE", pay: takings(2 * 200 ** luck) }),
  },
  "sharpie-map": {
    seconds: 11,
    press: ({ state }) => ({
      state: boost(state, "sharpie-map", "property", 2, 45),
      words: "ALABAMA COUNTS. PROPERTY X2",
    }),
  },
  "diet-coke": {
    seconds: 9,
    press: ({ state, hits }) => ({
      state: clicks(state, 3),
      words: hits < CANS ? "+3 CLICKS" : "NO MORE ICE",
      more: hits < CANS,
    }),
  },
  hamberders: {
    seconds: 12,
    press: ({ progress, takings }) => {
      const { count, seconds } = burgers(progress);
      return { words: `${count} HAMBERDERS`, pay: takings(seconds) };
    },
  },
  toilet: {
    seconds: 15,
    press: ({ state, hits, takings }) => {
      if (hits < FLUSHES) {
        return { words: hits === 1 ? "1 TIME" : `${hits} TIMES`, pay: takings(2), more: true };
      }
      return {
        state: heat(state, "cooled", 2),
        words: "15 TIMES! NO DOCUMENTS HERE",
        pay: takings(50),
      };
    },
  },
  eclipse: {
    seconds: 13,
    press: ({ takings }) => ({ words: "YOU LOOKED", pay: takings(90) }),
  },
  "five-words": {
    seconds: 16,
    targets: CARDS.length,
    press: ({ hits, choice, takings }) => {
      if (choice !== hits - 1) {
        return { words: "NOBODY GETS IT IN ORDER", pay: takings(15), good: false };
      }
      return hits < CARDS.length
        ? { words: `${CARDS[choice]}!`, pay: takings(6), more: true }
        : { words: "IN ORDER! EXTRA POINTS!", pay: takings(120) };
    },
  },
  orb: {
    seconds: 13,
    held: true,
    press: ({ hits, takings }) =>
      hits < HELD
        ? { words: "", pay: takings(5), more: true }
        : { words: "THE ORB IS PLEASED", pay: takings(40) },
  },
  bedbug: {
    seconds: 7,
    press: ({ takings }) => ({ words: "THERE WAS NEVER A BEDBUG", pay: takings(90) }),
  },
  shark: {
    seconds: 14,
    options: ["SHARK", "BATTERY"],
    sensible: 1,
    press: (pressed) =>
      pressed.choice === 1
        ? {
            state: boost(pressed.state, "shark", "all", 6, 7),
            words: "ELECTROCUTED! EVERYTHING X6",
          }
        : { words: "THE SHARK WAS TEN YARDS AWAY", pay: bite(pressed, 30), good: false },
  },
  fries: {
    seconds: 11,
    press: () => ({ words: "30 MINUTES AT MINIMUM WAGE", pay: HALF_HOUR_OF_WORK }),
  },
  "garbage-truck": {
    seconds: 13,
    press: ({ hits, takings }) => ({
      words: hits < TRASH ? "TRASH!" : "PICKED CLEAN",
      pay: takings(12),
      more: hits < TRASH,
    }),
  },
  hannibal: {
    seconds: 14,
    options: ["ACCEPT", "BUSY THAT NIGHT"],
    sensible: 1,
    press: (pressed) =>
      pressed.choice === 1
        ? { words: "YOU LIVE TO CAMPAIGN AGAIN", pay: pressed.takings(75) }
        : { words: "YOU WERE DINNER", pay: bite(pressed, 40), good: false },
  },
  "un-escalator": {
    seconds: 14,
    press: ({ state }) => ({
      state: visitors.put(boost(state, "un-escalator", "all", 0, 3), { stalled: 3 }),
      words: "EVERYTHING HAS STOPPED",
    }),
  },
  autopen: {
    seconds: 11,
    press: ({ state }) => ({
      state: visitors.put(state, { pen: 10, ink: 0 }),
      words: "IT CLICKS FOR YOU",
    }),
  },
  "peace-prize": {
    seconds: 13,
    options: ["ACCEPT", "ACCEPT"],
    press: (pressed) => hang(pressed, "NOT YOURS. YOURS NOW."),
  },
  penguins: {
    seconds: 14,
    targets: PENGUINS,
    press: ({ hits, takings }) => ({
      words: hits < PENGUINS ? "10%!" : "THE PENGUINS HAVE PAID",
      pay: takings(hits < PENGUINS ? 12 : 45),
      more: hits < PENGUINS,
    }),
  },
  "fifty-five": {
    seconds: 11,
    press: ({ state, hour }) =>
      hour < NIGHT_ENDS
        ? { state: clicks(state, 55), words: "55 CLICKS! GO TO BED" }
        : { state: clicks(state, 20), words: "20 CLICKS. IT IS 55 AFTER MIDNIGHT" },
  },
  jesus: {
    seconds: 12,
    press: ({ state }) => {
      const healed = Object.fromEntries(
        seated(state).map((id) => [id, { ...member(state, id), served: 0 }]),
      );
      return {
        state: heat({ ...state, cabinet: { ...state.cabinet, ...healed } }, "cooled", 3),
        words: "THE CABINET IS HEALED. LOYALTY FULL",
      };
    },
  },
  shoes: {
    seconds: 11,
    press: ({ state, luck, takings }) => {
      const staff = seated(state);
      const lucky = staff[Math.floor(luck * staff.length)];
      if (lucky === undefined) {
        return { words: "NOBODY TO WEAR THEM. SOLD", pay: takings(60) };
      }
      const before = member(state, lucky);
      const promoted = { ...before, level: before.level + 1 };
      return {
        state: { ...state, cabinet: { ...state.cabinet, [lucky]: promoted } },
        words: "TWO SIZES TOO BIG. A FREE LEVEL",
      };
    },
  },
  statue: {
    seconds: 12,
    press: ({ state, takings }) => ({
      state: gild(state, "Florida"),
      words: state.gilded.includes("Florida") ? "FLORIDA, GILDED TWICE" : "FLORIDA IS GOLD",
      pay: takings(90),
    }),
  },
} satisfies Record<string, Rule>;
export const RULES: ReadonlyMap<string, Rule> = new Map(Object.entries(RULES_BY_ID));
