import { finite, minValue, nullable, number, object, optional, pipe, string } from "valibot";
import { addEffect, boost, member, rates, staff, standing, thank } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { TROUBLE } from "../../economy/cabinet.ts";
import type { PersonDef } from "../../economy/cabinet.ts";
import { reached } from "../../economy/eras.ts";
import heatMechanic, { heat, raise } from "../heat/model.ts";

/** Stop clicking for this long and you count as asleep. */
export const DROPS_OFF = 5;
/** The frenzy that a post starts, which Posting keeps under this name. */
const FRENZY = "posting";

const amount = optional(pipe(number(), finite(), minValue(0)), 0);

type Told = { n: number; id: string; seconds: number };

/** The hiring and firing is in `economy.ts`. This is what the Cabinet does when it hears from other mechanics. */
export const cabinet = defineSlot<{ idle: number; told: Told | null }>(
  "cabinet",
  { idle: 0, told: null },
  object({
    /** Seconds since the last click, counted only while somebody here cares. */
    idle: amount,
    /** What somebody last did about something they heard. `n` counts them, so the view can tell two apart. */
    told: optional(nullable(object({ n: number(), id: string(), seconds: number() })), null),
  }),
);

const sleepers = (state: GameState): Array<PersonDef> =>
  staff(state).filter(({ job }) => job.kind === "sleep");

export const isAsleep = (state: GameState): boolean => cabinet.of(state).idle >= DROPS_OFF - 1e-6;

const tell = (state: GameState, id: string, seconds: number): GameState =>
  cabinet.put(state, { told: { n: (cabinet.of(state).told?.n ?? 0) + 1, id, seconds } });

/** Stretches the frenzy after a post. Once they have turned, it is cut short instead. */
function hear(
  state: GameState,
  def: PersonDef,
  event: GameEvent & { type: "mechanic" },
): GameState {
  const { id, job } = def;
  const { level } = member(state, id);
  const sign = standing(state, id) === "turned" ? -1 : 1;
  const perSecond = Math.max(0, rates(state).perSecond);
  if (job.kind === "frenzy" && event.from === "posting" && event.what === "posted") {
    const frenzy = state.effects.find((effect) => effect.id === FRENZY);
    const more = sign * job.seconds * level;
    if (!frenzy || frenzy.secondsLeft === null) {
      return state;
    }
    const extended = addEffect(state, {
      ...frenzy,
      secondsLeft: Math.max(1, frenzy.secondsLeft + more),
    });
    const calmly = perSecond / frenzy.multiplier;
    const extra = (perSecond - calmly) * more;
    return tell(thank(extended, id, extra), id, more);
  }
  return state;
}

/** What the Cabinet's own news does to Heat. Heat hears of firings and flips by itself, so only what is worse than that counts here. */
function trouble(state: GameState, what: string, amount: number): GameState {
  if (!reached(state.era, heatMechanic.unlock)) {
    return state;
  }
  switch (what) {
    case "stiffed":
    case "heated":
    case "leaked": {
      return raise(state, amount);
    }
    case "flipped": {
      return raise(state, Math.max(0, amount - TROUBLE.flipped));
    }
    case "hushed":
    case "took-the-fall": {
      return heat.put(state, { heat: Math.max(0, heat.of(state).heat - amount) });
    }
    default: {
      return state;
    }
  }
}

export default defineMechanic(cabinet, {
  unlock: "trust-fund-kid",
  modifiers: (state) =>
    isAsleep(state)
      ? sleepers(state).map((def) => ({ target: "all", multiplier: boost(state, def) }))
      : [],
  nextChange(state) {
    const { idle } = cabinet.of(state);
    return sleepers(state).length > 0 && !isAsleep(state) ? DROPS_OFF - idle : Infinity;
  },
  advance(state, seconds) {
    const { idle } = cabinet.of(state);
    return sleepers(state).length > 0 && !isAsleep(state)
      ? cabinet.put(state, { idle: idle + seconds })
      : state;
  },
  react(state, event) {
    if (event.type === "click") {
      return cabinet.of(state).idle > 0 ? cabinet.put(state, { idle: 0 }) : state;
    }
    if (event.type !== "mechanic") {
      return state;
    }
    return event.from === "cabinet"
      ? trouble(state, event.what, event.amount ?? 0)
      : staff(state).reduce((current, def) => hear(current, def, event), state);
  },
});
