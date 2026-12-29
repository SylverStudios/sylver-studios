import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { after, afterEach, before, test as declare } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import { MOMENT_KINDS } from "../src/away/moment-kinds.ts";

/** "2/3" runs the second of every three tests, so that three jobs can share them. */
const [GROUP, GROUPS] = (process.env.TEST_GROUP || "1/1").split("/").map(Number);
let declared = 0;
function test(...args) {
  declared += 1;
  if (declared % GROUPS === GROUP % GROUPS) {
    declare(...args);
  }
}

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
/** What the server cannot find. */
let missing = null;

before(async () => {
  server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const file = join(DIST, path === "/" ? "index.html" : path);
    try {
      assert.ok(!missing?.test(path));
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

afterEach(() => {
  missing = null;
});

const savedState = (page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    return JSON.parse(localStorage.getItem("tmm2.away.save")).state;
  });

/**
 * Drawing in software is nearly all a frame costs, so while the page is `unseen` nothing reaches the
 * canvas. Everything else in the frame still runs.
 */
const mayGoUnseen = () => {
  const { prototype } = WebGLRenderingContext;
  for (const name of ["clear", "drawArrays", "drawElements"]) {
    const draw = prototype[name];
    prototype[name] = function (...args) {
      if (!window.unseen) {
        draw.apply(this, args);
      }
    };
  }
};

async function open(viewport, save, { scale = 1, ...options } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, ...options });
  await context.clock.install();
  await context.addInitScript(mayGoUnseen);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  if (save) {
    await page.addInitScript((raw) => {
      if (!localStorage.getItem("tmm2.away.save")) {
        localStorage.setItem("tmm2.away.save", raw);
      }
    }, JSON.stringify(save));
  }
  await page.goto(url);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  return { page, errors, context };
}

const unseen = (page, hidden) =>
  page.evaluate((now) => {
    window.unseen = now;
  }, hidden);

async function stopClock(page) {
  await unseen(page, true);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await unseen(page, false);
}

/** Plays a stopped game for this long, many times faster than it runs, and draws only the end. */
async function play(page, seconds) {
  await unseen(page, true);
  await page.clock.runFor(Math.round(seconds * 1000));
  await unseen(page, false);
  await page.clock.runFor(17);
}

/** Opens the game with its clock stopped: from here on time passes only in `play`. */
async function openStill(...args) {
  const opened = await open(...args);
  await stopClock(opened.page);
  return opened;
}

/** Waits for a page that is loading again, with its clock running, and stops the clock. */
async function reopened(page) {
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await stopClock(page);
}

test(
  "the tab opened last has the save, and the other one can take it back",
  { timeout: 90_000 },
  async () => {
    const { page: older, errors, context } = await openStill({ width: 1280, height: 720 });
    await older.keyboard.press("Enter");
    for (let i = 0; i < 5; i++) {
      await older.keyboard.press("Space");
    }
    assert.equal((await savedState(older)).clicks, 5);

    await unseen(older, true);
    await context.clock.resume();
    const newer = await context.newPage();
    await newer.goto(url);
    await reopened(newer);
    await newer.keyboard.press("Enter");
    await newer.keyboard.press("Space");
    assert.equal((await savedState(newer)).clicks, 6);

    await older.bringToFront();
    await play(older, 0.5);
    assert.equal((await savedState(older)).clicks, 6, "the older tab saves nothing");
    await unseen(newer, true);
    await context.clock.resume();
    await Promise.all([older.waitForEvent("load"), older.keyboard.press("Enter")]);
    await reopened(older);
    await older.keyboard.press("Enter");
    await older.keyboard.press("Space");
    assert.equal((await savedState(older)).clicks, 7, "until it is opened again");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("plays without storage, and says that nothing is saved", { timeout: 90_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.clock.install();
  await context.addInitScript(mayGoUnseen);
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
  await reopened(page);
  await page.keyboard.press("Enter");
  await play(page, 3);
  assert.ok(await momentAt(page, "unsaved"));
  assert.deepEqual(errors, []);
  await context.close();
});

test("plays without its sounds or its news", { timeout: 90_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.clock.install();
  await context.addInitScript(mayGoUnseen);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  missing = /click-|whoosh|build-thud|news-bank|music-/;
  await page.goto(url);
  await reopened(page);
  await page.keyboard.press("Enter");
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Space");
    await play(page, 0.2);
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
    missing = /fonts\//;
    await page.goto(url);
    await page.waitForFunction(() =>
      document.querySelector("#loading p")?.textContent.includes("walked out"),
    );
    missing = null;
    await page.click("#loading");
    await page.waitForFunction(() => document.body.dataset.ready === "true");
    await context.close();
  },
);

/** A button of the dock: where it is on the page, and how much behind it is new. */
const dock = (page, id) =>
  page.evaluate((wanted) => {
    const all = document.body.dataset.dock.split(" ").map((each) => each.split(","));
    const [, x, y, unread] = all.find(([name]) => name === wanted);
    const canvas = document.querySelector("canvas");
    const zoom = canvas.getBoundingClientRect().width / canvas.width;
    return { at: [x * zoom, y * zoom], unread: Number(unread) };
  }, id);

/** What tells a save of this game from one of the game before it. */
const begun = { works: { seed: 7 } };

/** The red button on Fred, who is first in the row, at 1280 by 720. */
const FIRE = [530, 640];
/** Father has done this many of the 110.5 seconds before his time comes. */
const fredAt = (served) => ({
  version: 6,
  savedAt: Date.now(),
  state: {
    cash: 500,
    cronies: { "fred-trump": { served } },
    working: ["fred-trump"],
    mechanics: begun,
  },
});

/** The middle of the top of a moment, at 1280 by 720. Null when it is not up. */
const momentAt = async (page, id) => {
  const all = await page.evaluate(() => document.body.dataset.moments.split(" "));
  const at = all.find((each) => each.startsWith(`${id}@`))?.split("@")[1];
  return at ? at.split(",").map((each, i) => (Number(each) + [40, 10][i]) * 2) : null;
};

async function until(page, done) {
  let state = await savedState(page);
  for (let i = 0; i < 60 && !done(state); i++) {
    await play(page, 0.5);
    state = await savedState(page);
  }
  return state;
}

/** How high whoever has been fired is above the foot of the screen, in the game's own pixels. Null when nobody is in the air. */
const flying = (page) =>
  page.evaluate(() => {
    const [, y] = document.body.dataset.flying.split(",").map(Number);
    return y === undefined ? null : document.querySelector("canvas").height - y;
  });

const firesFred = async (reducedMotion) => {
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, fredAt(109.5), {
    reducedMotion,
  });
  await page.keyboard.press("Enter");
  await page.mouse.click(...FIRE);
  assert.deepEqual((await savedState(page)).working, ["fred-trump"], "one press is too few");
  await play(page, 2);
  await page.mouse.click(...FIRE);
  const { cash, gone } = await savedState(page);
  assert.deepEqual(gone, [{ id: "fred-trump", how: "fired" }]);
  assert.ok(cash > 500, `it pays: ${cash}`);
  await play(page, 0.3);
  assert.equal(await flying(page), null, "he takes it in first");
  const heights = [];
  for (let i = 0; i < 27; i++) {
    await play(page, 0.1);
    heights.push(await flying(page));
  }
  assert.ok(Math.max(...heights) > 250, `he goes up over the map: ${heights}`);
  assert.equal(heights.at(-1), null, "and he is gone");
  await page.keyboard.press("f");
  await page.keyboard.press("r");
  assert.deepEqual((await savedState(page)).working, ["roy-cohn"]);
  assert.deepEqual(errors, []);
  await context.close();
};

test("fire Fred while there is time, and he flies out and stays gone", { timeout: 90_000 }, () =>
  firesFred("no-preference"),
);

/** Everybody who can be seen: what they are now, and where to press them. */
const room = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const zoom = canvas.getBoundingClientRect().width / canvas.width;
    return Object.fromEntries(
      document.body.dataset.room.split(" ").map((each) => {
        const [id, look, x, y] = each.split(/[/@,]/);
        return [id, { look, at: [x * zoom, y * zoom] }];
      }),
    );
  });

/** Whoever is moving up the line: how far across the page they are, and how much of them shows. */
const coming = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const zoom = canvas.getBoundingClientRect().width / canvas.width;
    return Object.fromEntries(
      (document.body.dataset.coming || "")
        .split(" ")
        .filter(Boolean)
        .map((each) => {
          const [id, , x, shown] = each.split(/[/@,]/);
          return [id, { at: x * zoom, shown: Number(shown) }];
        }),
    );
  });

/** Watches the line move up, until it has. */
async function movingUp(page) {
  const seen = [];
  for (let i = 0; i < 40 && (seen.length === 0 || Object.keys(seen.at(-1)).length > 0); i++) {
    await play(page, 0.04);
    const now = await coming(page);
    if (seen.length > 0 || Object.keys(now).length > 0) {
      seen.push(now);
    }
  }
  return seen.slice(0, -1);
}

for (const [how, viewport, options] of [
  ["a mouse", { width: 1280, height: 720 }, {}],
  ["less motion", { width: 390, height: 664 }, { reducedMotion: "reduce", hasTouch: true }],
]) {
  test(
    `with ${how}, the next in line is revealed on the way to the door, and hired only once there`,
    { timeout: 90_000 },
    async () => {
      const { page, errors, context } = await openStill(viewport, fredAt(0), options);
      await page.keyboard.press("Enter");
      await play(page, 1);
      assert.deepEqual(await coming(page), {}, "nobody moves up in a save that has just been read");
      const before = await room(page);
      const [door, y] = before["roy-cohn"].at;
      const behind = before["john-barron"].at[0];
      const press = () =>
        options.hasTouch ? page.touchscreen.tap(door, y) : page.mouse.click(door, y);
      await press();
      await press();
      await play(page, 0.1);
      await press();
      const session = await context.newCDPSession(page);
      const finger = (type, touchPoints) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints });
      if (options.hasTouch) {
        await finger("touchStart", [{ x: door, y }]);
      }
      const way = await movingUp(page);
      if (options.hasTouch) {
        await finger("touchEnd", []);
      }
      const { working } = await savedState(page);
      assert.deepEqual(working, ["fred-trump", "roy-cohn"], "one press hires one of them");
      const [john, louise] = ["john-barron", "louise-sunshine"].map((id) =>
        way.map((each) => each[id]),
      );
      for (const each of [john, louise]) {
        assert.ok(each.length > 2);
        assert.ok(each[0].shown < 0.6 && each.at(-1).shown > 0.8);
        assert.ok(each.every(({ shown }, i) => i === 0 || shown >= each[i - 1].shown));
      }
      if (options.reducedMotion) {
        assert.ok(
          john.every(({ at }) => Math.abs(at - door) < 2),
          "nobody travels",
        );
      } else {
        assert.ok(john[0].at > door + 20 && john[0].at <= behind + 2);
        assert.ok(
          john.some(({ at, shown }) => at > door + 20 && shown > 0.3),
          "seen on the way",
        );
        assert.ok(Math.abs(john.at(-1).at - door) < 8);
      }
      await play(page, 0.5);
      await press();
      assert.equal((await savedState(page)).working.at(-1), "john-barron");
      assert.deepEqual(errors, []);
      await context.close();
    },
  );
}

test(
  "the line moves up when somebody gives up, and stops with the last",
  {
    timeout: 90_000,
  },
  async () => {
    const chairs = ["roy-cohn", "john-barron", "louise-sunshine"];
    const left = ["abe-beame", "stanley-friedman", "barbara-res", "andy-warhol", "ivana-trump"];
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      {
        ...fredAt(0),
        state: {
          ...fredAt(0).state,
          cash: 1e6,
          cronies: Object.fromEntries(chairs.map((id) => [id, { served: 20 }])),
          working: chairs,
          gone: left.map((id) => ({ id, how: "left" })),
          line: { turns: {}, seconds: 28 },
        },
      },
    );
    await page.keyboard.press("Enter");
    const way = await movingUp(page);
    assert.equal(way[0]["matthew-calamari"].shown, 0, "he waits until the door is clear");
    assert.equal(way[0]["fred-trump"].shown, 0, "who goes behind him");
    await play(page, 0.5);
    const now = await room(page);
    assert.equal(now["matthew-calamari"].look, "offered");
    assert.equal(now["fred-trump"].look, "next");
    await page.keyboard.press("g");
    await page.keyboard.press("r");
    const last = await movingUp(page);
    assert.deepEqual(Object.keys(last[0]), ["fred-trump"], "nobody is left to come in behind him");
    await play(page, 0.5);
    const { gone, working } = await savedState(page);
    assert.equal(gone.at(-1).id, "roy-cohn");
    assert.equal(working.at(-1), "matthew-calamari");
    assert.equal((await room(page))["fred-trump"].look, "offered");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

for (const [how, viewport, options] of [
  ["a mouse", { width: 1280, height: 720 }, {}],
  ["a finger", { width: 320, height: 568 }, { hasTouch: true, scale: 2 }],
]) {
  test(
    `with ${how}, a full room takes somebody new in place of another`,
    { timeout: 90_000 },
    async () => {
      const people = ["roy-cohn", "john-barron", "louise-sunshine"];
      const { page, errors, context } = await openStill(
        viewport,
        {
          ...fredAt(0),
          state: {
            ...fredAt(0).state,
            cronies: Object.fromEntries(people.map((id) => [id, { served: 40 }])),
            working: people,
          },
        },
        options,
      );
      await page.keyboard.press("Enter");
      await play(page, 1);
      const press = async (id) => {
        const [x, y] = (await room(page))[id].at;
        await (options.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        await play(page, 0.1);
      };
      const choosing = () => page.evaluate(() => document.body.dataset.choosing);
      assert.equal((await room(page))["fred-trump"].look, "offered");
      await press("fred-trump");
      assert.equal(await choosing(), "fred-trump");
      const { seconds } = await savedState(page);
      await play(page, 1);
      assert.ok((await savedState(page)).seconds > seconds, "the game goes on while he chooses");
      await page.keyboard.press("Escape");
      await play(page, 0.1);
      assert.equal(await choosing(), "");
      await press("fred-trump");
      await press("john-barron");
      const { working, gone } = await savedState(page);
      assert.deepEqual(working, ["roy-cohn", "louise-sunshine", "fred-trump"]);
      assert.deepEqual(gone, [{ id: "john-barron", how: "fired" }]);
      const next = (await room(page))["abe-beame"].at[0];
      const waits = (await coming(page))["abe-beame"];
      assert.equal(waits.shown, 0, "the line waits until the chair is empty");
      assert.ok(waits.at > next + 20);
      await press("fred-trump");
      await press("fred-trump");
      assert.equal((await savedState(page)).gone.length, 1, "those presses were for John Barron");
      await play(page, 4);
      assert.deepEqual(await coming(page), {});
      await press("roy-cohn");
      assert.equal((await savedState(page)).gone.length, 1);
      await press("roy-cohn");
      assert.equal((await savedState(page)).gone.length, 2, "early, it takes two presses");
      assert.deepEqual(errors, []);
      await context.close();
    },
  );
}

test("he flies out with less motion too", { timeout: 90_000 }, () => firesFred("reduce"));

test("someone left too long walks out, and it pays nothing", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, fredAt(139.5));
  await page.keyboard.press("Enter");
  const { cash, gone } = await until(page, (state) => state.working.length === 0);
  assert.deepEqual(gone, [{ id: "fred-trump", how: "left" }]);
  assert.ok(cash < 500.1, `nothing but what he took out of the fund: ${cash}`);
  await play(page, 3.5);
  assert.deepEqual(errors, []);
  await context.close();
});

/** Holds a finger still, for longer than a tap. */
async function hold(page, x, y, ms = 700) {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await play(page, ms / 1000);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("a hold explains a button and buys nothing, and a tap buys", { timeout: 90_000 }, async () => {
  const save = {
    version: 2,
    savedAt: Date.now(),
    state: { cash: 5000, lifetimeEarned: 5000, mechanics: begun },
  };
  const tall = {
    viewport: { width: 390, height: 760 },
    scale: 1,
    label: [85, 440],
    middle: [100, 494],
    entertain: [142, 387],
  };
  const short = {
    viewport: { width: 390, height: 664 },
    scale: 3,
    label: [125, 453],
    middle: [100, 502],
    entertain: [140, 397],
  };
  for (const { viewport, scale, label, middle, entertain } of [tall, short]) {
    const { page, errors, context } = await openStill(viewport, save, { hasTouch: true, scale });
    await page.touchscreen.tap(195, 380);
    await play(page, 0.5);
    for (const spot of [label, middle]) {
      await hold(page, ...spot);
      await play(page, 0.3);
    }
    const { mintTier, mechanics } = await savedState(page);
    assert.deepEqual([mintTier, mechanics.works.done ?? []], [0, []], "a hold only asks");
    assert.equal(mechanics.reading.held, true, "and need not be taught again");
    await page.touchscreen.tap(...label);
    await play(page, 0.5);
    assert.equal((await savedState(page)).mintTier, 1, "a tap buys, label or not");
    await page.touchscreen.tap(...middle);
    await play(page, 0.5);
    assert.deepEqual(
      (await savedState(page)).mechanics.works.done,
      ["shore-haven"],
      "and so does its middle",
    );
    await page.touchscreen.tap(...entertain);
    await play(page, 0.5);
    await page.touchscreen.tap(...label);
    await play(page, 0.5);
    assert.deepEqual(
      (await savedState(page)).mechanics.works.done,
      ["shore-haven", "convention-center"],
      "the other tab sells what happens once",
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("settings stay put, and a save can be carried over by hand", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill(
    { width: 1280, height: 720 },
    { version: 3, savedAt: Date.now(), state: { cash: 5, era: "casinos", mechanics: begun } },
  );
  const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem("tmm2.settings")));
  await page.keyboard.press("Enter");
  await play(page, 0.3);
  await page.mouse.click(...(await dock(page, "settings")).at);
  await play(page, 0.5);
  await page.mouse.click(408, 160);
  await page.mouse.click(976, 328);
  await play(page, 0.3);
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

  const other = {
    version: 3,
    savedAt: Date.now(),
    state: { cash: 777, era: "trust-fund-kid", mechanics: begun },
  };
  const packed = Buffer.from(JSON.stringify(other)).toString("base64");
  await page.locator(".save-box textarea").fill(packed);
  await page.locator(".save-box button", { hasText: "Load" }).click();
  await play(page, 1.5);
  const { cash, era } = await savedState(page);
  assert.deepEqual([cash, era], [777, "trust-fund-kid"]);
  assert.equal((await settings()).music, 0);
  await page.keyboard.press("Enter");
  await play(page, 0.5);
  await page.keyboard.press("Space");
  assert.equal((await savedState(page)).clicks, 1, "the game plays on after loading");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a finger reads the gallery and the statistics", { timeout: 90_000 }, async () => {
  const save = {
    version: 4,
    savedAt: Date.now(),
    state: { cash: 500, era: "casinos", cabinet: { "roy-cohn": { level: 1 } }, mechanics: begun },
  };
  const { page, errors, context } = await openStill({ width: 390, height: 760 }, save, {
    hasTouch: true,
  });
  await page.touchscreen.tap(195, 380);
  const told = await until(page, ({ mechanics }) => mechanics.achievements.backdated === 0);
  const { earned, fresh } = told.mechanics.achievements;
  assert.ok("countersue" in earned, "an old save is given what it shows it has done");
  assert.deepEqual(fresh, [], "in one notice, not one each");

  await page.touchscreen.tap(...(await dock(page, "statistics")).at);
  await play(page, 6);
  const read = (await savedState(page)).mechanics.achievements;
  assert.ok(read.earned["first-in-his-class"] > 0, "looking yourself up counts, and is dated");
  await page.touchscreen.tap(360, 254);
  await until(page, ({ mechanics }) =>
    mechanics.reading.news.some(({ id }) => id === "achievement/first-in-his-class"),
  );

  await page.touchscreen.tap(...(await dock(page, "achievements")).at);
  await play(page, 0.6);
  await page.touchscreen.tap(360, 254);
  await play(page, 0.3);
  await page.touchscreen.tap(290, 600);
  assert.equal((await savedState(page)).clicks, 1, "the game plays on");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a finger sends a post once it is written, and not before", { timeout: 90_000 }, async () => {
  const save = {
    version: 6,
    savedAt: Date.now() + 60_000,
    state: { era: "apprentice", mechanics: { ...begun, posting: { typed: 138 } } },
  };
  const { page, errors, context } = await openStill({ width: 320, height: 568 }, save, {
    hasTouch: true,
    scale: 3,
  });
  await page.touchscreen.tap(160, 280);
  await play(page, 1);
  const tap = async (x, y) => {
    await page.touchscreen.tap(x, y);
    await play(page, 0.1);
    const { typed, posts } = (await savedState(page)).mechanics.posting;
    return [typed, posts];
  };
  assert.deepEqual(await tap(180, 368), [139, 0], "his phone is still a place to press him");
  assert.deepEqual(await tap(250, 420), [140, 0]);
  assert.deepEqual(await tap(207, 368), [141, 0], "beside it is him");
  assert.deepEqual(await tap(201, 368), [0, 1], "and it is 44 pixels wide");
  assert.deepEqual(errors, []);
  await context.close();
});

const withMoney = {
  version: 3,
  savedAt: Date.now(),
  state: { cash: 500, lifetimeEarned: 500, mechanics: begun },
};

test("he speaks one line at a time, fetching only his era's", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, withMoney);
  await page.addInitScript(() => {
    window.said = [];
    const his = new WeakSet();
    Object.defineProperty(navigator, "audioSession", { value: { type: "auto" } });
    window.AudioContext = class extends AudioContext {
      constructor(...args) {
        super(...args);
        window.context = this;
      }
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
  await page.clock.resume();
  await page.reload();
  await reopened(page);
  await page.keyboard.press("Enter");
  /** A recording is decoded in real time, so his clock moves on in small steps. */
  const lines = async (count) => {
    let said = [];
    for (let i = 0; i < 50 && said.length < count; i++) {
      await play(page, 0.1);
      said = await page.evaluate(() => window.said);
    }
    assert.equal(said.length, count);
    return said;
  };
  await play(page, 5);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    window.said = [];
  });
  await page.keyboard.press("f");
  assert.equal((await lines(1))[0].to, 0, "he has something to say about his father");
  await page.keyboard.press("m");
  const said = await lines(2);
  for (let i = 1; i < said.length; i++) {
    const { to } = said[i - 1];
    assert.ok(to > 0 && to <= said[i].from + 5, `line ${i} waited for the one before`);
  }
  assert.ok(fetched.size > 20 && fetched.size < 200, `${fetched.size} recordings fetched`);

  const turns = (state) =>
    page.evaluate(async (wanted) => {
      while (window.context.state !== wanted) {
        await new Promise((resolve) => {
          window.context.addEventListener("statechange", resolve, { once: true });
        });
      }
    }, state);
  assert.equal(await page.evaluate(() => navigator.audioSession.type), "playback");
  await turns("running");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await turns("suspended");
  await page.keyboard.press("Shift");
  await turns("running");
  assert.deepEqual(errors, []);
  await context.close();
});

/** Where it stands on the map at 1280 by 720. */
const MAR_A_LAGO = [950, 422];
const cardUp = (page) => page.evaluate(() => document.body.dataset.card);
const story = (page) => page.evaluate(() => document.body.dataset.open);
/** Everything is for sale, and he can pay for all of it. */
const spree = (era, things, state = {}) => ({
  version: 6,
  savedAt: Date.now(),
  state: {
    era,
    cash: 1e24,
    lifetimeEarned: 1e24,
    clicks: 50,
    mechanics: {
      ...begun,
      visitors: { seed: 7, wait: 900 },
      works: { seed: 7, quiet: 900, done: things },
    },
    ...state,
  },
});
const boughtMore = ({ mechanics }) =>
  Object.values(mechanics.works.more ?? {}).reduce((sum, each) => sum + each, 0);

test("a finger moves the list for sale, and buys nothing by it", { timeout: 90_000 }, async () => {
  const things = JSON.parse(await readFile(new URL("../src/away/things.json", import.meta.url)));
  const has = things.filter(({ era }) => era === "second-term").slice(0, 25);
  const { page, errors, context } = await openStill(
    { width: 390, height: 664 },
    spree(
      "second-term",
      has.map(({ id }) => id),
    ),
    { hasTouch: true },
  );
  const [row, step] = [448, 43];
  await page.touchscreen.tap(195, 380);
  await play(page, 0.5);
  const touch = await context.newCDPSession(page);
  const send = (type, y) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 60, y }] : [] });
  await send("touchStart", row + 3 * step);
  for (let up = 0; up <= 4 * step; up += step / 2) {
    await send("touchMove", row + 3 * step - up);
    await play(page, 0.05);
  }
  await send("touchEnd");
  await play(page, 1);
  const moved = await savedState(page);
  assert.deepEqual([moved.mechanics.works.done.length, boughtMore(moved)], [has.length, 0]);
  await page.touchscreen.tap(100, row);
  await play(page, 0.5);
  assert.equal(boughtMore(await savedState(page)), 1, "UPGRADE is at the top now");
  assert.deepEqual(errors, []);
  await context.close();
});

test("whoever never upgrades is brought to where that is", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill(
    { width: 390, height: 664 },
    spree("casinos", ["harrahs-trump-plaza"]),
    { hasTouch: true, scale: 3 },
  );
  await page.touchscreen.tap(195, 380);
  await play(page, 10);
  // Something new was here until the list moved up by a row.
  await page.touchscreen.tap(100, 585);
  await play(page, 0.5);
  const { mechanics } = await savedState(page);
  assert.deepEqual([mechanics.works.done.length, boughtMore({ mechanics })], [1, 1]);
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "a moment waits under the mouse, goes at a click, and opens only at MORE",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      {
        version: 4,
        savedAt: Date.now(),
        state: {
          era: "casinos",
          cash: 2e7,
          lifetimeEarned: 5000,
          clicks: 9,
          mechanics: { visitors: { seed: 7, wait: 900 }, works: { seed: 7, quiet: 900 } },
        },
      },
    );
    const ID = "thing/mar-a-lago";
    await page.keyboard.press("Enter");
    await play(page, 1);
    await page.keyboard.press("2");
    await play(page, 1);
    const at = await momentAt(page, ID);
    await page.mouse.move(...at);
    await play(page, 20);
    assert.ok(await momentAt(page, ID), "it stays while it is pointed at");
    await page.mouse.move(150, 420);
    await play(page, 4.5);
    assert.equal(await momentAt(page, ID), null, "and has no more time than it had left");
    await page.keyboard.press("3");
    assert.equal((await savedState(page)).mechanics.works.done.length, 2, "the shop is open");
    await page.keyboard.press("4");
    const { more } = (await savedState(page)).mechanics.works;
    assert.equal(Object.values(more).length, 1, "and sells more of what he has");
    await play(page, 1);
    const [{ id }] = await momentsUp(page);
    await page.mouse.click(...(await momentAt(page, id)));
    await play(page, 0.3);
    assert.deepEqual([await momentAt(page, id), await story(page)], [null, ""], "a click ends it");
    await page.keyboard.press("7");
    await page.keyboard.press("7");
    await play(page, 1);
    const [, last] = await momentsUp(page);
    await page.mouse.click(...last.more);
    await play(page, 20);
    assert.equal(await story(page), last.id, "MORE opens it, and it stays while it is open");
    const inSight = () => page.evaluate(() => document.body.dataset.moments);
    assert.equal(await inSight(), "", "and nothing is half behind it");
    const { clicks } = await savedState(page);
    await page.mouse.click(150, 420);
    await play(page, 0.1);
    assert.equal(await story(page), "");
    assert.equal((await savedState(page)).clicks, clicks + 1, "the press that shut it counts");
    assert.notEqual(await inSight(), "", "what was behind it had waited");
    await play(page, 9);
    assert.equal(await inSight(), "", "and goes by itself");
    await page.mouse.click(...MAR_A_LAGO);
    await play(page, 0.1);
    assert.equal(await story(page), ID, "the map tells it again");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

/** Everything that is up: what it is, and where its MORE is on the page if it has one. */
const momentsUp = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const zoom = canvas.getBoundingClientRect().width / canvas.width;
    return (document.body.dataset.moments || "")
      .split(" ")
      .filter(Boolean)
      .map((each) => {
        const [id, , more] = each.split("@");
        return { id, kind: id.split("/")[0], more: more?.split(",").map((at) => at * zoom) };
      });
  });

/** Somebody who has been at work for so many seconds. */
const atWork = (id, served) => ({ cronies: { [id]: { served } }, working: [id] });

/** Where the next state to pick a fight with stands on the map at 1280 by 720. */
const CALIFORNIA = [452, 340];

/** Where each kind of moment comes from. Between them they bring up every one there is. */
const momentMakers = (things) => {
  const calm = { visitors: { seed: 7, wait: 900 } };
  const rich = { cash: 1e6, lifetimeEarned: 1e6, clicks: 50 };
  const before = (era) =>
    things.filter((each) => each.era === era && each.kind !== "finale").map(({ id }) => id);
  const lastEra = (own) => ({
    ...rich,
    era: "second-term",
    cash: 1e20,
    lifetimeEarned: 1e20,
    mechanics: {
      ...calm,
      works: { seed: 7, done: before("second-term").slice(0, 25) },
      "second-term": { fights: ["Maine"], ...own },
    },
  });
  return [
    {
      state: { ...atWork("fred-trump", 130), cash: 1e6, mechanics: { ...begun, ...calm } },
      kinds: ["honors", "first-cent", "thing", "fired", "hired", "achievement", "unsaved"],
      steps: ["Space", "1", "f", "r", "full"],
    },
    {
      state: {
        ...rich,
        era: "casinos",
        ...atWork("roy-cohn", 400),
        mechanics: { ...begun, visitors: { seed: 7, wait: 1 } },
      },
      kinds: ["left", "clipping"],
      steps: ["", ...Array(12).fill("e")],
    },
    {
      state: {
        ...rich,
        ...atWork("andy-warhol", 5),
        mechanics: { ...calm, works: { seed: 7, done: before("trust-fund-kid") } },
      },
      kinds: ["goodbye"],
      steps: ["1", ...Array(8).fill(""), ...Array(6).fill("Space")],
    },
    {
      state: lastEra({ wait: 1, judges: { "kennedy-center": 999, china: 64, arch: 6 } }),
      kinds: ["tribute", "blocked", "ruled"],
      steps: ["", ...Array(9).fill("e")],
    },
    {
      state: lastEra({ wait: 900, judges: { "kennedy-center": 999, china: 999, arch: 999 } }),
      kinds: ["fight"],
      steps: [...Array(4).fill(""), CALIFORNIA],
    },
    {
      state: { ...rich, idle: 29, mechanics: { ...begun, ...calm } },
      kinds: ["woken"],
      steps: ["", "Space"],
    },
  ];
};

/** Without the shaking, which moves everything away from where it says it is: a firing shakes for half a second. */
const steady = () => ({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: new URL(url).origin,
        localStorage: [{ name: "tmm2.settings", value: JSON.stringify({ shake: false }) }],
      },
    ],
  },
});

test("MORE on every kind of moment opens its story", { timeout: 300_000 }, async () => {
  const things = JSON.parse(
    await readFile(new URL("../src/away/things.json", import.meta.url), "utf8"),
  );
  const seen = new Map();
  for (const { state, kinds, steps } of momentMakers(things)) {
    // Saved a little later than now, so that nothing happens before the screen is there to show it.
    const save = { version: 6, savedAt: Date.now() + 60_000, state };
    const { page, errors, context } = await openStill({ width: 1280, height: 720 }, save, steady());
    await page.keyboard.press("Enter");
    for (const step of steps) {
      if (kinds.every((kind) => seen.has(kind))) {
        break;
      }
      if (step === "full") {
        await page.evaluate(() => {
          Storage.prototype.setItem = () => {
            throw new DOMException("Full", "QuotaExceededError");
          };
          window.dispatchEvent(new Event("pagehide"));
        });
      } else if (Array.isArray(step)) {
        await page.mouse.click(...step);
        await page.mouse.move(150, 420);
      } else if (step !== "") {
        await page.keyboard.press(step);
      }
      for (let i = 0; i < 4; i++) {
        await play(page, 0.6);
        for (const { id, kind } of await momentsUp(page)) {
          const now = (await momentsUp(page)).find((each) => each.id === id);
          if (seen.has(kind) || !now) {
            continue;
          }
          seen.set(kind, now.more !== undefined);
          if (!now.more) {
            continue;
          }
          await page.mouse.click(...now.more);
          await play(page, 0.3);
          const opened = await page.evaluate(() => document.body.dataset.open);
          if (kind === "honors") {
            assert.equal(await cardUp(page), "", "nothing else came up");
            const { clicks } = await savedState(page);
            await page.keyboard.press("Space");
            assert.equal((await savedState(page)).clicks, clicks, "all of them are on a page");
          } else {
            assert.equal(opened, id, `MORE on ${id}`);
          }
          await page.keyboard.press("Escape");
          await play(page, 0.3);
        }
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  const bare = MOMENT_KINDS.filter((kind) => seen.get(kind) === false);
  assert.deepEqual(new Set(seen.keys()), new Set(MOMENT_KINDS), "every kind came up");
  assert.deepEqual(bare, ["first-cent", "woken", "unsaved"], "these have nothing more to say");
});

/** On the paper of the story of Shore Haven, at 1280 by 720. */
const STORY = [930, 370];

/** Two things he has bought and somebody he has hired, and the story of none of them read. */
const unopened = () => {
  const done = ["shore-haven", "beach-haven"];
  const unread = [...done.map((id) => `thing/${id}`), "hired/fred-trump"];
  return {
    version: 6,
    savedAt: Date.now() + 60_000,
    state: {
      cash: 5000,
      lifetimeEarned: 9000,
      clicks: 50,
      ...atWork("fred-trump", 5),
      mechanics: {
        visitors: { seed: 7, wait: 900 },
        works: { seed: 7, done },
        reading: { book: unread.map((id) => ({ id })), unread, seen: unread },
      },
    },
  };
};

test("pointing at things leaves the names on the map alone", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, unopened());
  const names = () => page.evaluate(() => document.body.dataset.names.split("|"));
  await page.keyboard.press("Enter");
  await play(page, 1);
  const all = await names();
  assert.deepEqual(all.slice(1), ["MANHATTAN", "QUEENS", "BROOKLYN", "STATEN IS."]);
  assert.match(all[0], /^FRED'S NEW YORK/);
  const spots = {
    receipts: (await dock(page, "receipts")).at,
    "the dock": [214, 650],
    "a row of the shop": [1110, 180],
    "a tab": [1200, 26],
    "a crony": [520, 580],
    "a chair": [712, 600],
    "a thing on the map": [635, 440],
    "the sign": [674, 206],
    "his income": [196, 90],
  };
  for (const [what, at] of Object.entries(spots)) {
    await page.mouse.move(...at);
    await play(page, 0.5);
    assert.deepEqual(await names(), all, what);
  }
  await page.mouse.click(...spots["a thing on the map"]);
  await play(page, 0.3);
  assert.notEqual(await story(page), "");
  assert.ok((await names()).length < all.length, "a story takes away what it covers");
  await page.keyboard.press("Escape");
  await play(page, 0.1);
  assert.deepEqual(await names(), all);
  assert.deepEqual(errors, []);
  await context.close();
});

test("a line of RECEIPTS is new until it is pressed", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, unopened());
  const DOTS = { bought: [400, 136], cronies: [704, 136], first: [618, 216], second: [618, 262] };
  const dots = async () => {
    const { data, width } = PNG.sync.read(await page.screenshot());
    return Object.keys(DOTS).filter((name) => {
      const [x, y] = DOTS[name];
      const [red, green, blue] = data.subarray((y * width + x) * 4);
      return red > 200 && green < 120 && blue < 120;
    });
  };
  const press = async (...at) => {
    await page.mouse.click(...at);
    await play(page, 0.4);
  };
  await page.keyboard.press("Enter");
  await play(page, 1);
  const { at, unread } = await dock(page, "receipts");
  assert.equal(unread, 3);
  await press(...at);
  await press(330, 148);
  assert.deepEqual(await dots(), ["bought", "cronies", "first", "second"], "opening reads nothing");
  await press(400, 230);
  await press(330, 187);
  assert.deepEqual(await dots(), ["bought", "cronies", "second"]);
  await press(400, 276);
  assert.deepEqual(await dots(), ["cronies"], "nothing on its tab is new");
  await press(640, 148);
  await press(400, 230);
  assert.deepEqual(await dots(), []);
  await page.keyboard.press("Escape");
  await play(page, 0.3);
  assert.equal((await dock(page, "receipts")).unread, 0, "nor anywhere");
  await page.clock.resume();
  await savedState(page);
  await page.reload();
  await reopened(page);
  assert.equal((await dock(page, "receipts")).unread, 0, "and it stays read");
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "he falls asleep when he is left alone, and only a press on him wakes him",
  { timeout: 90_000 },
  async () => {
    const save = unopened();
    const { page, errors, context } = await open(
      { width: 390, height: 664 },
      { ...save, state: { ...save.state, idle: 28 } },
      { hasTouch: true, isMobile: true },
    );
    await page.keyboard.press("Enter");
    await play(page, 4);
    const asleep = await savedState(page);
    const { at } = await dock(page, "receipts");
    await page.touchscreen.tap(...at);
    await play(page, 30);
    await page.keyboard.press("Escape");
    await page.keyboard.press("m");
    await play(page, 6);
    const later = await savedState(page);
    assert.deepEqual([later.cash, later.mintTier], [asleep.cash, asleep.mintTier], "nothing moves");
    assert.equal(await momentAt(page, "woken"), null);
    await page.touchscreen.tap(285, 480);
    await play(page, 1);
    assert.ok(await momentAt(page, "woken"), "a press on him wakes him");
    await play(page, 6);
    assert.ok((await savedState(page)).cash > later.cash, "and the money comes in again");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "nothing but him and the bar of buttons answers while he is asleep",
  { timeout: 90_000 },
  async () => {
    const save = unopened();
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { ...save, state: { ...save.state, idle: 25 } },
    );
    const row = [1100, 130];
    const cursor = () => page.evaluate(() => document.querySelector("canvas").style.cursor);
    // Everything to the right of him: the map, his cronies and the shop.
    const rest = () => page.screenshot({ clip: { x: 500, y: 0, width: 780, height: 660 } });
    await page.keyboard.press("Enter");
    await page.mouse.move(...row);
    await play(page, 2);
    assert.equal(await cursor(), "pointer");
    const card = await rest();
    // Long enough for the moment that says he has dropped off to go.
    await play(page, 20);
    assert.equal(await cursor(), "", "a mouse that lies still lets go of the row");
    const dark = await rest();
    assert.ok(!dark.equals(card));
    for (const at of [[1210, 27], row, [820, 300]]) {
      await page.mouse.move(...at);
      await play(page, 0.5);
      assert.equal(await cursor(), "", `nothing to press at ${at}`);
      await page.mouse.click(...at);
      await page.mouse.wheel(0, 100);
      await play(page, 0.5);
      assert.ok(dark.equals(await rest()), `nothing shows at ${at}`);
    }
    for (const key of ["1", "4", "m", "f", "Escape"]) {
      await page.keyboard.press(key);
    }
    await play(page, 0.5);
    assert.ok(dark.equals(await rest()), "nor for any key");
    await page.mouse.click(...(await dock(page, "receipts")).at);
    await play(page, 0.5);
    assert.ok(!dark.equals(await rest()), "RECEIPTS opens");
    await page.keyboard.press("Escape");
    await play(page, 0.5);
    assert.ok(dark.equals(await rest()), "and shuts");
    await page.mouse.click(...(await dock(page, "sound")).at);
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem("tmm2.settings")).soundOn),
      false,
      "the bar works",
    );
    const { idle, clicks } = await savedState(page);
    // Waking would start it from zero. Asleep, rounding may leave it a hair under 30.
    assert.ok(idle > 29.99, `and wakes nobody: ${idle}`);
    assert.equal(clicks, save.state.clicks);
    await page.mouse.move(...row);
    await page.keyboard.press("Space");
    await play(page, 0.1);
    assert.equal(await cursor(), "pointer", "awake, the row under the mouse answers at once");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "what is there to be read waits in the dark while he is asleep, and goes on when he wakes",
  { timeout: 90_000 },
  async () => {
    const save = unopened();
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { ...save, state: { ...save.state, idle: 25 } },
    );
    const shown = () =>
      page.evaluate(() => ({
        moments: document.body.dataset.moments,
        open: document.body.dataset.open,
      }));
    const awake = async () => (await savedState(page)).idle < 2;
    /** Whether the paper of what is open is as bright as ever at this place. */
    const isLit = async (left, top) => {
      const { data, width } = PNG.sync.read(await page.screenshot());
      return data[(top * width + left) * 4] > 200;
    };
    const eyes = /achievement\/beautiful-blue-eyes@(\d+),(\d+)/;
    await page.keyboard.press("Enter");
    await play(page, 8);
    await page.keyboard.press("Space");
    await play(page, 1);
    const [, x, y] = (await shown()).moments.match(eyes).map(Number);
    await page.mouse.move(x * 2 + 40, y * 2 + 20);
    await play(page, 60);
    assert.match((await shown()).moments, eyes, "a moment waits");
    assert.equal(await isLit(x * 2 + 6, y * 2 + 6), false, "in the dark");
    await page.keyboard.press("Space");
    await play(page, 1);
    assert.ok(await awake());
    assert.equal(await isLit(x * 2 + 6, y * 2 + 6), true, "until he wakes");
    assert.match((await shown()).moments, eyes, "with the time it had left");
    await play(page, 15);
    assert.doesNotMatch((await shown()).moments, eyes, "which a mouse left lying does not stop");
    await page.mouse.click(620, 408);
    await play(page, 1);
    assert.equal(await isLit(...STORY), true);
    await play(page, 40);
    assert.equal(await isLit(...STORY), false, "a story is as dark as the rest");
    await page.mouse.click(1100, 650);
    await play(page, 0.1);
    assert.equal((await shown()).open, "thing/shore-haven", "a story is not cut off");
    await page.mouse.click(230, 400);
    await play(page, 1);
    assert.ok(await awake());
    assert.equal((await shown()).open, "thing/shore-haven", "nor by the press that wakes him");
    assert.equal(await isLit(...STORY), true, "which lights it again");
    await page.mouse.click(230, 400);
    await play(page, 0.1);
    assert.equal((await shown()).open, "", "but by the next one");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("he is asleep when a game is opened again, with nobody over his head", async () => {
  const { page, errors, context } = await openStill(
    { width: 390, height: 664 },
    {
      version: 6,
      savedAt: Date.now() - 3_600_000,
      state: { cash: 0, clicks: 5, mechanics: begun },
    },
    { hasTouch: true, isMobile: true, scale: 3 },
  );
  await page.keyboard.press("Enter");
  await play(page, 2);
  assert.match(await page.evaluate(() => document.body.dataset.room), /fred-trump\/offered/);
  const { data, width } = PNG.sync.read(await page.screenshot({ scale: "css" }));
  // His forehead and his hair, right under whoever is at the door.
  const dots = Array.from({ length: 60 * 32 }, (_, i) => {
    const at = ((398 + Math.floor(i / 60)) * width + 250 + (i % 60)) * 4;
    return data[at] > 150 && data[at] - data[at + 2] > 60;
  });
  const his = dots.filter(Boolean).length / dots.length;
  assert.ok(his > 0.7, `only ${his} of it is his`);
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "a finger opens RECEIPTS and the achievements on the narrowest phone, and reads one at a time",
  { timeout: 90_000 },
  async () => {
    const save = unopened();
    const ids = ["countersue", "john-barron"];
    save.state.mechanics.achievements = { earned: { [ids[0]]: 5, [ids[1]]: 5 }, unopened: ids };
    const { page, errors, context } = await openStill({ width: 320, height: 568 }, save, {
      hasTouch: true,
      scale: 2,
    });
    const tap = async (...at) => {
      await page.touchscreen.tap(...at);
      await play(page, 0.5);
    };
    await tap(160, 280);
    // The corners of 18 pixels around the middle of a button, which is the least there may be.
    const opens = async (id, off) => {
      const [x, y] = (await dock(page, id)).at;
      await tap(x + off, y + off);
    };
    for (const [off, line] of [
      [-8.5, 218],
      [8.5, 241],
    ]) {
      await opens("receipts", off);
      await tap(51, 178);
      await tap(100, line);
      await tap(290, 158);
    }
    assert.equal((await dock(page, "receipts")).unread, 1);
    await opens("achievements", -8.5);
    await tap(290, 158);
    assert.equal((await dock(page, "achievements")).unread, 2, "opening reads nothing");
    await opens("achievements", 8.5);
    await tap(101, 200);
    await tap(290, 158);
    assert.equal((await dock(page, "achievements")).unread, 1);
    const { achievements } = (await savedState(page)).mechanics;
    assert.deepEqual(achievements.unopened, ["john-barron"], "the one he pressed is not new");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "coming back to the window plays nothing from while it was away",
  { timeout: 90_000 },
  async () => {
    const things = JSON.parse(
      await readFile(new URL("../src/away/things.json", import.meta.url), "utf8"),
    );
    const { page, errors, context } = await open(
      { width: 1280, height: 720 },
      {
        version: 6,
        savedAt: Date.now(),
        state: {
          era: "casinos",
          cash: 1e6,
          lifetimeEarned: 1e6,
          cronies: { "fred-trump": { served: 5 } },
          working: ["fred-trump"],
          mechanics: {
            visitors: { seed: 7, wait: 900 },
            works: {
              seed: 7,
              done: things.filter(({ era }) => era === "trust-fund-kid").map(({ id }) => id),
            },
          },
        },
      },
    );
    await page.addInitScript(() => {
      window.AudioContext = class extends AudioContext {
        constructor(...args) {
          super(...args);
          window.context = this;
          window.starts = [];
        }
        createBufferSource() {
          const source = super.createBufferSource();
          const start = source.start.bind(source);
          source.start = (...args) => {
            window.starts.push(this.state);
            start(...args);
          };
          return source;
        }
      };
    });
    await page.reload();
    await reopened(page);
    const turns = (state) =>
      page.waitForFunction((now) => window.context.state === now, state, { polling: 20 });
    const tell = (event) => page.evaluate((name) => window.dispatchEvent(new Event(name)), event);
    const starts = () => page.evaluate(() => window.starts.splice(0));
    await page.keyboard.press("Enter");
    await play(page, 10);
    await starts();
    await play(page, 10);
    const usual = (await starts()).length;
    assert.ok(usual > 2, `there is plenty to hear: ${usual}`);
    await tell("blur");
    await turns("suspended");
    await starts();
    const { cash } = await savedState(page);
    await play(page, 30);
    assert.deepEqual(await starts(), [], "nothing waits for him to come back");
    assert.ok((await savedState(page)).cash > cash, "and the money came in");
    await tell("focus");
    await turns("running");
    await play(page, 10);
    const back = (await starts()).length;
    assert.ok(back > 0 && back < usual * 2, `he hears what happens now: ${back}, usually ${usual}`);
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "a state that is peeling is held for as long as it is pressed",
  { timeout: 90_000 },
  async () => {
    const things = JSON.parse(
      await readFile(new URL("../src/away/things.json", import.meta.url), "utf8"),
    );
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      {
        version: 4,
        savedAt: Date.now(),
        state: {
          era: "first-term",
          cash: 1e6,
          lifetimeEarned: 1e6,
          mechanics: {
            visitors: { seed: 7, wait: 900 },
            works: {
              seed: 7,
              done: things.map(({ id }) => id),
              count: { rate: 10, seconds: 4, peeled: { Arizona: 1 }, held: {}, after: 0 },
            },
          },
        },
      },
    );
    const count = async () => (await savedState(page)).mechanics.works.count;
    await page.keyboard.press("Enter");
    await play(page, 0.3);
    await page.mouse.move(505, 370);
    await page.mouse.down();
    await play(page, 1);
    const held = await count();
    assert.equal(held.holding, "Arizona");
    await page.mouse.up();
    await play(page, 1);
    const { holding, peeled } = await count();
    assert.equal(holding, null);
    assert.ok(peeled.Arizona > held.peeled.Arizona, "and then it goes on peeling");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

/** Enough money for something that asks for a decision. */
const deciding = {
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
      },
    },
  },
};

test("the game wants its money first and hands over at once", { timeout: 90_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.clock.install();
  await context.addInitScript(mayGoUnseen);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const older = JSON.stringify({ version: 4, state: { era: "exile", cash: 5, clicks: 9 } });
  await context.addInitScript((raw) => localStorage.setItem("tmm2.save", raw), older);
  await page.goto(url);
  await reopened(page);
  await page.keyboard.press("Enter");
  await play(page, 1);
  await page.keyboard.press("1");
  assert.deepEqual((await savedState(page)).mechanics.works.done, [], "nothing without the money");
  for (let i = 0; i < 5; i++) {
    await page.mouse.click(150, 420);
  }
  for (let i = 0; i < 55; i++) {
    await page.keyboard.press("Space");
  }
  assert.equal((await savedState(page)).clicks, 60);
  await page.keyboard.press("1");
  const paid = await savedState(page);
  assert.deepEqual(paid.mechanics.works.done, ["shore-haven"]);
  assert.ok(paid.cash < 0.2, `paid for it, ${paid.cash} left`);
  const kept = await page.evaluate(() => localStorage.getItem("tmm2.save"));
  assert.equal(kept, older, "a save of the game before this one is left alone");
  assert.deepEqual(errors, []);
  await context.close();
});

/** What is in the corner of its page, by the size of the screen. */
const SCREENS = [
  {
    viewport: { width: 1280, height: 720 },
    corner: [960, 600],
    save: [640, 456],
  },
  { viewport: { width: 390, height: 664 }, corner: [310, 452], save: [195, 380] },
];

for (const { viewport, corner, save } of SCREENS) {
  const size = `${viewport.width}x${viewport.height}`;
  test(
    `a playtester starts any era, plays on from it and gets his own game back at ${size}`,
    { timeout: 180_000 },
    async () => {
      const { page, errors, context } = await openStill(viewport, {
        ...deciding,
        savedAt: Date.now(),
      });
      await page.keyboard.press("Enter");
      await play(page, 1);
      const eras = page.locator(".save-box [data-era]");
      const settings = async () => {
        await page.mouse.click(...(await dock(page, "settings")).at);
        await play(page, 0.5);
        await page.mouse.click(...corner);
        await play(page, 0.1);
      };
      const pressed = async () => {
        await play(page, 1);
        await play(page, 2);
        await page.keyboard.press("Enter");
        await play(page, 1);
      };
      await settings();
      const ids = await eras.evaluateAll((all) => all.map(({ dataset }) => dataset.era));
      assert.ok(ids.length >= 5);
      for (const id of ids.toReversed()) {
        const { width, height } = await eras.first().boundingBox();
        assert.ok(Math.min(width, height) >= 44, "a finger can hit it");
        await page.click(`[data-era=${id}]`);
        await pressed();
        const { era, clicks } = await savedState(page);
        assert.equal(era, id);
        await page.keyboard.press("Space");
        assert.equal((await savedState(page)).clicks, clicks + 1, `${id} can be played`);
        await settings();
      }

      await page.click("[data-do=close]");
      await play(page, 0.1);
      await page.keyboard.press("Escape");
      await play(page, 0.1);
      const things = JSON.parse(
        await readFile(new URL("../src/away/things.json", import.meta.url), "utf8"),
      );
      const [first, second] = ids;
      const bought = things.filter(({ era, kind }) => era === first && kind !== "finale");
      const rich = await savedState(page);
      rich.cash = 1e6;
      rich.mechanics.works.done = bought.map(({ id }) => id);
      const code = JSON.stringify({ version: 6, savedAt: Date.now(), state: rich });
      await page.mouse.click(...(await dock(page, "settings")).at);
      await play(page, 0.5);
      await page.mouse.click(...save);
      await page.fill(".save-box textarea", Buffer.from(code).toString("base64"));
      await page.click("[data-do=load]");
      await play(page, 1.5);
      await page.keyboard.press("Enter");
      await play(page, 0.3);
      await page.keyboard.press("1");
      assert.equal((await until(page, ({ era }) => era !== first)).era, second);
      await pressed();
      await page.keyboard.press("Space");
      assert.equal((await savedState(page)).clicks, rich.clicks + 1, "the curtain is open again");

      await settings();
      const aside = () => page.evaluate(() => localStorage.getItem("tmm2.away.save.own"));
      const { cash, mechanics } = JSON.parse(await aside()).state;
      await page.click("[data-do=back]");
      await play(page, 1.5);
      const back = await savedState(page);
      assert.equal(await aside(), null);
      assert.ok(back.cash >= cash && back.cash < cash + 60, `${back.cash}, and ${cash} before`);
      assert.deepEqual(back.mechanics.works.done, deciding.state.mechanics.works.done);
      assert.deepEqual(back.mechanics.achievements.earned, mechanics.achievements.earned);
      assert.deepEqual(errors, []);
      await context.close();
    },
  );
}

test(
  "a purchase asks for a decision, and nothing is for sale until it has one",
  {
    timeout: 90_000,
  },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { ...deciding, savedAt: Date.now() },
    );
    await page.keyboard.press("Enter");
    await play(page, 0.3);
    await page.keyboard.press("7");
    const announced = [];
    for (let i = 0; i < 70 && (await cardUp(page)) !== "dilemma"; i++) {
      await play(page, 0.1);
      announced.push(...(await momentsUp(page)).map(({ id }) => id));
    }
    assert.equal(await cardUp(page), "dilemma");
    assert.ok(!announced.includes("thing/convention-center"), "nothing announces the card");
    await page.keyboard.press("2");
    assert.equal((await savedState(page)).mechanics.works.open.said, null, "that came too soon");
    await play(page, 1);
    const asked = await savedState(page);
    assert.equal(asked.mechanics.works.open.thing, "convention-center");
    await page.keyboard.press("m");
    await page.keyboard.press("3");
    await page.keyboard.press("f");
    const held = await savedState(page);
    assert.equal(held.mintTier, asked.mintTier);
    assert.deepEqual(held.cronies, asked.cronies);
    assert.deepEqual(held.mechanics.works.done, asked.mechanics.works.done);
    await play(page, 20);
    assert.equal(await cardUp(page), "dilemma", "it does not go away by itself");
    await page.keyboard.press("2");
    await play(page, 1);
    const { said } = (await savedState(page)).mechanics.works.open;
    assert.equal(said.answer, 1);
    await page.clock.resume();
    await page.reload();
    await reopened(page);
    await page.keyboard.press("Enter");
    await play(page, 1);
    assert.deepEqual(
      (await savedState(page)).mechanics.works.open.said,
      said,
      "a reload changes nothing",
    );
    assert.equal(await cardUp(page), "dilemma");
    await page.keyboard.press("Enter");
    await play(page, 1);
    assert.equal((await savedState(page)).mechanics.works.open, null);
    assert.notEqual(await cardUp(page), "dilemma");
    await page.keyboard.press("m");
    assert.equal((await savedState(page)).mintTier, asked.mintTier + 1, "the shop is open again");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("fills its window after a resize onto a zoom of exactly 1", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open({ width: 353, height: 429 }, null, { scale: 3 });
  await page.setViewportSize({ width: 369, height: 551 });
  await page.waitForFunction(() => document.querySelector("canvas").width === 369);
  const { width, height } = await page.locator("canvas").boundingBox();
  assert.deepEqual({ width, height }, { width: 369, height: 551 });
  assert.deepEqual(errors, []);
  await context.close();
});
