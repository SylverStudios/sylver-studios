// Writes dist/. Without Blood it writes a page that says so, so the other games still build.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { blood, game, hasBlood } from "./toolchain.mjs";

const NOTICE = `<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>Violent Vinyl Ducks</title>
  <p>This copy was built without Blood, so there are no ducks in it. Run
    <code>pnpm --filter violent-vinyl-ducks run setup</code> and build again.</p>
</html>
`;

const kilobytes = (size) => `${Math.round(size / 1024)} KB`;

const dist = join(game, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

if (hasBlood()) {
  const module = join(dist, "game.wasm");
  blood([
    "build",
    "browser",
    "--emit",
    "cdylib",
    "--target",
    "wasm32-unknown-unknown",
    "-o",
    module,
  ]);
  cpSync(join(game, "host"), dist, { recursive: true });
  if (existsSync(join(game, "public"))) {
    cpSync(join(game, "public"), dist, { recursive: true });
  }
  const bytes = readFileSync(module);
  process.stdout.write(
    `game.wasm: ${kilobytes(bytes.length)}, ${kilobytes(gzipSync(bytes).length)} compressed\n`,
  );
} else {
  writeFileSync(join(dist, "index.html"), NOTICE);
  process.stdout.write(
    "Violent Vinyl Ducks: Blood is not installed, so this is a page without the game.\n" +
      "To build the game: pnpm --filter violent-vinyl-ducks run setup\n",
  );
}
