import { isDeepStrictEqual } from "node:util";
import type { GameState } from "../../src/economy/economy.ts";
import type { Json, Slice } from "../../src/economy/mechanic.ts";

type Thing = GameState | Slice | ReadonlyArray<Json>;
type Key = Thing | string | number | boolean | null | undefined;
/** What an answer hangs on, of the state it is about and, for some, a name. */
type Keys = (state: GameState, id: string) => ReadonlyArray<Key>;

const all: Keys = (state) => [state];
/** For what is asked about a name alone, and not about a state. */
const NAME = "name";
const his = ({ mechanics }: GameState, ...names: ReadonlyArray<string>): ReadonlyArray<Key> =>
  names.map((name) => mechanics["works"]?.[name]);

/**
 * What the simulation remembers, by file and by function, and what each answer hangs on. The rules are the
 * game's own. They are only not worked out again for a state that has not changed, which no state ever does:
 * every change makes a new one. The files of the game know nothing of this.
 */
export const REMEMBERED = {
  "economy/economy.ts": { rates: all, takings: all },
  "economy/eras.ts": { eraIndex: NAME },
  "economy/mechanics.ts": { openMechanics: ({ era }: GameState) => [era] },
  "mechanics/works/buffs.ts": { running: all },
  "mechanics/works/things.ts": { thingsOf: NAME },
  "mechanics/works/model.ts": {
    isDone: (state: GameState, id: string) => [...his(state, "done"), id],
    fameOf: (state: GameState) => [state.mechanics["works"], state.mechanics["second-term"]],
    infamyOf: (state: GameState) => his(state, "answers"),
  },
} satisfies Record<string, Record<string, Keys | typeof NAME>>;

/** What everything he owns pays, before anything multiplies it. Of what a card leaves behind only the name counts, not the time. */
export const RENT: Keys = (state) => [
  ...his(state, "done", "runs", "shares", "upgraded", "more", "answers", "left"),
  state.effects.map(({ id }) => id).join(),
];

/** One answer in so many is worked out again all the same, to see that it still holds. */
const DOUBTS = 499;
let given = 0;

/** What is known for the keys so far, and the way to every next one. Made as it is needed: most have no next. */
interface Known<T> {
  answer?: { is: T };
  things?: WeakMap<Thing, Known<T>>;
  names?: Map<Key, Known<T>>;
}

function follow<T>(known: Known<T>, key: Key): Known<T> {
  const isThing = typeof key === "object" && key !== null;
  const way = isThing ? known.things?.get(key) : known.names?.get(key);
  if (way) {
    return way;
  }
  const made: Known<T> = {};
  if (isThing) {
    (known.things ??= new WeakMap()).set(key, made);
  } else {
    (known.names ??= new Map()).set(key, made);
  }
  return made;
}

/** Works something out once for the same keys, and stops the game if that was once too few. */
export function remember<T>(
  name: string,
  work: (state: GameState, id: string) => T,
  keysOf: Keys | typeof NAME,
): (state: GameState, id: string) => T {
  const start: Known<T> = {};
  return (state, id) => {
    const keys = keysOf === NAME ? [state] : keysOf(state, id);
    const known = keys.reduce<Known<T>>(follow, start);
    if (!known.answer) {
      known.answer = { is: work(state, id) };
      return known.answer.is;
    }
    given += 1;
    if (given % DOUBTS === 0 && !isDeepStrictEqual(known.answer.is, work(state, id))) {
      throw new Error(
        `${name} hangs on more than tools/simulate/memory.ts says. Correct its keys there, or take it out.`,
      );
    }
    return known.answer.is;
  };
}
