// Decides what a change needs checked, as two lines for ci.yml: the command for the lint job and the
// list of test jobs. A game is checked and tested when its own files or what it installs changed,
// and every game is when something they all share did. The website and Markdown need no tests.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";

/** Browser tests that are slow enough to share out between this many jobs. */
const BROWSER_GROUPS = { "tmm-2": 3 };
/** Games made with other games' files. */
const BORROWS = {
  "downbeat-live": ["downbeat", "downbeat-training"],
  "downbeat-training": ["downbeat-live"],
};
/** Shared files that only the lint job reads, so no game's tests can tell that they changed. */
const LINT_ONLY = new Set(["vite.config.ts", ".github/check-games.mjs"]);
/** The parts of pnpm-lock.yaml that say what each package installs. The rest is shared. */
const LOCKED = new Set(["catalogs", "overrides", "importers", "packages", "snapshots"]);
/** The parts of pnpm-workspace.yaml that only choose versions, which the lockfile then records. */
const VERSIONS = new Set(["catalog", "catalogs", "overrides"]);

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 2 ** 26,
    stdio: ["ignore", "pipe", "ignore"],
  });
const lines = (text) => text.split("\n").filter(Boolean);
const unquoted = (text) => text.replace(/^(['"])(.*)\1$/, "$2");

/** Reads the YAML that pnpm writes: maps within maps down to plain values, which is all it uses. */
function yaml(text) {
  const root = {};
  const open = [{ indent: -1, map: root }];
  for (const line of text.split("\n")) {
    const entry = line.trim();
    if (entry === "" || entry.startsWith("#")) {
      continue;
    }
    const indent = line.search(/\S/);
    while (open.at(-1).indent >= indent) {
      open.pop();
    }
    const [, key, value] = entry.match(/^('[^']*'|"[^"]*"|.+?)(?:: (.*)|:)?$/);
    const map = value === undefined || value === "{}" ? {} : undefined;
    open.at(-1).map[unquoted(key)] = map ?? unquoted(value);
    if (map) {
      open.push({ indent, map });
    }
  }
  return root;
}

/** One of pnpm's files without some of its parts, as text to compare. */
const without = (parts, map) =>
  JSON.stringify(Object.entries(map).filter(([key]) => !parts.has(key)));

/** A lockfile's entry for one package, with every package that entry leads to. */
function installs(lock, importer) {
  const found = new Map();
  const follow = (dependencies = {}) => {
    for (const [name, to] of Object.entries(dependencies)) {
      const version = to.version ?? to;
      const key = [`${name}@${version}`, version].find((key) => lock.snapshots?.[key]);
      if (key && !found.has(key)) {
        const snapshot = lock.snapshots[key];
        found.set(key, [snapshot, lock.packages?.[key.replace(/\(.*/, "")]]);
        follow(snapshot.dependencies);
        follow(snapshot.optionalDependencies);
      }
    }
  };
  const entry = lock.importers?.[importer] ?? {};
  follow(entry.dependencies);
  follow(entry.devDependencies);
  follow(entry.optionalDependencies);
  return JSON.stringify([entry, ...found]);
}

/** The packages that install something else after a lockfile change, by their folders. */
function reinstalled(before, after) {
  const [was, is] = [before, after].map((text) => {
    // The lockfile ends with the workspace's own document. pnpm's version is in the one before it.
    const documents = text.split(/^---$/m);
    const lock = yaml(documents.pop());
    return { lock, shared: documents.join() + without(LOCKED, lock) };
  });
  if (was.shared !== is.shared) {
    return ["."];
  }
  const importers = Object.keys({ ...was.lock.importers, ...is.lock.importers });
  return importers.filter(
    (importer) => installs(was.lock, importer) !== installs(is.lock, importer),
  );
}

const games = lines(git("ls-files", ":(glob)games/*/package.json"))
  .map(dirname)
  .map((folder) => ({ folder, name: basename(folder) }));
const owner = (path) =>
  games.find(({ folder }) => `${path}/`.startsWith(`${folder}/`))?.name ?? "shared";

const [base] = process.argv.slice(2);
const before = (file) => {
  try {
    return git("show", `${base}:${file}`);
  } catch {
    return "";
  }
};
const after = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");

/** The games that changed, and "shared" for what they all rest on. */
const changed = new Set();
/** What else changed that is only formatted: the website, Markdown and the like. */
const formatted = new Set();
let lintEverything = false;
for (const file of lines(git("diff", "--name-only", "--no-renames", base, "HEAD"))) {
  if (file.startsWith("site/")) {
    formatted.add("site");
  } else if (file.endsWith(".md") || file === ".github/workflows/site.yml") {
    formatted.add(file);
  } else if (file === "pnpm-lock.yaml") {
    reinstalled(before(file), after(file)).forEach((folder) => changed.add(owner(folder)));
  } else if (
    file === "pnpm-workspace.yaml" &&
    without(VERSIONS, yaml(before(file))) === without(VERSIONS, yaml(after(file)))
  ) {
    // Only versions changed, and the lockfile says which games those reach.
    formatted.add(file);
  } else if (LINT_ONLY.has(file)) {
    lintEverything = true;
  } else {
    changed.add(owner(file));
  }
}
const needed = games.filter(
  ({ name }) =>
    changed.has("shared") ||
    changed.has(name) ||
    BORROWS[name]?.some((other) => changed.has(other)),
);

/** A name or a path as one word of a shell command. */
const word = (text) =>
  /^[\w@./-]+$/.test(text) ? text : `'${text.replaceAll("'", String.raw`'\''`)}'`;
const names = needed.map(({ name }) => word(name));
const only = names.map((name) => `--filter ${name}`).join(" ");
const targets = [
  ...needed.map(({ folder }) => folder),
  ...[...formatted].filter((path) => existsSync(path) && !names.includes(owner(path))),
].map(word);
const lint =
  changed.has("shared") || lintEverything
    ? ["pnpm ready", "pnpm -r run check"]
    : [
        targets.length > 0 &&
          `pnpm exec vp check --no-error-on-unmatched-pattern -- ${targets.join(" ")}`,
        ...(needed.length > 0
          ? [
              `pnpm ${only} run --if-present build`,
              `node .github/check-games.mjs ${names.join(" ")}`,
              `pnpm ${only} run --if-present check`,
            ]
          : []),
      ].filter(Boolean);

const jobs = needed.flatMap(({ folder, name }) => {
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
process.stdout.write(`lint=${lint.join(" && ")}\njobs=${JSON.stringify(jobs)}\n`);
