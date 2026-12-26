// Checks that the cards keep their pictures in a tab that stays open: from page to page while the
// server answers for none of them, and across a deploy that renames the script and moves every
// picture. Run it on a build: npm run build, then npm run check:tab. Another build's folder can be
// named after it.
//
// It serves the build itself, as Cloudflare does, and twice over: as an earlier deploy, which is
// the same files with the script and the pictures at other addresses, and as it is. It drives
// Google Chrome, or the browser that CHROMIUM_BIN names.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import * as path from "node:path";
import { type BrowserContext, chromium, type Page } from "playwright-core";

const dist = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../dist"));
const script = readdirSync(path.join(dist, "_app")).find((name) => /^index-.+\.js$/.test(name));
if (script === undefined) throw new Error(`There is no build in ${dist}. Run npm run build first.`);

const EARLIER_SCRIPT = "index-earlier.js";
const PICTURE = /^(\/games\/[^/]+\/card\/)(earlier-)?([^/]+)$/;
/** A page or a script as the earlier deploy had it: another script, and every card picture elsewhere. */
const earlier = (text: string) =>
  text.replaceAll(script, EARLIER_SCRIPT).replace(/\/games\/[^/"'`]+\/card\//g, "$&earlier-");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
const server = {
  deployed: "earlier" as "earlier" | "now",
  /** The server answers for no card picture, as when the connection is gone. */
  quiet: false,
  /** The card pictures asked for that do not exist, since this was last emptied. */
  missing: [] as Array<string>,
};

/** The file an address is answered with, or none. Addresses of the deploy that is not live have none. */
function file(address: string) {
  const old = server.deployed === "earlier";
  const picture = PICTURE.exec(address);
  if (picture) {
    if ((picture[2] !== undefined) !== old) return undefined;
    address = picture[1] + picture[3];
  } else if (address === `/_app/${old ? script : EARLIER_SCRIPT}`) {
    return undefined;
  } else if (address === `/_app/${EARLIER_SCRIPT}`) {
    address = `/_app/${script}`;
  }
  return [address, `${address}.html`, path.join(address, "index.html")]
    .map((name) => path.join(dist, name))
    .find((name) => name.startsWith(dist) && existsSync(name) && statSync(name).isFile());
}

const http = createServer((request, response) => {
  const address = decodeURIComponent(new URL(request.url ?? "/", "http://site").pathname);
  if (server.quiet && PICTURE.test(address)) {
    response.writeHead(503).end();
    return;
  }
  const found = file(address);
  if (found === undefined && PICTURE.test(address)) server.missing.push(address);
  const name = found ?? path.join(dist, "404.html");
  const rewritten = server.deployed === "earlier" && /\.(html|js)$/.test(name);
  const body = rewritten ? Buffer.from(earlier(readFileSync(name, "utf8"))) : readFileSync(name);
  const etag = `"${createHash("md5").update(body).digest("hex")}"`;
  const status = found === undefined ? 404 : request.headers["if-none-match"] === etag ? 304 : 200;
  response.writeHead(status, {
    "content-type": TYPES[path.extname(name)] ?? "application/octet-stream",
    "cache-control": "public, max-age=0, must-revalidate",
    etag,
  });
  response.end(status === 304 || request.method === "HEAD" ? undefined : body);
});
await new Promise<void>((done) => http.listen(0, "127.0.0.1", done));
const site = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

const browser = await chromium.launch({
  ...(process.env["CHROMIUM_BIN"]
    ? { executablePath: process.env["CHROMIUM_BIN"] }
    : { channel: "chrome" }),
  // The liquid needs WebGL 2, from the graphics card where there is one and from software elsewhere.
  args: [
    "--ignore-gpu-blocklist",
    process.platform === "darwin" ? "--use-angle=metal" : "--enable-unsafe-swiftshader",
  ],
});
// With motion reduced the cards hold still, so the same card looks the same each time.
const tab = () =>
  browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });

/** Whether the liquid drew. If not, the plain cards stayed. */
const drawn = (page: Page) =>
  page
    .waitForSelector(".stage.live", { timeout: 20_000 })
    .then(() => true)
    .catch(() => false);

/** Opens an address and says whether the liquid drew there. */
async function open(context: BrowserContext, address: string) {
  const page = await context.newPage();
  await page.goto(site + address, { waitUntil: "networkidle" });
  return { page, drawn: await drawn(page) };
}

const decoder = await (await browser.newContext()).newPage();
/** A picture as a few numbers: its colors on a grid of 12 by 12. */
const colors = (png: Buffer) =>
  decoder.evaluate(
    async (data) => {
      const picture = await createImageBitmap(await (await fetch(data)).blob());
      const canvas = new OffscreenCanvas(12, 12);
      const g = canvas.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(picture, 0, 0, 12, 12);
      return [...g.getImageData(0, 0, 12, 12).data];
    },
    `data:image/png;base64,${png.toString("base64")}`,
  );
const apart = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) =>
  a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;

type Windows = Record<string, ReadonlyArray<number>>;
/** The window that holds each card's art, as the screen shows it, for the page in front. */
async function windows(page: Page) {
  await page.waitForSelector("a.slot");
  await page.waitForTimeout(700);
  const seen: Windows = {};
  for (const card of await page.locator("a.slot").all()) {
    const id = await card.getAttribute("id");
    const box = await card.boundingBox();
    if (id === null || box === null) continue;
    const classic = (await card.locator(".plain.archive").count()) > 0;
    const width = (box.width * 362) / 400,
      height = (box.height * (classic ? 242 : 320)) / 570;
    const clip = {
      x: box.x + (box.width * 19) / 400 + width * 0.1,
      y: box.y + (box.height * 20) / 570 + height * 0.1,
      width: width * 0.8,
      height: height * 0.8,
    };
    seen[id] = await colors(await page.screenshot({ clip }));
  }
  return seen;
}

const failures: Array<string> = [];
const notes: Array<string> = [];
const HOME = "/",
  ARCHIVE = "/games/archive";
const go = (page: Page, address: string) => page.click(`header nav a[href="${address}"]`);

// What each card's window looks like with its art, and with none because no picture arrived.
const full: Windows = {},
  bare: Windows = {};
let liquid = true;
for (const into of [full, bare]) {
  const context = await tab();
  if (into === bare) await context.route(/\/card\/[^/]+$/, (route) => route.abort());
  for (const address of [HOME, ARCHIVE]) {
    const { page, drawn } = await open(context, address);
    liquid &&= drawn;
    if (liquid) Object.assign(into, await windows(page));
    await page.close();
  }
  await context.close();
}

/** Says which of the cards in front are without their art. One that is gets a second, later look. */
async function look(page: Page, when: string) {
  let lacking: Array<string> = [];
  for (const wait of [0, 2500]) {
    await page.waitForTimeout(wait);
    const seen = await windows(page);
    lacking = Object.keys(seen).filter(
      (id) => apart(seen[id]!, full[id]!) > apart(seen[id]!, bare[id]!),
    );
    if (lacking.length === 0) return;
  }
  failures.push(`${when}: no art on ${lacking.map((id) => id.replace("card-", "")).join(", ")}`);
}

if (liquid) {
  for (const id of Object.keys(full)) {
    if (apart(full[id]!, bare[id]!) < 8) {
      failures.push(`${id} looks the same with its art as without, so this check cannot tell`);
    }
  }
} else {
  notes.push(
    "This browser could not draw the liquid, so only the plain cards and the script were checked.",
  );
}

// From page to page, with the server answering for no picture after the first time.
if (liquid) {
  const context = await tab();
  const { page } = await open(context, HOME);
  await look(page, "The home page, first opened");
  await go(page, ARCHIVE);
  await look(page, "The archive, first opened");
  server.quiet = true;
  for (const [address, name] of [
    [HOME, "Back on the home page"],
    [ARCHIVE, "Back on the archive"],
    ["/blog", ""],
    [HOME, "The home page after the blog"],
    [ARCHIVE, "The archive after the blog"],
  ] as const) {
    await go(page, address);
    if (name) await look(page, `${name}, with no picture answered for`);
  }
  server.quiet = false;
  await context.close();
}

// Across a deploy: the tab was opened on the earlier one and has never shown the archive.
{
  const context = await tab();
  const { page } = await open(context, HOME);
  server.deployed = "now";
  await go(page, ARCHIVE);
  const current = await page
    .waitForFunction(
      (name) =>
        document.querySelector<HTMLScriptElement>("script[src^='/_app/']")?.src.endsWith(name),
      script,
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!current)
    failures.push("After a deploy the tab went on running the script of the one before");
  for (const [address, name] of [
    [ARCHIVE, "The archive after a deploy"],
    [HOME, "The home page after a deploy"],
  ] as const) {
    if (address === HOME) {
      server.missing = [];
      await go(page, address);
    }
    if (liquid) {
      if (await drawn(page)) await look(page, name);
      else failures.push(`${name}: the liquid did not draw`);
    }
    await page.waitForFunction(() => {
      const all = [...document.querySelectorAll<HTMLImageElement>("a.slot img")];
      return all.length > 0 && all.every((img) => img.complete);
    });
    const broken = await page
      .locator("a.slot img")
      .evaluateAll((all) => all.filter((img) => !(img as HTMLImageElement).naturalWidth).length);
    if (broken) failures.push(`${name}: ${broken} of the plain cards' pictures did not load`);
  }
  if (server.missing.length) {
    failures.push(
      `After a deploy the tab asked for pictures that are gone: ${server.missing.join(", ")}`,
    );
  }
  await context.close();
}

await browser.close();
http.close();
for (const line of notes) process.stdout.write(`${line}\n`);
if (failures.length) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(
  "An open tab keeps its cards' pictures from page to page and across a deploy\n",
);
