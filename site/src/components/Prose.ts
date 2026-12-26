import { Option, Schema } from "effect";
import { Component, type View } from "effect/ui";
import { Html, Markdown } from "effect/ui/html";
import { type CodeLine, InlineIslands, Islands } from "../domain/article.ts";
import { isPage } from "../routes.ts";

/** A compiled Markdown file: the document, and the colors of each of its code listings. */
export interface Source {
  readonly default: Markdown.DocumentEncoded;
  readonly code: ReadonlyArray<ReadonlyArray<CodeLine>>;
}

const plain = (nodes: ReadonlyArray<Markdown.Inline>): string =>
  nodes
    .map((node) => ("value" in node ? node.value : "content" in node ? plain(node.content) : ""))
    .join("");

/** A heading's anchor, made the way the site has always made them, so old links to a section still land. */
const anchor = (heading: Markdown.Heading) =>
  plain(heading.content)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_ -]/gu, "")
    .replace(/ /g, "-");

/** A link to a file on the site, such as a PDF, is the browser's to open. Only pages change in place. */
const external = (url: string) => (url.startsWith("/") && !isPage(url) ? "external" : undefined);

/** One listing, colored at build time. Neighboring pieces of plain text are joined into one. */
const listing = <M>(h: Html.H<M>, lines: ReadonlyArray<CodeLine>) => {
  const parts: Array<View.Content<M> | string> = [];
  const push = (text: string) => {
    const last = parts.at(-1);
    if (typeof last === "string") parts[parts.length - 1] = last + text;
    else parts.push(text);
  };
  lines.forEach((line, i) => {
    for (const [text, color] of line) {
      if (color === undefined) push(text);
      else parts.push(h.span.style({ color }).children(text));
    }
    if (i < lines.length - 1) push("\n");
  });
  return parts;
};

/** The text of one compiled Markdown file. */
export const Text = <M>(h: Html.H<M>, source: Source) =>
  Markdown.view(h, Markdown.decodeDocument(source.default), {
    views: {
      Heading: (h, heading, content) =>
        (h[`h${heading.level}`] as typeof h.h1).id(anchor(heading)).children(content),
      Link: (h, { title, url }, content) =>
        h.a
          .attrs({ href: url, title: Option.getOrUndefined(title), rel: external(url) })
          .children(content),
      Image: (h, { alt, title, url }) =>
        h.img.attrs({ src: url, alt, title: Option.getOrUndefined(title), loading: "lazy" }),
      CodeBlock: (h, { language, value }, index) => {
        const lines = source.code[index] ?? [];
        return h.pre
          .attr("data-language", Option.getOrUndefined(language))
          .children(
            h.code.children(lines.length > 0 ? listing(h, lines) : value.replace(/\n$/, "")),
          );
      },
    },
    islands: Markdown.islandsFor(Islands, {
      YouTube: (h, { id, start }) =>
        h.div.class("video").children(
          h.iframe.attrs({
            src: `https://www.youtube.com/embed/${id}${start === undefined ? "" : `?start=${start}`}`,
            title: "YouTube video",
            loading: "lazy",
            allow: "accelerometer; encrypted-media; gyroscope; picture-in-picture",
            allowfullscreen: "",
          }),
        ),
      Embed: (h, { src, height }) =>
        h.iframe
          .class("embed")
          .style({ height: `${height}px` })
          .attrs({
            src,
            title: "Live example",
            loading: "lazy",
            sandbox: "allow-modals allow-forms allow-popups allow-scripts allow-same-origin",
          }),
      Button: (h, { href, label }) =>
        h.p.class("cta").children(h.a.class("button").attr("href", href).children(label)),
      Stamp: (h, { text }) => h.p.class("publish-tag").children(text),
      Figure: (h, _attributes, content) =>
        h.figure.class("example-image-container").children(content),
      Note: (h, _attributes, content) => h.div.class("note").children(content),
      Callout: (h, _attributes, content) => h.div.class("callout").children(content),
      ImageWithQuote: (h, _attributes, content) =>
        h.div.class("image-with-quote").children(content),
    }),
    inlineIslands: Markdown.islandsFor(InlineIslands, {
      Thumb: (h, { src, alt, href }) => {
        const image = h.img.class("excerpt-image").attrs({ src, alt });
        return href === undefined
          ? image
          : h.a.attrs({ href, rel: external(href) }).children(image);
      },
      Portrait: (h, { src, alt }) => h.img.class("portrait").attrs({ src, alt }),
      Sup: (h, _attributes, content) => h.sup.children(content),
    }),
  }).class("prose");

/**
 * The text of an article or an About page, each in its own chunk. A page asks for it by the name
 * of its file under content/. The build renders the text into the page's HTML; a visitor's browser
 * fetches the chunk only for the article it opens.
 */
export const prose = <Name extends string>(name: Name, load: () => Promise<unknown>) =>
  Component.lazy(name, () =>
    load().then((source) =>
      Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
        init: () => ({}),
        update: ($) => $.model,
        view: (h) => Text(h, source as Source),
      }),
    ),
  );
