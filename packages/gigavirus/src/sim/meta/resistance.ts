export interface ResistanceLevel {
  level: number;
  name: string;
  modifier: string;
}

export const MAX_RESISTANCE = 5;
export const RESISTANCE_DNA_PER_LEVEL = 0.25;

export const RESISTANCE: ReadonlyArray<ResistanceLevel> = [
  { level: 1, name: "Agile Hosts", modifier: "Creatures move 15% faster" },
  { level: 2, name: "Hunting Season", modifier: "More hunters spawn" },
  { level: 3, name: "Brittle Shell", modifier: "-1 starting Capsid" },
  { level: 4, name: "Swollen Apex", modifier: "Apex bosses are 20% larger" },
  { level: 5, name: "Lingering Toxins", modifier: "Hazards last 50% longer" },
];

export const HUNTING_SEASON = {
  share: 0.12,
  capMult: 1.25,
};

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
    hunterBias: level >= 2 ? HUNTING_SEASON.share : 0,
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
