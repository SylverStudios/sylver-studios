import { CORTEX_STAGE } from "./cortex/stage.ts";
import type { StageDef } from "./types.ts";
import { TUNING } from "./tuning.ts";

export const STAGES: ReadonlyArray<StageDef> = [
  {
    id: "dish",
    index: 1,
    name: "The Dish",
    subtitle: "Hit things smaller than you and avoid things larger than you. Godspeed.",
    arenaRadius: TUNING.arenaRadius,
    startRadius: TUNING.startRadius,
    criticalRadius: TUNING.criticalRadius,
    ladder: ["mote", "coccus", "bacillus", "vibrio", "paramecium", "amoeba", "rotifer"],
    moteSpecies: "mote",
    bossSpecies: "colony",
    music: "music.stage1",
    palette: {
      bgDeep: 0x06_1a_1c,
      bgMid: 0x0c_2b_2a,
      rim: 0x9f_e8_de,
      caustic: 0x3f_ae_9c,
      particulate: 0x8f_e6_c9,
      accent: 0xd3_ef_6a,
    },
    bgBaseKey: "bg.dish.base",
    bgParticulateKey: "bg.dish.particulate",
  },
  CORTEX_STAGE,
];

export function stageById(id: string): StageDef {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) {
    throw new Error(`Unknown stage ${id}`);
  }
  return stage;
}
