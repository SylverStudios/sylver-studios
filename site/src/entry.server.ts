// The site on the server side. Nothing serves it live: `vite build` asks this entry for every
// address in `prerender` and writes each answer to a file, and build/static.ts does the same for
// the feed and the sitemap. `vite dev` uses it to answer page requests as you work.
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";
import { App } from "./App.ts";
import { games, page } from "./domain/games.ts";
import { path, posts } from "./domain/posts.ts";
import { feed, sitemap } from "./feed.ts";
import { AppRoute } from "./routes.ts";

const xml = (body: string, type: string) =>
  HttpServerResponse.text(body, { contentType: `${type}; charset=utf-8` });

const Files = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    "/feed.xml",
    Effect.map(feed, (body) => xml(body, "application/atom+xml")),
  ),
  HttpRouter.add(
    "GET",
    "/sitemap.xml",
    Effect.sync(() => xml(sitemap(), "application/xml")),
  ),
);

export default Layer.mergeAll(layerHttp(App, { routes: AppRoute, document }), Files);

/** Every page, by address. Each becomes <address>.html, which Cloudflare serves at the address. */
export const prerender = [
  AppRoute.Home.href(),
  AppRoute.Games.href(),
  AppRoute.GameArchive.href(),
  ...games.map(page),
  AppRoute.Blog.href(),
  ...posts.map(path),
  AppRoute.Tags.href(),
  AppRoute.About.href(),
  ...(["aaron", "rj", "sam"] as const).map((name) => AppRoute.Person.href({ params: { name } })),
  // Any address that is not a page answers 404, and is written to 404.html.
  "/404",
];
