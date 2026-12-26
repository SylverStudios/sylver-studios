// Finds what scripts/setup.sh installed, and runs Blood with it.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const game = fileURLToPath(new URL("..", import.meta.url));
export const source = join(game, "src");

function pin(file, pattern) {
  return readFileSync(join(game, file), "utf8").match(pattern)[1];
}

const cache = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
const root = join(
  process.env.VVD_TOOLCHAIN || join(cache, "violent-vinyl-ducks"),
  `blood-${pin("src/workspace.blood", /toolchain: "(.*)"/)}-llvm-${pin("scripts/setup.sh", /^llvm=(.*)$/m)}`,
);

/**
 * Whether Blood is there. On a CI machine it gets installed first, so that what is tested and published
 * is always the real game.
 */
export function hasBlood() {
  const ready = join(root, "ready");
  if (!existsSync(ready) && process.env.CI) {
    execFileSync("sh", [join(game, "scripts/setup.sh")], { stdio: "inherit" });
  }
  return existsSync(ready);
}

function environment() {
  const env = {
    ...process.env,
    BLOOD_CC: join(root, "llvm/bin/clang"),
    BLOOD_WASM_LD: join(root, "llvm/bin/wasm-ld"),
  };
  if (process.platform === "darwin" && !env.SDKROOT) {
    env.SDKROOT = execFileSync("xcrun", ["--show-sdk-path"], { encoding: "utf8" }).trim();
  }
  return env;
}

/** Runs `blood` in the workspace. Returns what it printed when `quiet`. */
export function blood(args, { quiet = false } = {}) {
  const { status, stdout, error } = spawnSync(join(root, "blood/blood"), args, {
    cwd: source,
    env: environment(),
    encoding: "utf8",
    stdio: quiet ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (error) {
    throw error;
  }
  if (status !== 0) {
    process.exit(status ?? 1);
  }
  return stdout;
}
