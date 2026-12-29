import {
  array,
  fallback,
  finite,
  gtValue,
  literal,
  looseObject,
  minValue,
  nullable,
  number,
  object,
  optional,
  parseJson,
  picklist,
  pipe,
  record,
  safeParse,
  string,
  transform,
} from "valibot";
import type { InferOutput } from "valibot";
import { ALL_THE_MONEY, DENOMINATIONS } from "./balance.ts";
import { canGo, isAround, PEOPLE, person, placesIn, RAISE } from "./cronies.ts";
import { advance, rates } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { eraIndex, ERAS, FIRST_ERA } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Json } from "./mechanic.ts";
import { mechanics } from "./mechanics.ts";

/** The one format there is. A save with any other number is not read, and the game starts over. */
export const SAVE_VERSION = 1;

interface SaveFile {
  version: number;
  savedAt: number;
  state: GameState;
}

export interface LoadedGame {
  state: GameState;
  savedAt: number;
}

export function serialize(state: GameState, now: number): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: now, state } satisfies SaveFile);
}

const amount = fallback(pipe(number(), finite(), minValue(0)), 0);
/** What he has. Less than nothing is what he owes. */
const balance = fallback(pipe(number(), finite()), 0);
const count = pipe(
  amount,
  transform((value) => Math.floor(value)),
);

const effectSchema = object({
  id: string(),
  target: string(),
  multiplier: pipe(number(), finite(), minValue(0)),
  secondsLeft: nullable(pipe(number(), finite(), gtValue(0))),
});

const cronySchema = object({
  served: optional(amount, 0),
  earned: optional(amount, 0),
  raises: pipe(
    optional(count, 0),
    transform((raises) => Math.min(raises, RAISE.most)),
  ),
  away: optional(amount, 0),
  unpaid: optional(amount),
  transition: optional(object({ left: amount, perSecond: amount })),
});

/** Drops anyone who no longer exists. */
const croniesSchema = pipe(
  record(string(), cronySchema),
  transform((cronies) =>
    Object.fromEntries(Object.entries(cronies).filter(([id]) => PEOPLE.some((p) => p.id === id))),
  ),
);

const goneSchema = array(object({ id: string(), how: picklist(["fired", "left"]) }));

/** Whoever is of this era and was hired, once each. If a save has more of them than there are places, whoever was hired last can be hired again, but never at the cost of those who keep theirs for good. */
const workingIn = (
  era: EraId,
  cronies: GameState["cronies"],
  saved: ReadonlyArray<string>,
): Array<string> => {
  const all = [...new Set(saved)].filter(
    (id) => id in cronies && PEOPLE.some((def) => def.id === id && isAround(def, era)),
  );
  const keep = new Set(
    all
      .toSorted((a, b) => Number(canGo(person(a))) - Number(canGo(person(b))))
      .slice(0, placesIn(era)),
  );
  return all.filter((id) => keep.has(id));
};

const eraSchema = fallback(picklist(ERAS.map(({ id }) => id)), FIRST_ERA);

/** One start per era so far, so that a run can always say how long each took. */
function startsFor(era: EraId, saved: ReadonlyArray<number>, seconds: number): Array<number> {
  return Array.from({ length: eraIndex(era) + 1 }, (_, i) =>
    i === 0 ? 0 : Math.min(saved[i] ?? seconds, seconds),
  );
}

const savedSlices = record(string(), looseObject({}));
type SavedSlices = InferOutput<typeof savedSlices>;

/** Hands each mechanic its own slice to check. One that does not fit starts over on its own. */
function slicesFor(saved: SavedSlices): GameState["mechanics"] {
  return Object.fromEntries(
    mechanics().flatMap(({ slot }) => {
      const slice = slot.id in saved ? safeParse(slot.schema, saved[slot.id]) : null;
      return slice?.success ? [[slot.id, slice.output]] : [];
    }),
  );
}

/** Every field has a default, so one that is damaged costs no more than itself. */
const saveSchema = object({
  version: literal(SAVE_VERSION),
  savedAt: optional(amount, 0),
  state: pipe(
    object({
      cash: optional(balance, 0),
      lifetimeEarned: optional(amount, 0),
      clicks: optional(count, 0),
      mintTier: optional(count, 0),
      cronies: optional(fallback(croniesSchema, {}), {}),
      working: optional(fallback(array(string()), []), []),
      gone: optional(fallback(goneSchema, []), []),
      effects: optional(fallback(array(effectSchema), []), []),
      era: optional(eraSchema, FIRST_ERA),
      seconds: optional(amount, 0),
      idle: optional(amount, 0),
      eraStarts: optional(fallback(array(amount), []), []),
      mechanics: optional(fallback(savedSlices, {}), {}),
    }),
    transform((state) => ({
      ...state,
      // Before his money could go below zero, what he owed came out of what he made.
      effects: state.effects.filter(({ id }) => !/^works-short$|\/debt\//.test(id)),
      mintTier: Math.min(state.mintTier, DENOMINATIONS.length - 1),
      working: workingIn(state.era, state.cronies, state.working),
      gone: state.gone.filter(({ id }) => PEOPLE.some((def) => def.id === id)),
      eraStarts: startsFor(state.era, state.eraStarts, state.seconds),
      mechanics: slicesFor(state.mechanics),
    })),
  ),
});

/** Nothing in a real save is larger than all the money, and sums with anything larger overflow. */
const sane = (_: string, value: Json): Json =>
  typeof value === "number" ? Math.min(ALL_THE_MONEY, Math.max(-ALL_THE_MONEY, value)) : value;

const jsonSave = pipe(string(), parseJson({ reviver: sane }), saveSchema);

export function deserialize(raw: string | null): LoadedGame | null {
  const save = safeParse(jsonSave, raw);
  if (!save.success) {
    return null;
  }
  const { state, savedAt } = save.output;
  const { perClick, perSecond } = rates(state);
  return Number.isFinite(perClick + perSecond) ? { savedAt, state } : null;
}

/** A save as one line of letters and digits, for moving to another browser. */
export function pack(raw: string): string {
  return btoa(String.fromCodePoint(...new TextEncoder().encode(raw)));
}

/** Null when it is not a save this version can read. */
export function unpack(code: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(code.trim()), (letter) => letter.codePointAt(0)!);
    const raw = new TextDecoder().decode(bytes);
    return deserialize(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Goes on from where he was left, for as long as he stays awake. Nobody leaves behind your back. */
export const catchUp = (state: GameState, since: number, now: number): GameState =>
  advance(state, Math.max(0, (now - since) / 1000), { watching: false });
