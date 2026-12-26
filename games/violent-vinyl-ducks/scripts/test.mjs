// Runs the Blood tests and the check that WebAssembly plays the same match, or, with `browser`, the
// game in Chrome. Both need the build to have run, and skip when Blood is not installed.
import { execFileSync } from "node:child_process";
import { blood, game, hasBlood } from "./toolchain.mjs";

const node = (...args) => execFileSync(process.execPath, args, { cwd: game, stdio: "inherit" });

if (!hasBlood()) {
  process.stdout.write("Skipped: Blood is not installed\n");
} else if (process.argv[2] === "browser") {
  node("--test", "tests/browser.test.mjs");
} else {
  blood(["test"]);
  node("--test", "tests/parity.test.mjs", "tests/lines.test.mjs");
}
