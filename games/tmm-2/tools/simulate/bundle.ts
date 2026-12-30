import { mkdtemp } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { build, parseSync } from "vite-plus";
import type { Plugin } from "vite-plus";
import { Mistake } from "../command.ts";
import type { Changes } from "./changes.ts";
import { REMEMBERED } from "./memory.ts";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const SRC = fileURLToPath(new URL("../../src", import.meta.url));

/** A slower game than today's may take one of them longer than the pacing test allows. */
const ALWAYS: Changes = { "playtest/player.ts": { TOO_LONG: 12 * 60 * 60 } };

interface Declared {
  /** The function or the value itself, without its name. */
  from: number;
  to: number;
  /** What comes before it and has to go: "function name" becomes "const name = function name". */
  statement: number | null;
}

/** Where a file declares each function and each constant of its own. */
function declaredIn(file: string, code: string): ReadonlyMap<string, Declared> {
  const { program } = parseSync(file, code);
  return new Map(
    program.body.flatMap((statement): Array<[string, Declared]> => {
      const inner = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (inner?.type === "FunctionDeclaration" && inner.id) {
        return [[inner.id.name, { from: inner.start, to: inner.end, statement: inner.start }]];
      }
      return inner?.type === "VariableDeclaration"
        ? inner.declarations.flatMap(({ id, init }): Array<[string, Declared]> =>
            id.type === "Identifier" && init
              ? [[id.name, { from: init.start, to: init.end, statement: null }]]
              : [],
          )
        : [];
    }),
  );
}

/** Puts something round what the game's files declare, on the way into the bundle. The files stay as they are. */
function wraps(changes: Changes, remembers: boolean, unknown: (what: string) => void): Plugin {
  const wrapped = (file: string): Array<[name: string, before: string, after: string]> => [
    ...Object.entries(changes[file] ?? {}).map(([name, change]): [string, string, string] => [
      name,
      "__changed((",
      `), ${JSON.stringify(change)}, ${JSON.stringify(`${name} in ${file}`)})`,
    ]),
    ...(remembers
      ? (Object.entries(REMEMBERED)
          .find(([name]) => name === file)
          ?.slice(1) ?? [])
      : []
    )
      .flatMap((keys) => Object.keys(keys))
      .map((name): [string, string, string] => [
        name,
        `__remember("${name} in ${file}", (`,
        `), __REMEMBERED["${file}"]["${name}"])`,
      ]),
    ...(file === "mechanics/works/offers.ts"
      ? [["take", "__watched((", "))"] as [string, string, string]]
      : []),
  ];
  const helpers = [
    ["changes", "changed as __changed"],
    ["memory", "remember as __remember, REMEMBERED as __REMEMBERED"],
    ["watched", "watched as __watched"],
  ].map(([file, what]) => `import { ${what} } from ${JSON.stringify(join(HERE, `${file}.ts`))};`);
  return {
    name: "simulate",
    enforce: "pre",
    transform(code, id) {
      const file = relative(SRC, id);
      const all = wrapped(file);
      if (all.length === 0) {
        return null;
      }
      const declared = declaredIn(id, code);
      const edits = all.map(([name, before, after]) => {
        const found = declared.get(name);
        if (!found) {
          const what = `src/${file} declares no ${name}.`;
          unknown(what);
          throw new Error(what);
        }
        const { from, to, statement } = found;
        const [head, tail] = statement === null ? ["", ""] : [`const ${name} = `, ";"];
        return { from, to, head: head + before, tail: after + tail };
      });
      const out = edits
        .toSorted((a, b) => b.from - a.from)
        .reduce(
          (text, { from, to, head, tail }) =>
            text.slice(0, from) + head + text.slice(from, to) + tail + text.slice(to),
          code,
        );
      return { code: `${out}\n${helpers.join("\n")}`, map: null };
    },
  };
}

/** Bundles something that plays by the game's rules for Node, and says where the bundle is. */
export async function bundle(
  entry: string,
  into: string,
  { changes = {}, remembers = true }: { changes?: Changes; remembers?: boolean } = {},
): Promise<string> {
  const outDir = await mkdtemp(join(into, "simulate-"));
  let mistake: string | null = null;
  const bundled = build({
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    define: { PLAYTEST: "false", SIMULATED: "true", MEMORY: String(remembers) },
    plugins: [
      wraps({ ...changes, ...ALWAYS }, remembers, (what) => {
        mistake = what;
      }),
    ],
    ssr: { noExternal: true },
    build: { ssr: entry, outDir, minify: false, target: "node22" },
  });
  await bundled.catch((error: unknown) => {
    throw mistake === null ? error : new Mistake(mistake);
  });
  return join(outDir, basename(entry).replace(".ts", ".js"));
}
