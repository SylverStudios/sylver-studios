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
  safeParse,
  string,
  transform,
} from "valibot";
import { DENOMINATIONS, OFFLINE_CAP_SECONDS } from "./balance.ts";
import { advance } from "./economy.ts";
import type { GameState } from "./economy.ts";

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
  target: picklist(["click", "teller", "property", "all", "tenement"]),
  multiplier: pipe(number(), finite(), minValue(0)),
  secondsLeft: nullable(pipe(number(), finite(), gtValue(0))),
});

const propertySchema = object({ owned: optional(count, 0), revenue: optional(amount, 0) });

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
    tellers: optional(count, 0),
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
