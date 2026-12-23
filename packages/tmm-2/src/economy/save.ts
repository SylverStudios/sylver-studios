import {
  array,
  fallback,
  finite,
  gtValue,
  literal,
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
import { DENOMINATIONS, OFFLINE_CAP_SECONDS } from "./balance.ts";
import { PEOPLE } from "./cabinet.ts";
import { advance } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { isState } from "./territory.ts";

export const SAVE_VERSION = 2;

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
  target: picklist(["click", "withdrawal", "property", "all", "tenement"]),
  multiplier: pipe(number(), finite(), minValue(0)),
  secondsLeft: nullable(pipe(number(), finite(), gtValue(0))),
});

const propertySchema = object({ owned: optional(count, 0), revenue: optional(amount, 0) });

const memberSchema = object({
  level: optional(count, 0),
  earned: optional(amount, 0),
  firings: optional(count, 0),
});

/** Drops anyone who no longer exists. */
const cabinetSchema = pipe(
  record(string(), memberSchema),
  transform((cabinet) =>
    Object.fromEntries(Object.entries(cabinet).filter(([id]) => PEOPLE.some((p) => p.id === id))),
  ),
);

const gildedSchema = pipe(
  array(string()),
  transform((names) => [...new Set(names)].filter(isState)),
);

/** Every field has a default, so a save from before a mechanic existed still loads. */
const saveSchema = object({
  version: literal(SAVE_VERSION),
  savedAt: optional(amount, 0),
  state: object({
    cash: optional(amount, 0),
    lifetimeEarned: optional(amount, 0),
    clicks: optional(count, 0),
    mintTier: pipe(
      optional(count, 0),
      transform((tier) => Math.min(tier, DENOMINATIONS.length - 1)),
    ),
    cabinet: optional(fallback(cabinetSchema, {}), {}),
    gilded: optional(fallback(gildedSchema, []), []),
    properties: optional(object({ tenement: optional(propertySchema, {}) }), {}),
    effects: optional(fallback(array(effectSchema), []), []),
  }),
});

const jsonSave = pipe(string(), parseJson(), saveSchema);

export function deserialize(raw: string | null): LoadedGame | null {
  const save = safeParse(jsonSave, raw);
  return save.success ? { state: save.output.state, savedAt: save.output.savedAt } : null;
}

export function catchUp(state: GameState, since: number, now: number): OfflineReport {
  const seconds = Math.min(OFFLINE_CAP_SECONDS, Math.max(0, (now - since) / 1000));
  const caughtUp = advance(state, seconds);
  return { state: caughtUp, seconds, earned: caughtUp.lifetimeEarned - state.lifetimeEarned };
}
