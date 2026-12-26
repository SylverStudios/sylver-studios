// "virtual:catalog": what the site knows about each game it publishes. The list of published
// games and their addresses is _data/games.json; the rest comes from each game's own game.json.
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import type { Plugin } from "vite";
import type { Game } from "../src/domain/game.ts";

const id = "virtual:catalog";
const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));

/** Where the site serves a game's picture for link previews. */
export const shareAddress = (slug: string) => `/games/${slug}/share.png`;

/** A game's picture for link previews, read from its build in public/: its address and its size. */
function share(site: string, slug: string, address: string): Game["share"] {
  const file = path.join(site, "public", address, "share.png");
  if (!existsSync(file)) {
    return undefined;
  }
  // A PNG states its width and height in its first chunk.
  const size = readFileSync(file).subarray(16, 24);
  return { src: shareAddress(slug), width: size.readUInt32BE(0), height: size.readUInt32BE(4) };
}

/**
 * The published games, newest first. A game with no release date yet comes before the dated ones.
 * Games released on the same day keep the order they have in _data/games.json.
 */
export function published(site: string): Array<Game> {
  const list = Object.entries(json(path.join(site, "_data/games.json")) as Record<string, string>);
  const games = list.map(([slug, address]): Game => {
    const about = path.join(site, "../games", slug, "game.json");
    if (!existsSync(about)) {
      throw new Error(`_data/games.json lists ${slug}, but games/${slug} has no game.json`);
    }
    if (!/^\/(?:[\w-]+\/)+$/.test(address)) {
      throw new Error(`${slug} needs an address like /play/${slug}/, not ${address}`);
    }
    if (address === `/games/${slug}/`) {
      throw new Error(
        `${slug} cannot be served from ${address}, where its page is. Use /play/${slug}/`,
      );
    }
    const { title, description, published = null, stage, era, controls } = json(about);
    const picture = share(site, slug, address);
    return {
      slug,
      title,
      description,
      published,
      alpha: stage === "alpha",
      era,
      controls,
      address,
      ...(picture === undefined ? {} : { share: picture }),
    };
  });
  const date = (game: Game) => game.published ?? "9999";
  return games.sort((a, b) => date(b).localeCompare(date(a)));
}

export function catalog(): Plugin {
  let root = process.cwd();
  return {
    name: "site:catalog",
    sharedDuringBuild: true,
    configResolved(config) {
      root = config.root;
    },
    resolveId(source) {
      return source === id ? `\0${id}` : undefined;
    },
    load(module) {
      if (module !== `\0${id}`) {
        return undefined;
      }
      this.addWatchFile(path.join(root, "_data/games.json"));
      return `export const games = ${JSON.stringify(published(root))}\n`;
    },
  };
}
