import { parseSync } from "vite-plus";

/** One thing to read: a sentence, a name, a label. */
export interface Piece {
  /** What it is called everywhere: "things/shore-haven/text", or "code/ui/ticker/constructor" for one in the code. */
  id: string;
  /** What it says. Whatever the game fills in is a name between braces: "In {left} {they} turns on you". */
  text: string;
  file: string;
  line: number;
  /** Why it has to stay as it is. Without it he can write what he likes. */
  lock?: string;
}

/** How a piece is written where it is found, which says how to write another in its place. */
type Form = "json" | "string" | "template" | "inside" | "html";

/** What a piece is part of, which says how the desk can change it while the game runs. */
type Hold = "value" | "getter" | "element" | "let";

/** Where a piece is in its file. */
export interface Spot {
  start: number;
  end: number;
  form: Form;
  hold: Hold;
  /** The quotation mark around it, where it is part of a plain string. */
  quote?: string;
  /** What stands behind each name between braces. */
  holes: ReadonlyArray<{ name: string; start: number; end: number }>;
}

export type Found = Piece & Spot;

/** A piece of the syntax tree, as the parser makes it. */
export interface Node {
  type: string;
  start: number;
  end: number;
  readonly [name: string]: Field;
}
type Field =
  | string
  | number
  | boolean
  | bigint
  | null
  | undefined
  | Node
  | { readonly raw: string; readonly cooked: string }
  | ReadonlyArray<Field>;

const isNode = (thing: Field | ReturnType<typeof parseSync>["program"]): thing is Node =>
  typeof thing === "object" && thing !== null && "type" in thing && "start" in thing;

/** Everything directly under a node, in order, with the name it goes by there. */
export function* under(node: Node): Generator<readonly [name: string, child: Node]> {
  for (const [name, value] of Object.entries(node)) {
    const all: ReadonlyArray<Field> = Array.isArray(value) ? value : [value];
    for (const each of all) {
      if (isNode(each)) {
        yield [name, each];
      }
    }
  }
}

export function parse(file: string, source: string): Node {
  const { program, errors } = parseSync(file, source);
  if (errors[0]) {
    throw new Error(`${file} could not be read: ${errors[0].message}`);
  }
  if (!isNode(program)) {
    throw new Error(`${file} could not be read.`);
  }
  return program;
}

/** JSON is read as the code it is, so that every string knows where it stands. */
export const parseJson = (file: string, source: string): Node =>
  parse(`${file}.ts`, `(${source}\n)`);

/** What is inside "as const", "satisfies" and brackets. */
export function plain(node: Node): Node {
  const { expression } = node;
  return /^(TSAsExpression|TSSatisfiesExpression|ParenthesizedExpression|TSNonNullExpression)$/.test(
    node.type,
  ) && isNode(expression)
    ? plain(expression)
    : node;
}

export const nodeAt = (node: Node, name: string): Node | null => {
  const found = node[name];
  return isNode(found) ? found : null;
};

/** What a name or a plain string is called. */
export const wordOf = (node: Node | null): string | null =>
  node === null
    ? null
    : node.type === "Identifier" || node.type === "PrivateIdentifier"
      ? String(node["name"])
      : node.type === "Literal" && typeof node["value"] === "string"
        ? node["value"]
        : null;

export const isText = (node: Node): boolean =>
  (node.type === "Literal" && typeof node["value"] === "string") || node.type === "TemplateLiteral";

/** What each thing in a list goes by, the first of these that it has. */
const NAMED = ["id", "thing", "state", "version", "posted", "name"];

export function nameIn(list: Node, i: number): string {
  const [, each] = [...under(list)][i] ?? [];
  const record = each && plain(each);
  if (record?.type === "ObjectExpression") {
    for (const name of NAMED) {
      for (const [, property] of under(record)) {
        const value = nodeAt(property, "value");
        if (wordOf(nodeAt(property, "key")) === name && value && wordOf(value) !== null) {
          return wordOf(value) ?? "";
        }
      }
    }
  }
  return String(i);
}

const childrenOf = (node: Node, name: string): ReadonlyArray<Node> =>
  [...under(node)].flatMap(([each, child]) => (each === name ? [child] : []));

/** A name for what the game fills in, from how the code gets it: `shortMoney(price)` is "price". */
function holeName(node: Node): string {
  const it = plain(node);
  if (it.type === "Identifier") {
    return String(it["name"]);
  }
  if (it.type === "MemberExpression") {
    const [property, object] = [nodeAt(it, "property"), nodeAt(it, "object")];
    return it["computed"] === true && object
      ? holeName(object)
      : property?.type === "Identifier"
        ? String(property["name"])
        : "it";
  }
  if (it.type === "CallExpression") {
    const inner = childrenOf(it, "arguments");
    const callee = nodeAt(it, "callee");
    const own = callee?.type === "MemberExpression" ? nodeAt(callee, "object") : null;
    const from = own && !/^(Math|String)$/.test(wordOf(own) ?? "") ? own : inner.at(-1);
    const name = from ? holeName(from) : "it";
    // What comes out of `gain(state, id)` is a gain, and no id.
    return callee?.type === "Identifier" && /^(it|id|state|def)$/.test(name)
      ? holeName(callee)
      : name;
  }
  return "it";
}

/** Reads a template: what it says, with a name for each thing that is filled in. The same thing has the same name. */
export function readTemplate(node: Node, source: string): Pick<Found, "text" | "holes"> {
  const quasis = childrenOf(node, "quasis");
  const inner = childrenOf(node, "expressions");
  const names = new Map<string, string>();
  const holes = inner.map((each) => {
    const { start, end } = each;
    const code = source.slice(start, end);
    let name = names.get(code);
    if (name === undefined) {
      const wish = holeName(each);
      const taken = new Set(names.values());
      name = wish;
      for (let i = 2; taken.has(name); i++) {
        name = `${wish}${i}`;
      }
      names.set(code, name);
    }
    return { name, start, end };
  });
  const text = quasis
    .map((quasi, i) => {
      const { value } = quasi;
      const words =
        typeof value === "object" && value !== null && "cooked" in value
          ? String(value.cooked)
          : "";
      return words + (holes[i] ? `{${holes[i].name}}` : "");
    })
    .join("");
  return { text, holes };
}

export function lineAt(source: string, at: number): number {
  if (counted.source !== source || counted.at > at) {
    counted = { source, at: 0, line: 1 };
  }
  // Pieces come more or less in order, so it goes on from the last.
  for (
    let i = source.indexOf("\n", counted.at);
    i >= 0 && i < at;
    i = source.indexOf("\n", i + 1)
  ) {
    counted.line += 1;
    counted.at = i + 1;
  }
  return counted.line;
}
let counted = { source: "", at: 0, line: 1 };

/** The names of what is filled in, each once. */
export const holesIn = (text: string): ReadonlyArray<string> => [
  ...new Set([...text.matchAll(/\{(\w+)\}/g)].map(([, name = ""]) => name)),
];

const quoted = (text: string): string => {
  const plainly = JSON.stringify(text);
  const single = text.includes('"') && text.split('"').length > text.split("'").length;
  return single
    ? `'${plainly
        .slice(1, -1)
        .replaceAll(String.raw`\"`, '"')
        .replaceAll("'", String.raw`\'`)}'`
    : plainly;
};

type Part = (start: number, end: number) => string;
/** What stands in place of a piece, and from where, if that is not where the piece begins. */
type Instead = string | { from: number; text: string };

/** The same file with something else in place of some pieces. One may have others inside it: `part` gives any stretch of the file with those already done. */
export function rewritten(
  source: string,
  pieces: ReadonlyArray<Found>,
  instead: (piece: Found, part: Part, before: string) => Instead,
): string {
  const inside = (from: number, to: number, whole?: Found): string => {
    const mine = pieces.filter((each) => each !== whole && each.start >= from && each.end <= to);
    const outer = mine
      .filter(
        ({ start, end }) =>
          !mine.some(
            (each) =>
              (each.start < start && each.end >= end) || (each.start <= start && each.end > end),
          ),
      )
      .toSorted((a, b) => a.start - b.start);
    let [text, at] = ["", from];
    for (const piece of outer) {
      const before = source.slice(at, piece.start);
      const made = instead(piece, (start, end) => inside(start, end, piece), before);
      const it = typeof made === "string" ? { from: piece.start, text: made } : made;
      text += source.slice(at, it.from) + it.text;
      at = piece.end;
    }
    return text + source.slice(at, to);
  };
  return inside(0, source.length);
}

const at = (node: Node, start: number, end: number): Node | null => {
  for (const [, child] of under(node)) {
    if (child.start <= start && child.end >= end) {
      return at(child, start, end) ?? (child.type === "ObjectExpression" ? child : null);
    }
  }
  return null;
};

/** Where the record that a piece is part of begins and ends, and the same record with other values. One that is undefined is left out. */
export function recordAround(
  file: string,
  source: string,
  { start, end }: Pick<Spot, "start" | "end">,
  change: (
    keys: ReadonlySet<string>,
  ) => Readonly<Record<string, string | number | boolean | undefined>>,
): { start: number; end: number; text: string } | null {
  const json = file.endsWith(".json");
  // parseJson puts a bracket before the file.
  const off = json ? 1 : 0;
  const record = at(json ? parseJson(file, source) : parse(file, source), start + off, end + off);
  if (!record) {
    return null;
  }
  const fields = [...under(record)].map(([, each]) => ({
    key: wordOf(nodeAt(each, "key")) ?? "",
    text: source.slice(each.start - off, each.end - off),
  }));
  const values = change(new Set(fields.map(({ key }) => key)));
  const write = (key: string, value: unknown): string =>
    `${json ? JSON.stringify(key) : key}: ${JSON.stringify(value)}`;
  const kept = fields.flatMap(({ key, text }) =>
    !(key in values) ? [text] : values[key] === undefined ? [] : [write(key, values[key])],
  );
  const added = Object.entries(values).flatMap(([key, value]) =>
    value === undefined || fields.some((each) => each.key === key) ? [] : [write(key, value)],
  );
  const from = record.start - off;
  const margin = /[^\n]*$/.exec(source.slice(0, from))?.[0].match(/^\s*/)?.[0] ?? "";
  const lines = [...kept, ...added].map((each) => `${margin}  ${each}`).join(",\n");
  return {
    start: from,
    end: record.end - off,
    text: `{\n${lines}${json ? "" : ","}\n${margin}}`,
  };
}

/** What a stretch of HTML says once a browser has read it. */
export const fromHtml = (html: string): string =>
  html.replaceAll("&lt;", "<").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const toHtml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

const inTemplate = (words: string): string =>
  words
    .replaceAll("\\", String.raw`\\`)
    .replaceAll("`", "\\`")
    .replaceAll("${", "\\${");

/** Writes new words the way the old ones were written in the file. */
export function written(
  { form, holes, start, end, quote }: Spot,
  text: string,
  part: Part,
): string {
  switch (form) {
    case "json":
      return JSON.stringify(text);
    case "string":
      return quoted(text);
    case "inside":
      return quote === undefined
        ? inTemplate(toHtml(text))
        : toHtml(text)
            .replaceAll("\\", String.raw`\\`)
            .replaceAll(quote, `\\${quote}`);
    case "html":
      return toHtml(text);
    case "template": {
      const parts = text.split(/\{(\w+)\}/g);
      const inner = parts.map((each, i) => {
        if (i % 2 === 0) {
          return inTemplate(each);
        }
        const hole = holes.find(({ name }) => name === each);
        return hole ? `\${${part(hole.start, hole.end)}}` : `{${each}}`;
      });
      return `\`${inner.join("")}\``;
    }
  }
  throw new Error(`Nothing at ${start} to ${end} can be written.`);
}
