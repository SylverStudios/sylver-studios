import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { blood, game } from "../scripts/toolchain.mjs";

const SEED = 42;
const STEPS = 16_200;

test("WebAssembly plays the same match as the native build", async () => {
  const module = await WebAssembly.compile(readFileSync(join(game, "dist/game.wasm")));
  const env = Object.fromEntries(
    WebAssembly.Module.imports(module).map(({ name }) => [name, () => 0]),
  );
  const { exports } = await WebAssembly.instantiate(module, { env });
  const query = new TextEncoder().encode(`seed=${SEED}`);
  const at = exports.blood_alloc(query.length, 16) >>> 0;
  new Uint8Array(exports.memory.buffer, at, query.length).set(query);
  const handle = exports.vvd_open(at, query.length, 0, 320, 200);
  exports.vvd_skip(handle, STEPS);
  const browser = BigInt.asUintN(64, exports.vvd_fingerprint(handle));

  const native = blood(["run", "play", "--", String(SEED), String(STEPS)], { quiet: true });
  assert.equal(native.match(/fingerprint (\d+)/)?.[1], String(browser));
});
