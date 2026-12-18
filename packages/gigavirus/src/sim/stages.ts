import { CORTEX_STAGE } from "./cortex/stage.ts";
import { clamp01, lerp } from "./math.ts";
import type { StageDef } from "./types.ts";
import { TUNING } from "./tuning.ts";

/** Progress at a player radius on a stage with the default start and critical radii. */
function at(r: number): number {
  return (r - TUNING.startRadius) / (TUNING.criticalRadius - TUNING.startRadius);
}

export const STAGES: ReadonlyArray<StageDef> = [
  {
    id: "dish",
    index: 1,
    name: "The Dish",
    subtitle: "",
    arenaRadius: 1900,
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
    director: {
      rimFoodKeep: 0.7,
      recycleSpecies: "rotifer",
      graceTime: 5,
      graceFadeTime: 4,
      largerShareStart: 0.28,
      debutClear: true,
      patrolAhead: 300,
      patrolAccel: 90,
      patrolSpeed: 0.7,
      residents: {
        amoeba: 2,
        rotifer: 2,
        paramecium: 1,
        vibrio: 1,
        bacillus: 1,
        coccus: 1,
        mote: 1,
      },
      firsts: {
        bacillus: { r: 10.5, ratio: 1.45 },
        vibrio: { r: 13, ratio: 1.6 },
        paramecium: { r: 17, ratio: 1.75 },
        amoeba: { r: 22, ratio: 1.9 },
        rotifer: { r: 31, ratio: 2.05 },
      },
    },
    threats: "dish",
    feedGrowthScale: 0.95,
    feedPace: {
      edges: [15, 22.5, 32.5, 47.5],
      gains: [0.39, 0.55, 1.07, 1.48, 0.615],
      blend: 1,
      release: { from: 54, gain: 1.6, edible: 7 },
    },
    feedSpill: 0.08,
    sizeSpeed: { pow: 0.35, min: 0.9, max: 1.1 },
  },
  {
    id: "vein",
    index: 2,
    name: "The Vein",
    subtitle: "Everything here flows. Ride the current; fight it and it fights back.",
    arenaRadius: TUNING.arenaRadius,
    startRadius: TUNING.startRadius,
    criticalRadius: TUNING.criticalRadius,
    ladder: ["platelet", "clot", "redcell", "lymphocyte", "neutrophil", "bcell", "monocyte"],
    moteSpecies: "platelet",
    bossSpecies: "macrophage",
    music: "music.stage2",
    palette: {
      bgDeep: 0x1a_05_08,
      bgMid: 0x3a_0b_12,
      rim: 0xf2_b8_a0,
      caustic: 0xff_9a_3a,
      particulate: 0xff_d8_b0,
      accent: 0xff_b8_4a,
      speck: 0xff_d0_a8,
      bokeh: 0xff_b0_80,
    },
    bgBaseKey: "bg.vein.base",
    bgParticulateKey: "bg.vein.particulate",
    twist: "current",
    threats: "vein",
    feedGrowthScale: 0.82,
    debuts: {
      redcell: { ratio: 1.45, from: 11 },
      lymphocyte: { ratio: 1.6 },
      neutrophil: { ratio: 1.75 },
      bcell: { ratio: 1.9 },
      monocyte: { ratio: 2.05 },
    },
    feedPace: {
      edges: [15, 22.5, 32.5, 47.5],
      gains: [1.05, 0.72, 1.5, 1.9, 0.8],
      blend: 1,
    },
    director: {
      basePopulation: 44,
      maxPopulation: 74,
      largerShareStart: 0.65,
      largerShareEnd: 0.38,
      bossPopulationScale: 0.24,
      graceTime: 12,
      graceFadeTime: 7,
      graceBanked: 3,
      debutGap: 3,
      introGap: 3,
      rimFoodBand: 140,
      rimFoodKeep: 0.5,
      rimFoodInBoss: false,
      recycleSpecies: "monocyte",
      recycleFrom: at(47.5),
      recycleRedInView: 3,
      recycleEvery: 1.5,
      reserveMin: 58,
      reserveMax: 68,
      nativeRecycle: {
        species: "bcell",
        from: at(32.5),
        until: at(47.5),
        every: 0.4,
        redInView: 3,
        place: { lean: 2, spread: 0.3, inboard: -0.35 },
      },
    },
    viewFloor: { from: at(32.5), span: 16 },
  },
  CORTEX_STAGE,
];

/** The camera's short axis in player radii: wide while she is small, closer as she grows, never under a stage's floor once it applies. */
export function viewSpan(progress: number, floor?: StageDef["viewFloor"]): number {
  const span = 2 * lerp(12, 5, Math.pow(clamp01(progress), 0.9));
  return floor && progress >= floor.from ? Math.max(span, floor.span) : span;
}

export function stageById(id: string): StageDef {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) {
    throw new Error(`Unknown stage ${id}`);
  }
  return stage;
}
