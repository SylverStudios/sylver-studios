import { Schema } from "effect";

// The Markdown vocabulary of the articles and the About pages, shared by the build, which rejects
// anything outside it, and by the views that draw each island. Articles are CommonMark with no raw
// HTML, so everything that used to be an HTML snippet in a post is an island here.

/** Blocks: `::Name{key="value"}` on its own line, or `:::Name` ... `:::` around Markdown. */
export const Islands = {
  YouTube: Schema.Struct({ id: Schema.String, start: Schema.optionalKey(Schema.String) }),
  Embed: Schema.Struct({ src: Schema.String, height: Schema.String }),
  Button: Schema.Struct({ href: Schema.String, label: Schema.String }),
  Stamp: Schema.Struct({ text: Schema.String }),
  Figure: Schema.Struct({}),
  Note: Schema.Struct({}),
  Callout: Schema.Struct({}),
  ImageWithQuote: Schema.Struct({}),
};

/** Inside a line: `:Name[label]{key="value"}`. */
export const InlineIslands = {
  Thumb: Schema.Struct({
    src: Schema.String,
    alt: Schema.String,
    href: Schema.optionalKey(Schema.String),
  }),
  Portrait: Schema.Struct({ src: Schema.String, alt: Schema.String }),
  Sup: Schema.Struct({}),
};

export const PostFrontmatter = Schema.Struct({
  title: Schema.String,
  date: Schema.String,
  section: Schema.Literals(["blog", "news"]),
  tags: Schema.optionalKey(Schema.String),
  author: Schema.optionalKey(Schema.String),
  twitter: Schema.optionalKey(Schema.String),
  image: Schema.optionalKey(Schema.String),
});

export const PageFrontmatter = Schema.Struct({
  title: Schema.String,
  description: Schema.optionalKey(Schema.String),
  image: Schema.optionalKey(Schema.String),
});

/** One article as the lists, the feed and the sitemap know it. The text is loaded apart. */
export interface Post {
  /** The file in content/posts, without its extension. */
  readonly file: string;
  readonly section: "blog" | "news";
  readonly year: string;
  readonly month: string;
  readonly day: string;
  readonly slug: string;
  readonly title: string;
  /** When it was published, as an ISO 8601 instant in UTC. */
  readonly date: string;
  readonly tags: ReadonlyArray<string>;
  readonly author?: string;
  readonly twitter?: string;
  readonly image?: string;
  /** Its first paragraph as plain text. */
  readonly excerpt: string;
}

/** One line of a code listing: runs of text, each in one color (or the default when it has none). */
export type CodeLine = ReadonlyArray<readonly [text: string, color?: string]>;
