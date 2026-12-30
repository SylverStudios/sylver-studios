import {
  isText,
  lineAt,
  nodeAt,
  parse,
  plain,
  readTemplate,
  under,
  wordOf,
  fromHtml,
} from "./reader.ts";
import type { Found, Node } from "./reader.ts";
import { LOCKS, NAMED, NOT_COPY, REAL } from "./fields.ts";

/** What is asked for by name, and never read by anybody. */
const CALLS =
  /^(play|speak|prepare|layer|split|replace|replaceAll|startsWith|endsWith|includes|indexOf|lastIndexOf|has|get|on|once|off|setTexture|setFont|matchMedia|toLocaleString|padStart|querySelector|querySelectorAll|addEventListener|removeEventListener|getContext|createCanvas|exists|addColorStop|move|flip|bump|add_|image|sprite|nineslice|tileSprite|Error|RegExp|error|setAttribute|ListFormat|NumberFormat|event)$/;
/** The names of movements, of poses, of keys and of things in the code. */
const NAMES =
  /^((Quad|Back|Cubic|Sine|Bounce|Elastic)\.\w+|Linear|Arrow\w+|Escape|Enter|[a-z]+([A-Z][a-z]+)+|https?:.*|\[data-.*)$/;
const CSS = /^\s*(\.[\w-]+|rgba?\()/;
const LETTERS = /[A-Za-z]/;
const LONE = /^[A-Za-z]$/;
const SAID = /[A-Z]|[A-Za-z] | [A-Za-z]/;

/** Whether text would mean something to a player. A bare word in small letters is a name in the code, unless it is dropped into a sentence. */
const looksSaid = (text: string, inSentence: boolean): boolean => {
  const own = text.replaceAll(/\{\w+\}/g, "");
  return (
    LETTERS.test(own) &&
    !LONE.test(text) &&
    !NAMES.test(text) &&
    !CSS.test(text) &&
    (SAID.test(own) || (inSentence && own.trim().length > 2))
  );
};

const calleeOf = (node: Node): string => {
  const callee = nodeAt(node, "callee");
  return (
    wordOf(callee?.type === "MemberExpression" ? nodeAt(callee, "property") : callee) ??
    (callee ? calleeOf(callee) : "")
  );
};

const blank = (part: string): string => " ".repeat(part.length);

/** The words between the tags of a bit of HTML, but for what is filled in. */
function* inHtml(source: string, { start, end }: Node): Generator<{ start: number; end: number }> {
  const code = source.slice(start, end);
  // Whatever is filled in, however many braces it has, ends one run of words and begins another.
  let words = code.replaceAll(/<style>[\s\S]*?<\/style>/g, (part) => `<${blank(part).slice(2)}>`);
  for (let from = words.indexOf("${"); from >= 0; from = words.indexOf("${", from)) {
    let [at, deep] = [from + 2, 1];
    for (; deep > 0; at++) {
      deep += words[at] === "{" ? 1 : words[at] === "}" ? -1 : 0;
    }
    words = `${words.slice(0, from)}<${blank(words.slice(from + 2, at))}>${words.slice(at)}`;
  }
  for (const { 1: run = "", index } of words.matchAll(/>([^<>]*)(?=<)/g)) {
    if (LETTERS.test(run)) {
      const from = start + index + 1 + (run.length - run.trimStart().length);
      yield { start: from, end: from + run.trim().length };
    }
  }
}

const FUNCTION = /Function|MethodDefinition/;

/** Reads everything that the code of the game says. */
export function readCode(file: string, source: string): Array<Found> {
  const module = file.replace(/^src\//, "").replace(/\.ts$/, "");
  const root = parse(file, source);
  const found: Array<Found> = [];
  /** Words that the code also goes by: compared with, or the name of something. */
  const known = new Set<string>();

  const survey = (node: Node, parent: Node | null, name: string): void => {
    const word = node.type === "Literal" ? wordOf(node) : null;
    const compared =
      parent?.type === "SwitchCase" ||
      (parent?.type === "BinaryExpression" && String(parent["operator"]).includes("="));
    if (word !== null && (compared || parent?.type === "TSLiteralType")) {
      known.add(word);
    }
    const key = parent?.type === "Property" && name === "key" ? wordOf(node) : null;
    // What is in capitals and also the name of something is looked up by it.
    if (key !== null && key === key.toUpperCase()) {
      known.add(key);
    }
    for (const [each, child] of under(node)) {
      survey(child, node, each);
    }
  };
  survey(root, null, "");

  interface Around {
    path: ReadonlyArray<string>;
    parent: Node;
    /** What it is called there. */
    name: string;
    /** Inside something that runs, rather than what is made once as the game loads. */
    runs: boolean;
    inSentence: boolean;
  }

  const holdOf = (node: Node, { parent, name, runs }: Around): Found["hold"] => {
    if (runs) {
      return "value";
    }
    if (parent.type === "Property" && name === "value" && parent["computed"] !== true) {
      return "getter";
    }
    if (parent.type === "ArrayExpression") {
      return "element";
    }
    return parent.type === "VariableDeclarator" && node === parent["init"] ? "let" : "value";
  };

  const visit = (node: Node, around: Around): void => {
    const { path, name, runs, inSentence } = around;
    if (/^(Import|TS(?!As|Satisfies|NonNull)|ExportAll)/.test(node.type)) {
      return;
    }
    if (isText(node) && name !== "key" && name !== "property") {
      const { text, holes } =
        node.type === "Literal"
          ? { text: wordOf(node) ?? "", holes: [] }
          : readTemplate(node, source);
      const at = { file, line: lineAt(source, node.start) };
      const id = ["code", module, ...path].join("/");
      if (/<\w+[^>]*>/.test(text)) {
        for (const { start, end } of inHtml(source, node)) {
          const words = source.slice(start, end);
          const quote = node.type === "Literal" ? { quote: source.charAt(node.start) } : {};
          found.push({
            id,
            text: fromHtml(words.replaceAll(/\\(.)/g, "$1")),
            ...at,
            start,
            end,
            form: "inside",
            hold: "value",
            holes: [],
            ...quote,
          });
        }
      } else if (looksSaid(text, inSentence) || NAMED.some((name) => id.startsWith(name))) {
        const why =
          known.has(text) || NAMED.some((name) => id.startsWith(name))
            ? LOCKS.key
            : REAL.find(([name]) => id.startsWith(name))?.[1];
        const lock = why === undefined ? {} : { lock: why };
        const form = node.type === "Literal" ? "string" : "template";
        const { start, end } = node;
        found.push({
          id,
          text,
          ...at,
          ...lock,
          start,
          end,
          form,
          hold: holdOf(node, around),
          holes,
        });
      }
    }
    if (/^(BinaryExpression)$/.test(node.type) && String(node["operator"]).includes("=")) {
      return;
    }
    const deaf =
      (node.type === "CallExpression" || node.type === "NewExpression") &&
      CALLS.test(calleeOf(node));
    const own =
      node.type === "Property" ||
      node.type === "PropertyDefinition" ||
      node.type === "MethodDefinition"
        ? wordOf(nodeAt(node, "key"))
        : node.type === "VariableDeclarator" || /^(Function|Class)Declaration$/.test(node.type)
          ? wordOf(nodeAt(node, "id"))
          : null;
    const inner = {
      path: own === null ? path : [...path, own],
      parent: node,
      runs: runs || FUNCTION.test(node.type) || node.type.startsWith("Class"),
      inSentence:
        node.type === "TemplateLiteral" ||
        (inSentence && /^(Conditional|Logical)Expression$/.test(node.type)),
    };
    for (const [each, child] of under(node)) {
      const skipped =
        (node.type === "SwitchCase" && each === "test") ||
        (deaf && each === "arguments" && isText(plain(child)));
      if (!skipped) {
        visit(child, { ...inner, name: each });
      }
    }
  };
  visit(root, { path: [], parent: root, name: "", runs: false, inSentence: false });
  return found.filter(({ id }) => !Object.keys(NOT_COPY).some((not) => id.startsWith(not)));
}
