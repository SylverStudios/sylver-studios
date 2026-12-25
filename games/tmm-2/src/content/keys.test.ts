import { describe, expect, it } from "vite-plus/test";
import { ERAS } from "../economy/eras.ts";
import { PROPERTIES } from "../economy/balance.ts";
import { calledBy } from "../economy/cabinet.ts";
import { keyList } from "./keys.ts";

describe("the list of keys", () => {
  it("never gives one key two jobs", () => {
    for (const { id } of ERAS) {
      const { does, people } = keyList(id);
      const builds = Object.values(PROPERTIES).map(({ hotkey }) => hotkey.toUpperCase());
      const keys = [...builds, ...[...does, ...people].map(([key]) => key)];
      expect(new Set(keys).size, id).toBe(keys.length);
    }
  });

  it("names whoever the key really hires", () => {
    for (const { id } of ERAS) {
      for (const [key, name] of keyList(id).people) {
        expect(calledBy(key.toLowerCase(), id)?.name).toBe(name);
      }
    }
  });
});
