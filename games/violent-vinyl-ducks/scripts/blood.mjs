// Runs the pinned Blood in src/: pnpm blood test, pnpm blood check, pnpm blood run play -- 42 1800.
// With --optional first, it does nothing when Blood is not installed.
import { blood, hasBlood } from "./toolchain.mjs";

const args = process.argv.slice(2);
const optional = args[0] === "--optional";
if (hasBlood()) {
  blood(optional ? args.slice(1) : args);
} else {
  process.stdout.write("Blood is not installed: pnpm --filter violent-vinyl-ducks run setup\n");
  process.exit(optional ? 0 : 1);
}
