import { COLONY } from "../../sim/colony.ts";
import type { ColonySurgeView } from "../../sim/colony.ts";
import { lerp, smoothstep } from "../../sim/math.ts";
import type { CreaturePose } from "./creatures.ts";

const SURGE_POSE = {
  pull: 0.5,
  backAxial: 0.81,
  backTransverse: 1.16,
  drive: 0.07,
  driveAxial: 1.11,
  driveTransverse: 0.93,
  settle: 0.12,
} as const;

export function surgePose(s: ColonySurgeView, r: number): CreaturePose | undefined {
  const S = SURGE_POSE;
  const back = s.tuck - S.backAxial;
  if (s.phase === "tell") {
    const half = COLONY.surgeTelegraph * S.pull;
    if (s.el <= half) {
      const k = smoothstep(s.el / half);
      return {
        aim: s.aim,
        offset: back * k * r,
        axial: lerp(1, S.backAxial, k),
        transverse: lerp(1, S.backTransverse, k),
      };
    }
    const k = smoothstep((s.el - half) / (COLONY.surgeTelegraph - half));
    return {
      aim: s.aim,
      offset: lerp(back, S.drive, k) * r,
      axial: lerp(S.backAxial, S.driveAxial, k),
      transverse: lerp(S.backTransverse, S.driveTransverse, k),
    };
  }
  if (s.phase === "drive") {
    return {
      aim: s.aim,
      offset: S.drive * (1 - smoothstep(s.el / S.settle)) * r,
      axial: S.driveAxial,
      transverse: S.driveTransverse,
    };
  }
  if (s.el >= S.settle) {
    return undefined;
  }
  const k = smoothstep(s.el / S.settle);
  return {
    aim: s.aim,
    offset: 0,
    axial: lerp(S.driveAxial, 1, k),
    transverse: lerp(S.driveTransverse, 1, k),
  };
}
