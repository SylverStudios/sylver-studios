// Saves a picture of the built game: pnpm screenshot [address options] [file] [width]x[height] [steps]
// For example: pnpm screenshot "seed=42&at=12&hour=1" /tmp/sunset.png 1280x720
//
// Steps are done in order before the picture, separated by commas:
//   12        waits 12 seconds while the game runs
//   #begin    clicks the element with that id, waiting for it to exist
//   .tab.seen clicks the first element that matches the selector, waiting for one
//   KeyV      presses that key
//   pnpm screenshot "seed=42" /tmp/catalog.png 1280x720 "#begin,#duck-3,#tool-book,.tab.seen,1"
// Headless Chrome draws in software and the match runs slower than the clock there, so wait for an
// element rather than for a number of seconds whenever the picture depends on the match.
// A size that is taller than it is wide is shown as a phone would show it.
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { withGame } from "./chrome.mjs";

/** How long a step waits for its element before it gives up. */
const PATIENCE = 90_000;

const [query = "seed=42&at=12", file = "screenshot.png", size = "1280x720", steps = ""] =
  process.argv.slice(2);
const [width, height] = size.split("x").map(Number);

async function click(run, selector) {
  const find = `document.querySelector(${JSON.stringify(selector)})`;
  const end = performance.now() + PATIENCE;
  while (!(await run(`Boolean(${find})`))) {
    if (performance.now() > end) {
      throw new Error(`Nothing on the page matched ${selector} within ${PATIENCE / 1000} seconds`);
    }
    await delay(100);
  }
  await run(`${find}.click()`);
}

await withGame(
  { query: `?${query}`, width, height, phone: height > width, patience: 900_000 },
  async ({ run, picture, problems }) => {
    for (const step of steps.split(",").filter(Boolean)) {
      if (step.startsWith("#") || step.startsWith(".")) {
        await click(run, step);
      } else if (Number.isNaN(Number(step))) {
        await run(
          `dispatchEvent(new KeyboardEvent("keydown", { code: ${JSON.stringify(step)}, bubbles: true }))`,
        );
      } else {
        await delay(Number(step) * 1000);
      }
    }
    await writeFile(file, await picture());
    process.stdout.write(`${file}\n${problems.map((problem) => `Problem: ${problem}\n`).join("")}`);
  },
);
