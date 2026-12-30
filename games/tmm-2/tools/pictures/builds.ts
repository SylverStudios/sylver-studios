import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite-plus";
import { Mistake } from "../command.ts";

const GAME = fileURLToPath(new URL("../..", import.meta.url));
/** Where everything goes that these commands make. Git leaves it out. */
export const OUT = join(GAME, "tools/out");

const git = (...args: ReadonlyArray<string>): string =>
  execFileSync("git", args, {
    cwd: GAME,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

async function make(root: string, outDir: string): Promise<string> {
  await build({
    root,
    configFile: join(root, "vite.config.ts"),
    logLevel: "error",
    build: { outDir, emptyOutDir: true },
  });
  return outDir;
}

/** Builds the game as it is in this folder now. */
export const buildHere = (): Promise<string> => make(GAME, join(OUT, "builds/here"));

export interface Commit {
  sha: string;
  /** What it is called, for a sheet. */
  title: string;
}

/** A commit by any name git knows. "main" is what is live, and not whatever was last checked out here. */
export function commitOf(name: string): Commit {
  for (const each of name === "main" ? ["origin/main", "main"] : [name]) {
    try {
      const [sha = "", title = ""] = git("log", "-1", "--format=%H%n%h %s", each, "--").split("\n");
      return { sha, title };
    } catch {
      // Perhaps the next one is there.
    }
  }
  throw new Mistake(`Git knows no commit called "${name}". Fetch it first, or give another.`);
}

/** Builds the game as it was in a commit, once. It uses what is installed here now. */
export async function buildOf(sha: string): Promise<string> {
  const built = join(OUT, "builds", sha.slice(0, 12));
  if (existsSync(join(built, "index.html"))) {
    return built;
  }
  const source = join(OUT, "source", sha.slice(0, 12));
  rmSync(source, { recursive: true, force: true });
  mkdirSync(source, { recursive: true });
  const files = execFileSync("git", ["archive", `${sha}:${git("rev-parse", "--show-prefix")}`], {
    cwd: git("rev-parse", "--show-toplevel"),
    maxBuffer: 2 ** 30,
  });
  execFileSync("tar", ["-x", "-C", source], { input: files });
  symlinkSync(join(GAME, "node_modules"), join(source, "node_modules"));
  await make(source, built);
  rmSync(source, { recursive: true, force: true });
  return built;
}
