/** The tutorial: one idea at a time, learned by playing it. */
import type { Hero } from "./combos.ts";
import type { GameEvent } from "./engine.ts";

export interface Step {
  /** A combo's id, "strike" for plain attacks, or "fumble". */
  goal: string;
  need: number;
  /** The bar shown as ghosts, over and over, in the same letters as a combo. */
  F?: string;
  J?: string;
}

export const LESSONS: Record<Hero, Array<Step>> = {
  tank: [
    { goal: "strike", need: 4, J: "x.x. x.x." },
    { goal: "wall", need: 2, F: "x=== ====" },
    { goal: "bang", need: 3, F: "x==. x==.", J: "..x. ..x." },
    { goal: "late", need: 2, F: "x==. ....", J: "..x. .xx." },
  ],
  archer: [
    { goal: "shot", need: 3, F: "x... x...", J: "..x. ..x." },
    { goal: "twin", need: 3, F: "xx.. xx..", J: "..x. ..x." },
    // The joke: one arrow too many, once.
    { goal: "fumble", need: 1, F: "xxx. ...." },
  ],
};

function counts({ goal }: Step, event: GameEvent) {
  if (goal === "strike") {
    return event.type === "press" && event.button === "J" && event.damage.length > 0;
  }
  if (goal === "fumble") {
    return event.type === "press" && event.kind === "fumble";
  }
  return event.type === "combo" && event.id === goal;
}

export function createLesson(hero: Hero) {
  const steps = LESSONS[hero];
  let index = 0;
  let count = 0;
  return {
    get index() {
      return index;
    },
    get count() {
      return count;
    },
    get total() {
      return steps.length;
    },
    get done() {
      return index >= steps.length;
    },
    get step(): Step | null {
      return steps[index] ?? null;
    },
    /** True when this event finished a step. */
    take(event: GameEvent) {
      const step = steps[index];
      if (!step || !counts(step, event)) {
        return false;
      }
      count++;
      if (count < step.need) {
        return false;
      }
      index++;
      count = 0;
      return true;
    },
  };
}
export type Lesson = ReturnType<typeof createLesson>;
