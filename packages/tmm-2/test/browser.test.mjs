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

/** `ownClock` lets the test stop the game's clock and move it by hand. */
async function open(viewport, save, hasTouch = false, ownClock = false, deviceScaleFactor = 1) {
  const context = await browser.newContext({ viewport, hasTouch, deviceScaleFactor });
  if (ownClock) {
    await context.clock.install();
  }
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

test(
  "the tab opened last has the save, and the other one can take it back",
  { timeout: 90_000 },
  async () => {
    const { page: older, errors, context } = await open({ width: 1280, height: 720 });
    await older.keyboard.press("Enter");
    for (let i = 0; i < 5; i++) {
      await older.keyboard.press("Space");
    }
    assert.equal((await savedState(older)).clicks, 5);

    const newer = await context.newPage();
    await newer.goto(url);
    await newer.waitForFunction(() => document.body.dataset.ready === "true");
    await newer.keyboard.press("Enter");
    await newer.keyboard.press("Space");
    assert.equal((await savedState(newer)).clicks, 6);

    await older.bringToFront();
    await older.waitForTimeout(500);
    assert.equal((await savedState(older)).clicks, 6, "the older tab saves nothing");
    await Promise.all([older.waitForEvent("load"), older.keyboard.press("Enter")]);
    await older.waitForFunction(() => document.body.dataset.ready === "true");
    await older.keyboard.press("Enter");
    await older.keyboard.press("Space");
    assert.equal((await savedState(older)).clicks, 7, "until it is opened again");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("plays without storage, and says that nothing is saved", { timeout: 90_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Denied", "SecurityError");
      },
    }),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(url);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.body.dataset.card === "unsaved", null, {
    timeout: 30_000,
  });
  assert.deepEqual(errors, []);
  await context.close();
});

test("plays without its sounds or its news", { timeout: 90_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.route(/click-|whoosh|build-thud|news-bank|music-/, (route) => route.abort());
  await page.goto(url);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Space");
  }
  assert.equal((await savedState(page)).clicks, 5);
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "says so when it cannot start, and tries again when pressed",
  { timeout: 90_000 },
  async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.route(/fonts\//, (route) => route.abort());
    await page.goto(url);
    await page.waitForFunction(() =>
      document.querySelector("#loading p")?.textContent.includes("walked out"),
    );
    await page.unroute(/fonts\//);
    await page.click("#loading");
    await page.waitForFunction(() => document.body.dataset.ready === "true");
    await context.close();
  },
);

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

/** Fred's FIRE button at 1280 by 720. */
const FIRE = [662, 660];
const fredAt = (served, level = 5) => ({
  version: 2,
  savedAt: Date.now(),
  state: { cash: 500, cabinet: { "fred-trump": { level, earned: 100, served } } },
});

async function until(page, done) {
  let state = await savedState(page);
  for (let i = 0; i < 60 && !done(state); i++) {
    await page.waitForTimeout(500);
    state = await savedState(page);
  }
  return state;
}

test("hire Fred, then hold FIRE to be rid of him", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open({ width: 1280, height: 720 }, fredAt(0));
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  await page.mouse.move(...FIRE);
  await page.mouse.down();
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  assert.equal((await savedState(page)).seats[0], "fred-trump", "a quick tap fires nobody loyal");

  await page.mouse.down();
  const { cash, seats, cabinet } = await until(page, (state) => state.seats[0] === null);
  await page.mouse.up();
  assert.deepEqual(seats, [null, null]);
  assert.ok(cash >= 525 && cash < 560, `a quarter of what he made: ${cash}`);
  assert.equal(cabinet["fred-trump"].level, 5);

  await page.keyboard.press("f");
  assert.deepEqual((await savedState(page)).seats, [null, null], "he is not taking calls");
  await page.keyboard.press("r");
  assert.deepEqual((await savedState(page)).seats, [null, "roy-cohn"]);
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "one tap fires someone who has turned, for all they made you",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await open({ width: 1280, height: 720 }, fredAt(121));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    await page.mouse.click(...FIRE);
    const { cash } = await until(page, (state) => state.seats[0] === null);
    assert.ok(cash > 595 && cash <= 600, `all of it: ${cash}`);
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("someone left to sweat flips and takes the money", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open({ width: 1280, height: 720 }, fredAt(149));
  await page.keyboard.press("Enter");
  const { cash, seats } = await until(page, (state) => state.seats[0] === null);
  assert.deepEqual(seats, [null, null]);
  assert.ok(cash > 390 && cash <= 400, `cost what he made: ${cash}`);
  await page.waitForTimeout(3500);
  assert.deepEqual(errors, []);
  await context.close();
});

/** Holds a finger still, for longer than a tap. */
async function hold(page, x, y, ms = 700) {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(ms);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("a hold explains a button and buys nothing, and a tap buys", { timeout: 90_000 }, async () => {
  const save = { version: 2, savedAt: Date.now(), state: { cash: 5, lifetimeEarned: 5 } };
  const tall = { viewport: { width: 390, height: 760 }, scale: 1, label: [270, 121] };
  const short = { viewport: { width: 390, height: 664 }, scale: 3, label: [287, 131] };
  for (const { viewport, scale, label } of [tall, short]) {
    const { page, errors, context } = await open(viewport, save, true, false, scale);
    await page.touchscreen.tap(195, 380);
    await page.waitForTimeout(500);
    await hold(page, ...label);
    await page.waitForTimeout(300);
    assert.equal((await savedState(page)).mintTier, 0, "a hold only asks");
    await page.touchscreen.tap(...label);
    await page.waitForTimeout(500);
    assert.equal((await savedState(page)).mintTier, 1, "a tap buys, label or not");
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("a finger in the middle of a short button buys", { timeout: 90_000 }, async () => {
  const save = { version: 2, savedAt: Date.now(), state: { cash: 5, lifetimeEarned: 5 } };
  const { page, errors, context } = await open({ width: 390, height: 664 }, save, true, false, 3);
  const [tenement, mint] = [
    [287, 245],
    [287, 131],
  ];
  await page.touchscreen.tap(195, 380);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(...tenement);
  await page.waitForTimeout(500);
  assert.equal((await savedState(page)).properties.tenement.owned, 1);
  await page.touchscreen.tap(...mint);
  await page.waitForTimeout(500);
  assert.equal((await savedState(page)).mintTier, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

const ERAS = ["casinos", "apprentice", "first-term", "exile", "second-term", "golden-age"];

test("signature purchases lead through all seven eras", { timeout: 180_000 }, async () => {
  const { page, errors, context } = await open(
    { width: 1280, height: 720 },
    { version: 3, savedAt: Date.now(), state: { cash: 1e30, seconds: 500, mintTier: 9 } },
  );
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  let state = await savedState(page);
  for (const next of ERAS) {
    const { cash } = state;
    for (let i = 0; i < 40 && state.era !== next; i++) {
      await page.mouse.click(1110, 100);
      await page.waitForTimeout(300);
      state = await savedState(page);
    }
    assert.equal(state.era, next);
    assert.ok(state.cash <= cash, "it cost something");
  }
  await page.waitForTimeout(4000);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  const { eraStarts, clicks } = await savedState(page);
  assert.equal(eraStarts.length, 7);
  assert.ok(eraStarts[1] >= 500, `noted when: ${eraStarts[1]}`);
  await page.keyboard.press("Space");
  assert.equal((await savedState(page)).clicks, clicks + 1, "the curtain is open again");
  assert.deepEqual(errors, []);
  await context.close();
});

test("the dead are seen off between eras, and the game plays on", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open(
    { width: 1280, height: 720 },
    {
      version: 3,
      savedAt: Date.now(),
      state: {
        cash: 2.1e8,
        era: "casinos",
        mintTier: 9,
        cabinet: { "fred-trump": { level: 3, earned: 400 }, "roy-cohn": { level: 1 } },
        seats: ["fred-trump", "roy-cohn"],
      },
    },
  );
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.mouse.click(1110, 100);
  const state = await until(page, ({ era }) => era === "apprentice");
  assert.deepEqual(state.seats, [null, null, null]);
  let played = state.clicks;
  for (let i = 0; i < 40 && played === state.clicks; i++) {
    await page.waitForTimeout(700);
    await page.keyboard.press("Space");
    played = (await savedState(page)).clicks;
  }
  assert.ok(played > state.clicks, "both cards were dismissed");
  assert.deepEqual(errors, []);
  await context.close();
});

test("on a phone with every seat full, one tap stiffs Rudy", { timeout: 90_000 }, async () => {
  const people = {
    "the-children": { level: 2 },
    "mike-pence": { level: 1 },
    "steve-bannon": { level: 1 },
    "rudy-giuliani": { level: 1, earned: 5000, served: 121 },
  };
  const save = {
    version: 3,
    savedAt: Date.now(),
    state: { cash: 5, era: "first-term", mintTier: 9, cabinet: people, seats: Object.keys(people) },
  };
  const { page, errors, context } = await open({ width: 390, height: 664 }, save, true);
  await page.touchscreen.tap(200, 300);
  await page.waitForTimeout(600);
  await page.touchscreen.tap(338, 626);
  const { cabinet, seats, cash } = await until(
    page,
    (state) => state.cabinet["rudy-giuliani"].unpaid > 0,
  );
  assert.equal(seats[3], "rudy-giuliani", "he is still at his desk");
  assert.ok(cabinet["rudy-giuliani"].unpaid > 0);
  assert.ok(cash >= 5000);
  await page.touchscreen.tap(80, 626);
  await page.waitForTimeout(1200);
  assert.equal((await savedState(page)).seats[0], "the-children", "nobody fires family");
  assert.deepEqual(errors, []);
  await context.close();
});

test("settings stay put, and a save can be carried over by hand", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open(
    { width: 1280, height: 720 },
    { version: 3, savedAt: Date.now(), state: { cash: 5, era: "casinos" } },
  );
  const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem("tmm2.settings")));
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.mouse.click(184, 650);
  await page.waitForTimeout(500);
  await page.mouse.click(408, 160);
  await page.mouse.click(976, 328);
  await page.waitForTimeout(300);
  assert.equal((await settings()).music, 0);
  assert.equal((await settings()).shake, false);

  await page.mouse.click(640, 456);
  const code = await page.locator(".save-box textarea").inputValue();
  assert.equal(JSON.parse(Buffer.from(code, "base64").toString()).state.era, "casinos");
  const keepsMenu = (selector) =>
    page.evaluate(
      (at) =>
        document
          .querySelector(at)
          .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
      selector,
    );
  assert.equal(await keepsMenu(".save-box textarea"), true, "right click still pastes");
  assert.equal(await keepsMenu("canvas"), false, "a long press on the game is a question");
  await page.locator(".save-box textarea").fill("very legal, very cool");
  await page.locator(".save-box button", { hasText: "Load" }).click();
  assert.match(await page.locator(".save-box output").innerText(), /not a save/);

  const other = { version: 3, savedAt: Date.now(), state: { cash: 777, era: "exile" } };
  const packed = Buffer.from(JSON.stringify(other)).toString("base64");
  await page.locator(".save-box textarea").fill(packed);
  await page.locator(".save-box button", { hasText: "Load" }).click();
  await page.waitForTimeout(1500);
  const { cash, era } = await savedState(page);
  assert.deepEqual([cash, era], [777, "exile"]);
  assert.equal((await settings()).music, 0);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await page.keyboard.press("Space");
  assert.equal((await savedState(page)).clicks, 1, "the game plays on after loading");
  assert.deepEqual(errors, []);
  await context.close();
});

const richAt = (era, mechanics) => ({
  version: 4,
  savedAt: Date.now(),
  state: {
    cash: 6e12,
    lifetimeEarned: 1.8e13,
    era,
    properties: { tenement: { owned: 40 }, casino: { owned: 30 } },
    mechanics,
  },
});

test("a finger sells a grift, and it collapses", { timeout: 90_000 }, async () => {
  const save = richAt("first-term", { heat: { news: 900 } });
  save.state.lifetimeEarned = 5e12;
  const { page, errors, context } = await open({ width: 390, height: 760 }, save, true);
  await page.touchscreen.tap(195, 380);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(355, 70);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(214, 98);
  const sold = await savedState(page);
  const [id] = Object.keys(sold.mechanics.grift.running);
  assert.ok(id, "it is on sale");
  assert.ok(sold.cash < 6e12, "and it cost something");
  const over = await until(page, (state) => !(id in state.mechanics.grift.running));
  assert.equal(over.mechanics.grift.collapses, 1);
  assert.ok(over.mechanics.heat.heat > 0, "it left Heat behind");
  assert.deepEqual(errors, []);
  await context.close();
});

const called = (id) => ({
  heat: { heat: 100, news: 900, trial: { id, seconds: 14, size: 1, delays: 0 } },
});

const stopClock = async (page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

/** Moves a stopped clock on by this many frames, however long they take to draw. */
async function frames(page, count, ms = 33) {
  for (let i = 0; i < count; i++) {
    await page.clock.fastForward(ms);
  }
}

test("a finger shouts a case down, and lawyers settle the next", { timeout: 90_000 }, async () => {
  const phone = { width: 390, height: 760 };
  const first = await open(phone, richAt("exile", called("documents")), true, true);
  await stopClock(first.page);
  await first.page.touchscreen.tap(195, 380);
  await frames(first.page, 27);
  await first.page.touchscreen.tap(108, 673);
  await frames(first.page, 6);
  for (let i = 0; i < 25; i++) {
    await first.page.touchscreen.tap(108, 673);
    await frames(first.page, 2);
  }
  await frames(first.page, 8, 500);
  const { heat } = (await savedState(first.page)).mechanics;
  assert.equal(heat.buried, 1);
  assert.deepEqual(first.errors, []);
  await first.context.close();

  const next = await open(phone, richAt("exile", called("documents")), true, true);
  await stopClock(next.page);
  await next.page.touchscreen.tap(195, 380);
  await frames(next.page, 27);
  await next.page.touchscreen.tap(194, 673);
  assert.equal((await savedState(next.page)).mechanics.heat.settled, 1);
  assert.deepEqual(next.errors, []);
  await next.context.close();
});

test("a finger declares bankruptcy, and the next run pays more", { timeout: 90_000 }, async () => {
  const save = richAt("first-term", { heat: { news: 900 } });
  save.state.gilded = ["Ohio", "Texas", "Alaska"];
  const { page, errors, context } = await open({ width: 390, height: 760 }, save, true);
  await page.touchscreen.tap(195, 380);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(144, 408);
  await page.waitForTimeout(500);
  assert.equal((await savedState(page)).era, "first-term", "it asks first");
  await page.touchscreen.tap(195, 501);
  const filed = await until(page, (state) => state.mechanics.bankruptcy);
  assert.equal(filed.era, "first-term", "the gold comes off before the run ends");
  assert.ok(filed.mechanics.bankruptcy.filing.stiffs > 10);
  const next = await until(page, (state) => state.era === "trust-fund-kid");
  const { filings, stiffed, runs } = next.mechanics.bankruptcy;
  assert.deepEqual([next.cash, next.gilded, filings], [0, [], 1]);
  assert.equal(stiffed, filed.mechanics.bankruptcy.filing.stiffs);
  assert.equal(runs[0].states, 3);
  await page.waitForTimeout(1500);
  await page.touchscreen.tap(195, 380);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(80, 330);
  const { cash } = await savedState(page);
  assert.ok(cash > 0.01 && cash < 0.02, `more than a penny: ${cash}`);
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "a finger gilds the last state, and the ending leaves one button",
  { timeout: 180_000 },
  async () => {
    const [map, deals] = await Promise.all(
      ["../src/content/us-map.json", "../src/mechanics/golden-age/deals.json"].map(async (file) =>
        JSON.parse(await readFile(new URL(file, import.meta.url), "utf8")),
      ),
    );
    const last = deals.at(-1);
    const save = richAt("golden-age", {
      heat: { news: 900 },
      "golden-age": { named: deals.slice(0, -1).map(({ id }) => id) },
    });
    Object.assign(save.state, {
      cash: 1e30,
      mintTier: 11,
      seconds: 1500,
      gilded: map.states.filter((state) => state !== last.state),
    });
    const { page, errors, context } = await open({ width: 390, height: 760 }, save, true);
    await page.touchscreen.tap(195, 380);
    await page.waitForTimeout(600);
    await page.touchscreen.tap(320, 104);
    const won = await until(page, (state) => state.mechanics["golden-age"].won !== null);
    assert.ok(won.gilded.includes(last.state));
    assert.equal(won.mechanics["golden-age"].seen, false);
    await page.waitForTimeout(3500);
    const seen = await (async () => {
      for (let i = 0; i < 60; i++) {
        await page.touchscreen.tap(195, 700);
        await page.waitForTimeout(1200);
        const state = await savedState(page);
        if (state.mechanics["golden-age"].seen) {
          return state;
        }
      }
      return null;
    })();
    assert.ok(seen, "each press moves it along");
    assert.equal(seen.era, "golden-age");
    await page.waitForTimeout(1000);
    await page.touchscreen.tap(195, 459);
    const next = await until(page, (state) => state.era === "trust-fund-kid");
    const { runs, filings } = next.mechanics.bankruptcy;
    assert.equal(filings, 1);
    assert.equal(runs[0].finished, true);
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "coming back after hours does not get between him and the bill",
  { timeout: 90_000 },
  async () => {
    const save = richAt("golden-age", {
      heat: { news: 900 },
      "golden-age": { won: 1500, seen: true },
    });
    const { page, errors, context } = await open({ width: 1280, height: 720 }, save, false, true);
    await page.keyboard.press("Enter");
    await stopClock(page);
    await frames(page, 60);
    await page.clock.fastForward(3_600_000);
    await frames(page, 60);
    await page.keyboard.press("Enter");
    await frames(page, 4);
    assert.ok((await savedState(page)).mechanics.bankruptcy.filing, "one press declares it");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("a finger reads the gallery and the statistics", { timeout: 90_000 }, async () => {
  const save = richAt("casinos", { heat: { news: 900 } });
  const { page, errors, context } = await open({ width: 390, height: 760 }, save, true);
  await page.touchscreen.tap(195, 380);
  const told = await until(page, ({ mechanics }) => mechanics.achievements.backdated === 0);
  const { earned, fresh } = told.mechanics.achievements;
  assert.ok("eighth-wonder" in earned, "an old save is given what it shows it has done");
  assert.deepEqual(fresh, [], "in one notice, not one each");

  await page.touchscreen.tap(72, 408);
  await page.waitForTimeout(600);
  const read = (await savedState(page)).mechanics.achievements;
  assert.ok(read.earned["first-in-his-class"] > 0, "looking yourself up counts, and is dated");
  assert.deepEqual(read.fresh, ["first-in-his-class"], "the news waits for the card to close");
  await page.touchscreen.tap(360, 254);
  await until(page, ({ mechanics }) => mechanics.achievements.fresh.length === 0);

  await page.touchscreen.tap(52, 408);
  await page.waitForTimeout(600);
  assert.deepEqual((await savedState(page)).mechanics.achievements.unread, []);
  await page.touchscreen.tap(360, 254);
  await page.waitForTimeout(300);
  await page.touchscreen.tap(80, 330);
  assert.equal((await savedState(page)).clicks, 1, "the game plays on");
  assert.deepEqual(errors, []);
  await context.close();
});

test("he speaks one line at a time, fetching only his era's", { timeout: 120_000 }, async () => {
  const { page, errors, context } = await open({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    window.said = [];
    const his = new WeakSet();
    window.AudioContext = class extends AudioContext {
      // The effects are ready before the game is, so a short sound decoded later is him.
      async decodeAudioData(...args) {
        const buffer = await super.decodeAudioData(...args);
        if (document.body.dataset.ready && buffer.duration < 10) {
          his.add(buffer);
        }
        return buffer;
      }
      createBufferSource() {
        const source = super.createBufferSource();
        const line = { from: 0, to: 0 };
        const over = () => (line.to ||= performance.now());
        const [start, stop] = [source.start.bind(source), source.stop.bind(source)];
        source.start = (...args) => {
          if (his.has(source.buffer)) {
            line.from = performance.now();
            window.said.push(line);
            source.addEventListener("ended", over);
          }
          start(...args);
        };
        source.stop = (...args) => {
          over();
          stop(...args);
        };
        return source;
      }
    };
  });
  const fetched = new Set();
  page.on("request", (request) => {
    if (request.url().includes("/audio/voice/")) {
      fetched.add(request.url());
    }
  });
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await page.keyboard.press("Enter");
  // A browser that is slow to draw puts keys before downloads, so each press waits for the one before
  // to be drawn. That may be too slow to excite him, but a bounced check always annoys him.
  let said = [];
  const until = Date.now() + 60_000;
  for (let i = 0; Date.now() < until && (said.length < 4 || fetched.size <= 20); i++) {
    await page.keyboard.press(i % 25 === 24 ? "m" : "Space");
    await page.waitForTimeout(60);
    said = await page.evaluate(
      () =>
        new Promise((done) => {
          requestAnimationFrame(() => {
            setTimeout(() => done(window.said));
          });
        }),
    );
  }
  assert.ok(said.length >= 2, `he spoke ${said.length} times`);
  for (let i = 1; i < said.length; i++) {
    const { to } = said[i - 1];
    assert.ok(to > 0 && to <= said[i].from + 5, `line ${i} waited for the one before`);
  }
  assert.ok(fetched.size > 20 && fetched.size < 200, `${fetched.size} recordings fetched`);
  assert.deepEqual(errors, []);
  await context.close();
});

test("one card at a time, and a case outranks the rest", { timeout: 240_000 }, async () => {
  const save = richAt("exile", called("documents"));
  save.state.cash = 1e18;
  const { page, errors, context } = await open({ width: 1280, height: 720 }, save, false, true);
  const card = () => page.evaluate(() => document.body.dataset.card);
  await stopClock(page);
  await page.keyboard.press("Enter");
  await frames(page, 6);
  assert.equal(await card(), "case");
  await page.keyboard.press("m");
  await page.keyboard.press("8");
  await frames(page, 40);
  assert.equal(await card(), "case", "nothing a purchase says covers it");
  await page.keyboard.press("k");
  await frames(page, 4);
  assert.equal((await savedState(page)).mechanics.heat.settled, 1);
  assert.equal(await card(), "case", "the verdict is on the same file");
  await frames(page, 200);
  assert.notEqual(await card(), "case", "and then the room is free");
  assert.deepEqual(errors, []);
  await context.close();
});

const cardUp = (page) => page.evaluate(() => document.body.dataset.card);
const visitorsIn = async (page) => (await savedState(page)).mechanics.visitors;

test("what crosses the screen waits behind a card", { timeout: 240_000 }, async () => {
  const crossing = { now: "diet-coke", left: 8, seed: 7 };
  const phone = { width: 390, height: 760 };

  const sued = await open(
    phone,
    richAt("exile", { ...called("documents"), visitors: crossing }),
    true,
    true,
  );
  await stopClock(sued.page);
  await sued.page.touchscreen.tap(195, 380);
  await frames(sued.page, 6);
  const { left } = await visitorsIn(sued.page);
  assert.ok(left > 7);
  await frames(sued.page, 300);
  assert.equal(await cardUp(sued.page), "case");
  assert.equal((await visitorsIn(sued.page)).left, left, "longer than it had, behind the case");
  for (let i = 0; i < 600 && (await cardUp(sued.page)) === "case"; i++) {
    await frames(sued.page, 1);
  }
  await frames(sued.page, 10);
  const freed = await visitorsIn(sued.page);
  assert.equal(freed.now, "diet-coke", "still there to be caught");
  assert.ok(freed.left < left, "and it goes on");
  assert.deepEqual(sued.errors, []);
  await sued.context.close();

  const posting = await open(
    phone,
    richAt("exile", { heat: { news: 900 }, posting: { typed: 140 }, visitors: crossing }),
    true,
    true,
  );
  await stopClock(posting.page);
  await posting.page.touchscreen.tap(195, 380);
  await frames(posting.page, 60);
  await posting.page.keyboard.press("p");
  await frames(posting.page, 4);
  assert.equal(await cardUp(posting.page), "post");
  const covered = await visitorsIn(posting.page);
  await frames(posting.page, 60);
  assert.equal((await visitorsIn(posting.page)).left, covered.left, "the post lies on it");
  await frames(posting.page, 140);
  const after = await visitorsIn(posting.page);
  assert.equal(after.now, "diet-coke");
  assert.ok(after.left < covered.left);
  assert.deepEqual(posting.errors, []);
  await posting.context.close();
});

const awaySave = {
  version: 4,
  state: {
    era: "trust-fund-kid",
    cash: 5000,
    lifetimeEarned: 9000,
    clicks: 50,
    seconds: 300,
    mechanics: {
      visitors: { seed: 7, wait: 900 },
      works: {
        seed: 7,
        done: ["shore-haven", "beach-haven", "patio-gardens", "rail-yards", "commodore"],
        jobs: {
          manhattan: { thing: "convention-center", left: 2 },
          brooklyn: { thing: "trump-village", left: 60 },
        },
      },
    },
  },
};

/** The game at away.html, with its clock stopped and its opening letter put away. */
async function openAway(viewport, save, hasTouch = false) {
  const opened = await open(viewport, null, hasTouch, true);
  const { page } = opened;
  if (save) {
    await page.evaluate((raw) => {
      localStorage.setItem("tmm2.away.save", JSON.stringify({ ...raw, savedAt: Date.now() }));
    }, save);
  }
  await page.goto(`${url}away.html`);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await stopClock(page);
  await page.keyboard.press("Enter");
  const tick = (seconds) => frames(page, seconds * 4, 250);
  await tick(1);
  const state = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      return JSON.parse(localStorage.getItem("tmm2.away.save")).state;
    });
  return { ...opened, tick, state };
}

test(
  "the other game wants its money first, takes time to build, and keeps its own save",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context, tick, state } = await openAway({ width: 1280, height: 720 });
    const usual = await page.evaluate(() => localStorage.getItem("tmm2.save"));
    await page.keyboard.press("1");
    assert.deepEqual((await state()).mechanics.works.jobs, {}, "nothing without the money");
    for (let i = 0; i < 55; i++) {
      await page.keyboard.press("Space");
    }
    await page.keyboard.press("1");
    const paid = await state();
    assert.equal(paid.mechanics.works.jobs.brooklyn.thing, "shore-haven");
    assert.ok(paid.cash < 0.2, `paid for it, ${paid.cash} left`);
    await tick(7);
    assert.deepEqual((await state()).mechanics.works.done, ["shore-haven"]);
    assert.equal(await page.evaluate(() => localStorage.getItem("tmm2.save")), usual);
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "a finished building asks for a decision, and nothing is for sale until it has one",
  {
    timeout: 90_000,
  },
  async () => {
    for (const [viewport, touch] of [
      [{ width: 1280, height: 720 }, false],
      [{ width: 390, height: 844 }, true],
    ]) {
      const { page, errors, context, tick, state } = await openAway(viewport, awaySave, touch);
      await tick(6);
      assert.equal(await cardUp(page), "dilemma");
      const asked = await state();
      assert.equal(asked.mechanics.works.open.thing, "convention-center");
      await page.keyboard.press("m");
      await page.keyboard.press("3");
      await page.keyboard.press("f");
      const held = await state();
      assert.equal(held.mintTier, asked.mintTier);
      assert.deepEqual(held.cabinet, asked.cabinet);
      assert.deepEqual(Object.keys(held.mechanics.works.jobs), ["brooklyn"]);
      await tick(20);
      const later = await state();
      assert.equal(await cardUp(page), "dilemma", "it does not go away by itself");
      assert.ok(later.cash > held.cash, "money keeps coming in");
      assert.ok(later.mechanics.works.jobs.brooklyn.left < 45, "and work goes on");
      assert.equal(later.mechanics.visitors.wait, asked.mechanics.visitors.wait);
      await page.keyboard.press("2");
      await tick(1);
      const { said } = (await state()).mechanics.works.open;
      assert.equal(said.answer, 1);
      await page.clock.resume();
      await page.reload();
      await page.waitForFunction(() => document.body.dataset.ready === "true");
      await stopClock(page);
      await page.keyboard.press("Enter");
      await tick(1);
      assert.deepEqual((await state()).mechanics.works.open.said, said, "a reload changes nothing");
      assert.equal(await cardUp(page), "dilemma");
      await page.keyboard.press("Enter");
      await tick(1);
      assert.equal((await state()).mechanics.works.open, null);
      assert.notEqual(await cardUp(page), "dilemma");
      await page.keyboard.press("m");
      assert.equal((await state()).mintTier, asked.mintTier + 1, "the shop is open again");
      assert.deepEqual(errors, []);
      await context.close();
    }
  },
);
