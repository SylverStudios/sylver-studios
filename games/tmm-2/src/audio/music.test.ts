import { existsSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { ERAS } from "../economy/eras.ts";
import { MUSIC } from "./music.ts";

test("every era has music", () => {
  for (const { id } of ERAS) {
    for (const track of Object.values(MUSIC[id])) {
      const file = new URL(`../../public/audio/${track}.mp3`, import.meta.url);
      expect(existsSync(file), track).toBe(true);
    }
  }
});
