import mapData from "../content/us-map.json";
import type { GameState } from "./economy.ts";

/** America is won when this many states are gold. */
const STATES = 50;

const { cities, states } = mapData;

/** Where the nth building goes up, counting from one. */
export function stateOfBuilding(nth: number): string {
  return states[cities[(nth - 1) % cities.length]!.state - 1]!;
}

export function isState(name: string): boolean {
  return states.includes(name);
}

/** Turns states gold. Anything that puts his name somewhere calls this. */
export function gild(state: GameState, ...names: ReadonlyArray<string>): GameState {
  const fresh = names.filter((name) => isState(name) && !state.gilded.includes(name));
  return fresh.length > 0 ? { ...state, gilded: [...state.gilded, ...new Set(fresh)] } : state;
}

/** How many states are gold. The District of Columbia turns gold too, but it is not one of the fifty. */
export function gildedCount(gilded: ReadonlyArray<string>): number {
  return gilded.filter((name) => name !== "District of Columbia").length;
}

/** How much of America is gold, from 0 to 1. */
export function gildedShare(gilded: ReadonlyArray<string>): number {
  return gildedCount(gilded) / STATES;
}
