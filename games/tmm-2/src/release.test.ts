import { build } from "vite-plus";
import { expect, it } from "vite-plus/test";
import { isAlpha } from "../vite.config.ts";

it("is an alpha for as long as it says so and is 0.x", () => {
  expect(isAlpha({ stage: "alpha", version: "0.99.0" })).toBe(true);
  expect(isAlpha({ stage: "beta", version: "0.99.0" })).toBe(false);
  expect(isAlpha({ stage: "alpha", version: "1.0.0" })).toBe(false);
});

/** Everything a player downloads that can hold a word. */
async function shipped(alpha: boolean): Promise<string> {
  const built = await build({
    logLevel: "silent",
    define: { PLAYTEST: JSON.stringify(alpha) },
    build: { write: false },
  });
  return [built]
    .flat()
    .flatMap((each) => ("output" in each ? each.output : []))
    .map((file) => (file.type === "chunk" ? file.code : String(file.source)))
    .join("");
}

it("lets the player switch eras in an alpha, and leaves no trace of it after that", async () => {
  const alpha = await shipped(true);
  for (const words of ["PLAYTEST: SWITCH ERAS", "Playtest: switch eras", "A PLAYTEST"]) {
    expect(alpha).toContain(words);
  }
  expect(await shipped(false)).not.toMatch(/playtest|switch eras/i);
});
