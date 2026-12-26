// The articles at build time. Wraps Effect UI's Markdown plugin so that each compiled article also
// carries the colors of its code listings, and provides "virtual:posts": every article's title,
// date, tags and first paragraph, for the lists, the feed and the sitemap.
import { Option, Result } from "effect";
import { type Markdown, MarkdownParser } from "effect/ui/html";
import { markdown } from "effect/ui/html/MarkdownVite";
import { readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { type BundledLanguage, bundledLanguages, codeToTokens } from "shiki";
import type { Plugin } from "vite";
import { typeset, typesetDocument } from "./typography.ts";
import {
  type CodeLine,
  InlineIslands,
  Islands,
  PageFrontmatter,
  type Post,
  PostFrontmatter,
} from "../src/domain/article.ts";

const POSTS = "content/posts";
const id = "virtual:posts";

function text(nodes: ReadonlyArray<Markdown.Inline>): string {
  return nodes
    .map((node) => {
      switch (node._tag) {
        case "Text":
        case "InlineCode":
          return node.value;
        case "Emphasis":
        case "Strong":
        case "Strikethrough":
        case "Link":
          return text(node.content);
        default:
          return "";
      }
    })
    .join("");
}

function read(root: string, name: string): Post {
  const source = readFileSync(path.join(root, POSTS, name), "utf8");
  const parsed = MarkdownParser.parseMarkdownWithFrontmatter(source, {
    islands: Islands,
    inlineIslands: InlineIslands,
    frontmatter: PostFrontmatter,
  });
  if (Result.isFailure(parsed)) {
    throw new Error(`${POSTS}/${name}, line ${parsed.failure.line}: ${parsed.failure.message}`);
  }
  const about = Option.getOrThrow(parsed.success.frontmatter);
  const date = new Date(about.date);
  if (Number.isNaN(date.getTime()) || !about.date.endsWith("Z")) {
    throw new Error(`${POSTS}/${name} needs a date like 2026-05-12T00:00:00Z, not ${about.date}`);
  }
  const file = name.replace(/\.md$/, "");
  const [year, month, day] = date.toISOString().slice(0, 10).split("-") as [string, string, string];
  const first = parsed.success.document.blocks.find((block) => block._tag === "Paragraph");
  return {
    file,
    section: about.section,
    year,
    month,
    day,
    slug: file.replace(/^\d{4}-\d{2}-\d{2}-/, ""),
    title: typeset(about.title),
    date: date.toISOString().replace(".000Z", "Z"),
    tags:
      about.tags
        ?.split(",")
        .map((tag) => tag.trim())
        .filter(Boolean) ?? [],
    ...(about.author ? { author: about.author } : {}),
    ...(about.twitter ? { twitter: about.twitter } : {}),
    ...(about.image ? { image: about.image } : {}),
    excerpt:
      first?._tag === "Paragraph" ? typeset(text(first.content).replace(/\s+/g, " ").trim()) : "",
  };
}

/** Every code listing of a compiled article, in the order Markdown.view counts them. */
function listings(
  blocks: ReadonlyArray<Markdown.BlockEncoded>,
): Array<{ language: string | null; value: string }> {
  return blocks.flatMap((block) => {
    switch (block._tag) {
      case "CodeBlock":
        return [{ language: block.language, value: block.value }];
      case "List":
        return block.items.flatMap((item) => listings(item.blocks));
      case "Blockquote":
      case "Island":
        return listings(block.blocks);
      default:
        return [];
    }
  });
}

async function colors({
  language,
  value,
}: {
  language: string | null;
  value: string;
}): Promise<ReadonlyArray<CodeLine>> {
  if (language === null || !(language in bundledLanguages)) {
    return [];
  }
  const { tokens, fg } = await codeToTokens(value.replace(/\n$/, ""), {
    lang: language as BundledLanguage,
    theme: "monokai",
  });
  return tokens.map((line) => {
    const runs: Array<[string, string?]> = [];
    for (const token of line) {
      const color =
        token.color === undefined || token.color.toLowerCase() === fg?.toLowerCase()
          ? undefined
          : token.color;
      const last = runs.at(-1);
      if (last !== undefined && last[1] === color) {
        last[0] += token.content;
      } else {
        runs.push(color === undefined ? [token.content] : [token.content, color]);
      }
    }
    return runs;
  });
}

export function content(): Array<Plugin> {
  let root = process.cwd();
  const compile = markdown({
    islands: Islands,
    inlineIslands: InlineIslands,
    frontmatter: [
      { files: `${POSTS}/**`, schema: PostFrontmatter },
      { files: "content/pages/**", schema: PageFrontmatter },
    ],
  });
  return [
    {
      name: "site:articles",
      configResolved(config) {
        root = config.root;
        compile.configResolved(config);
      },
      async transform(source, module) {
        const compiled = compile.transform(source, module.replace(/\?.*$/, ""));
        if (compiled === undefined) {
          return undefined;
        }
        const [first = ""] = compiled.code.split("\n", 1);
        const document = typesetDocument(
          JSON.parse(first.slice("export default ".length)) as Markdown.DocumentEncoded,
        );
        const code = await Promise.all(listings(document.blocks).map(colors));
        const rest = compiled.code.slice(first.length);
        return {
          code: `export default ${JSON.stringify(document)}${rest}export const code = ${JSON.stringify(code)}\n`,
          map: null,
        };
      },
    },
    {
      name: "site:posts",
      sharedDuringBuild: true,
      configResolved(config) {
        root = config.root;
      },
      resolveId(source) {
        return source === id ? `\0${id}` : undefined;
      },
      load(module) {
        if (module !== `\0${id}`) {
          return undefined;
        }
        const names = readdirSync(path.join(root, POSTS)).filter((name) => name.endsWith(".md"));
        for (const name of names) {
          this.addWatchFile(path.join(root, POSTS, name));
        }
        const posts = names
          .map((name) => read(root, name))
          .sort((a, b) => b.date.localeCompare(a.date));
        return `export const posts = ${JSON.stringify(posts)}\n`;
      },
    },
  ];
}
