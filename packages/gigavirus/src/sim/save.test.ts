import { describe, expect, it } from "vite-plus/test";
import { SAVE_VERSION, SaveStore, defaultSave, parseSave, serializeSave } from "./save.ts";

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
});
