// Checks what the website needs from every game: game.json, the pictures it names, and a built
// dist/index.html with no address that starts at the root of a site, because the website decides
// where a game is served. Given the names of some games, it checks those alone.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, isAbsolute, normalize } from "node:path";

const CONTROLS = new Set(["keyboard", "mouse", "touch"]);
/** What a game may say about its card, and which of those are pictures in its folder. */
const CARD = ["glyph", "hint", "blurb", "picture", "sky", "token", "scatter", "placement"];
const PICTURES = ["glyph", "picture", "token", "scatter"];
const PLACEMENT = ["width", "height", "down", "slide"];
const SKIES = ["sunburst", "deep"];
const ICONS = ["mouse-pointer-click", "hand"];
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const isMap = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isLines = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (line) =>
      isMap(line) && isText(line.text) && (line.icon === undefined || ICONS.includes(line.icon)),
  );

/** What is wrong with the card a game describes, and with the pictures it names for it. */
function checkCard(folder, card) {
  if (!isMap(card)) {
    return ['needs its card as a map, such as { "glyph": "$" }'];
  }
  const unknown = Object.keys(card).filter((key) => !CARD.includes(key));
  const pictures = PICTURES.filter((key) => card[key] !== undefined).flatMap((key) => {
    const file = card[key];
    // The symbol on a card's back was once a character. It is a picture now, used as a shape.
    if (key === "glyph" && !(isText(file) && file.toLowerCase().endsWith(".svg"))) {
      return [
        `has ${JSON.stringify(file)} as card.glyph. It needs an SVG picture in its own folder, such as card/glyph.svg, and no longer takes a character`,
      ];
    }
    if (!isText(file) || isAbsolute(file) || normalize(file).startsWith("..")) {
      return [`needs card.${key} as a file in its own folder, such as card/${key}.webp`];
    }
    return existsSync(`${folder}/${file}`)
      ? []
      : [`names ${file} as card.${key}, and there is no ${folder}/${file}`];
  });
  const rules = [
    [unknown.length === 0, `has ${unknown.join(", ")} in its card. A card has ${CARD.join(", ")}`],
    [
      ["hint", "blurb"].every((key) => card[key] === undefined || isText(card[key])),
      "needs card.hint and card.blurb as text, or left out",
    ],
    [
      card.sky === undefined || SKIES.includes(card.sky),
      `needs ${SKIES.join(" or ")} as card.sky, or no sky at all`,
    ],
    [
      card.placement === undefined ||
        (isMap(card.placement) &&
          PLACEMENT.every((key) => Number.isFinite(card.placement[key])) &&
          card.placement.width > 0 &&
          card.placement.height > 0),
      `needs card.placement as numbers for ${PLACEMENT.join(", ")}`,
    ],
  ];
  return [...rules.flatMap(([ok, problem]) => (ok ? [] : [problem])), ...pictures];
}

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
    [game.posted === undefined || isDate(game.posted), "needs a YYYY-MM-DD posted date, or none"],
    [
      game.size === undefined ||
        (Array.isArray(game.size) &&
          game.size.length === 2 &&
          game.size.every((side) => Number.isFinite(side) && side > 0)),
      "needs its size as a width and a height in pixels, such as [960, 600]",
    ],
    [
      (game.keys === undefined || isLines(game.keys)) &&
        (game.touch === undefined || isLines(game.touch)),
      `needs keys and touch as lines such as { "text": "[Space] to jump" }, with ${ICONS.join(" or ")} as an icon`,
    ],
    [
      game.touch === undefined || game.keys !== undefined,
      "needs keys beside its touch lines, which the website shows only together",
    ],
    [
      game.remake === undefined ||
        (isText(game.remake) &&
          game.remake !== slug &&
          basename(game.remake) === game.remake &&
          existsSync(`games/${game.remake}/game.json`)),
      `has ${JSON.stringify(game.remake)} as its remake. It needs the slug of another game here, or none`,
    ],
    [html !== null, "did not build dist/index.html"],
    [!rooted, `is tied to one address by ${rooted?.trim()}`],
  ];
  return [
    ...named,
    ...rules.flatMap(([ok, problem]) => (ok ? [] : [problem])),
    ...(game.card === undefined ? [] : checkCard(folder, game.card)),
  ];
}

const problems = folders.flatMap((folder) => check(folder).map((text) => `${folder} ${text}`));
if (problems.length > 0) {
  throw new Error(problems.join("\n"));
}
process.stdout.write(`${folders.length} games checked\n`);
if (undated.length > 0) {
  process.stdout.write(`No publication date yet: ${undated.join(", ")}\n`);
}
