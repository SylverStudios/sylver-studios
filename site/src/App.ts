import { Effect, Schema } from "effect";
import { Command, Mount, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Header, type Section } from "./components/Header.ts";
import { prose } from "./components/Prose.ts";
import { Shelf } from "./components/Shelf.ts";
import { face, shelf } from "./domain/games.ts";
import { find as findPost } from "./domain/posts.ts";
import { head } from "./head.ts";
import { Pool, PoolEvent } from "./liquid/Pool.ts";
import { GamePage } from "./pages/GamePage.ts";
import { About, Article, Blog, NotFound, Tagged } from "./pages/Reading.ts";
import { AppRoute } from "./routes.ts";

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  StartedPool: {},
  StoppedPool: {},
  TurnedCard: { slug: Schema.String, by: Schema.Number },
});

// Each article and About page is a Markdown file under content/, compiled at build time and loaded
// as its own chunk.
const sources = (files: Record<string, () => Promise<unknown>>) =>
  Object.fromEntries(
    Object.entries(files).map(([file, load]) => {
      const name = file.replace(/^.*\/|\.md$/g, "");
      return [name, prose(`Text:${name}`, load)];
    }),
  );
const articles = sources(import.meta.glob("../content/posts/*.md"));
const pages = sources(import.meta.glob("../content/pages/*.md"));

const people = { aaron: "Aaron", rj: "RJ", sam: "Sam" } as const;

const Loading =
  <M>(h: Html.H<M>) =>
  (result: { readonly _tag: string }) =>
    h.p
      .class("prose")
      .children(result._tag === "Failure" ? "This page could not be loaded. Try again." : "");

/**
 * Loads the page afresh if the site has been deployed since this script was fetched.
 *
 * A deploy takes this script's address away, along with the chunks it names and any picture a
 * game has moved. A tab left open across one would go on asking for those and be told they do not
 * exist. So at each change of page the tab asks after its own script, and if that is gone it
 * loads the page it has arrived at from the server, which brings the new script with it.
 */
const KeepCurrent = Command.make("KeepCurrent", {}, () =>
  Effect.tryPromise(() => fetch(import.meta.url, { method: "HEAD", cache: "no-store" })).pipe(
    Effect.map((answer) => {
      if (answer.status === 404) location.reload();
    }),
    Effect.ignore,
  ),
);

/** The pages with the pool in front show cards. Every other page is a white panel over it. */
const era = (route: AppRoute) =>
  route._tag === "Home" || route._tag === "Games"
    ? "modern"
    : route._tag === "GameArchive"
      ? "archive"
      : undefined;

const section = (route: AppRoute): Section | undefined => {
  switch (route._tag) {
    case "Home":
    case "Games":
    case "Game":
      return "games";
    case "GameArchive":
    case "ArchiveGame":
      return "archive";
    case "Blog":
    case "Article":
    case "Tags":
      return "blog";
    default:
      return undefined;
  }
};

/**
 * The whole site: the pool of liquid silver, the header, and the page the address asks for.
 *
 * The pool is one canvas that stays across pages. The Model holds what the page shows: the route,
 * whether the pool is drawing yet, and which cards are turned over.
 */
export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    route: AppRoute,
    /** The pool has drawn a frame, so the plain cards and the still picture give way to it. */
    live: Schema.Boolean,
    /** How many half turns each card has been flipped, by slug. */
    turns: Schema.Record(Schema.String, Schema.Number),
  }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route, live: false, turns: {} }),
  update: {
    // Every change of page is a move from one to the other: travel.ts makes it. A game closes back
    // into the front of its card, however the card lay when the game was opened.
    ChangedRoute: ($, { route }) =>
      $.evolve({
        route,
        turns: (turns) =>
          route._tag === "Game" || route._tag === "ArchiveGame"
            ? { ...turns, [route.params.slug]: 0 }
            : turns,
      })
        .viewTransition()
        .run(KeepCurrent.make().pipe(Command.asNoop)),
    StartedPool: ($) => $.evolve({ live: true }),
    StoppedPool: ($) => $.evolve({ live: false }),
    TurnedCard: ($, { slug, by }) =>
      $.evolve({ turns: (turns) => ({ ...turns, [slug]: (turns[slug] ?? 0) + by }) }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
  ],
  head: ({ model }) => head(model.route),
  view: (h, { route, live, turns }) => {
    const shown = era(route);
    const cards = shown === undefined ? [] : shelf(shown).map(face);
    const key = AppRoute.printPath(route);
    const onTurn = (slug: string, by: number) => AppMessage.TurnedCard({ slug, by });
    const text = (source: (typeof articles)[string] | undefined) =>
      source?.(h, { key, fallback: Loading(h) });
    const page = () => {
      switch (route._tag) {
        case "Home":
        case "Games":
          return Shelf(h, "modern", { turns, onTurn });
        case "GameArchive":
          return Shelf(h, "archive", { turns, onTurn });
        case "Game":
        case "ArchiveGame":
          return GamePage(h, { key, props: { slug: route.params.slug } });
        case "Blog":
          return Blog(h);
        case "Article": {
          const post = findPost(route.params);
          const body = post && text(articles[post.file]);
          return post === undefined || body === undefined ? NotFound(h) : Article(h, post, [body]);
        }
        case "Tags":
          return Tagged(h);
        case "About":
          return About(h, "About", [text(pages["about"])]);
        case "Person":
          return About(h, people[route.params.name], [text(pages[route.params.name])]);
        case "NotFound":
          return NotFound(h);
      }
    };
    return h.div
      .class("stage", shown === undefined && "quiet", live && "live")
      .attr("data-at", key)
      .children(
        h.canvas
          .class("pool")
          .attr("aria-hidden", "true")
          .onMount(
            Pool({ cards, turns, quiet: shown === undefined }).pipe(
              Mount.map((event) =>
                PoolEvent.match(event, {
                  Started: () => AppMessage.StartedPool(),
                  Stopped: () => AppMessage.StoppedPool(),
                  Flicked: ({ slug, by }) => AppMessage.TurnedCard({ slug, by }),
                }),
              ),
            ),
          ),
        // Where a move between pages keeps its copy of the page that was left.
        h.div.class("ghosts").attr("aria-hidden", "true"),
        Header(h, section(route)),
        page(),
      );
  },
});
