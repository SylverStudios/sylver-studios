import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

const PACKAGE = fileURLToPath(new URL("..", import.meta.url));

/** Text that is in the bundle only when the feature it belongs to is. */
const PRIVATE = {
  "the playtest endpoint": "api/playtest",
  "the playtest storage keys": "gigavirus.playtest.",
  "background sending": "sendBeacon",
  "the unlock switch": /["'`]unlock["'`]/,
  "the debug switches": "godafter",
  "the page's query": "location.search",
  "the console handle": "__gigavirus",
  "the debug keys": "GOD ON",
  "the unlocked Title label": "PLAYTEST:",
  "the Colony prototype": "COLONY V3",
};

function build(out, ...args) {
  const env = { ...process.env };
  delete env.NODE_ENV;
  delete env.VITEST;
  execFileSync(
    path.join(PACKAGE, "node_modules/.bin/vp"),
    ["build", "--outDir", out, "--emptyOutDir", ...args],
    { cwd: PACKAGE, env, stdio: "pipe" },
  );
  const files = fs.readdirSync(out, { recursive: true }).map(String);
  const js = files
    .filter((f) => f.endsWith(".js"))
    .map((f) => fs.readFileSync(path.join(out, f), "utf8"))
    .join("\n");
  return { files, js, html: fs.readFileSync(path.join(out, "index.html"), "utf8") };
}

function found(js) {
  return Object.entries(PRIVATE)
    .filter(([, mark]) => (typeof mark === "string" ? js.includes(mark) : mark.test(js)))
    .map(([name]) => name);
}

describe("the public build", () => {
  let dir;
  let open;
  let playtest;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "gigavirus-build-"));
    open = build(path.join(dir, "public"));
    playtest = build(path.join(dir, "playtest"), "--mode", "playtest");
  }, 180_000);

  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("has no playtest client, switch or debug tool in it", () => {
    expect(found(open.js)).toEqual([]);
  });

  it("differs from the playtest build, which still has every one", () => {
    expect(found(playtest.js)).toEqual(Object.keys(PRIVATE));
  });

  it("ships one page, and no notes or source maps", () => {
    const extra = open.files.filter((f) => /\.(md|map|html)$/.test(f));
    expect(extra).toEqual(["index.html"]);
  });

  it("describes itself as game.json does, with a share image and an icon it ships", () => {
    const game = JSON.parse(fs.readFileSync(path.join(PACKAGE, "game.json"), "utf8"));
    const meta = (name) =>
      new RegExp(`<meta\\s+(?:name|property)="${name}"\\s+content="([^"]*)"`).exec(open.html)?.[1];
    for (const name of ["description", "og:description", "twitter:description"]) {
      expect(meta(name), name).toBe(game.description);
    }
    const share = "https://sylverstudios.dev/games/gigavirus/share.png";
    expect([meta("og:image"), meta("twitter:image")]).toEqual([share, share]);
    expect(open.files).toContain("share.png");
    expect(open.html).toContain('href="./icon.png"');
    expect(open.files).toContain("icon.png");
  });
});
