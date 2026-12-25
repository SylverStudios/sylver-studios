import { refundV2Bank } from "./meta/bankRefund.ts";

export const SAVE_VERSION = 3;
/**
 * Saves from version 3 on live under their own key. Clients built before version 3
 * read and write only LEGACY_SAVE_KEY and cannot parse a newer save, so a stale
 * cached bundle would overwrite it with a fresh one; keeping them apart means an
 * old client can never erase a migrated save.
 */
export const SAVE_KEY = "gigavirus.save.v3";
export const LEGACY_SAVE_KEY = "gigavirus.save";
export const MAX_RECORDS = 5;

export type LungeButtonSide = "auto" | "left" | "right";

export const LUNGE_BUTTON_SIDES: ReadonlyArray<LungeButtonSide> = ["auto", "left", "right"];

export type TouchSteer = "stick" | "fixed" | "drag";

export const TOUCH_STEERS: ReadonlyArray<TouchSteer> = ["stick", "fixed", "drag"];

function touchSteer(v: string): TouchSteer {
  return TOUCH_STEERS.find((s) => s === v) ?? "stick";
}

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  shake: number;
  haptics: boolean;
  reducedFlashing: boolean;
  lungeButton: LungeButtonSide;
  touchSteer: TouchSteer;
  liftTap: boolean;
}

function lungeSide(v: string): LungeButtonSide {
  return LUNGE_BUTTON_SIDES.find((s) => s === v) ?? "auto";
}

export interface LifetimeStats {
  runs: number;
  bestScore: number;
  totalEaten: number;
  bossesDevoured: number;
  deaths: number;
  bestFrenzy: number;
  wins: number;
  stagesCleared: number;
  dnaEarned: number;
}

export type CountMap = Record<string, number>;

export interface RunRecord {
  score: number;
  strain: string;
  resistance: number;
  stages: number;
  victory: boolean;
  seed: number;
  dna: number;
}

export interface MetaProgress {
  dna: number;
  onboardingDone: boolean;
  dashed: boolean;
  seenSpecies: Array<string>;
  eaten: CountMap;
  genes: CountMap;
  strain: string;
  strains: Array<string>;
  resistance: number;
  resistanceMax: number;
  feats: Array<string>;
  featBest: CountMap;
  seenUnlocks: Array<string>;
  records: Array<RunRecord>;
}

export interface SaveData {
  version: number;
  /**
   * True while this save is a legacy save imported on this device and not yet
   * checked against the alias's stored saves. Such a save is never posted: it
   * may be an old client's progress, and a migrated save on the server wins.
   */
  imported: boolean;
  settings: Settings;
  stats: LifetimeStats;
  meta: MetaProgress;
}

export function defaultSettings(): Settings {
  return {
    musicVolume: 0.7,
    sfxVolume: 0.85,
    shake: 1,
    haptics: true,
    reducedFlashing: false,
    lungeButton: "auto",
    touchSteer: "stick",
    liftTap: false,
  };
}

export function defaultStats(): LifetimeStats {
  return {
    runs: 0,
    bestScore: 0,
    totalEaten: 0,
    bossesDevoured: 0,
    deaths: 0,
    bestFrenzy: 0,
    wins: 0,
    stagesCleared: 0,
    dnaEarned: 0,
  };
}

export function defaultMeta(): MetaProgress {
  return {
    dna: 0,
    onboardingDone: false,
    dashed: false,
    seenSpecies: [],
    eaten: {},
    genes: {},
    strain: "classic",
    strains: ["classic"],
    resistance: 0,
    resistanceMax: 0,
    feats: [],
    featBest: {},
    seenUnlocks: [],
    records: [],
  };
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    imported: false,
    settings: defaultSettings(),
    stats: defaultStats(),
    meta: defaultMeta(),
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

function int(v: JsonValue | undefined, fallback: number, lo = 0, hi = Infinity): number {
  return Math.floor(num(v, fallback, lo, hi));
}

function bool(v: JsonValue | undefined, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function str(v: JsonValue | undefined, fallback: string): string {
  return typeof v === "string" && v.length > 0 && v.length < 64 ? v : fallback;
}

function obj(v: JsonValue | undefined): JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? v : {};
}

function strings(v: JsonValue | undefined): Array<string> {
  if (!Array.isArray(v)) {
    return [];
  }
  return [...new Set(v.filter((s): s is string => typeof s === "string" && s.length < 64))];
}

function counts(v: JsonValue | undefined) {
  const out: CountMap = {};
  for (const [k, value] of Object.entries(obj(v))) {
    const n = int(value, 0);
    if (n > 0 && k.length < 64) {
      out[k] = n;
    }
  }
  return out;
}

function records(v: JsonValue | undefined): Array<RunRecord> {
  if (!Array.isArray(v)) {
    return [];
  }
  const out: Array<RunRecord> = [];
  for (const item of v) {
    if (!isJsonObject(item)) {
      continue;
    }
    out.push({
      score: int(item.score, 0),
      strain: str(item.strain, "classic"),
      resistance: int(item.resistance, 0, 0, 5),
      stages: int(item.stages, 0, 0, 99),
      victory: bool(item.victory, false),
      seed: int(item.seed, 0, 0, 0xff_ff_ff_ff),
      dna: int(item.dna, 0),
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, MAX_RECORDS);
}

type Migration = (raw: JsonObject) => JsonObject;

const MIGRATIONS: ReadonlyArray<Migration> = [
  (raw) => ({ ...raw, version: 1 }),
  (raw) => {
    const stats = obj(raw.stats);
    const meta = obj(raw.meta);
    const strains: Array<JsonValue> = ["classic"];
    if (num(stats.bossesDevoured, 0) > 0) {
      strains.push("phage");
    }
    return {
      ...raw,
      version: 2,
      stats: { ...stats, stagesCleared: num(stats.bossesDevoured, 0, 0) },
      meta: { ...meta, strains },
    };
  },
  (raw) => {
    const meta = obj(raw.meta);
    const bank = refundV2Bank(counts(meta.genes));
    return {
      ...raw,
      version: 3,
      meta: { ...meta, genes: bank.genes, dna: int(meta.dna, 0) + bank.refund },
    };
  },
];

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
  const strains = strings(meta.strains);
  if (!strains.includes("classic")) {
    strains.unshift("classic");
  }
  const strain = str(meta.strain, "classic");
  const resistanceMax = int(meta.resistanceMax, 0, 0, 5);
  return {
    version: SAVE_VERSION,
    imported: bool(data.imported, false),
    settings: {
      musicVolume: num(settings.musicVolume, base.settings.musicVolume, 0, 1),
      sfxVolume: num(settings.sfxVolume, base.settings.sfxVolume, 0, 1),
      shake: num(settings.shake, base.settings.shake, 0, 1),
      haptics: bool(settings.haptics, base.settings.haptics),
      reducedFlashing: bool(settings.reducedFlashing, base.settings.reducedFlashing),
      lungeButton: lungeSide(str(settings.lungeButton, "auto")),
      touchSteer: touchSteer(str(settings.touchSteer, "stick")),
      liftTap: bool(settings.liftTap, base.settings.liftTap),
    },
    stats: {
      runs: int(stats.runs, 0),
      bestScore: num(stats.bestScore, 0, 0),
      totalEaten: int(stats.totalEaten, 0),
      bossesDevoured: int(stats.bossesDevoured, 0),
      deaths: int(stats.deaths, 0),
      bestFrenzy: int(stats.bestFrenzy, 0),
      wins: int(stats.wins, 0),
      stagesCleared: int(stats.stagesCleared, 0),
      dnaEarned: int(stats.dnaEarned, 0),
    },
    meta: {
      dna: int(meta.dna, 0),
      onboardingDone: bool(meta.onboardingDone, false),
      dashed: bool(meta.dashed, false),
      seenSpecies: strings(meta.seenSpecies),
      eaten: counts(meta.eaten),
      genes: counts(meta.genes),
      strain: strains.includes(strain) ? strain : "classic",
      strains,
      resistance: Math.min(resistanceMax, int(meta.resistance, 0, 0, 5)),
      resistanceMax,
      feats: strings(meta.feats),
      featBest: counts(meta.featBest),
      seenUnlocks: strings(meta.seenUnlocks),
      records: records(meta.records),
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

function readKey(storage: SaveStorage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export interface SaveStoreOptions {
  /** Called instead of writing when another tab or flow changed the save on disk since this store last read or wrote it. */
  onConflict?: () => void;
}

export class SaveStore {
  data: SaveData;
  private readonly storage: SaveStorage | null;
  private readonly onConflict: (() => void) | null;
  /** The SAVE_KEY text as this store last read or wrote it. */
  private disk: string | null;

  /**
   * Loads the version-3 save. The first time there is none, a legacy save is
   * imported once and written under SAVE_KEY at once, flagged as imported until
   * the alias's stored saves confirm or replace it; the legacy key is never read
   * again after that and never written, so whatever an old client later writes
   * there cannot come back.
   */
  constructor(storage: SaveStorage | null, opts: SaveStoreOptions = {}) {
    this.storage = storage;
    this.onConflict = opts.onConflict ?? null;
    const current = readKey(storage, SAVE_KEY);
    this.disk = current;
    if (current !== null) {
      this.data = parseSave(current);
      return;
    }
    const legacy = readKey(storage, LEGACY_SAVE_KEY);
    this.data = parseSave(legacy);
    if (legacy !== null) {
      this.data.imported = true;
      this.write();
    }
  }

  /**
   * Writes the save, unless the save on disk moved on since this store last read
   * or wrote it (another tab settled an import, restored or played): then nothing
   * is written and onConflict runs, so a stale copy never lands on disk.
   */
  save(): void {
    if (readKey(this.storage, SAVE_KEY) !== this.disk) {
      this.onConflict?.();
      return;
    }
    this.write();
  }

  /** Whether the save on disk is still what this store last read or wrote. */
  inSync(): boolean {
    return readKey(this.storage, SAVE_KEY) === this.disk;
  }

  /** Replaces the save in memory and on disk, whatever is on disk now. */
  adopt(data: SaveData): void {
    this.data = data;
    this.write();
  }

  /** Starts over. The fresh save is written, not removed, so a legacy save is never imported again. */
  reset(): void {
    this.adopt(defaultSave());
  }

  resetProgress(): void {
    const settings = this.data.settings;
    this.adopt({ ...defaultSave(), settings });
  }

  private write(): void {
    const text = serializeSave(this.data);
    try {
      this.storage?.setItem(SAVE_KEY, text);
      this.disk = text;
    } catch {
      return;
    }
  }
}
