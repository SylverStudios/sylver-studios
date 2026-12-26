import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import type { ViewRect } from "../../sim/types.ts";
import type { Particles, Rings } from "../fx/particles.ts";
import type { BackgroundState } from "../render/background.ts";
import type { CameraDirector } from "../render/cameraDirector.ts";
import { CortexFx } from "./cortexFx.ts";

export interface StageFxApi {
  scene: Phaser.Scene;
  sim: Sim;
  layer: Phaser.GameObjects.Layer;
  particles: Particles;
  rings: Rings;
  cam: CameraDirector;
  bg: BackgroundState;
  slowmo: { v: number };
  ca: { v: number };
  flash(amount: number, color?: number): void;
  hitStop(ms: number): void;
  view(): ViewRect;
  zoom(): number;
  outbreak(): boolean;
}

export interface StageFx {
  update(dt: number, dtReal: number): void;
  handle(e: SimEvent): boolean;
  destroy(): void;
}

const STAGE_FX = new Map<string, (api: StageFxApi) => StageFx>([
  ["cortex", (api) => new CortexFx(api)],
]);

export function createStageFx(stageId: string, api: StageFxApi): StageFx | null {
  return STAGE_FX.get(stageId)?.(api) ?? null;
}
