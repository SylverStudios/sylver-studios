import { Schema } from "effect";
import { Route } from "effect/ui";
import { games } from "virtual:catalog";
import { posts } from "virtual:posts";

const oneOf = (names: ReadonlyArray<string>) =>
  Schema.Literals(names as [string, ...Array<string>]);
const slugs = (era: "modern" | "archive") =>
  games.filter((game) => game.era === era).map((game) => game.slug);
const date = { year: Schema.String, month: Schema.String, day: Schema.String };

// Every address the site answers. A game's or an article's route only matches the ones that exist,
// so anything else falls through to NotFound. Each route is also rendered to a file at build time
// (see entry.server.ts), because Cloudflare serves files and nothing else.
//
// The archive games and the articles keep the dated addresses they have always had.
export const AppRoute = Route.union({
  Home: Route.make("/"),
  Games: Route.make("/games"),
  GameArchive: Route.make("/games/archive"),
  Game: Route.make("/games/:slug", { params: { slug: oneOf(slugs("modern")) } }),
  ArchiveGame: Route.make("/games/:year/:month/:day/:slug", {
    params: { ...date, slug: oneOf(slugs("archive")) },
  }),
  Blog: Route.make("/blog"),
  Article: Route.make("/:section/:year/:month/:day/:slug", {
    params: {
      section: Schema.Literals(["blog", "news"]),
      ...date,
      slug: oneOf(posts.map((post) => post.slug)),
    },
  }),
  Tags: Route.make("/archive"),
  About: Route.make("/about"),
  Person: Route.make("/about/:name", { params: { name: Schema.Literals(["aaron", "rj", "sam"]) } }),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;

/** Whether an address inside the site is one of its pages, and not a file such as a picture or a game's build. */
export const isPage = (href: string): boolean => {
  const route = AppRoute.parse(href);
  return route._tag === "Some" && route.value._tag !== "NotFound";
};
