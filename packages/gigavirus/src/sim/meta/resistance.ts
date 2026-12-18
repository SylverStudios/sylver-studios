export interface ResistanceLevel {
  level: number;
  name: string;
  modifier: string;
}

/** A level's behaviour: one plain-words rule, first taught in `stage`, retiring the old stat step there. */
export interface ResistanceRule {
  id: string;
  level: number;
  name: string;
  text: string;
  stage: string;
  stageName: string;
}

export const MAX_RESISTANCE = 5;
export const RESISTANCE_DNA_PER_LEVEL = 0.25;

export const RESISTANCE: ReadonlyArray<ResistanceLevel> = [
  { level: 1, name: "Agile Hosts", modifier: "Creatures move 15% faster" },
  { level: 2, name: "Hunting Season", modifier: "More hunters spawn, outside the Vein" },
  { level: 3, name: "Brittle Shell", modifier: "-1 starting Capsid" },
  { level: 4, name: "Swollen Apex", modifier: "Apex bosses are 20% larger" },
  { level: 5, name: "Lingering Toxins", modifier: "Hazards last 50% longer" },
];

export const RESISTANCE_RULES: ReadonlyArray<ResistanceRule> = [
  {
    id: "flanker",
    level: 2,
    name: "Flanker",
    text: "A hunter comes in from your open side. Turn behind it.",
    stage: "vein",
    stageName: "The Vein",
  },
];

export const HUNTING_SEASON_CAP = 1.25;

export interface ResistanceEffects {
  creatureSpeedMult: number;
  hunterBias: number;
  capsidDelta: number;
  bossScale: number;
  hazardLifeMult: number;
  dnaMult: number;
}

export function clampResistance(level: number): number {
  return Math.max(0, Math.min(MAX_RESISTANCE, Math.floor(level)));
}

export function resistanceEffects(levelRaw: number): ResistanceEffects {
  const level = clampResistance(levelRaw);
  return {
    creatureSpeedMult: level >= 1 ? 1.15 : 1,
    hunterBias: level >= 2 ? 0.35 : 0,
    capsidDelta: level >= 3 ? -1 : 0,
    bossScale: level >= 4 ? 1.2 : 1,
    hazardLifeMult: level >= 5 ? 1.5 : 1,
    dnaMult: 1 + RESISTANCE_DNA_PER_LEVEL * level,
  };
}

export function activeModifiers(levelRaw: number): ReadonlyArray<ResistanceLevel> {
  const level = clampResistance(levelRaw);
  return RESISTANCE.filter((r) => r.level <= level);
}

/** The rule a level adds, if it has one. */
export function resistanceRule(levelRaw: number): ResistanceRule | undefined {
  const level = clampResistance(levelRaw);
  return RESISTANCE_RULES.find((r) => r.level === level);
}

/** Whether a rule plays in this stage for a run at the chosen level (cumulative). */
export function resistanceRuleOn(levelRaw: number, id: string, stageId: string): boolean {
  const rule = RESISTANCE_RULES.find((r) => r.id === id);
  return rule !== undefined && clampResistance(levelRaw) >= rule.level && rule.stage === stageId;
}

/** Hunting Season's bias in a stage: Flanker replaces it where Flanker plays. */
export function stageHunterBias(
  mods: { resistance: number; hunterBias: number },
  stageId: string,
): number {
  return resistanceRuleOn(mods.resistance, "flanker", stageId) ? 0 : mods.hunterBias;
}
