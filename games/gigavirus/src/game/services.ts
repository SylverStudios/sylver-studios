import { SaveStore } from "../sim/save.ts";
import { keepUnsent, storageStash } from "./telemetry/saves.ts";
import type { SaveStorage } from "../sim/save.ts";
import { ArtRegistry } from "./assets/art.ts";
import { AudioManager } from "./audio/audio.ts";
import { Layout } from "./layout.ts";
import { unlockAllParam } from "./playtestUnlock.ts";

function storage(): SaveStorage | null {
  try {
    const s = window.localStorage;
    const probe = "__gv_probe";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const params = new URLSearchParams(window.location.search);

function levelParam(v: string | null, max: number): number | null {
  const n = v === null ? Number.NaN : Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

export const services = {
  layout: new Layout(),
  save: new SaveStore(storage(), {
    onConflict: () => {
      keepUnsent(storageStash(storage()), services.save.data);
      window.location.reload();
    },
  }),
  audio: new AudioManager(),
  art: new ArtRegistry(),
  debug: params.get("debug") === "1",
  agilityParam: levelParam(params.get("agility"), 3),
  seedParam: params.get("seed"),
  stageParam: params.get("debug") === "1" ? params.get("stage") : null,
  runStages:
    params.get("debug") === "1" ? Number.parseInt(params.get("runstages") ?? "", 10) || 0 : 0,
  mutParam: params.get("debug") === "1" ? params.get("mut") : null,
  bot: params.get("debug") === "1" ? Number.parseFloat(params.get("bot") ?? "") : Number.NaN,
  overlay: params.get("overlay") !== "0",
  godAfterHit: params.get("debug") === "1" && params.get("godafter") === "1",
  autoDraft:
    params.get("debug") === "1" ? Number.parseFloat(params.get("autodraft") ?? "") : Number.NaN,
  hapticsSupported: typeof navigator.vibrate === "function",
  protoParam: params.get("proto"),
  protoKit: params.get("kit"),
  protoPhase: Number.parseInt(params.get("phase") ?? "", 10),
  protoLunge: Number.parseFloat(params.get("lunge") ?? ""),
  protoRecharge: Number.parseFloat(params.get("recharge") ?? ""),
  protoBud: params.get("bud") === "1",
  protoSeams: params.get("seams") === "1",
  protoHandling: Number.parseFloat(params.get("handling") ?? ""),
  protoBrake: Number.parseFloat(params.get("brake") ?? ""),
  protoUsed: false,
  fadeShots: params.get("fadeshots") !== "0",
  unlockAll: unlockAllParam(window.location.search),
};

export function haptic(pattern: number | Array<number>): void {
  if (!services.save.data.settings.haptics || !services.hapticsSupported) {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    return;
  }
}

export function applyAudioSettings(): void {
  const s = services.save.data.settings;
  services.audio.setVolumes(s.musicVolume, s.sfxVolume);
}

export function shakeScale(): number {
  return services.save.data.settings.shake;
}

export function flashScale(): number {
  return services.save.data.settings.reducedFlashing ? 0.1 : 1;
}

export function flickerRate(radPerSecond: number): number {
  return services.save.data.settings.reducedFlashing ? Math.min(radPerSecond, 5) : radPerSecond;
}
