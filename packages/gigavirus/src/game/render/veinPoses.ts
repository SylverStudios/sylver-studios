import type { Creature } from "../../sim/types.ts";
import { veinTellState } from "../../sim/veinBehaviors.ts";
import type { VeinTellState } from "../../sim/veinBehaviors.ts";

export interface VeinStrip {
  key: string;
  peak: number;
  release: number;
  recover: number;
  windUp: string;
  windUpVolume: number;
  fire: string;
  fireVolume: number;
}

export const POSE_PEAK_AT = 0.75;

export const VEIN_STRIPS: ReadonlyMap<string, VeinStrip> = new Map([
  [
    "lymphocyte",
    {
      key: "fx.vein.lymphocyte.pursuit",
      peak: 3,
      release: 4,
      recover: 4,
      windUp: "sfx.lymphocyte.gather",
      windUpVolume: 0.7,
      fire: "sfx.lymphocyte.chase",
      fireVolume: 0.2,
    },
  ],
  [
    "neutrophil",
    {
      key: "fx.vein.neutrophil.cutoff",
      peak: 4,
      release: 5,
      recover: 6,
      windUp: "sfx.neutrophil.bunch",
      windUpVolume: 0.85,
      fire: "sfx.neutrophil.cut",
      fireVolume: 0.3,
    },
  ],
]);

export function stripFrame(strip: VeinStrip, state: VeinTellState): number {
  if (state.phase === "release") {
    return strip.release;
  }
  if (state.phase === "recover") {
    return strip.recover;
  }
  return Math.min(strip.peak, Math.floor((state.u * strip.peak) / POSE_PEAK_AT));
}

export function veinStrip(c: Creature): VeinStrip | undefined {
  return VEIN_STRIPS.get(c.species.id);
}

export function veinPose(c: Creature): { key: string; frame: number } | undefined {
  const strip = veinStrip(c);
  const state = strip ? veinTellState(c) : undefined;
  return strip && state ? { key: strip.key, frame: stripFrame(strip, state) } : undefined;
}
