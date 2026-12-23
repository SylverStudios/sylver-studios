import {
  boolean,
  looseObject,
  parseJson,
  string,
  fallback,
  maxValue,
  minValue,
  number,
  object,
  optional,
  parse,
  pipe,
} from "valibot";
import type { InferOutput } from "valibot";

const SETTINGS_KEY = "tmm2.settings";
/** Two on and off switches, from before there were volumes. */
const OLD_AUDIO_KEY = "tmm2.audio";

const volume = (initial: number) =>
  optional(fallback(pipe(number(), minValue(0), maxValue(1)), initial), initial);
const flag = (initial: boolean) => optional(fallback(boolean(), initial), initial);

const settingsSchema = (prefersCalm: boolean) =>
  object({
    music: volume(0.7),
    effects: volume(1),
    voice: volume(1),
    /** Silence without losing the volumes. */
    soundOn: flag(true),
    musicOn: flag(true),
    shake: flag(!prefersCalm),
    reducedMotion: flag(prefersCalm),
  });

export type Settings = InferOutput<ReturnType<typeof settingsSchema>>;
export type VolumeKey = "music" | "effects" | "voice";
export type SwitchKey = "soundOn" | "musicOn" | "shake" | "reducedMotion";

const jsonObject = fallback(pipe(string(), parseJson(), looseObject({})), {});

/** Reads saved settings. Anything missing or out of range gets its default. */
export function readSettings(
  saved: string | null,
  oldAudio: string | null = null,
  prefersCalm = false,
): Settings {
  const old = parse(jsonObject, oldAudio);
  const before = {
    ...("sound" in old && { soundOn: old.sound }),
    ...("music" in old && { musicOn: old.music }),
  };
  return parse(settingsSchema(prefersCalm), { ...before, ...parse(jsonObject, saved) });
}

/** The player's preferences. They belong to the browser, not to the save. */
export class SettingsStore {
  readonly now: Settings;

  constructor() {
    this.now = readSettings(
      localStorage.getItem(SETTINGS_KEY),
      localStorage.getItem(OLD_AUDIO_KEY),
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  }

  set(patch: Partial<Settings>): void {
    Object.assign(this.now, patch);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.now));
  }

  flip(key: SwitchKey): boolean {
    this.set({ [key]: !this.now[key] });
    return this.now[key];
  }
}
