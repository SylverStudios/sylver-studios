import type { Box } from "./fitPlan.ts";

/** How long after a score pop's last meal another meal may still join it, in ms. */
export const POP_GROUP_MS = 300;

/** A score pop on screen that later meals may join: its total so far and where it was last fed. */
export interface PopGroup {
  score: number;
  frenzy: number;
  pounce: boolean;
  at: number;
  wx: number;
  wy: number;
  weight: number;
}

/**
 * Whether a meal's pop joins the one already showing: it lands within the window of that pop's last meal and close
 * enough that the two read as one event (a Singularity pull, a Chain burst, a multi-meal tick at the swimmer's
 * mouth); `reach` is how far apart their centres may be. A pop that would land on the one showing always joins it,
 * so two numbers never print over each other. A meal elsewhere on screen, or later, keeps its own pop.
 */
export function joins(
  group: PopGroup | null,
  now: number,
  shown: Box | null,
  next: Box,
  reach: number,
): boolean {
  if (!group || !shown) {
    return false;
  }
  if (
    next.x < shown.x + shown.w &&
    shown.x < next.x + next.w &&
    next.y < shown.y + shown.h &&
    shown.y < next.y + next.h
  ) {
    return true;
  }
  if (now - group.at > POP_GROUP_MS) {
    return false;
  }
  const dx = next.x + next.w / 2 - (shown.x + shown.w / 2);
  const dy = next.y + next.h / 2 - (shown.y + shown.h / 2);
  return Math.hypot(dx, dy) <= reach;
}

/** The joined pop: one total, its centre weighted by score, a pounce if any meal was one. */
export function join(
  group: PopGroup,
  now: number,
  meal: { wx: number; wy: number; score: number; frenzy: number; pounce: boolean },
): PopGroup {
  const weight = group.weight + meal.score;
  return {
    score: group.score + meal.score,
    frenzy: Math.max(group.frenzy, meal.frenzy),
    pounce: group.pounce || meal.pounce,
    at: now,
    wx: (group.wx * group.weight + meal.wx * meal.score) / weight,
    wy: (group.wy * group.weight + meal.wy * meal.score) / weight,
    weight,
  };
}

/** The pop's size step, the same a single meal of that total earns. */
export function popSize(score: number): 1 | 2 {
  return score >= 60 ? 2 : 1;
}
