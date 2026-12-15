import { RESISTANCE_DNA_PER_LEVEL, clampResistance } from "./resistance.ts";

export const DNA = {
  scorePerDna: 500,
  perStage: 10,
  perApex: 25,
  victory: 50,
  splicerPerLevel: 0.1,
  floor: 3,
} as const;

export interface DnaInput {
  score: number;
  stagesCleared: number;
  apexes: number;
  victory: boolean;
  resistance: number;
  splicer: number;
  floored: boolean;
}

export interface DnaBreakdown {
  fromScore: number;
  fromStages: number;
  fromApex: number;
  fromVictory: number;
  base: number;
  resistanceMult: number;
  splicerMult: number;
  fromFloor: number;
  total: number;
}

export function computeDna(input: DnaInput): DnaBreakdown {
  const fromScore = Math.floor(Math.max(0, input.score) / DNA.scorePerDna);
  const fromStages = DNA.perStage * Math.max(0, input.stagesCleared);
  const fromApex = DNA.perApex * Math.max(0, input.apexes);
  const fromVictory = input.victory ? DNA.victory : 0;
  const base = fromScore + fromStages + fromApex + fromVictory;
  const resistanceMult = 1 + RESISTANCE_DNA_PER_LEVEL * clampResistance(input.resistance);
  const splicerMult = 1 + DNA.splicerPerLevel * Math.max(0, Math.floor(input.splicer));
  const earned = Math.round(base * resistanceMult * splicerMult);
  const fromFloor = input.floored ? Math.max(0, DNA.floor - earned) : 0;
  return {
    fromScore,
    fromStages,
    fromApex,
    fromVictory,
    base,
    resistanceMult,
    splicerMult,
    fromFloor,
    total: earned + fromFloor,
  };
}
