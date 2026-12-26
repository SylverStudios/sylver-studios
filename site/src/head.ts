import { Head } from "effect/ui";
import { HtmlHead } from "effect/ui/html";
import type { Post } from "./domain/article.ts";
import type { Game } from "./domain/game.ts";
import { blurb, find as findGame } from "./domain/games.ts";
import { find as findPost, path, SITE } from "./domain/posts.ts";
import { AppRoute } from "./routes.ts";

const ABOUT =
  "An indie game dev group based in Boston. Sylver Studios' friends share this brand as a convenient place to co-publish fun toys.";

interface Page {
  readonly title: string;
  readonly description?: string;
  /** The address search engines should keep. An article's is its .html form, as it always was. */
  readonly canonical?: string;
  readonly image?: string;
  /** A picture made for link previews, shown large. */
  readonly share?: Game["share"];
  readonly post?: Post;
}

const people = { aaron: "Aaron", rj: "RJ", sam: "Sam" } as const;

const describe = (route: AppRoute): Page =>
  AppRoute.match(route, {
    Home: () => ({ title: "Games", canonical: "/" }),
    Games: () => ({ title: "Games", canonical: "/" }),
    GameArchive: (route) => ({
      title: "Archive",
      description: "The games Sylver Studios made in 2019, still playable.",
      canonical: AppRoute.printPath(route),
    }),
    Game: (route) => {
      const game = findGame(route.params.slug);
      return {
        title: game?.title ?? "Game",
        description: game?.description ?? ABOUT,
        canonical: AppRoute.printPath(route),
        ...(game?.share === undefined ? {} : { share: game.share }),
      };
    },
    ArchiveGame: (route) => {
      const game = findGame(route.params.slug);
      return {
        title: game?.title ?? "Game",
        description: game === undefined ? ABOUT : blurb(game).replace(/\n/g, " "),
        canonical: `${AppRoute.printPath(route)}.html`,
        ...(game?.share === undefined ? {} : { share: game.share }),
      };
    },
    Blog: (route) => ({ title: "Blog", canonical: AppRoute.printPath(route) }),
    Article: (route) => {
      const post = findPost(route.params);
      return post === undefined
        ? { title: "Page not found" }
        : {
            title: post.title,
            description: post.excerpt,
            canonical: `${path(post)}.html`,
            post,
            ...(post.image === undefined ? {} : { image: post.image }),
          };
    },
    Tags: () => ({ title: "Articles by tag", canonical: "/archive.html" }),
    About: () => ({
      title: "About",
      description: "We are a band of rogue developers. Raised by wolves. Wild and unflappable.",
      canonical: "/about/",
      image: "/assets/sylver-fam.png",
    }),
    Person: (route) => ({
      title: people[route.params.name],
      canonical: `/about/${route.params.name}/`,
    }),
    NotFound: () => ({ title: "Page not found" }),
  });

/** The title and the tags search engines and link previews read, for the page a route shows. */
export const head = (route: AppRoute) => {
  const { title, description = ABOUT, canonical, image, share, post } = describe(route);
  const url = canonical === undefined ? undefined : SITE + canonical;
  return [
    Head.title(`${title} · Sylver Studios`),
    HtmlHead.lang("en"),
    HtmlHead.meta({ name: "description", content: description }),
    HtmlHead.meta({ property: "og:title", content: title }),
    HtmlHead.meta({ property: "og:description", content: description }),
    HtmlHead.meta({ property: "og:site_name", content: "Sylver Studios" }),
    HtmlHead.meta({ property: "og:locale", content: "en_US" }),
    HtmlHead.meta({ property: "og:type", content: post === undefined ? "website" : "article" }),
    HtmlHead.meta({
      name: "twitter:card",
      content: share === undefined ? "summary" : "summary_large_image",
    }),
    HtmlHead.meta({ name: "twitter:site", content: "@SylverStudios" }),
    ...(url === undefined
      ? []
      : [
          HtmlHead.link({ rel: "canonical", href: url }),
          HtmlHead.meta({ property: "og:url", content: url }),
        ]),
    ...(image === undefined
      ? []
      : [HtmlHead.meta({ property: "og:image", content: SITE + image })]),
    ...(share === undefined
      ? []
      : [
          HtmlHead.meta({ property: "og:image", content: SITE + share.src }),
          HtmlHead.meta({ property: "og:image:width", content: String(share.width) }),
          HtmlHead.meta({ property: "og:image:height", content: String(share.height) }),
          HtmlHead.meta({ name: "twitter:image", content: SITE + share.src }),
        ]),
    ...(post === undefined
      ? []
      : [
          HtmlHead.meta({ property: "article:published_time", content: post.date }),
          ...(post.author === undefined
            ? []
            : [HtmlHead.meta({ name: "author", content: post.author })]),
          ...(post.twitter === undefined
            ? []
            : [HtmlHead.meta({ name: "twitter:creator", content: `@${post.twitter}` })]),
        ]),
  ];
};
