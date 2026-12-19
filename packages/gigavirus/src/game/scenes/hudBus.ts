import type { Box } from "../ui/fitPlan.ts";

export type CalloutKind = "survival" | "flip" | "growth" | "score";

export interface HudApi {
  stageCard(index: number, name: string, subtitle: string, color?: number): void;
  popScore(x: number, y: number, score: number, frenzy: number, pounce: boolean): void;
  popText(x: number, y: number, text: string, color: number): void;
  callout(
    text: string,
    color: number,
    scale: number,
    kind?: CalloutKind,
    interrupt?: boolean,
  ): void;
  unlockToast(kind: string, name: string, color: number, icon: string): void;
  threatCallout(name: string, id?: number): void;
  /** Whether a class card for `name` over body `id` has a place now clear of every other threat and warning. */
  cardFits(name: string, id: number): boolean;
  /** The HUD's boxes in screen px that an on-field cue keeps off: score row, bars, CRITICAL MASS, Frenzy, pause, DASH. */
  cueAvoid(): Array<Box>;
  levelUp(level: number): void;
  capsidLost(capsid: number): void;
  capsidGained(capsid: number): void;
  lungeReady(): void;
  alertMark(id: number): void;
  clearMark(id: number): void;
  prompt(text: string, color: number): void;
  banner(text: string, color: number): void;
  bossCard(name: string, subtitle: string, color?: number): void;
  bossHurt(): void;
  bossFedTick(): void;
  bossDrain(x: number, y: number, self: boolean): void;
  clearCallouts(): void;
  fatal(killerId: number, killerName: string, wx: number, wy: number): void;
  pointParts(seconds: number): void;
}

type Call = (api: HudApi) => void;

let current: HudApi | null = null;
const queue: Array<Call> = [];

function enqueue(call: Call): void {
  if (current) {
    call(current);
  } else if (queue.length < 64) {
    queue.push(call);
  }
}

const proxy: HudApi = {
  stageCard: (...a) => enqueue((h) => h.stageCard(...a)),
  popScore: (...a) => enqueue((h) => h.popScore(...a)),
  popText: (...a) => enqueue((h) => h.popText(...a)),
  callout: (...a) => enqueue((h) => h.callout(...a)),
  unlockToast: (...a) => enqueue((h) => h.unlockToast(...a)),
  threatCallout: (...a) => enqueue((h) => h.threatCallout(...a)),
  cardFits: (...a) => current?.cardFits(...a) ?? true,
  cueAvoid: () => current?.cueAvoid() ?? [],
  levelUp: (...a) => enqueue((h) => h.levelUp(...a)),
  capsidLost: (...a) => enqueue((h) => h.capsidLost(...a)),
  capsidGained: (...a) => enqueue((h) => h.capsidGained(...a)),
  lungeReady: () => enqueue((h) => h.lungeReady()),
  alertMark: (...a) => enqueue((h) => h.alertMark(...a)),
  clearMark: (...a) => enqueue((h) => h.clearMark(...a)),
  prompt: (...a) => enqueue((h) => h.prompt(...a)),
  banner: (...a) => enqueue((h) => h.banner(...a)),
  bossCard: (...a) => enqueue((h) => h.bossCard(...a)),
  bossHurt: () => enqueue((h) => h.bossHurt()),
  bossFedTick: () => enqueue((h) => h.bossFedTick()),
  bossDrain: (...a) => enqueue((h) => h.bossDrain(...a)),
  clearCallouts: () => enqueue((h) => h.clearCallouts()),
  fatal: (...a) => enqueue((h) => h.fatal(...a)),
  pointParts: (...a) => enqueue((h) => h.pointParts(...a)),
};

export function hud(): HudApi {
  return proxy;
}

export function registerHud(api: HudApi | null): void {
  current = api;
  if (api) {
    for (const call of queue.splice(0)) {
      call(api);
    }
  }
}
