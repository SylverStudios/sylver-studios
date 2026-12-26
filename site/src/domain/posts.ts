import { posts } from "virtual:posts";
import { AppRoute } from "../routes.ts";
import type { Post } from "./article.ts";

export { posts };

export const SITE = "https://sylverstudios.dev";

/** An article's address. Its day is the day it was published in UTC, as it has always been. */
export const path = ({ section, year, month, day, slug }: Post): string =>
  AppRoute.Article.href({ params: { section, year, month, day, slug } });

export const find = (
  params: Pick<Post, "section" | "year" | "month" | "day" | "slug">,
): Post | undefined =>
  posts.find(
    (post) =>
      post.slug === params.slug &&
      post.section === params.section &&
      post.year === params.year &&
      post.month === params.month &&
      post.day === params.day,
  );

export const day = (post: Post): string =>
  new Date(post.date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** The articles either side of one, by date. */
export const beside = (
  post: Post,
): { readonly older: Post | undefined; readonly newer: Post | undefined } => {
  const at = posts.indexOf(post);
  return { older: posts[at + 1], newer: at > 0 ? posts[at - 1] : undefined };
};

/** A tag as an anchor on the page of articles by tag. */
export const anchor = (tag: string): string =>
  tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Every tag with its articles, newest first, in the order the tags were first used. */
export const tags: ReadonlyArray<{ readonly name: string; readonly posts: ReadonlyArray<Post> }> =
  (() => {
    const found = new Map<string, Array<Post>>();
    for (const post of posts.toReversed()) {
      for (const tag of post.tags) {
        found.set(tag, [post, ...(found.get(tag) ?? [])]);
      }
    }
    return [...found].map(([name, tagged]) => ({ name, posts: tagged }));
  })();
