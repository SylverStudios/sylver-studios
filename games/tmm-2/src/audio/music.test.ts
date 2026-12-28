import { existsSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { ERAS } from "../economy/eras.ts";
import { MUSIC, TEMPO, tracksOf } from "./music.ts";

test("every era has music", () => {
  for (const { id } of ERAS) {
    for (const track of tracksOf(id)) {
      const file = new URL(`../../public/audio/${track}.mp3`, import.meta.url);
      expect(existsSync(file), track).toBe(true);
    }
  }
});

test("a part ends where the calm loop does, so that they never fall out of step", () => {
  for (const { id } of ERAS) {
    for (const { file, bars } of Object.values(MUSIC[id].parts ?? {})) {
      expect(TEMPO[id].bars % bars, file).toBe(0);
    }
  }
});
