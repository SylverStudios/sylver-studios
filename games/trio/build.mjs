import { readFile, readdir, writeFile, lstat } from "node:fs/promises";

const root = new URL("./", import.meta.url);
const output = new URL("trio.html", root);
const read = (path) => readFile(new URL(path, root), "utf8");
const roleIds = ["tank", "support", "striker"];
const enemyIds = ["scout", "boss"];
const moveIds = ["brace", "interrupt", "repair", "amplify", "burst", "evade"];
const cueIds = ["cast", "interrupt", "amplify", "burst", "impact"];
const colors = ["backdrop", "surface", "text", "muted", "accent", ...roleIds];
const shapes = new Set([
  "svg",
  "defs",
  "path",
  "line",
  "polyline",
  "polygon",
  "rect",
  "circle",
  "ellipse",
  "g",
  "linearGradient",
  "radialGradient",
  "stop",
]);

function expect(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}
function keys(value, required, optional = []) {
  expect(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      required.every((key) => Object.hasOwn(value, key)) &&
      Object.keys(value).every((key) => required.includes(key) || optional.includes(key)),
    `expected ${required.join(", ")}${optional.length ? ` (optional: ${optional.join(", ")})` : ""}`,
  );
}
function label(value) {
  expect(
    typeof value === "string" &&
      value.trim() === value &&
      value.length > 0 &&
      value.length <= 44 &&
      value.split("").every((char) => char >= " "),
    "expected a plain label (1–44 characters)",
  );
}
function brightness(hex) {
  return [1, 3, 5].reduce((sum, i, j) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return (
      sum + [0.2126, 0.7152, 0.0722][j] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}
async function portrait(dir, file) {
  expect(
    typeof file === "string" && /^[a-z0-9-]+\.svg$/.test(file),
    "expected a local SVG filename",
  );
  const url = new URL(dir + file, root);
  expect((await lstat(url)).isFile(), `${file} must be a regular file`);
  const svg = await readFile(url, "utf8");
  expect(
    svg.length <= 48_000 && /^<svg\s/.test(svg) && /<\/svg>\s*$/.test(svg),
    `${file} must be a self-contained SVG under 48 KB`,
  );
  const staticMarkup = svg.replaceAll(
    /<\s*\/?\s*([a-zA-Z]+)((?:[^"'<>]|"[^"]*"|'[^']*')*)>/g,
    (_tag, name, attrs) => {
      expect(shapes.has(name), `${file}: unsupported <${name}>`);
      expect(
        !/\b(?:on[a-z]+|href|style)\s*=|(?:<!|&)|(?:https?:|data:)|url\(\s*(?!#[\w-]+\s*\))/i.test(
          attrs.replace("http://www.w3.org/2000/svg", ""),
        ),
        `${file}: only static local shapes and gradients are allowed`,
      );
      return "";
    },
  );
  expect(!staticMarkup.trim(), `${file}: unexpected SVG markup`);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
async function pack(id) {
  try {
    expect(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id), "expected a kebab-case folder");
    const dir = `skins/${id}/`;
    const s = JSON.parse(await read(dir + "skin.json"));
    keys(
      s,
      [
        "version",
        "id",
        "label",
        "title",
        "victory",
        "palette",
        "enemies",
        "roles",
        "moves",
        "motion",
      ],
      ["sound", "tactics", "rig"],
    );
    expect(s.version === 1 && s.id === id, "expected version 1 and an ID matching the folder");
    label(s.label);
    label(s.title);
    label(s.victory);
    keys(s.palette, colors);
    expect(
      colors.every(
        (key) => typeof s.palette[key] === "string" && /^#[\da-f]{6}$/i.test(s.palette[key]),
      ),
      "expected six-digit palette colors",
    );
    expect(
      colors.slice(0, 2).every((key) => brightness(s.palette[key]) <= 0.1),
      "expected dark backgrounds",
    );
    for (const text of colors.slice(2)) {
      for (const bg of colors.slice(0, 2)) {
        const [low, high] = [brightness(s.palette[text]), brightness(s.palette[bg])].sort(
          (a, b) => a - b,
        );
        expect(
          (high + 0.05) / (low + 0.05) >= 4.5,
          `${text} must contrast at least 4.5:1 against ${bg}`,
        );
      }
    }
    keys(s.moves, moveIds);
    Object.values(s.moves).forEach(label);
    if (Object.hasOwn(s, "tactics")) {
      keys(s.tactics, [], ["rally", "focus"]);
      Object.values(s.tactics).forEach(label);
    }
    keys(s.roles, roleIds);
    for (const role of Object.values(s.roles)) {
      keys(role, ["portrait"]);
      role.portrait = await portrait(dir, role.portrait);
    }
    keys(s.enemies, enemyIds);
    for (const enemy of Object.values(s.enemies)) {
      keys(enemy, ["name", "cast", "portrait"]);
      label(enemy.name);
      label(enemy.cast);
      enemy.portrait = await portrait(dir, enemy.portrait);
    }
    expect(["ring", "spark"].includes(s.motion), "unknown motion");
    if (Object.hasOwn(s, "rig")) {
      expect(["fantasy", "scifi"].includes(s.rig), "unknown rig");
    }
    if (Object.hasOwn(s, "sound")) {
      keys(s.sound, [], cueIds);
      expect(
        Object.values(s.sound).every((patch) => ["sine", "triangle"].includes(patch)),
        "only sine and triangle patches are supported",
      );
    }
    return s;
  } catch (error) {
    throw new Error(`${id}: ${error.message}`, { cause: error });
  }
}

const ids = (await readdir(new URL("skins/", root), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
expect(ids.includes("fantasy"), "missing the fantasy default pack");
const [skins, template, core, presenter, fixture] = await Promise.all([
  Promise.all(ids.map(pack)),
  read("trio.template.html"),
  read("core.js"),
  read("presenter.js"),
  read("fixtures/preview.json").then(JSON.parse),
]);
const json = (value) => JSON.stringify(value).replaceAll("<", String.raw`\u003c`);
const coreImport = /^import \{[^}]*\} from "\.\/core\.js";\n/m;
expect(coreImport.test(presenter), "presenter.js must import from ./core.js");
const script = `'use strict';\n${core.replaceAll(/^export /gm, "")}\n${presenter.replace(coreImport, "")}`;
expect(
  !/^\s*(?:import|export)\b/m.test(script),
  "only presenter.js may import, and only from ./core.js",
);
const bundle = `<script type="application/json" id="skins">${json(skins)}</script>\n<script type="application/json" id="preview-fixture">${json(fixture)}</script>\n<script>\n${script}\n</script>`;
const page = template.replace("<!-- EMBED_ENCOUNTER -->", () => bundle);
if (process.argv.includes("--check")) {
  expect((await readFile(output, "utf8")) === page, "trio.html is stale; run node build.mjs");
} else {
  await writeFile(output, page);
}
process.stdout.write(`${skins.length} skins embedded · ${Buffer.byteLength(page)} bytes\n`);
