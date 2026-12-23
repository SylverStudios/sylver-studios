import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".png": "image/png",
  ".xml": "text/xml",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
};

let server;
let browser;
let url;

before(async () => {
  server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const file = join(DIST, path === "/" ? "index.html" : path);
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({
    executablePath: execFileSync("which", [process.env.CHROMIUM_BIN || "chromium"], {
      encoding: "utf8",
    }).trim(),
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
});

after(async () => {
  await browser?.close();
  server?.close();
});

const savedState = (page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    return JSON.parse(localStorage.getItem("tmm2.save")).state;
  });

async function open(viewport, save) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  if (save) {
    await page.addInitScript((raw) => {
      if (!localStorage.getItem("tmm2.save")) {
        localStorage.setItem("tmm2.save", raw);
      }
    }, JSON.stringify(save));
  }
  await page.goto(url);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  return { page, errors, context };
}

test("inherit, click, buy and come back", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open({ width: 1280, height: 720 });
  await page.keyboard.press("Enter");
  for (let i = 0; i < 5; i++) {
    await page.mouse.click(150, 420);
  }
  for (let i = 0; i < 55; i++) {
    await page.keyboard.press("Space");
  }
  assert.equal((await savedState(page)).clicks, 60);

  await page.keyboard.press("1");
  const bought = await savedState(page);
  assert.equal(bought.properties.tenement.owned, 1);
  assert.ok(bought.cash < 0.2, `paid for it, ${bought.cash} left`);

  await page.keyboard.press("m");
  assert.equal((await savedState(page)).mintTier, 0, "a bounced check buys nothing");

  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  assert.equal((await savedState(page)).properties.tenement.owned, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("a phone earns while away and can tap the shop", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open(
    { width: 390, height: 760 },
    {
      version: 2,
      savedAt: Date.now() - 3_600_000,
      state: {
        cash: 5,
        cabinet: { "fred-trump": { level: 4 } },
        properties: { tenement: { owned: 10 } },
      },
    },
  );
  const back = await savedState(page);
  assert.ok(back.cash > 1100 && back.cash < 1200, `an hour of rent and loans: ${back.cash}`);
  await page.mouse.click(195, 380);
  await page.mouse.click(300, 110);
  assert.equal((await savedState(page)).mintTier, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("hire Fred, then hold FIRE to be rid of him", { timeout: 90_000 }, async () => {
  const seated = { "fred-trump": { level: 5, earned: 100 } };
  const { page, errors, context } = await open(
    { width: 1280, height: 720 },
    { version: 2, savedAt: Date.now(), state: { cash: 50, cabinet: seated } },
  );
  const fred = async () => (await savedState(page)).cabinet["fred-trump"];
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  await page.mouse.move(662, 660);
  await page.mouse.down();
  await page.waitForTimeout(100);
  await page.mouse.up();
  assert.equal((await fred()).level, 5, "a quick tap on FIRE fires nobody");

  await page.mouse.down();
  for (let i = 0; i < 40 && (await fred()).level > 0; i++) {
    await page.waitForTimeout(500);
  }
  await page.mouse.up();
  const { cash, cabinet } = await savedState(page);
  assert.equal(cabinet["fred-trump"].level, 0);
  assert.equal(cabinet["fred-trump"].firings, 1);
  assert.ok(cash >= 100, `severance paid: ${cash}`);

  await page.keyboard.press("f");
  assert.equal((await fred()).level, 1);
  assert.deepEqual(errors, []);
  await context.close();
});
