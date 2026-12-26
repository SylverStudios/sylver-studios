// Builds the games listed in _data/games.json and copies each one to the address it has there,
// under public/, from where the site's build publishes it. A game that is not listed stays off the
// site. Run by `npm run games`, and by `npm run build` before anything else.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import * as path from "node:path";
import { published } from "./catalog.ts";

const site = path.resolve(import.meta.dirname, "..");
const games = published(site);

for (const { slug, address } of games) {
  const game = path.join(site, "../games", slug);
  execFileSync("pnpm", ["--filter", slug, "run", "build"], { cwd: game, stdio: "inherit" });
  const target = path.join(site, "public", address);
  rmSync(target, { recursive: true, force: true });
  cpSync(path.join(game, "dist"), target, { recursive: true });
  if (!existsSync(path.join(target, "index.html"))) {
    throw new Error(`games/${slug}/dist has no index.html`);
  }
}
process.stdout.write(`${games.length} games copied into public/\n`);
