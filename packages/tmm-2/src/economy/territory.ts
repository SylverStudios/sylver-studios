import mapData from "../content/us-map.json";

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

/** How much of America is gold, from 0 to 1. */
export function gildedShare(gilded: ReadonlyArray<string>): number {
  return gilded.length / STATES;
}
