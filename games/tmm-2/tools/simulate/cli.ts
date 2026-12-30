// pnpm simulate: plays whole games against the balance of today, or against a file of changed numbers.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  array,
  boolean,
  lazy,
  number,
  parseJson,
  pipe,
  record,
  safeParse,
  string,
  union,
} from "valibot";
import type { GenericSchema } from "valibot";
import { count, Mistake, names, pick, print, progress, read, start, took } from "../command.ts";
import about from "../../package.json" with { type: "json" };
import { PLAYER_IDS } from "./roster.ts";
import type { PlayerId } from "./roster.ts";
import type { Change } from "./changes.ts";
import { simulate } from "./simulate.ts";
import type { Changes, Game } from "./simulate.ts";
import { cast, compare, gaps, report } from "./table.ts";

const HELP = `Plays whole games by simulation, and prints how long they take and how they feel.

  pnpm simulate                               every player, ten seeds, today's numbers
  pnpm simulate --seeds 3 --players good,grabs
  pnpm simulate --numbers slower.json         today, then the changed numbers, then the difference

Options
  --seeds <n>        how many games each player plays (10)
  --players <a,b>    who plays, or "all" (all)
  --numbers <file>   changed numbers, as JSON: { "<file under src>": { "<constant>": <change> } }
  --out <file>       where the raw figures go (tools/out/simulate.json)
  --jobs <n>         games at a time (one for each processor)
  --check            works everything out again without its memory, and fails if anything differs. Slow

Players
${cast()}

A file of changed numbers
  { "mechanics/works/balance.ts": { "MORE": { "grows": 1.2 },
                                    "PLAYED": { "*": { "payback": "x2" }, "casinos": { "fame": 10 } } } }
  "x2" is twice as much, "*" is every item of a list, and a name is the item with that id.
`;

const CHANGE: GenericSchema<Change> = lazy(() =>
  union([number(), string(), boolean(), array(CHANGE), record(string(), CHANGE)]),
);
const CHANGES = pipe(string(), parseJson(), record(string(), record(string(), CHANGE)));

function readChanges(path: string): Changes {
  if (!existsSync(path)) {
    throw new Mistake(`There is no file ${path}.`);
  }
  const found = safeParse(CHANGES, readFileSync(path, "utf8"));
  if (!found.success) {
    const [{ message }] = found.issues;
    throw new Mistake(`${path} is no file of changed numbers. ${message}. Try --help for one.`);
  }
  return found.output;
}

const raw = (games: ReadonlyArray<Game>) => ({ games, gaps: gaps(games) });

void start(async () => {
  const { values } = read(
    {
      seeds: { type: "string", default: "10" },
      players: { type: "string", default: "all" },
      numbers: { type: "string" },
      out: { type: "string", default: "tools/out/simulate.json" },
      jobs: { type: "string" },
      check: { type: "boolean", default: false },
    },
    HELP,
  );
  const players: ReadonlyArray<PlayerId> =
    values.players === "all" ? PLAYER_IDS : pick("player", names(values.players), PLAYER_IDS);
  const seeds = Array.from({ length: count("seeds", values.seeds) }, (_, i) => i + 1);
  const jobs = values.jobs === undefined ? {} : { jobs: count("jobs", values.jobs) };
  const changes = values.numbers === undefined ? null : readChanges(values.numbers);
  const play = async (title: string, more: { changes?: Changes; remembers?: boolean } = {}) => {
    const from = performance.now();
    const { show, end } = progress(`${title}: game `);
    const played = (_: Game, done: number, all: number): void => show(done, all);
    const games = await simulate({ players, seeds, ...jobs, ...more, played });
    end();
    const line = `${title}: ${games.length} games, seeds 1 to ${seeds.length}`;
    print(`${line}, in ${took(performance.now() - from)}`);
    return games;
  };
  // First, because they may not fit.
  const changed = changes && (await play(`CHANGED by ${values.numbers}`, { changes }));
  const today = await play(`TODAY, version ${about.version}`);
  if (values.check) {
    const slow = await play("WITHOUT MEMORY", { remembers: false });
    if (JSON.stringify(slow) !== JSON.stringify(today)) {
      throw new Mistake(
        "The games are not the same without the memory. Look in tools/simulate/memory.ts.",
      );
    }
    print("Every game is the same.");
  }
  print(`\n${changed ? "==== TODAY ====\n\n" : ""}${report(today)}`);
  if (changed) {
    print(`\n==== CHANGED ====\n\n${report(changed)}\n\n${compare(today, changed)}`);
  }
  const out = resolve(values.out);
  mkdirSync(dirname(out), { recursive: true });
  const all = {
    version: about.version,
    changes,
    today: raw(today),
    ...(changed && { changed: raw(changed) }),
  };
  writeFileSync(out, `${JSON.stringify(all, null, 1)}\n`);
  print(`\nRaw figures: ${out}`);
});
