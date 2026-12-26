import { unlockAllParam } from "./playtestUnlock.ts";

declare const __GV_PLAYTEST__: boolean;

/** True only in `vp build --mode playtest`, `vp dev` and tests (vite.config.ts). The public build drops what it guards. */
export const PLAYTEST: boolean = __GV_PLAYTEST__;

/** The page's query, which the public build never reads. */
export function pageSearch(): string {
  return PLAYTEST ? window.location.search : "";
}

export interface Switches {
  debug: boolean;
  agilityParam: number | null;
  seedParam: string | null;
  stageParam: string | null;
  runStages: number;
  mutParam: string | null;
  bot: number;
  overlay: boolean;
  godAfterHit: boolean;
  autoDraft: number;
  protoParam: string | null;
  protoKit: string | null;
  protoPhase: number;
  protoLunge: number;
  protoRecharge: number;
  protoBud: boolean;
  protoSeams: boolean;
  protoHandling: number;
  protoBrake: number;
  fadeShots: boolean;
  unlockAll: boolean;
}

export const SWITCHES_OFF: Readonly<Switches> = {
  debug: false,
  agilityParam: null,
  seedParam: null,
  stageParam: null,
  runStages: 0,
  mutParam: null,
  bot: Number.NaN,
  overlay: true,
  godAfterHit: false,
  autoDraft: Number.NaN,
  protoParam: null,
  protoKit: null,
  protoPhase: Number.NaN,
  protoLunge: Number.NaN,
  protoRecharge: Number.NaN,
  protoBud: false,
  protoSeams: false,
  protoHandling: Number.NaN,
  protoBrake: Number.NaN,
  fadeShots: true,
  unlockAll: false,
};

function levelParam(v: string | null, max: number): number | null {
  const n = v === null ? Number.NaN : Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

function num(v: string | null): number {
  return Number.parseFloat(v ?? "");
}

/** The debug and playtest switches in a page's query. */
export function readSwitches(search: string): Switches {
  const params = new URLSearchParams(search);
  const debug = params.get("debug") === "1";
  const debugText = (key: string) => (debug ? params.get(key) : null);
  return {
    debug,
    agilityParam: levelParam(params.get("agility"), 3),
    seedParam: params.get("seed"),
    stageParam: debugText("stage"),
    runStages: Number.parseInt(debugText("runstages") ?? "", 10) || 0,
    mutParam: debugText("mut"),
    bot: num(debugText("bot")),
    overlay: params.get("overlay") !== "0",
    godAfterHit: debugText("godafter") === "1",
    autoDraft: num(debugText("autodraft")),
    protoParam: params.get("proto"),
    protoKit: params.get("kit"),
    protoPhase: Number.parseInt(params.get("phase") ?? "", 10),
    protoLunge: num(params.get("lunge")),
    protoRecharge: num(params.get("recharge")),
    protoBud: params.get("bud") === "1",
    protoSeams: params.get("seams") === "1",
    protoHandling: num(params.get("handling")),
    protoBrake: num(params.get("brake")),
    fadeShots: params.get("fadeshots") !== "0",
    unlockAll: unlockAllParam(search),
  };
}
