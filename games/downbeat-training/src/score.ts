/** Tells the rewards what the training room's engine saw: which presses were good, which combos landed. */
import { COMBOS } from "./combos.ts";
import { kindOf } from "./engine.ts";
import type { GameEvent } from "./engine.ts";
import { BONUS } from "./groove/rewards.ts";
import type { Rewards } from "./groove/rewards.ts";

/** A press that did nothing, whatever its timing. */
export const MISSED = new Set(["whiff", "dry", "wobble", "fumble"]);

/** What a finished combo is worth in the mix. */
export interface Scored {
  mix: number;
  /** Damage the mix adds. */
  bonus: number;
  /** The colours of the combos mixed, newest first. */
  colours: Array<string>;
}

export const coloursOf = (kinds: Array<string>) =>
  kinds.map((kind) => COMBOS.find(({ id }) => id === kind)!.colour);

export function score(rewards: Rewards, event: GameEvent): Scored | null {
  if (event.type === "press") {
    // Presses made while the arrows are on the floor have been paid for by the fumble.
    if (event.kind !== "scramble") {
      rewards.press(event.tick, event.grade !== "off" && !MISSED.has(event.kind));
    }
    return null;
  }
  if (event.type !== "combo") {
    return null;
  }
  const combo = COMBOS.find(({ id }) => id === event.id)!;
  const { mix, recent } = rewards.combo(kindOf(combo), event.start, event.length);
  return { mix, bonus: event.damage * mix * BONUS, colours: coloursOf(recent) };
}
