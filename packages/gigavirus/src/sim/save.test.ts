import { describe, expect, it } from "vite-plus/test";
import {
  LEGACY_SAVE_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  SaveStore,
  defaultSave,
  parseSave,
  serializeSave,
} from "./save.ts";

describe("save blob", () => {
  it("falls back to defaults on garbage", () => {
    expect(parseSave(null)).toEqual(defaultSave());
    expect(parseSave("{nope")).toEqual(defaultSave());
    expect(parseSave("<!doctype html>")).toEqual(defaultSave());
  });

  it("round-trips", () => {
    const data = defaultSave();
    data.settings.musicVolume = 0.25;
    data.stats.bestScore = 4242;
    data.meta.onboardingDone = true;
    expect(parseSave(serializeSave(data))).toEqual(data);
  });

  it("migrates an unversioned blob and clamps values", () => {
    const parsed = parseSave(
      JSON.stringify({ settings: { musicVolume: 7, shake: -2, haptics: "yes" } }),
    );
    expect(parsed.version).toBe(SAVE_VERSION);
    expect(parsed.settings.musicVolume).toBe(1);
    expect(parsed.settings.shake).toBe(0);
    expect(parsed.settings.haptics).toBe(true);
  });

  it("ignores blobs from a newer version", () => {
    const parsed = parseSave(
      JSON.stringify({ version: SAVE_VERSION + 5, stats: { bestScore: 9 } }),
    );
    expect(parsed.stats.bestScore).toBe(0);
  });

  it("persists through a storage adapter", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const store = new SaveStore(storage);
    store.data.stats.runs = 3;
    store.save();
    expect(new SaveStore(storage).data.stats.runs).toBe(3);
    store.reset();
    expect(new SaveStore(storage).data.stats.runs).toBe(0);
  });

  it("imports the legacy save once and never reads or writes the legacy key again", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const legacy = JSON.stringify({ version: 2, stats: { runs: 5 }, meta: { dna: 40 } });
    mem.set(LEGACY_SAVE_KEY, legacy);
    const store = new SaveStore(storage);
    expect(store.data).toMatchObject({ version: 3, stats: { runs: 5 }, meta: { dna: 40 } });
    expect(mem.get(SAVE_KEY)).toBe(serializeSave(store.data));
    store.data.meta.dna = 12;
    store.save();
    expect(mem.get(LEGACY_SAVE_KEY)).toBe(legacy);
    mem.set(LEGACY_SAVE_KEY, JSON.stringify({ version: 2, stats: { runs: 1 }, meta: { dna: 0 } }));
    expect(new SaveStore(storage).data).toMatchObject({ stats: { runs: 5 }, meta: { dna: 12 } });
    store.reset();
    expect(new SaveStore(storage).data.stats.runs).toBe(0);
    expect(new SaveStore(storage).data.meta.dna).toBe(0);
  });

  it("never writes over a save another tab changed, and adopt replaces it outright", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    mem.set(
      SAVE_KEY,
      serializeSave({ ...defaultSave(), stats: { ...defaultSave().stats, runs: 2 } }),
    );
    let conflicts = 0;
    const a = new SaveStore(storage);
    const b = new SaveStore(storage, { onConflict: () => conflicts++ });
    a.data.stats.runs = 3;
    a.save();
    b.data.stats.runs = 9;
    b.save();
    expect(conflicts).toBe(1);
    expect(parseSave(mem.get(SAVE_KEY)).stats.runs).toBe(3);
    b.adopt(parseSave(mem.get(SAVE_KEY)));
    b.data.stats.runs = 4;
    b.save();
    expect(conflicts).toBe(1);
    expect(parseSave(mem.get(SAVE_KEY)).stats.runs).toBe(4);
  });

  it("writes nothing for a device with no save at all", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    expect(new SaveStore(storage).data.stats.runs).toBe(0);
    expect(mem.size).toBe(0);
  });

  it("migrates a phase-1 (v1) save to the current version without losing progress", () => {
    const parsed = parseSave(
      JSON.stringify({
        version: 1,
        settings: { musicVolume: 0.3, sfxVolume: 0.4, shake: 0.5, haptics: false },
        stats: { runs: 14, bestScore: 9120, totalEaten: 2310, bossesDevoured: 3, deaths: 11 },
        meta: { dna: 0, onboardingDone: true, seenSpecies: ["mote", "colony"] },
      }),
    );
    expect(parsed.version).toBe(3);
    expect(parsed.settings.musicVolume).toBe(0.3);
    expect(parsed.stats).toMatchObject({ runs: 14, bestScore: 9120, deaths: 11, wins: 0 });
    expect(parsed.stats.stagesCleared).toBe(3);
    expect(parsed.meta.seenSpecies).toEqual(["mote", "colony"]);
    expect(parsed.meta.strains).toEqual(["classic", "phage"]);
    expect(parsed.meta.strain).toBe("classic");
    expect(parsed.meta.resistanceMax).toBe(0);
    expect(parsed.meta.records).toEqual([]);
  });

  it("does not grant Phage to a v1 save that never cleared The Dish", () => {
    const parsed = parseSave(JSON.stringify({ version: 1, stats: { runs: 2 } }));
    expect(parsed.meta.strains).toEqual(["classic"]);
  });

  it("clamps v2 meta: resistance within the unlocked max, strain must be owned", () => {
    const parsed = parseSave(
      JSON.stringify({
        version: 2,
        meta: { strain: "prion", strains: ["phage"], resistance: 4, resistanceMax: 2 },
      }),
    );
    expect(parsed.meta.strains).toEqual(["classic", "phage"]);
    expect(parsed.meta.strain).toBe("classic");
    expect(parsed.meta.resistance).toBe(2);
  });

  it("resets progress but keeps settings", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const store = new SaveStore(storage);
    store.data.settings.sfxVolume = 0.2;
    store.data.meta.dna = 900;
    store.data.meta.genes = { reroll: 2 };
    store.data.meta.strains = ["classic", "phage", "prion"];
    store.data.stats.wins = 3;
    store.save();
    store.resetProgress();
    const reloaded = new SaveStore(storage).data;
    expect(reloaded.settings.sfxVolume).toBe(0.2);
    expect(reloaded.meta).toEqual(defaultSave().meta);
    expect(reloaded.stats).toEqual(defaultSave().stats);
  });
});
