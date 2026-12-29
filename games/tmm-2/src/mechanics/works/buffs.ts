import { array, number, object, parse, picklist, string } from "valibot";
import { addEffect } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { FRENZY, frenzy, posting } from "../posting/slot.ts";
import list from "./buffs.json";

/** What one multiplies. `works` is everything he owns, and `one` is the thing its card was about. */
const TARGETS = ["all", "click", "works", "one", "merchandise", "fame", "prices"] as const;

/** Something that a decision leaves behind for a while. It is a timer, and nothing else. */
const def = object({
  id: string(),
  name: string(),
  /** In a sentence, without a figure. That is worked out from what he makes. */
  does: string(),
  target: picklist(TARGETS),
  multiplier: number(),
});

/** In the order of their pictures in buffs.png. */
export const BUFFS = parse(array(def), list);
export type Buff = (typeof BUFFS)[number];
/** What an outcome leaves behind, and for how many seconds. */
export type Given = { id: string; seconds: number };

export function buffOf(id: string): Buff {
  const found = BUFFS.find((each) => each.id === id);
  if (!found) {
    throw new Error(`There is no such thing as ${id}`);
  }
  return found;
}

/** Where its picture is on the sheets. */
export const frameOf = ({ id }: Buff): number => BUFFS.findIndex((each) => each.id === id);

export const isGood = ({ target, multiplier }: Buff): boolean =>
  target === "prices" ? multiplier < 1 : multiplier > 1;

/** What he could not pay at once, coming out of what he makes. */
export const SHORT = "works-short";
const KIND = "card";

/** No card comes up that could leave him with more than this many. */
export const MOST = 6;
/** What a post leaves behind. It is kept with his phone and not with the effects, because it waits while he decides something. */
export const POSTED = "posting";
/** There is room for all of those beside him, and for a post. */
export const PLACES = MOST + 1;

/** One that is running now. */
export interface Running {
  /** Its name in the save. */
  key: string;
  buff: Buff;
  /** The card that it came from. Empty for what he owes, which may come from several. */
  thing: string;
  /** How long it lasts in all, and how much of that is left. */
  seconds: number;
  left: number;
}

/** What decisions and his last post have left him with. The save knows each by its name: "card/taj-mahal/credit/60". */
const RUNNING = new WeakMap<GameState, ReadonlyArray<Running>>();
export const running = (state: GameState): ReadonlyArray<Running> => {
  const had = RUNNING.get(state);
  if (had) {
    return had;
  }
  const found = [...cards(state), ...posts(state)];
  RUNNING.set(state, found);
  return found;
};

function posts(state: GameState): ReadonlyArray<Running> {
  const now = frenzy(state);
  return now
    ? [
        {
          key: POSTED,
          buff: { ...buffOf("frenzy"), multiplier: now.multiplier },
          thing: "",
          seconds: FRENZY.seconds,
          left: now.secondsLeft,
        },
      ]
    : [];
}

const read = new WeakMap<GameState["effects"], ReadonlyArray<Running>>();

/** Only what decisions have left. Every price and every rent asks, so each list is read once. */
export function cards({ effects }: GameState): ReadonlyArray<Running> {
  const known = read.get(effects) ?? fromEffects(effects);
  read.set(effects, known);
  return known;
}

const fromEffects = (effects: GameState["effects"]): ReadonlyArray<Running> =>
  effects.flatMap(({ id: key, secondsLeft: left }) => {
    if (left === null) {
      return [];
    }
    if (key === SHORT) {
      return [{ key, buff: buffOf("debt"), thing: "", seconds: 60, left }];
    }
    const [kind, thing = "", id, seconds] = key.split("/");
    const buff = BUFFS.find((each) => each.id === id);
    return kind === KIND && buff ? [{ key, buff, thing, seconds: Number(seconds), left }] : [];
  });

/** What is left of one kind of thing, or of one thing, with all of them at work. */
export const factor = (state: GameState, target: Buff["target"], thing = ""): number =>
  running(state).reduce(
    (all, { buff, thing: from }) =>
      buff.target === target && (target !== "one" || from === thing) ? all * buff.multiplier : all,
    1,
  );

export const without = (state: GameState, key: string): GameState =>
  key === POSTED
    ? posting.put(state, { left: 0 })
    : { ...state, effects: state.effects.filter(({ id }) => id !== key) };

/** What the save calls one that came from a thing, a card or a gift. */
export const keyOf = (thing: string, { id, seconds }: Given): string =>
  [KIND, thing, id, seconds].join("/");

export function give(state: GameState, thing: string, given: Given): GameState {
  const { target, multiplier } = buffOf(given.id);
  const { seconds } = given;
  return addEffect(state, { id: keyOf(thing, given), target, multiplier, secondsLeft: seconds });
}
