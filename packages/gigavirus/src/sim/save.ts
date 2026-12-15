export const SAVE_VERSION = 1;
export const SAVE_KEY = "gigavirus.save";

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  shake: number;
  haptics: boolean;
  reducedFlashing: boolean;
}

export interface LifetimeStats {
  runs: number;
  bestScore: number;
  totalEaten: number;
  bossesDevoured: number;
  deaths: number;
  bestFrenzy: number;
}

export interface SaveData {
  version: number;
  settings: Settings;
  stats: LifetimeStats;
  meta: {
    dna: number;
    onboardingDone: boolean;
    seenSpecies: Array<string>;
  };
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    settings: {
      musicVolume: 0.7,
      sfxVolume: 0.85,
      shake: 1,
      haptics: true,
      reducedFlashing: false,
    },
    stats: { runs: 0, bestScore: 0, totalEaten: 0, bossesDevoured: 0, deaths: 0, bestFrenzy: 0 },
    meta: { dna: 0, onboardingDone: false, seenSpecies: [] },
  };
}

type JsonValue = string | number | boolean | null | Array<JsonValue> | JsonObject;
interface JsonObject {
  [key: string]: JsonValue | undefined;
}

function isJsonObject(v: unknown): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function num(v: JsonValue | undefined, fallback: number, lo = -Infinity, hi = Infinity): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

function bool(v: JsonValue | undefined, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function obj(v: JsonValue | undefined): JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? v : {};
}

type Migration = (raw: JsonObject) => JsonObject;

const MIGRATIONS: ReadonlyArray<Migration> = [(raw) => ({ ...raw, version: 1 })];

export function migrate(raw: JsonObject): JsonObject {
  let data = raw;
  let version = num(data.version, 0);
  let guard = 0;
  while (version < SAVE_VERSION && guard++ < 32) {
    const step = MIGRATIONS[version];
    if (!step) {
      break;
    }
    data = step(data);
    version = num(data.version, version + 1);
  }
  return data;
}

function readJsonObject(text: string): JsonObject | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return isJsonObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function parseSave(text: string | null | undefined): SaveData {
  const base = defaultSave();
  if (!text) {
    return base;
  }
  const raw = readJsonObject(text);
  if (!raw) {
    return base;
  }
  const data = migrate(raw);
  if (num(data.version, 0) > SAVE_VERSION) {
    return base;
  }
  const settings = obj(data.settings);
  const stats = obj(data.stats);
  const meta = obj(data.meta);
  const seen = meta.seenSpecies;
  return {
    version: SAVE_VERSION,
    settings: {
      musicVolume: num(settings.musicVolume, base.settings.musicVolume, 0, 1),
      sfxVolume: num(settings.sfxVolume, base.settings.sfxVolume, 0, 1),
      shake: num(settings.shake, base.settings.shake, 0, 1),
      haptics: bool(settings.haptics, base.settings.haptics),
      reducedFlashing: bool(settings.reducedFlashing, base.settings.reducedFlashing),
    },
    stats: {
      runs: num(stats.runs, 0, 0),
      bestScore: num(stats.bestScore, 0, 0),
      totalEaten: num(stats.totalEaten, 0, 0),
      bossesDevoured: num(stats.bossesDevoured, 0, 0),
      deaths: num(stats.deaths, 0, 0),
      bestFrenzy: num(stats.bestFrenzy, 0, 0),
    },
    meta: {
      dna: num(meta.dna, 0, 0),
      onboardingDone: bool(meta.onboardingDone, false),
      seenSpecies: Array.isArray(seen)
        ? seen.filter((v): v is string => typeof v === "string")
        : [],
    },
  };
}

export function serializeSave(data: SaveData): string {
  return JSON.stringify({ ...data, version: SAVE_VERSION });
}

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function readStorage(storage: SaveStorage | null): string | null {
  try {
    return storage?.getItem(SAVE_KEY) ?? null;
  } catch {
    return null;
  }
}

export class SaveStore {
  data: SaveData;
  private readonly storage: SaveStorage | null;

  constructor(storage: SaveStorage | null) {
    this.storage = storage;
    this.data = parseSave(readStorage(storage));
  }

  save(): void {
    try {
      this.storage?.setItem(SAVE_KEY, serializeSave(this.data));
    } catch {
      return;
    }
  }

  reset(): void {
    this.data = defaultSave();
    try {
      this.storage?.removeItem(SAVE_KEY);
    } catch {
      return;
    }
  }
}
