import { parseArgs } from "node:util";
import type { ParseArgsOptionsConfig } from "node:util";

/** Something the person at the keyboard got wrong. They see the sentence and not where it was thrown. */
export class Mistake extends Error {
  override name = "Mistake";
}

/** What an error says, in one line. */
export const reason = (error: unknown): string =>
  String(error)
    .replace(/^\w*(Error|Mistake): /, "")
    .split("\n")[0] ?? "";

/** Tells whoever waits how far it is: in place in a terminal, and a line now and then where there is none. */
export function progress(what: string) {
  const { stderr } = process;
  let last = performance.now();
  return {
    show: (done: number, all: number): void => {
      const line = `${what}${done} of ${all}`;
      if (stderr.isTTY) {
        stderr.write(`\r${line} `);
      } else if (performance.now() - last > 20_000) {
        last = performance.now();
        stderr.write(`${line}\n`);
      }
    },
    end: (): void => void (stderr.isTTY && stderr.write("\r\u001B[K")),
  };
}

export const print = (line = ""): void => void process.stdout.write(`${line}\n`);

/** Reads what comes after the command, and says what it knows when it is given something else. */
export function read<const O extends ParseArgsOptionsConfig>(options: O, help: string) {
  try {
    const found = parseArgs({
      // pnpm hands over the "--" that somebody may put before the options.
      args: process.argv.slice(2).filter((each) => each !== "--"),
      options: { ...options, help: { type: "boolean", short: "h" } },
      allowPositionals: true,
    });
    if ("help" in found.values && found.values.help) {
      print(help);
      process.exit(0);
    }
    return found;
  } catch (error) {
    throw new Mistake(`${reason(error).split(". ")[0]}. Try --help.`);
  }
}

/** What everything in a list is called. */
export const idsOf = <T extends object>(all: T): ReadonlyArray<Extract<keyof T, string>> =>
  Object.keys(all).filter((id): id is Extract<keyof T, string> => id in all);

/** Every one of the `asked` names that there is, or a mistake that lists them. */
export function pick<T extends string>(
  what: string,
  asked: ReadonlyArray<string>,
  known: ReadonlyArray<T>,
): ReadonlyArray<T> {
  for (const each of asked) {
    if (!known.some((name) => name === each)) {
      throw new Mistake(`There is no ${what} called "${each}". There is ${known.join(", ")}.`);
    }
  }
  return known.filter((name) => asked.includes(name));
}

/** The names that were asked for, where "era-*" is every one that begins with era-. All of them if there are none. */
export function matching<T extends string>(
  what: string,
  asked: ReadonlyArray<string>,
  known: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const found = new Set(
    asked.flatMap((each) => {
      const fits = each.endsWith("*")
        ? known.filter((name) => name.startsWith(each.slice(0, -1)))
        : pick(what, [each], known);
      if (fits.length === 0) {
        throw new Mistake(`No ${what} begins with ${each.slice(0, -1)}.`);
      }
      return fits;
    }),
  );
  return asked.length === 0 ? known : known.filter((name) => found.has(name));
}

/** So many milliseconds, for people. */
export const took = (ms: number): string =>
  ms < 60_000
    ? `${(ms / 1000).toFixed(1)} s`
    : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;

/** A whole number above nothing, or a mistake. */
export function count(name: string, text: string): number {
  const found = Number(text);
  if (!Number.isInteger(found) || found < 1) {
    throw new Mistake(`--${name} takes a whole number from 1 up, not "${text}".`);
  }
  return found;
}

export const names = (text = ""): ReadonlyArray<string> =>
  text
    .split(",")
    .map((each) => each.trim())
    .filter(Boolean);

/** Runs a command, and prints a mistake as one plain line. */
export async function start(command: () => Promise<void>): Promise<void> {
  try {
    await command();
  } catch (error) {
    console.error(String(error).startsWith("Mistake: ") ? reason(error) : error);
    process.exitCode = 1;
  }
}
