import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import "./set.ts";
import { loadedAssets } from "../mechanics/assets.ts";

const SRC = new URL("../", import.meta.url);
const PLAYS = [
  "away",
  "scenes",
  "ui",
  ...["achievements", "cabinet", "posting", "statistics", "visitors"].map(
    (id) => `mechanics/${id}`,
  ),
];

/** One that is not loaded is only silent, so nothing else would say. */
test("every sound the game borrows from a mechanic is loaded", () => {
  const loaded = new Set<string>(loadedAssets().flatMap(({ sounds = [] }) => sounds));
  const played = PLAYS.flatMap((folder) =>
    readdirSync(new URL(folder, SRC))
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .flatMap((file) => [
        ...readFileSync(new URL(`${folder}/${file}`, SRC), "utf8").matchAll(
          /play\(\s*"([\w-]+\/[\w-]+)"/g,
        ),
      ])
      .map(([, sound]) => sound!),
  );
  expect(played).toContain("heat/gavel");
  expect(played.filter((sound) => !loaded.has(sound))).toEqual([]);
});
