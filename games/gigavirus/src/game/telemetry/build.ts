import { execSync } from "node:child_process";

function git(command: string): string {
  return execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

/**
 * The short git sha of the checkout being built, with "-dirty" when the package
 * has uncommitted changes. vite.config.ts calls it at build time, in Node; the
 * game never imports this file.
 */
export function gitBuild(): string {
  try {
    const sha = git("git rev-parse --short=7 HEAD");
    return git("git status --porcelain -- .") === "" ? sha : `${sha}-dirty`;
  } catch {
    return "unknown";
  }
}
