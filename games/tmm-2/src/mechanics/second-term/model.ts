import { earn, rates, spend } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import { visitors } from "../visitors/slot.ts";
import { CLICKS } from "../works/balance.ts";
import { give, keyOf, without } from "../works/buffs.ts";
import { CASES } from "../works/dilemmas.ts";
import { progress, isDone, isHeld, works } from "../works/model.ts";
import { FIGHTS, JUDGES, tributeOf, TRIBUTES_GIVEN } from "./facts.ts";
import type { Fight, Judge } from "./facts.ts";
import { secondTerm, TRIBUTES } from "./slot.ts";
import type { News } from "./slot.ts";

const ERA = "second-term";
/** How many seconds of what he makes it costs to pick a fight. */
const FIGHT_COST = 5;
/** Whatever else crosses the screen leaves this many seconds between itself and a tribute. */
const APART = 5;
const REMEMBERED = 12;

const makes = (state: GameState): number => {
  const { perSecond, perClick } = rates(state);
  return Math.max(0, perSecond) + perClick * CLICKS;
};

/** Two figures that matter, as on any bill. */
const round = (sum: number): number => {
  const step = 10 ** (Math.floor(Math.log10(Math.max(0.01, sum))) - 1);
  return Math.round(sum / step) * step;
};

function tell(state: GameState, what: News["what"], id: string, money = 0): GameState {
  const { news, told } = secondTerm.of(state);
  const noted = secondTerm.put(state, {
    news: [...news, { n: told + 1, what, id, money }].slice(-REMEMBERED),
    told: told + 1,
  });
  return emit(noted, { type: "mechanic", from: secondTerm.id, what, who: id, paid: money });
}

/** Who brings something next: whoever has not been yet, and then whoever he missed. */
function nextTribute(state: GameState): string | null {
  const { taken, missed } = secondTerm.of(state);
  const [first] = TRIBUTES_GIVEN.filter(
    ({ id, needs }) => !taken.includes(id) && (needs === undefined || isDone(state, needs)),
  ).toSorted((a, b) => missed.indexOf(a.id) - missed.indexOf(b.id));
  return first?.id ?? null;
}

/** Sends somebody in with it. */
export const offer = (state: GameState, id: string): GameState =>
  secondTerm.put(state, { now: id, left: tributeOf(id).seconds, checks: 0, paid: 0 });

/** It is his, and whoever brought it goes. */
function keep(state: GameState, id: string, sum: number): GameState {
  const { taken, missed } = secondTerm.of(state);
  const { buff } = tributeOf(id);
  const his = secondTerm.put(state, {
    now: null,
    left: 0,
    wait: TRIBUTES.every,
    taken: [...taken, id],
    missed: missed.filter((each) => each !== id),
  });
  return tell(buff ? give(his, id, buff) : his, "taken", id, sum);
}

/** He takes it, or the next of the checks. He has never said no to one. */
export function take(state: GameState): GameState | null {
  const { now, checks: had, paid } = secondTerm.of(state);
  if (now === null) {
    return null;
  }
  const { money = 0, checks = [] } = tributeOf(now);
  const last = had + 1 >= checks.length;
  const sum = money === 0 ? 0 : round(makes(state) * money * (checks.length > 0 && last ? 2 : 1));
  const richer = earn(state, sum);
  if (checks.length === 0) {
    return keep(richer, now, sum);
  }
  const one = secondTerm.put(richer, { checks: had + 1, paid: paid + sum });
  const told = tell(one, "check", now, sum);
  return last ? keep(told, now, paid + sum) : told;
}

/** The state that there is a fight to pick with now. They come up one by one as he gets on, and he has them all before the end. */
export function nextFight(state: GameState): Fight | null {
  const { fights } = secondTerm.of(state);
  const { done, of } = progress(state, ERA);
  const open = Math.floor((done * FIGHTS.length) / (of - 1));
  return state.era === ERA && fights.length < open ? (FIGHTS[fights.length] ?? null) : null;
}

export const fightCost = (state: GameState): number => round(makes(state) * FIGHT_COST);

/** Picks the fight. The state is gold from now on, however it ends. */
export function pickFight(state: GameState): GameState | null {
  const fight = nextFight(state);
  const paid = fight && !isHeld(state) ? spend(state, fightCost(state)) : null;
  if (!fight || !paid) {
    return null;
  }
  const { fights } = secondTerm.of(paid);
  return tell(secondTerm.put(paid, { fights: [...fights, fight.state] }), "fight", fight.state);
}

const lasts = ({ seconds, lifts = 0 }: Judge): number => seconds - lifts;

/** The judges hear of what he has bought, and it pays nothing until they are done with it. */
function hearCases(state: GameState, seconds: number): GameState {
  return JUDGES.filter(({ thing }) => isDone(state, thing)).reduce((current, judge) => {
    const { id, thing, waits } = judge;
    const { judges } = secondTerm.of(current);
    const was = judges[id] ?? 0;
    const over = waits + lasts(judge);
    if (was >= over) {
      return current;
    }
    const now = Math.min(over, was + seconds);
    const next = secondTerm.put(current, { judges: { ...judges, [id]: now } });
    const block = { id: "judge", seconds: judge.seconds };
    if (was < waits && now >= waits) {
      const blocked = give(next, thing, block);
      const lost = rates(next).perSecond - rates(blocked).perSecond;
      return tell(blocked, "blocked", id, Math.max(0, lost));
    }
    return now >= over ? tell(without(next, keyOf(thing, block)), "over", id) : next;
  }, state);
}

/** What just happened, as a card that waits for it puts it. */
function happened(state: GameState, event: GameEvent): string | null {
  if (event.type === "hire") {
    return `hired/${event.person}`;
  }
  if (event.type === "fire" || event.type === "flip") {
    return `gone/${event.person}`;
  }
  if (event.type !== "mechanic" || event.from !== secondTerm.id) {
    return null;
  }
  return event.what === "taken"
    ? `gift/${event.who}`
    : event.what === "fight"
      ? `fights/${secondTerm.of(state).fights.length}`
      : null;
}

/** Brings whatever card was waiting for this, once. */
function serve(state: GameState, event: GameEvent): GameState {
  const what = state.era === ERA ? happened(state, event) : null;
  const { waiting, answers, open } = works.of(state);
  const known = new Set([...waiting, ...answers.map(({ thing }) => thing), open?.thing]);
  const next = CASES.filter(
    ({ when, thing }) => what !== null && when === what && !known.has(thing),
  );
  return next.length > 0
    ? works.put(state, { waiting: [...waiting, ...next.map(({ thing }) => thing)] })
    : state;
}

/** Somebody comes in with something, and goes out with it again if he does not take it. */
function receive(state: GameState, seconds: number): GameState {
  const { now, left, wait, missed, paid } = secondTerm.of(state);
  if (now !== null) {
    if (left > seconds) {
      const kept = visitors.of(state).now === null ? visitors.of(state).wait : 0;
      const apart = kept > 0 && kept < APART ? visitors.put(state, { wait: APART }) : state;
      return secondTerm.put(apart, { left: left - seconds });
    }
    if (paid > 0) {
      return keep(state, now, paid);
    }
    const gone = secondTerm.put(state, {
      now: null,
      left: 0,
      wait: TRIBUTES.every / 2,
      missed: [...missed.filter((id) => id !== now), now],
    });
    return tell(gone, "missed", now);
  }
  if (wait > seconds) {
    return secondTerm.put(state, { wait: wait - seconds });
  }
  const next = visitors.of(state).now === null ? nextTribute(state) : null;
  return next === null ? secondTerm.put(state, { wait: 1 }) : offer(state, next);
}

/** What is his own in the last era: tributes, fights with states and judges. */
export default defineMechanic(secondTerm, {
  unlock: ERA,
  modifiers: (state) => [
    {
      target: works.id,
      multiplier:
        1 +
        secondTerm.of(state).taken.reduce((sum, id) => sum + (tributeOf(id).works ?? 0), 0) / 100,
    },
  ],
  react: serve,
  advance(state, seconds, watching) {
    return watching && !isHeld(state) && works.of(state).won === null
      ? receive(hearCases(state, seconds), seconds)
      : state;
  },
});
