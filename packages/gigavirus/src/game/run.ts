import type { RunContext, RunResult } from "../sim/meta/run.ts";
import type { Sim } from "../sim/sim.ts";

export type ControlScheme = "keyboard" | "mouse" | "touch";

export type LungeFrom = "" | "pad" | "finger" | "retap" | "keys" | "mouse" | "bot";

export interface InputState {
  moveX: number;
  moveY: number;
  lungeQueued: boolean;
  lungeAtCursor: boolean;
  lungeHeld: boolean;
  lungeFrom: LungeFrom;
  pauseQueued: boolean;
  scheme: ControlScheme;
  stickActive: boolean;
  stickId: number;
  stickOX: number;
  stickOY: number;
  stickX: number;
  stickY: number;
  mouseSteer: boolean;
  mouseX: number;
  mouseY: number;
}

export interface RunState {
  sim: Sim | null;
  ctx: RunContext | null;
  result: RunResult | null;
  playerScreenX: number;
  playerScreenY: number;
  playerScreenR: number;
  zoom: number;
  camX: number;
  camY: number;
  input: InputState;
  paused: boolean;
  frozen: boolean;
  letterbox: number;
  bossName: string;
  outcome: "none" | "victory" | "defeat";
  hudVisible: boolean;
  prevBest: number;
}

export const run: RunState = {
  sim: null,
  ctx: null,
  result: null,
  playerScreenX: 0,
  playerScreenY: 0,
  playerScreenR: 10,
  zoom: 1,
  camX: 0,
  camY: 0,
  input: {
    moveX: 0,
    moveY: 0,
    lungeQueued: false,
    lungeAtCursor: false,
    lungeHeld: false,
    lungeFrom: "",
    pauseQueued: false,
    scheme: "keyboard",
    stickActive: false,
    stickId: -1,
    stickOX: 0,
    stickOY: 0,
    stickX: 0,
    stickY: 0,
    mouseSteer: false,
    mouseX: 0,
    mouseY: 0,
  },
  paused: false,
  frozen: false,
  letterbox: 0,
  bossName: "",
  outcome: "none",
  hudVisible: true,
  prevBest: 0,
};

export function resetInput(): void {
  const i = run.input;
  i.moveX = 0;
  i.moveY = 0;
  i.lungeQueued = false;
  i.lungeAtCursor = false;
  i.lungeHeld = false;
  i.lungeFrom = "";
  i.pauseQueued = false;
  i.stickActive = false;
  i.stickId = -1;
  i.mouseSteer = false;
}
