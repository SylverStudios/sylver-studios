// Decides which tests a change needs, as a list of jobs for ci.yml. A game's tests run when its own
// files changed. A change to anything the games share runs them all, and the website is not shared.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";

/** Browser tests that are slow enough to share out between this many jobs. */
const BROWSER_GROUPS = { "tmm-2": 3 };
/** Games made with another game's files. */
const BORROWS = { "downbeat-live": "downbeat" };

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);

const games = git("ls-files", ":(glob)games/*/package.json")
  .map(dirname)
  .map((folder) => ({ folder, name: basename(folder) }));

const [base] = process.argv.slice(2);
const files = git("diff", "--name-only", "--no-renames", base, "HEAD").filter(
  (file) => !file.endsWith(".md") && !file.startsWith("site/"),
);
const changed = new Set(
  files.map((file) => games.find(({ folder }) => file.startsWith(`${folder}/`))?.name ?? "shared"),
);
const needed = ({ name }) =>
  changed.has("shared") || changed.has(name) || changed.has(BORROWS[name]);

const jobs = games.filter(needed).flatMap(({ folder, name }) => {
  const { scripts = {} } = JSON.parse(readFileSync(`${folder}/package.json`, "utf8"));
  const unit = scripts.test && `pnpm --filter ${name} test`;
  const browser = scripts["test:browser"] && `pnpm --filter ${name} run test:browser`;
  const groups = BROWSER_GROUPS[name];
  if (!groups) {
    const run = [unit, browser].filter(Boolean).join(" && ");
    return run ? [{ name, run }] : [];
  }
  return [
    { name: `${name} unit`, run: unit },
    ...Array.from({ length: groups }, (_, i) => ({
      name: `${name} browser ${i + 1}`,
      run: browser,
      group: `${i + 1}/${groups}`,
    })),
  ];
});
process.stdout.write(JSON.stringify(jobs));
