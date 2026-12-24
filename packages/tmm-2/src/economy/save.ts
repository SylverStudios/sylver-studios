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
import { ALL_THE_MONEY, DENOMINATIONS, OFFLINE_CAP_SECONDS, UPGRADES } from "./balance.ts";
import { isAround, PEOPLE, seatsIn } from "./cabinet.ts";
import { advance, mapProperties, rates } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { eraIndex, ERAS, FIRST_ERA, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Json } from "./mechanic.ts";
import { mechanics, openMechanics } from "./mechanics.ts";
import { isState } from "./territory.ts";

export const SAVE_VERSION = 4;

const versioned = looseObject({ version: number(), state: optional(looseObject({}), {}) });
type OldSave = InferOutput<typeof versioned>;

/** What crosses the screen used to be called an event, in the save as well. */
const OLD = { slice: "events", effect: "events-" };
const VISITORS = "visitors";
const slices = record(string(), unknown());
const effectList = array(looseObject({ id: string() }));

function renameVisitors(state: OldSave["state"]): OldSave["state"] {
  const { mechanics, effects } = state;
  const patch: OldSave["state"] = {};
  if (is(slices, mechanics) && OLD.slice in mechanics) {
    const { [OLD.slice]: slice, ...others } = mechanics;
    patch["mechanics"] = { ...others, [VISITORS]: slice };
  }
  if (is(effectList, effects)) {
    patch["effects"] = effects.map((effect) =>
      effect.id.startsWith(OLD.effect)
        ? { ...effect, id: `${VISITORS}-${effect.id.slice(OLD.effect.length)}` }
        : effect,
    );
  }
  return { ...state, ...patch };
}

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

export interface OfflineReport {
  state: GameState;
  seconds: number;
  earned: number;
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

const memberSchema = object({
  level: optional(count, 0),
  earned: optional(amount, 0),
  served: optional(amount, 0),
  away: optional(amount, 0),
  unpaid: optional(amount),
  transition: optional(object({ left: amount, perSecond: amount })),
});

/** Drops anyone who no longer exists. */
const cabinetSchema = pipe(
  record(string(), memberSchema),
  transform((cabinet) =>
    Object.fromEntries(Object.entries(cabinet).filter(([id]) => PEOPLE.some((p) => p.id === id))),
  ),
);

const seatsSchema = array(nullable(string()));

/** Seats only people who are here, hired and of this era, on as many chairs as the era has. A save from before there were seats gives them to whoever was hired first. */
function seatsFor(
  era: EraId,
  cabinet: GameState["cabinet"],
  saved: ReadonlyArray<string | null> | undefined,
): Array<string | null> {
  const hired = PEOPLE.filter((def) => (cabinet[def.id]?.level ?? 0) > 0 && isAround(def, era)).map(
    ({ id }) => id,
  );
  const wanted = (saved ?? hired).map((id) => (id !== null && hired.includes(id) ? id : null));
  return Array.from({ length: seatsIn(era) }, (_, i) => {
    const id = wanted[i] ?? null;
    return wanted.indexOf(id) === i ? id : null;
  });
}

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
      cabinet: optional(fallback(cabinetSchema, {}), {}),
      seats: optional(fallback(optional(seatsSchema), undefined)),
      gilded: optional(fallback(gildedSchema, []), []),
      properties: optional(object(mapProperties(() => optional(propertySchema, {}))), {}),
      effects: optional(fallback(array(effectSchema), []), []),
      era: optional(eraSchema, FIRST_ERA),
      seconds: optional(amount, 0),
      eraStarts: optional(fallback(array(amount), []), []),
      mechanics: optional(fallback(savedSlices, {}), {}),
    }),
    transform((state) => ({
      ...state,
      mintTier: Math.min(state.mintTier, tiersBy(state.era)),
      seats: seatsFor(state.era, state.cabinet, state.seats),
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

/** Income for time away. Nobody turns or flips behind your back, and anyone who already had turned waits for you. */
export function catchUp(state: GameState, since: number, now: number): OfflineReport {
  const seconds = Math.min(OFFLINE_CAP_SECONDS, Math.max(0, (now - since) / 1000));
  const caughtUp = advance(state, seconds, { watching: false });
  return { state: caughtUp, seconds, earned: caughtUp.lifetimeEarned - state.lifetimeEarned };
}
