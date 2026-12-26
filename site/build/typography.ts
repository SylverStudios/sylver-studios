// Typographic punctuation for the articles. They are written with straight quotes, double hyphens
// and three full stops, and have always been published with curly quotes, dashes and an ellipsis.
// Effect UI's Markdown leaves punctuation as written, so the build does it. Code is left alone.
import type { Markdown } from "effect/ui/html";

/** The character before the punctuation decides which way a quote curls. */
interface Before {
  last: string;
}

const opens = (last: string, next: string) =>
  (last === "" || /[\s([{\u2013\u2014-]/.test(last)) && next !== "" && !/\s/.test(next);

export function typeset(text: string, before: Before = { last: "" }): string {
  const set = text.replace(/---|--|\.\.\.|["']/g, (found, at: number) => {
    const last = at > 0 ? text[at - 1]! : before.last;
    const next = text[at + found.length] ?? "";
    switch (found) {
      case "---":
        return "\u2014";
      case "--":
        return "\u2013";
      case "...":
        return "\u2026";
      case '"':
        return opens(last, next) ? "\u201C" : "\u201D";
      default:
        return opens(last, next) ? "\u2018" : "\u2019";
    }
  });
  before.last = text.at(-1) ?? before.last;
  return set;
}

type Inline = Markdown.InlineEncoded;

function line(nodes: ReadonlyArray<Inline>, before: Before): Array<Inline> {
  return nodes.map((node): Inline => {
    switch (node._tag) {
      case "Text":
        return { ...node, value: typeset(node.value, before) };
      case "HardBreak":
        before.last = " ";
        return node;
      case "InlineCode":
      case "Image":
        before.last = "a";
        return node;
      default: {
        const content = line(node.content, before);
        if (content.length === 0) {
          before.last = "a";
        }
        return { ...node, content };
      }
    }
  });
}

type Block = Markdown.BlockEncoded;

function block(node: Block): Block {
  switch (node._tag) {
    case "Heading":
    case "Paragraph":
      return { ...node, content: line(node.content, { last: "" }) };
    case "List": {
      const item = (entry: (typeof node.items)[number]) => ({
        ...entry,
        blocks: entry.blocks.map(block),
      });
      const [first, ...rest] = node.items;
      return { ...node, items: [item(first), ...rest.map(item)] };
    }
    case "Blockquote":
    case "Island":
      return { ...node, blocks: node.blocks.map(block) };
    case "Table": {
      const row = (cells: typeof node.headerRow) => ({
        ...cells,
        cells: cells.cells.map((cell) => ({ ...cell, content: line(cell.content, { last: "" }) })),
      });
      return { ...node, headerRow: row(node.headerRow), bodyRows: node.bodyRows.map(row) };
    }
    default:
      return node;
  }
}

/** A compiled article with its punctuation set. */
export const typesetDocument = (document: Markdown.DocumentEncoded): Markdown.DocumentEncoded => ({
  ...document,
  blocks: document.blocks.map(block),
});
