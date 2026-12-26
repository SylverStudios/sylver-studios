import { existsSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { MECHANIC_ASSETS } from "./assets.ts";
import { mechanics } from "../economy/mechanics.ts";

const PUBLIC = new URL("../../public/", import.meta.url);

test("every file a mechanic lists is there, in a folder named after a mechanic", () => {
  const ids = mechanics().map(({ slot }) => slot.id);
  for (const { images = [], sheets = {}, sounds = [], voice = {} } of MECHANIC_ASSETS) {
    const files = [
      ...[...images, ...Object.keys(sheets)].map((key) => `art/${key}.png`),
      ...sounds.map((key) => `audio/${key}.mp3`),
    ];
    for (const file of files) {
      expect(existsSync(new URL(file, PUBLIC)), file).toBe(true);
    }
    for (const key of [...images, ...Object.keys(sheets), ...sounds, ...Object.keys(voice)]) {
      expect(ids, key).toContain(key.split("/")[0]);
    }
  }
});
