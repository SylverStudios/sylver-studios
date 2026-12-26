import { games } from "virtual:catalog";
import type { Face } from "../liquid/face.ts";
import { AppRoute } from "../routes.ts";
import { artOf } from "./cards.ts";
import type { Game } from "./game.ts";

export { games };

/** The games of one era, newest first. */
export const shelf = (era: Game["era"]): ReadonlyArray<Game> =>
  games.filter((game) => game.era === era);

export const find = (slug: string): Game | undefined => games.find((game) => game.slug === slug);

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/**
 * The date a game shows, and the same for a machine: the day a modern game came out, the month a
 * 2019 game went up. A game with no release date yet shows none.
 */
export const dated = (
  game: Game,
): { readonly label: string; readonly stamp: string } | undefined => {
  const { posted } = artOf(game);
  if (game.era === "archive") {
    return posted === undefined
      ? undefined
      : { label: format(posted, { month: "short", year: "numeric" }), stamp: posted.slice(0, 7) };
  }
  return game.published === null
    ? undefined
    : {
        label: format(game.published, { month: "short", day: "numeric", year: "numeric" }),
        stamp: game.published,
      };
};

/** The address of a game's page: /games/<slug> for a modern game, the dated address of its post for a 2019 one. */
export const page = (game: Game): string => {
  const { posted } = artOf(game);
  if (game.era === "archive" && posted !== undefined) {
    const [year = "", month = "", day = ""] = posted.split("-");
    return AppRoute.ArchiveGame.href({ params: { year, month, day, slug: game.slug } });
  }
  return AppRoute.Game.href({ params: { slug: game.slug } });
};

export const blurb = (game: Game): string => artOf(game).blurb ?? game.description;

/** The title as it is set in type. */
export const title = (game: Game): string => game.title.replace(/'/g, "’");

/** What the liquid draws for a game. */
export const face = (game: Game): Face => {
  const {
    glyph,
    hint,
    sky = "sunburst",
    frame = [336, 327, 7, 0.19],
    figure,
    token,
    scatter,
    shot,
  } = artOf(game);
  return {
    slug: game.slug,
    title: game.title,
    date: dated(game)?.label ?? "",
    blurb: blurb(game),
    classic: game.era === "archive",
    stamped: game.alpha,
    controls: game.controls,
    glyph,
    hint,
    sky,
    frame,
    ...(figure === undefined ? {} : { figure }),
    ...(token === undefined ? {} : { token }),
    ...(scatter === undefined ? {} : { scatter }),
    ...(shot === undefined ? {} : { shot }),
  };
};
