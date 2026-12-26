// Checks what the website needs from every game: game.json, and a built dist/index.html with no
// address that starts at the root of a site, because the website decides where a game is served.
// Given the names of some games, it checks those alone.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const CONTROLS = new Set(["keyboard", "mouse", "touch"]);
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const files = execFileSync("git", ["ls-files", "games"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const only = process.argv.slice(2);
const folders = [...new Set(files.map((file) => file.split("/").slice(0, 2).join("/")))].filter(
  (folder) => only.length === 0 || only.includes(basename(folder)),
);
const undated = [];

function check(folder) {
  const slug = basename(folder);
  if (!existsSync(`${folder}/package.json`)) {
    return ["has no package.json"];
  }
  const { name, scripts = {} } = read(`${folder}/package.json`);
  const named = name === slug ? [] : [`is a package called ${name}. Name it after its folder`];
  // A folder with nothing but a manifest is a game nobody has started.
  if (files.filter((file) => file.startsWith(`${folder}/`)).length === 1) {
    return named;
  }
  if (!scripts.build) {
    return [...named, "has no build script"];
  }
  if (!existsSync(`${folder}/game.json`)) {
    return [...named, "has no game.json"];
  }
  const game = read(`${folder}/game.json`);
  if (game.published === null) {
    undated.push(slug);
  }
  const page = `${folder}/dist/index.html`;
  const html = existsSync(page) ? readFileSync(page, "utf8") : null;
  const [rooted] = html?.match(/\s(?:src|href)=["']?\/(?!\/)[^\s"'>]*/) ?? [];
  const rules = [
    [game.slug === slug, "needs its folder name as the slug in game.json"],
    [isText(game.title) && isText(game.description), "needs a title and a description"],
    [
      game.published === null || isDate(game.published),
      "needs a YYYY-MM-DD published date or null",
    ],
    [["modern", "archive"].includes(game.era), "needs modern or archive as its era"],
    [
      Array.isArray(game.controls) &&
        game.controls.length > 0 &&
        game.controls.every((control) => CONTROLS.has(control)),
      `needs controls from ${[...CONTROLS].join(", ")}`,
    ],
    [
      game.stage === undefined || game.stage === "alpha",
      "needs alpha as its stage, or no stage at all",
    ],
    [html !== null, "did not build dist/index.html"],
    [!rooted, `is tied to one address by ${rooted?.trim()}`],
  ];
  return [...named, ...rules.flatMap(([ok, problem]) => (ok ? [] : [problem]))];
}

const problems = folders.flatMap((folder) => check(folder).map((text) => `${folder} ${text}`));
if (problems.length > 0) {
  throw new Error(problems.join("\n"));
}
process.stdout.write(`${folders.length} games checked\n`);
if (undated.length > 0) {
  process.stdout.write(`No publication date yet: ${undated.join(", ")}\n`);
}
