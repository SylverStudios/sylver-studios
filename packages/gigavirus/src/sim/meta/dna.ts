import { RESISTANCE_DNA_PER_LEVEL, clampResistance } from "./resistance.ts";

export const DNA = {
  base: 6,
  perPick: 3,
  maxPicks: 4,
  firstLoss: 20,
} as const;

export type DepthMark =
  | "none"
  | "metColony"
  | "clearDish"
  | "metMacrophage"
  | "clearVein"
  | "metWarden"
  | "win";

export const DEPTH_BONUS: Readonly<Record<DepthMark, number>> = {
  none: 0,
  metColony: 10,
  clearDish: 25,
  metMacrophage: 35,
  clearVein: 50,
  metWarden: 60,
  win: 80,
};

export const DEPTH_LABEL: Readonly<Record<DepthMark, string>> = {
  none: "NO APEX MET",
  metColony: "MET THE COLONY",
  clearDish: "CLEARED THE DISH",
  metMacrophage: "MET THE MACROPHAGE",
  clearVein: "CLEARED THE VEIN",
  metWarden: "MET THE WARDEN",
  win: "WON THE RUN",
};

export const DNA_MAX_BEFORE_RESISTANCE = DNA.base + DNA.perPick * DNA.maxPicks + DEPTH_BONUS.win;

const MEET: ReadonlyArray<DepthMark> = ["metColony", "metMacrophage", "metWarden"];
const CLEAR: ReadonlyArray<DepthMark> = ["clearDish", "clearVein", "win"];

export function depthMark(met: ReadonlyArray<number>, cleared: ReadonlyArray<number>): DepthMark {
  let best: DepthMark = "none";
  const take = (m: DepthMark | undefined): void => {
    if (m && DEPTH_BONUS[m] > DEPTH_BONUS[best]) {
      best = m;
    }
  };
  for (const i of met) {
    take(MEET[i]);
  }
  for (const i of cleared) {
    take(CLEAR[i]);
  }
  return best;
}

export interface DnaInput {
  picks: number;
  depth: DepthMark;
  resistance: number;
  quit: boolean;
  firstLoss: boolean;
}

export interface DnaBreakdown {
  fromBase: number;
  picks: number;
  fromPicks: number;
  depth: DepthMark;
  fromDepth: number;
  before: number;
  resistanceMult: number;
  fromFloor: number;
  total: number;
}

export function computeDna(input: DnaInput): DnaBreakdown {
  const picks = Math.min(DNA.maxPicks, Math.max(0, Math.floor(input.picks)));
  const fromBase = input.quit ? 0 : DNA.base;
  const fromPicks = input.quit ? 0 : DNA.perPick * picks;
  const fromDepth = DEPTH_BONUS[input.depth];
  const before = fromBase + fromPicks + fromDepth;
  const resistanceMult = 1 + RESISTANCE_DNA_PER_LEVEL * clampResistance(input.resistance);
  const earned = Math.round(before * resistanceMult);
  const fromFloor = input.firstLoss && !input.quit ? Math.max(0, DNA.firstLoss - earned) : 0;
  return {
    fromBase,
    picks: input.quit ? 0 : picks,
    fromPicks,
    depth: input.depth,
    fromDepth,
    before,
    resistanceMult,
    fromFloor,
    total: earned + fromFloor,
  };
}
