import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Icon } from "../components/Icon.ts";
import type { Post } from "../domain/article.ts";
import { anchor, beside, day, path, posts, tags } from "../domain/posts.ts";
import { AppRoute } from "../routes.ts";

const When = <M>(h: Html.H<M>, post: Post) =>
  h.time.attr("datetime", post.date).children(day(post));

const Entry = <M>(h: Html.H<M>, post: Post) =>
  h.a
    .key(path(post))
    .class("entry")
    .attr("href", path(post))
    .children(When(h, post), h.span(post.title), Icon(h, "arrow-right", 21));

const cut = (text: string, length: number) =>
  text.length <= length ? text : `${text.slice(0, length - 3).trimEnd()}...`;

/** The blog: the newest article up front, then every other one, newest first. */
export const Blog = <M>(h: Html.H<M>) => {
  const [lead, ...rest] = posts;
  return h.main.class("paper", "arrive").children(
    h.h1("Blog"),
    lead !== undefined &&
      h.a
        .class("lead")
        .attr("href", path(lead))
        .children(
          When(h, lead),
          h.h2(lead.title),
          h.p(cut(lead.excerpt, 220)),
          h.span.class("read").children("Read article ", Icon(h, "arrow-right", 19)),
        ),
    rest.map((post) => Entry(h, post)),
    h.a
      .class("read", "more")
      .attr("href", AppRoute.Tags.href())
      .children("Articles by tag ", Icon(h, "arrow-right", 19)),
  );
};

const Back = <M>(h: Html.H<M>) =>
  h.a
    .class("back")
    .attr("href", AppRoute.Blog.href())
    .children(Icon(h, "arrow-left", 17), " Blog");

/** One article. `text` is its body, which arrives in a chunk of its own. */
export const Article = <M, C extends View.Children<M>>(h: Html.H<M>, post: Post, text: C) => {
  const { older, newer } = beside(post);
  return h.main.class("paper", "story", "arrive").children(
    Back(h),
    h.article.children(
      h.h1(post.title),
      h.div
        .class("byline")
        .children(When(h, post), post.author !== undefined && ` · ${post.author}`),
      text,
    ),
    post.tags.length > 0 &&
      h.p.class("tags").children(
        post.tags.map((tag) =>
          h.a
            .key(tag)
            .attr("href", `${AppRoute.Tags.href()}#${anchor(tag)}`)
            .children(`#${tag}`),
        ),
      ),
    h.nav
      .class("pager")
      .attr("aria-label", "More articles")
      .children(
        older !== undefined &&
          h.a
            .class("read")
            .attr("href", path(older))
            .children(Icon(h, "arrow-left", 18), h.span(older.title)),
        newer !== undefined &&
          h.a
            .class("read", "next")
            .attr("href", path(newer))
            .children(h.span(newer.title), Icon(h, "arrow-right", 18)),
      ),
  );
};

/** Every article under each of its tags. The old site linked here as /archive.html#tag, and still can. */
export const Tagged = <M>(h: Html.H<M>) =>
  h.main.class("paper", "arrive", "tagged").children(
    Back(h),
    h.h1("Articles by tag"),
    h.nav
      .class("tags")
      .attr("aria-label", "Tags")
      .children(
        tags.map((tag) =>
          h.a
            .key(tag.name)
            .attr("href", `#${anchor(tag.name)}`)
            .children(`#${tag.name} `, h.span(String(tag.posts.length))),
        ),
      ),
    tags.map((tag) =>
      h.section
        .key(tag.name)
        .id(anchor(tag.name))
        .children(
          h.h2(`#${tag.name}`),
          tag.posts.map((post) => Entry(h, post)),
        ),
    ),
  );

/** An About page. They keep their addresses, but nothing in the navigation leads to them. */
export const About = <M, C extends View.Children<M>>(h: Html.H<M>, title: string, text: C) =>
  h.main.class("paper", "story", "arrive").children(h.article.children(h.h1(title), text));

export const NotFound = <M>(h: Html.H<M>) =>
  h.main.class("paper", "arrive", "lost").children(
    h.h1("404"),
    h.p(h.strong("Page not found :(")),
    h.p("The requested page could not be found."),
    h.a
      .class("read")
      .attr("href", AppRoute.Home.href())
      .children(Icon(h, "arrow-left", 19), " Games"),
  );
