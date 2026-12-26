import { SaveStore } from "../sim/save.ts";
import { keepUnsent, storageStash } from "./telemetry/saves.ts";
import type { SaveStorage } from "../sim/save.ts";
import { ArtRegistry } from "./assets/art.ts";
import { AudioManager } from "./audio/audio.ts";
import { Layout } from "./layout.ts";
import { PLAYTEST, SWITCHES_OFF, readSwitches } from "./playtest.ts";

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

export const services = {
  layout: new Layout(),
  save: new SaveStore(storage(), {
    onConflict: () => {
      if (PLAYTEST) {
        keepUnsent(storageStash(storage()), services.save.data);
      }
      window.location.reload();
    },
  }),
  audio: new AudioManager(),
  art: new ArtRegistry(),
  hapticsSupported: typeof navigator.vibrate === "function",
  protoUsed: false,
  ...(PLAYTEST ? readSwitches(window.location.search) : SWITCHES_OFF),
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
