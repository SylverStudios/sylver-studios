import {
  array,
  fallback,
  finite,
  gtValue,
  is,
  literal,
  looseObject,
  minValue,
  nullable,
  number,
  object,
  optional,
  parse,
  parseJson,
  picklist,
  pipe,
  record,
  safeParse,
  string,
  transform,
  unknown,
} from "valibot";
import type { InferOutput } from "valibot";
import { ALL_THE_MONEY, DENOMINATIONS, UPGRADES } from "./balance.ts";
import { canGo, isAround, PEOPLE, person, placesIn, RAISE } from "./cronies.ts";
import { advance, mapProperties, rates } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { eraIndex, ERAS, FIRST_ERA, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Json } from "./mechanic.ts";
import { mechanics, openMechanics } from "./mechanics.ts";
import { isState } from "./territory.ts";

export const SAVE_VERSION = 7;

const versioned = looseObject({ version: number(), state: optional(looseObject({}), {}) });
type OldSave = InferOutput<typeof versioned>;

/** What crosses the screen used to be called an event, in the save as well. */
const OLD = { slice: "events", effect: "events-" };
const VISITORS = "visitors";
/** His cronies used to be called the cabinet, both the people and the mechanic of theirs. */
const CABINET = "cabinet";
const CRONIES = "cronies";
const slices = record(string(), unknown());
const effectList = array(looseObject({ id: string() }));

/** Puts one mechanic's slice under its new name. */
function renameSlice(state: OldSave["state"], from: string, to: string): OldSave["state"] {
  const { mechanics } = state;
  if (!is(slices, mechanics) || !(from in mechanics)) {
    return state;
  }
  const { [from]: slice, ...others } = mechanics;
  return { ...state, mechanics: { ...others, [to]: slice } };
}

function renameVisitors(state: OldSave["state"]): OldSave["state"] {
  const renamed = renameSlice(state, OLD.slice, VISITORS);
  const { effects } = renamed;
  if (!is(effectList, effects)) {
    return renamed;
  }
  return {
    ...renamed,
    effects: effects.map((effect) =>
      effect.id.startsWith(OLD.effect)
        ? { ...effect, id: `${VISITORS}-${effect.id.slice(OLD.effect.length)}` }
        : effect,
    ),
  };
}

const oldCronies = fallback(
  record(string(), looseObject({ level: optional(number(), 0), away: optional(number(), 0) })),
  {},
);

/** There used to be seats, levels to buy, and a wait before somebody came back. Whoever had a seat still works for him, and whoever was away has left. */
function clearSeats(state: OldSave["state"]): OldSave["state"] {
  const all = parse(oldCronies, state[CABINET]);
  const met = Object.entries(all).filter(([, { level }]) => level >= 1);
  const seats = is(array(nullable(string())), state["seats"])
    ? state["seats"].filter((id) => id !== null)
    : met.map(([id]) => id);
  return {
    ...state,
    [CABINET]: Object.fromEntries(met),
    working: seats.filter((id) => met.some(([each]) => each === id)),
    gone: met
      .filter(([id, { away }]) => away > 0 && !seats.includes(id))
      .map(([id]) => ({ id, how: "left" })),
  };
}

function renameCronies(state: OldSave["state"]): OldSave["state"] {
  const { [CABINET]: cronies, ...others } = renameSlice(state, CABINET, CRONIES);
  return { ...others, [CRONIES]: cronies };
}

const hired = fallback(record(string(), looseObject({})), {});

/** People used to be fired from three chairs, and nobody came back in the same era. Now their loyalty runs down, on another clock, so everybody starts from the day they were hired. */
const startOver = (state: OldSave["state"]): OldSave["state"] => ({
  ...state,
  [CRONIES]: Object.fromEntries(
    Object.keys(parse(hired, state[CRONIES])).map((id) => [id, { served: 0 }]),
  ),
});

/**
 * How to read each old version as the next one. A new field needs no entry here, only a default in
 * the schema below. Raise `SAVE_VERSION` and add one when the meaning of a saved field changes.
 */
const MIGRATIONS = new Map<number, (save: OldSave) => OldSave["state"]>([
  // The first tellers had no names, so there is nobody to seat. The money and the buildings stay.
  [1, ({ state }) => state],
  // Before there were eras, everybody was a trust-fund kid.
  [2, ({ state }) => ({ ...state, era: FIRST_ERA, seconds: 0, eraStarts: [0] })],
  [3, ({ state }) => renameVisitors(state)],
  [4, ({ state }) => clearSeats(state)],
  [5, ({ state }) => renameCronies(state)],
  [6, ({ state }) => startOver(state)],
]);

function migrate(save: OldSave): OldSave {
  const step = MIGRATIONS.get(save.version);
  return step ? migrate({ ...save, version: save.version + 1, state: step(save) }) : save;
}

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

const propertySchema = object({
  owned: optional(count, 0),
  revenue: optional(amount, 0),
  upgrades: pipe(
    optional(count, 0),
    transform((upgrades) => Math.min(upgrades, UPGRADES.length)),
  ),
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

/** Whoever is of this era and was hired, once each. If an old save has more of them than there are places, whoever was hired last can be hired again, but never at the cost of those who keep theirs for good. */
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

const gildedSchema = pipe(
  array(string()),
  transform((names) => [...new Set(names)].filter(isState)),
);

const eraSchema = fallback(picklist(ERAS.map(({ id }) => id)), FIRST_ERA);

/** One start per era so far, so that a run can always say how long each took. */
function startsFor(era: EraId, saved: ReadonlyArray<number>, seconds: number): Array<number> {
  return Array.from({ length: eraIndex(era) + 1 }, (_, i) =>
    i === 0 ? 0 : Math.min(saved[i] ?? seconds, seconds),
  );
}

/** The best money there is by an era. */
const tiersBy = (era: EraId): number =>
  DENOMINATIONS.filter(({ opens }) => !opens || reached(era, opens)).length - 1;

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

/** Every field has a default, so a save from before a mechanic existed still loads. */
const saveSchema = object({
  version: literal(SAVE_VERSION),
  savedAt: optional(amount, 0),
  state: pipe(
    object({
      cash: optional(amount, 0),
      lifetimeEarned: optional(amount, 0),
      clicks: optional(count, 0),
      mintTier: optional(count, 0),
      cronies: optional(fallback(croniesSchema, {}), {}),
      working: optional(fallback(array(string()), []), []),
      gone: optional(fallback(goneSchema, []), []),
      gilded: optional(fallback(gildedSchema, []), []),
      properties: optional(object(mapProperties(() => optional(propertySchema, {}))), {}),
      effects: optional(fallback(array(effectSchema), []), []),
      era: optional(eraSchema, FIRST_ERA),
      seconds: optional(amount, 0),
      idle: optional(amount, 0),
      eraStarts: optional(fallback(array(amount), []), []),
      mechanics: optional(fallback(savedSlices, {}), {}),
    }),
    transform((state) => ({
      ...state,
      mintTier: Math.min(state.mintTier, tiersBy(state.era)),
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

const jsonSave = pipe(
  string(),
  parseJson({ reviver: sane }),
  versioned,
  transform(migrate),
  saveSchema,
);

export function deserialize(raw: string | null): LoadedGame | null {
  const save = safeParse(jsonSave, raw);
  if (!save.success) {
    return null;
  }
  const saved: LoadedGame = save.output;
  const state = openMechanics(saved.state).reduce(
    (current, mechanic) => mechanic.wake?.(current) ?? current,
    saved.state,
  );
  const { perClick, perSecond } = rates(state);
  return Number.isFinite(perClick + perSecond) ? { savedAt: saved.savedAt, state } : null;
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
