// The Atom feed and the sitemap. Both keep the shape the site's readers and search engines already
// know: the feed's entry IDs and links, and the .html form of the dated addresses.
import { Effect, Schema } from "effect";
import { Html, HtmlServer } from "effect/ui/html";
import { type Source, Text } from "./components/Prose.ts";
import type { Post } from "./domain/article.ts";
import { artOf } from "./domain/cards.ts";
import { games, page } from "./domain/games.ts";
import { path, posts, SITE } from "./domain/posts.ts";

const ABOUT =
  "An indie game dev group based in Boston. Sylver Studios' friends share this brand as a convenient place to co-publish fun toys.";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const sources = import.meta.glob<Source>("../content/posts/*.md");

/** An article's text as HTML, rendered by the same view as its page. */
const html = (post: Post) =>
  Effect.gen(function* () {
    const source = yield* Effect.promise(() => sources[`../content/posts/${post.file}.md`]!());
    const Body = Html.component({
      name: "Body",
      model: Schema.Struct({}),
      message: Schema.Never,
    }).make({
      init: () => ({}),
      update: ($) => $.model,
      view: (h) => Text(h, source),
    });
    const rendered = yield* HtmlServer.renderToHtml(Body, {});
    // The markers the page's own script reads are no use to a feed reader.
    return rendered.html.replace(/<!--.*?-->/g, "");
  });

const entry = (post: Post) =>
  Effect.map(html(post), (content) => {
    const address = SITE + path(post);
    return [
      "<entry>",
      `<title type="html">${escape(post.title)}</title>`,
      `<link href="${address}.html" rel="alternate" type="text/html" title="${escape(post.title)}" />`,
      `<published>${post.date.replace("Z", "+00:00")}</published>`,
      `<updated>${post.date.replace("Z", "+00:00")}</updated>`,
      `<id>${address}</id>`,
      `<content type="html" xml:base="${address}.html"><![CDATA[${content.replace(/]]>/g, "]]]]><![CDATA[>")}]]></content>`,
      post.author === undefined ? "" : `<author><name>${escape(post.author)}</name></author>`,
      `<category term="${post.section}" />`,
      ...post.tags.map((tag) => `<category term="${escape(tag)}" />`),
      `<summary type="html">${escape(post.excerpt)}</summary>`,
      post.image === undefined
        ? ""
        : `<media:thumbnail xmlns:media="http://search.yahoo.com/mrss/" url="${SITE}${escape(post.image)}" />`,
      "</entry>",
    ].join("");
  });

/** The ten newest articles, as the feed has always carried them. */
export const feed = Effect.map(Effect.forEach(posts.slice(0, 10), entry), (entries) =>
  [
    `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom">`,
    `<link href="${SITE}/feed.xml" rel="self" type="application/atom+xml" />`,
    `<link href="${SITE}/" rel="alternate" type="text/html" />`,
    `<updated>${(posts[0]?.date ?? "1970-01-01T00:00:00Z").replace("Z", "+00:00")}</updated>`,
    `<id>${SITE}/feed.xml</id>`,
    `<title type="html">Sylver Studios</title>`,
    `<subtitle>${escape(ABOUT)}</subtitle>`,
    ...entries,
    "</feed>\n",
  ].join(""),
);

export const sitemap = () => {
  const url = (address: string, modified?: string) =>
    `<url>\n<loc>${SITE}${address}</loc>\n${modified === undefined ? "" : `<lastmod>${modified}</lastmod>\n`}</url>`;
  const dated = [
    ...posts.map((post) => ({
      address: `${path(post)}.html`,
      date: post.date.replace("Z", "+00:00"),
    })),
    ...games
      .filter((game) => game.era === "archive")
      .map((game) => ({
        address: `${page(game)}.html`,
        date: `${artOf(game).posted ?? game.published}T00:00:00+00:00`,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...dated.map(({ address, date }) => url(address, date)),
    url("/"),
    url("/games/archive"),
    ...games.filter((game) => game.era === "modern").map((game) => url(page(game))),
    url("/blog"),
    url("/archive.html"),
    url("/about"),
    url("/about/aaron"),
    url("/about/rj"),
    url("/about/sam"),
    "</urlset>\n",
  ].join("\n");
};
