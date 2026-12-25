// Builds the games listed in _data/games.json and copies each one to the address it has there, for
// Jekyll to publish. A game that is not listed stays off the site.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";

const site = new URL("../", import.meta.url);
const games = Object.entries(JSON.parse(readFileSync(new URL("_data/games.json", site), "utf8")));

for (const [slug, address] of games) {
  const game = new URL(`../games/${slug}/`, site);
  if (!existsSync(new URL("game.json", game))) {
    throw new Error(`_data/games.json lists ${slug}, but games/${slug} has no game.json`);
  }
  if (!/^\/(?:[\w-]+\/)+$/.test(address)) {
    throw new Error(`${slug} needs an address like /games/${slug}/, not ${address}`);
  }
  execFileSync("pnpm", ["--filter", slug, "run", "build"], { cwd: game, stdio: "inherit" });
  const target = new URL(`.${address}`, site);
  rmSync(target, { recursive: true, force: true });
  cpSync(new URL("dist/", game), target, { recursive: true });
}
process.stdout.write(`${games.length} games copied into the site\n`);
