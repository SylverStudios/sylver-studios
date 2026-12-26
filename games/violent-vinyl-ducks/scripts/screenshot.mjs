// Saves a picture of the built game: pnpm screenshot [address options] [file] [width]x[height]
// For example: pnpm screenshot "seed=42&at=12&hour=1" /tmp/sunset.png 1280x720
import { writeFile } from "node:fs/promises";
import { withGame } from "./chrome.mjs";

const [query = "seed=42&at=12", file = "screenshot.png", size = "1280x720"] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);

await withGame({ query: `?${query}`, width, height }, async ({ picture, problems }) => {
  await writeFile(file, await picture());
  process.stdout.write(`${file}\n${problems.map((problem) => `Problem: ${problem}\n`).join("")}`);
});
