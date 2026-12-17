import type { StageDef } from "../types.ts";
import { TUNING } from "../tuning.ts";

export const CORTEX_STAGE: StageDef = {
  id: "cortex",
  index: 3,
  name: "The Cortex",
  subtitle: "Lightning shrinks whatever it touches. Lead the hunters through it.",
  arenaRadius: TUNING.arenaRadius,
  startRadius: TUNING.startRadius,
  criticalRadius: TUNING.criticalRadius,
  ladder: ["transmitter", "vesicle", "glia", "astrocyte", "microglia", "interneuron", "neuron"],
  moteSpecies: "transmitter",
  bossSpecies: "warden",
  music: "music.stage3",
  palette: {
    bgDeep: 0x0a_06_20,
    bgMid: 0x1b_10_40,
    rim: 0xb9_a8_ff,
    caustic: 0x5c_c8_ff,
    particulate: 0xb7_a6_ff,
    accent: 0xff_5f_b8,
    speck: 0xcf_c4_ff,
    bokeh: 0x7f_c8_ff,
  },
  bgBaseKey: "bg.cortex.base",
  bgParticulateKey: "bg.cortex.particulate",
  twist: "cortex",
  threats: "cortex",
  feedGrowthScale: 0.62,
  director: { largerShareStart: 0.6 },
};
