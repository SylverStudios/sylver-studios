import { games } from "virtual:catalog";
import type { Face } from "../liquid/face.ts";
import { AppRoute } from "../routes.ts";
import type { Game } from "./game.ts";

export { games };

/** The games of one era, newest first. */
export const shelf = (era: Game["era"]): ReadonlyArray<Game> =>
  games.filter((game) => game.era === era);

export const find = (slug: string): Game | undefined => games.find((game) => game.slug === slug);

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/**
 * The date a game shows, and the same for a machine: the day a modern game was first shared with
 * anyone, the month a classic game was. A game with no release date yet shows none.
 */
export const dated = (
  game: Game,
): { readonly label: string; readonly stamp: string } | undefined => {
  const { published } = game;
  if (published === null) {
    return undefined;
  }
  return game.era === "classic"
    ? {
        label: format(published, { month: "short", year: "numeric" }),
        stamp: published.slice(0, 7),
      }
    : {
        label: format(published, { month: "short", day: "numeric", year: "numeric" }),
        stamp: published,
      };
};

/** The address of a game's page. */
export const page = (game: Game): string => AppRoute.Game.href({ params: { slug: game.slug } });

export const blurb = (game: Game): string => game.card.blurb ?? game.description;

/** The title as it is set in type. */
export const title = (game: Game): string => game.title.replace(/'/g, "’");

/**
 * What the liquid draws for a game. A game that has not described its card still gets one: its
 * initial on the back, and no picture.
 */
export const face = (game: Game): Face => {
  const {
    glyph,
    hint = "",
    sky = "sunburst",
    placement = { width: 336, height: 327, down: 7, slide: 0.19 },
    picture,
    token,
    scatter,
  } = game.card;
  const classic = game.era === "classic";
  return {
    slug: game.slug,
    title: game.title,
    date: dated(game)?.label ?? "",
    blurb: blurb(game),
    classic,
    stamped: game.alpha,
    controls: game.controls,
    hint,
    sky,
    frame: [placement.width, placement.height, placement.down, placement.slide],
    ...(glyph === undefined ? {} : { glyph }),
    ...(picture === undefined ? {} : classic ? { shot: picture } : { figure: picture }),
    ...(token === undefined ? {} : { token }),
    ...(scatter === undefined ? {} : { scatter }),
  };
};
