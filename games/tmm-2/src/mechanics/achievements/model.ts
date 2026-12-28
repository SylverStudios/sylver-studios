import type { GameState } from "../../economy/economy.ts";
import { defineMechanic } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { isPlaytest } from "../../playtest.ts";
import { heat } from "../heat/model.ts";
import { ACHIEVEMENTS } from "./list.ts";
import { achievements } from "./slot.ts";
import { TRIGGERS } from "./triggers.ts";

export const isEarned = (state: GameState, id: string): boolean =>
  id in achievements.of(state).earned;

export const earnedCount = (state: GameState): number =>
  Object.keys(achievements.of(state).earned).length;

/** Everything he has done and has no credit for yet. Without an event, only what still shows. Nothing in a playtest counts. */
function due(state: GameState, event?: GameEvent): ReadonlyArray<string> {
  if (isPlaytest(state)) {
    return [];
  }
  const { earned } = achievements.of(state);
  return ACHIEVEMENTS.flatMap(({ id }) => {
    const trigger = TRIGGERS.get(id);
    if (id in earned || !trigger) {
      return [];
    }
    const done =
      "when" in trigger ? trigger.when(state) : event !== undefined && trigger.on(state, event);
    return done ? [id] : [];
  });
}

const add = (earned: Readonly<Record<string, number>>, ids: ReadonlyArray<string>) => ({
  ...earned,
  ...Object.fromEntries(ids.map((id) => [id, 0])),
});

function grant(state: GameState, event?: GameEvent): GameState {
  const ids = due(state, event);
  if (ids.length === 0) {
    return state;
  }
  const { earned, fresh, unopened } = achievements.of(state);
  return achievements.put(state, {
    earned: add(earned, ids),
    fresh: [...fresh, ...ids],
    unopened: [...unopened, ...ids],
  });
}

/** Writes down when the fresh ones were earned. The model has no clock of its own. */
export function date(state: GameState, now: number): GameState | null {
  const { earned, fresh } = achievements.of(state);
  const undated = fresh.filter((id) => earned[id] === 0);
  return undated.length > 0
    ? achievements.put(state, {
        earned: { ...earned, ...Object.fromEntries(undated.map((id) => [id, now])) },
      })
    : null;
}

/** These have been announced. */
export const announced = (state: GameState, ids: ReadonlyArray<string>): GameState =>
  achievements.put(state, {
    fresh: achievements.of(state).fresh.filter((id) => !ids.includes(id)),
  });

/** He has had the story of this one open. */
export const read = (state: GameState, id: string): GameState =>
  achievements.put(state, {
    unopened: achievements.of(state).unopened.filter((each) => each !== id),
  });

/** Notes what a later achievement will ask about. */
function note(state: GameState, event: GameEvent): GameState {
  const { seconds } = state;
  if (event.type === "buy" && event.property === "casino") {
    return achievements.put(state, { casinoAt: seconds });
  }
  const booked = event.type === "mechanic" && event.from === "heat" && event.what === "landed";
  return booked && heat.of(state).tried.at(-1) === "georgia-mugshot"
    ? achievements.put(state, { bookedAt: seconds })
    : state;
}

/** The first look at a game: whatever an older save shows it has done, it gets without a fuss. */
function backdate(state: GameState): GameState {
  const ids = due(state);
  return achievements.put(state, { earned: add({}, ids), backdated: ids.length });
}

/** They pay nothing, so that nobody has to earn them to keep up. */
export default defineMechanic(achievements, {
  unlock: "trust-fund-kid",
  react: (state, event) => (event.type === "click" ? state : grant(note(state, event), event)),
  advance: (state) => (achievements.id in state.mechanics ? grant(state) : backdate(state)),
  keep: ({ earned, fresh, unopened, backdated }) => ({
    ...achievements.initial,
    earned,
    fresh,
    unopened,
    backdated,
  }),
});
