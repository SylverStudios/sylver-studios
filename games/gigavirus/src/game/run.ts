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
  lungeAimX: number;
  lungeAimY: number;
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
  /** The Bond barb or deflect stop drawn this frame, in world units, for the HUD's aim arrow to give way to. */
  aimMark: { x: number; y: number; r: number } | null;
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
  aimMark: null,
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
    lungeAimX: 0,
    lungeAimY: 0,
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

export interface LungeTake {
  lunge: boolean;
  atCursor: boolean;
  from: LungeFrom;
  aim: { x: number; y: number } | null;
}

export function queueLunge(i: InputState, from: LungeFrom, aimX = 0, aimY = 0): void {
  i.lungeQueued = true;
  i.lungeFrom = from;
  i.lungeAimX = aimX;
  i.lungeAimY = aimY;
}

export function clearLunge(i: InputState): void {
  i.lungeQueued = false;
  i.lungeAtCursor = false;
  i.lungeFrom = "";
  i.lungeAimX = 0;
  i.lungeAimY = 0;
}

export function takeLunge(i: InputState): LungeTake {
  const lunge = i.lungeQueued;
  const aimed = lunge && (i.lungeAimX !== 0 || i.lungeAimY !== 0);
  const take: LungeTake = {
    lunge,
    atCursor: lunge && i.lungeAtCursor,
    from: lunge ? i.lungeFrom : "",
    aim: aimed ? { x: i.lungeAimX, y: i.lungeAimY } : null,
  };
  clearLunge(i);
  return take;
}

export function resetInput(): void {
  const i = run.input;
  i.moveX = 0;
  i.moveY = 0;
  clearLunge(i);
  i.lungeHeld = false;
  i.pauseQueued = false;
  i.stickActive = false;
  i.stickId = -1;
  i.mouseSteer = false;
}
