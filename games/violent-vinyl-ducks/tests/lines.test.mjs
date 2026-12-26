import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { lines } from "../scripts/lines.mjs";
import { game } from "../scripts/toolchain.mjs";

test("the narrator's lines in Blood match the audio manifest", () => {
  assert.equal(
    readFileSync(join(game, "src/show/lines.blood"), "utf8"),
    lines(),
    "run pnpm lines after changing public/audio/manifest.json",
  );
});
