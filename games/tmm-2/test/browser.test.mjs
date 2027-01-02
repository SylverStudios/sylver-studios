import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, afterEach, before, test as declare } from "node:test";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { MOMENT_KINDS, RECEIPT_KINDS } from "../src/mechanics/reading/moment-kinds.ts";
import { launch, serve } from "../tools/pictures/browser.ts";
import { SCENES } from "../tools/pictures/scenes.ts";
import { shoot } from "../tools/pictures/shoot.ts";
import { sizeOf } from "../tools/pictures/sizes.ts";

/** "2/3" runs the second of every three tests, so that three jobs can share them. */
const [GROUP, GROUPS] = (process.env.TEST_GROUP || "1/1").split("/").map(Number);
let declared = 0;
function test(...args) {
  declared += 1;
  if (declared % GROUPS === GROUP % GROUPS) {
    void declare(...args);
  }
}

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
let server;
let browser;
let url;
/** What the server cannot find. */
let missing = null;

before(async () => {
  server = await serve(DIST, (path) => missing?.test(path) ?? false);
  ({ url } = server);
  browser = await launch();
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
    return JSON.parse(localStorage.getItem("tmm2.game")).state;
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
      if (!localStorage.getItem("tmm2.game")) {
        localStorage.setItem("tmm2.game", raw);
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

/** A game that has drawn its luck. */
const begun = { works: { seed: 7 } };

/** Father has done this many of the 240 seconds before he turns. */
const fredAt = (served, more = {}) => ({
  version: 1,
  savedAt: Date.now(),
  state: {
    cash: 500,
    cronies: { "fred-trump": { served, earned: 100 } },
    working: ["fred-trump"],
    mechanics: begun,
    ...more,
  },
});

/** Everybody in the row: what they are now, where the button with the price and the one beside it are, and what is printed on them. */
const room = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const zoom = canvas.getBoundingClientRect().width / canvas.width;
    return Object.fromEntries(
      document.body.dataset.room.split(" ").map((each) => {
        const [who, price, side, perk] = each.split("@");
        const [id, now] = who.split("/");
        const [priceAt, sideAt] = [price, side].map((at) => at.split(",").map((n) => n * zoom));
        return [id, { now, price: priceAt, side: sideAt, perk }];
      }),
    );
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
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, fredAt(241), {
    reducedMotion,
  });
  await page.keyboard.press("Enter");
  await play(page, 1);
  await page.mouse.click(...(await room(page))["fred-trump"].side);
  const { cash, gone } = await savedState(page);
  assert.deepEqual(gone, [{ id: "fred-trump", how: "fired" }], "one press is enough");
  assert.ok(cash > 590, `it pays all that he brought in: ${cash}`);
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
  assert.deepEqual((await savedState(page)).working, [], "he does not take his calls yet");
  await page.keyboard.press("r");
  assert.deepEqual((await savedState(page)).working, ["roy-cohn"]);
  assert.deepEqual(errors, []);
  await context.close();
};

test("fire Fred once he has turned, and he flies out", { timeout: 90_000 }, () =>
  firesFred("no-preference"),
);

test("he flies out with less motion too", { timeout: 90_000 }, () => firesFred("reduce"));

for (const [how, viewport, options] of [
  ["a mouse", { width: 1280, height: 720 }, {}],
  ["a finger", { width: 320, height: 568 }, { hasTouch: true, scale: 2 }],
]) {
  test(
    `with ${how}, he looks for somebody, hires them, pays them more, and fires them with a hold`,
    { timeout: 90_000 },
    async () => {
      const { page, errors, context } = await openStill(viewport, fredAt(0), options);
      await page.keyboard.press("Enter");
      await play(page, 1);
      const press = async (at) => {
        await (options.hasTouch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
        await play(page, 0.6);
      };
      const considered = async () =>
        Object.entries(await room(page)).find(([, { now }]) => now === "available")[0];
      const first = await considered();
      await press((await room(page))[first].side);
      const second = await considered();
      assert.notEqual(second, first, "NEXT shows somebody else");
      const { price, perk } = (await room(page))[second];
      assert.match(perk, /[+-]\d+%$/, "what hiring them gives is on the silhouette");
      await press(price);
      const { working } = await savedState(page);
      assert.deepEqual(working, ["fred-trump", second]);
      const at = (await room(page))[second];
      assert.equal(at.perk, perk, "and that is what they do");
      await press(at.price);
      assert.equal((await savedState(page)).cronies[second].raises, 1);
      await press(at.side);
      assert.equal((await savedState(page)).working.length, 2, "a tap on FIRE is too short");
      if (options.hasTouch) {
        await hold(page, ...at.side, 900);
      } else {
        await page.mouse.move(...at.side);
        await page.mouse.down();
        await play(page, 0.9);
        await page.mouse.up();
      }
      const { gone } = await savedState(page);
      assert.deepEqual(gone, [{ id: second, how: "fired" }]);
      assert.deepEqual(errors, []);
      await context.close();
    },
  );
}

test("somebody left too long flips, and takes it all back", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill({ width: 1280, height: 720 }, fredAt(282));
  await page.keyboard.press("Enter");
  const { cash, gone } = await until(page, (state) => state.working.length === 0);
  assert.deepEqual(gone, [{ id: "fred-trump", how: "left" }]);
  assert.ok(cash < 401, `all that he brought in: ${cash}`);
  await play(page, 3.5);
  assert.deepEqual(errors, []);
  await context.close();
});

test("a card says who turns up with something he buys, and goes by itself", async () => {
  const things = JSON.parse(
    await readFile(new URL("../src/mechanics/works/things.json", import.meta.url), "utf8"),
  );
  const early = things.filter(({ era }) => era === "trust-fund-kid").map(({ id }) => id);
  const works = { seed: 7, done: early.slice(0, early.indexOf("bonwit-teller")) };
  const { page, errors, context } = await openStill(
    { width: 390, height: 664 },
    fredAt(0, { cash: 1e6, mechanics: { works, visitors: { seed: 7, wait: 900 } } }),
    { hasTouch: true, scale: 2 },
  );
  const arrived = () => page.evaluate(() => document.body.dataset.arrived);
  await page.keyboard.press("Enter");
  await play(page, 1);
  assert.equal(await arrived(), "", "nobody is new in a save that has just been read");
  assert.equal((await savedState(page)).working.length, 1);
  await page.keyboard.press("3");
  const seen = [];
  for (let i = 0; i < 80; i++) {
    await play(page, 0.5);
    const now = await arrived();
    if (now !== (seen.at(-1) ?? "")) {
      seen.push(now);
    }
    const card = (await savedState(page)).mechanics.works.open;
    if (card) {
      await page.keyboard.press(card.said ? "Enter" : "1");
    }
  }
  assert.deepEqual(seen.filter(Boolean), ["barbara-res", "andy-warhol"]);
  assert.equal(seen.at(-1), "");
  assert.deepEqual(errors, []);
  await context.close();
});

test("that card waits for him when he falls asleep", { timeout: 90_000 }, async () => {
  const things = JSON.parse(
    await readFile(new URL("../src/mechanics/works/things.json", import.meta.url), "utf8"),
  );
  const early = things.filter(({ era }) => era === "trust-fund-kid").map(({ id }) => id);
  const works = { seed: 7, done: early.slice(0, early.indexOf("rail-yards")) };
  const { page, errors, context } = await openStill(
    { width: 1280, height: 720 },
    fredAt(0, { cash: 1e6, clicks: 50, mechanics: { works, visitors: { seed: 7, wait: 900 } } }),
  );
  const arrived = () => page.evaluate(() => document.body.dataset.arrived);
  const onIt = [820, 400];
  await page.keyboard.press("Enter");
  await play(page, 1);
  await page.keyboard.press("3");
  await page.mouse.move(...onIt);
  await play(page, 125);
  assert.ok((await savedState(page)).idle > 119.9, "a mouse that lies on it keeps nobody awake");
  assert.equal(await arrived(), "abe-beame");
  await page.mouse.click(...onIt);
  await play(page, 15);
  assert.equal(await arrived(), "abe-beame", "it answers nothing, and runs out for nobody");
  await page.keyboard.press("Space");
  await page.mouse.move(100, 200);
  await play(page, 2);
  assert.equal(await arrived(), "abe-beame", "it has its time left");
  await play(page, 10);
  assert.equal(await arrived(), "");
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
    version: 1,
    savedAt: Date.now(),
    state: { cash: 5000, lifetimeEarned: 5000, mechanics: begun },
  };
  const tall = {
    viewport: { width: 390, height: 760 },
    scale: 1,
    label: [85, 399],
    middle: [100, 449],
  };
  const short = {
    viewport: { width: 390, height: 664 },
    scale: 3,
    label: [125, 409],
    middle: [100, 457],
  };
  for (const { viewport, scale, label, middle } of [tall, short]) {
    const { page, errors, context } = await openStill(viewport, save, { hasTouch: true, scale });
    await page.touchscreen.tap(195, 380);
    await play(page, 0.5);
    for (const spot of [label, middle]) {
      await hold(page, ...spot);
      await play(page, 0.3);
    }
    const { mechanics } = await savedState(page);
    assert.deepEqual(mechanics.works.done ?? [], [], "a hold only asks");
    assert.equal(mechanics.reading.held, true, "and need not be taught again");
    await page.touchscreen.tap(...label);
    await play(page, 0.5);
    assert.deepEqual(
      (await savedState(page)).mechanics.works.done,
      ["grymes-hill"],
      "a tap buys, label or not",
    );
    await page.touchscreen.tap(...middle);
    await play(page, 0.5);
    assert.deepEqual(
      (await savedState(page)).mechanics.works.done,
      ["grymes-hill", "beach-haven"],
      "and so does its middle",
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("settings stay put, and a save can be carried over by hand", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill(
    { width: 1280, height: 720 },
    { version: 1, savedAt: Date.now(), state: { cash: 5, era: "casinos", mechanics: begun } },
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
    version: 1,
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

test(
  "START OVER asks once, and keeps the game unless told otherwise",
  { timeout: 90_000 },
  async () => {
    const { state } = deciding;
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      {
        ...deciding,
        savedAt: Date.now(),
        state: {
          ...state,
          ...atWork("fred-trump", 5),
          era: "casinos",
          mechanics: { ...state.mechanics, achievements: { earned: { "self-made": 5 } } },
        },
      },
    );
    const ask = async () => {
      await page.mouse.click(...(await dock(page, "settings")).at);
      await play(page, 0.5);
      await page.mouse.click(360, 456);
      await play(page, 0.5);
    };
    await page.keyboard.press("Enter");
    await play(page, 0.3);
    await ask();
    await page.keyboard.press("Enter");
    await play(page, 0.5);
    await page.keyboard.press("Escape");
    await play(page, 0.5);
    const kept = await savedState(page);
    assert.deepEqual([kept.era, kept.working], ["casinos", ["fred-trump"]]);

    await ask();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await play(page, 1.5);
    await page.keyboard.press("Enter");
    await play(page, 0.5);
    await page.keyboard.press("Space");
    const { era, clicks, working, mechanics } = await savedState(page);
    assert.deepEqual([era, clicks, working], ["trust-fund-kid", 1, []]);
    assert.deepEqual(mechanics.works.done, []);
    assert.equal(mechanics.achievements.earned["self-made"], 5);
    assert.ok(mechanics.statistics.before.earned >= state.lifetimeEarned, "ALL TIME takes it in");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("a finger reads the gallery and the statistics", { timeout: 90_000 }, async () => {
  const save = {
    version: 1,
    savedAt: Date.now(),
    state: { cash: 500, era: "casinos", cronies: { "roy-cohn": {} }, mechanics: begun },
  };
  const { page, errors, context } = await openStill({ width: 390, height: 760 }, save, {
    hasTouch: true,
  });
  await page.touchscreen.tap(195, 380);
  await play(page, 1);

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
    version: 1,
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
    const { clicks, mechanics } = await savedState(page);
    return [mechanics.posting.typed, mechanics.posting.posts, clicks];
  };
  assert.deepEqual(await tap(180, 368), [139, 0, 1], "his phone is still a place to press him");
  assert.deepEqual(await tap(250, 420), [140, 0, 2]);
  assert.deepEqual(await tap(207, 368), [140, 0, 3], "beside it is him, and it waits to be sent");
  assert.deepEqual(await tap(201, 368), [0, 1, 3], "and it is 44 pixels wide");
  assert.deepEqual(errors, []);
  await context.close();
});

const withMoney = {
  version: 1,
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
  const says = () => page.evaluate(() => document.body.dataset.says);
  await play(page, 0.1);
  const father = await says();
  assert.ok(father, "and it is printed");
  await page.keyboard.press("r");
  const said = await lines(2);
  for (let i = 1; i < said.length; i++) {
    const { to } = said[i - 1];
    assert.ok(to > 0 && to <= said[i].from + 5, `line ${i} waited for the one before`);
  }
  await play(page, 0.1);
  assert.notEqual(await says(), father, "the next line takes its place");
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

const cardUp = (page) => page.evaluate(() => document.body.dataset.card);
const story = (page) => page.evaluate(() => document.body.dataset.open);
/** Everything is for sale, and he can pay for all of it. */
const spree = (era, things, state = {}) => ({
  version: 1,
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
  const things = JSON.parse(
    await readFile(new URL("../src/mechanics/works/things.json", import.meta.url)),
  );
  const has = things.filter(({ era }) => era === "second-term").slice(0, 25);
  const { page, errors, context } = await openStill(
    { width: 390, height: 664 },
    spree(
      "second-term",
      has.map(({ id }) => id),
    ),
    { hasTouch: true },
  );
  const [row, step] = [426, 48];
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
  assert.equal(boughtMore(await savedState(page)), 1, "what he has is at the top now");
  assert.deepEqual(errors, []);
  await context.close();
});

test("whoever never upgrades is brought to where that is", { timeout: 90_000 }, async () => {
  const things = JSON.parse(
    await readFile(new URL("../src/mechanics/works/things.json", import.meta.url)),
  );
  const has = things
    .filter(({ era, kind }) => era === "casinos" && kind === "building")
    .slice(0, 6)
    .map(({ id }) => id);
  const { page, errors, context } = await openStill(
    { width: 390, height: 664 },
    spree("casinos", has, {
      cash: 2.2e6,
      effects: [{ id: "x", target: "all", multiplier: 0.001, secondsLeft: 600 }],
    }),
    { hasTouch: true, scale: 3 },
  );
  await page.touchscreen.tap(195, 380);
  await play(page, 10);
  // Something new was here until the list moved to the only thing that he can pay for.
  await page.touchscreen.tap(100, 564);
  await play(page, 0.5);
  const { mechanics } = await savedState(page);
  assert.deepEqual([mechanics.works.done.length, boughtMore({ mechanics })], [has.length, 1]);
  assert.deepEqual(errors, []);
  await context.close();
});

test(
  "a moment waits under the mouse, goes at a click, and opens only at MORE",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { version: 1, savedAt: Date.now(), state: SCENES.moment.save },
    );
    const ID = "hired/fred-trump";
    await page.keyboard.press("Enter");
    await play(page, 1);
    await page.keyboard.press("f");
    await play(page, 1);
    await page.mouse.move(...(await momentAt(page, ID)));
    await play(page, 20);
    assert.ok(await momentAt(page, ID), "it stays while it is pointed at");
    await page.mouse.click(...(await momentAt(page, ID)));
    await play(page, 0.3);
    assert.deepEqual([await momentAt(page, ID), await story(page)], [null, ""], "a click ends it");
    await page.keyboard.press("r");
    await play(page, 1);
    const [{ id, more }] = await momentsUp(page);
    await page.mouse.click(...more);
    await play(page, 20);
    assert.equal(await story(page), id, "MORE opens it, and it stays while it is open");
    const { clicks } = await savedState(page);
    await page.mouse.click(150, 420);
    await play(page, 0.1);
    assert.equal(await story(page), "");
    assert.equal((await savedState(page)).clicks, clicks + 1, "the press that shut it counts");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

/** What is on the strip of receipts, the one he reads first, and where the ends of its foot are on the page once it hangs still. */
const stripOf = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const zoom = canvas.getBoundingClientRect().width / canvas.width;
    return (document.body.dataset.strip || "")
      .split(" ")
      .filter(Boolean)
      .map((each) => {
        const [id, ...ends] = each.split("@");
        const [tear, more] = ends.map((end) => end.split(",").map((at) => at * zoom));
        return { id, kind: id.split("/")[0], tear, more };
      });
  });

test(
  "a receipt waits to be read, goes to RECEIPTS, and makes way for the next",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { version: 1, savedAt: Date.now(), state: SCENES["receipt-full"].save },
    );
    const up = async () => (await stripOf(page)).map(({ id }) => id);
    const unread = async () => (await savedState(page)).mechanics.reading.unread;
    await page.keyboard.press("Enter");
    await play(page, 1);
    await page.keyboard.press("1");
    await play(page, 2);
    await page.keyboard.press("0");
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("1");
      await play(page, 1);
    }
    const all = await up();
    assert.equal(all.length, 4, "three wait behind it, and no more");
    const [, , , , last] = await unread();
    assert.ok(!all.includes(last), "the next goes straight to RECEIPTS");
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Space");
      await play(page, 40);
    }
    assert.deepEqual(await up(), all, "none leaves by itself");
    await page.keyboard.press("Enter");
    await play(page, 2);
    assert.deepEqual(await up(), all.slice(1), "ENTER tears it off");
    assert.ok(!(await unread()).includes(all[0]), "which counts as read");
    const { clicks } = await savedState(page);
    await page.mouse.click(...(await stripOf(page))[0].more);
    await play(page, 1);
    await page.keyboard.press("Space");
    assert.equal((await savedState(page)).clicks, clicks, "MORE opens a page over the game");
    await page.keyboard.press("Escape");
    await play(page, 2);
    assert.deepEqual(await up(), all.slice(2));
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "a page of RECEIPTS that is too long scrolls to its sources",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 390, height: 664 },
      { version: 1, savedAt: Date.now(), state: SCENES["page-longest"].save },
      { scale: 3, hasTouch: true, isMobile: true },
    );
    const SOURCE = [240, 495];
    await page.evaluate(() => {
      window.opened = [];
      window.open = (link) => window.opened.push(link);
    });
    const links = () => page.evaluate(() => window.opened.length);
    await page.keyboard.press("Enter");
    await play(page, 1);
    await page.touchscreen.tap(...(await dock(page, "receipts")).at);
    await play(page, 0.5);
    await page.touchscreen.tap(110, 246);
    await play(page, 0.5);
    await page.touchscreen.tap(...SOURCE);
    await play(page, 0.2);
    assert.equal(await links(), 0, "they are further down");
    const touch = await context.newCDPSession(page);
    const send = (type, y) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 240, y }] : [] });
    for (let i = 0; i < 3; i++) {
      await send("touchStart", 495);
      for (let y = 495; y >= 295; y -= 40) {
        await send("touchMove", y);
        await play(page, 0.05);
      }
      await send("touchEnd");
      await play(page, 1);
    }
    assert.equal(await links(), 0, "a finger that moves the page presses nothing on it");
    await page.touchscreen.tap(...SOURCE);
    await play(page, 0.2);
    assert.equal(await links(), 1);
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "a trackpad moves a page of RECEIPTS as far as it says, and a notch of a mouse wheel glides",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { version: 1, savedAt: Date.now(), state: SCENES["page-story"].save },
    );
    const scrolled = () => page.evaluate(() => Number.parseInt(document.body.dataset.scrolled));
    await page.keyboard.press("Enter");
    await play(page, 1);
    await page.mouse.click(...(await dock(page, "receipts")).at);
    await play(page, 0.5);
    await page.mouse.click(340, 232);
    await play(page, 0.5);
    assert.equal(await scrolled(), 0);
    // A pixel of the game is two of the page here.
    const turn = async (by) => {
      await page.mouse.wheel(0, by);
      await play(page, 0);
      return scrolled();
    };
    const push = Array.from({ length: 30 }, (_, i) => 1 + (i % 4));
    const momentum = Array.from({ length: 30 }, (_, i) => 4 * 0.9 ** i);
    let sum = 0;
    for (const by of [...push, ...momentum]) {
      sum += by;
      assert.equal(await turn(by), Math.round(sum / 2));
    }
    await play(page, 1);
    const from = Math.round(sum / 2);
    assert.equal(await scrolled(), from, "it stops when the trackpad does");
    const begun = (await turn(100)) - from;
    assert.ok(begun > 0 && begun < 30, `a notch glides, and begins with ${begun}`);
    await play(page, 1);
    assert.equal(await scrolled(), Math.round(sum / 2 + 50));
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "a trackpad moves the shop's list as far as it says, and a notch of a mouse wheel one row",
  { timeout: 90_000 },
  async () => {
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { version: 1, savedAt: Date.now(), state: SCENES["shop-scrolled"].save },
    );
    const first = () => page.evaluate(() => Number(document.body.dataset.sells));
    await page.keyboard.press("Enter");
    await play(page, 1);
    await page.mouse.move(1110, 300);
    const turn = async (steps, apart) => {
      for (const by of steps) {
        await page.mouse.wheel(0, by);
        await play(page, apart);
      }
      await play(page, 1);
      return first();
    };
    const push = Array.from({ length: 30 }, (_, i) => 1 + (i % 4));
    const momentum = Array.from({ length: 30 }, (_, i) => 4 * 0.9 ** i);
    // That is 110 pixels of the page, and a row takes about 80.
    assert.equal(await turn([...push, ...momentum], 0.016), 1);
    assert.equal(await turn([100, 100], 0.3), 3);
    assert.equal(await turn([-100], 0.3), 2);
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test(
  "after a click in the shop, whatever else comes under the mouse is explained",
  { timeout: 90_000 },
  async () => {
    const state = { ...SCENES["era-second-term"].save, cash: 1e27 };
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { version: 1, savedAt: Date.now(), state },
    );
    const [DECREES, GRIFTS] = [
      [1018, 25],
      [1120, 25],
    ];
    const ROW = [1160, 90];
    const tip = async () => {
      await play(page, 0.5);
      return page.evaluate(() => document.body.dataset.tip);
    };
    await page.keyboard.press("Enter");
    await play(page, 2);
    await page.mouse.move(...ROW);
    const first = await tip();
    assert.notEqual(first, "");
    await page.mouse.move(...GRIFTS);
    await page.mouse.down();
    await page.mouse.up();
    assert.equal(await tip(), "", "a click puts it away");
    await page.mouse.move(...DECREES);
    assert.equal(await tip(), "Decrees", "another tab");
    await page.mouse.click(...GRIFTS);
    await page.mouse.move(...ROW, { steps: 8 });
    const row = await tip();
    assert.ok(row !== "" && row !== first, "and a row of the tab that has come up");
    await page.mouse.down();
    await page.mouse.up();
    const next = await tip();
    assert.ok(next !== "" && next !== row, "and what takes its place once it is bought");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

const PHONE = [
  { width: 390, height: 664 },
  { scale: 3, hasTouch: true, isMobile: true },
];

test(
  "a story too long for the map moves under a finger and its arrows, and neither shuts it",
  { timeout: 90_000 },
  async () => {
    const save = { version: 1, savedAt: Date.now(), state: SCENES["story-longest"].save };
    const { page, errors, context } = await openStill(PHONE[0], save, PHONE[1]);
    const [UP, DOWN, CROSS] = [
      [379, 88],
      [379, 323],
      [376, 68],
    ];
    const scrolled = () => page.evaluate(() => Number.parseInt(document.body.dataset.scrolled));
    const tap = async (at) => {
      await page.touchscreen.tap(...at);
      await play(page, 1);
      return scrolled();
    };
    await page.keyboard.press("Enter");
    await play(page, 2);
    await tap([267, 180]);
    const open = "decision/charlottesville/1/1";
    assert.equal(await story(page), open);
    const touch = await context.newCDPSession(page);
    const send = (type, y) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 200, y }] : [] });
    await send("touchStart", 250);
    for (let y = 250; y >= 210; y -= 10) {
      await send("touchMove", y);
      await play(page, 0.1);
    }
    await play(page, 0.2);
    await send("touchEnd");
    await play(page, 1);
    const dragged = await scrolled();
    assert.ok(dragged > 0, "a finger moves it");
    assert.ok((await tap(DOWN)) > dragged);
    assert.equal(await tap(UP), 0);
    assert.equal(await story(page), open);
    await tap(CROSS);
    assert.equal(await story(page), "");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("a press that closes a page does nothing under it", { timeout: 90_000 }, async () => {
  const save = { version: 1, savedAt: Date.now(), state: SCENES["era-kid"].save };
  const { page, errors, context } = await openStill(PHONE[0], save, PHONE[1]);
  // The X, with Wilshire Hall right under it.
  const CROSS = [350, 152];
  await page.keyboard.press("Enter");
  await play(page, 3);
  await page.touchscreen.tap(...(await dock(page, "receipts")).at);
  await play(page, 0.5);
  await page.touchscreen.tap(...CROSS);
  await play(page, 0.5);
  assert.equal(await story(page), "");
  await page.touchscreen.tap(...CROSS);
  await play(page, 0.5);
  assert.match(await story(page), /wilshire-hall/, "the next press is for the map");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a swipe turns to the next page, and only sideways", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await openStill(PHONE[0], unopened(), PHONE[1]);
  const unread = async () => (await savedState(page)).mechanics.reading.unread;
  const touch = await context.newCDPSession(page);
  const send = (type, ...at) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at.length > 0 ? [{ x: at[0], y: at[1] }] : [],
    });
  const swipe = async (across, along) => {
    await send("touchStart", 195, 380);
    for (let i = 1; i <= 5; i++) {
      await send("touchMove", 195 + (across * i) / 5, 380 + (along * i) / 5);
      await play(page, 0.03);
    }
    await send("touchEnd");
    await play(page, 0.8);
  };
  await page.keyboard.press("Enter");
  await play(page, 1);
  await page.touchscreen.tap(...(await dock(page, "receipts")).at);
  await play(page, 0.5);
  await page.touchscreen.tap(65, 190);
  await play(page, 0.3);
  await page.touchscreen.tap(110, 246);
  await play(page, 0.5);
  assert.equal((await unread()).length, 2, "one is open");
  await swipe(120, 0);
  await swipe(-60, 110);
  assert.equal((await unread()).length, 2, "none comes before it, and up or down turns nothing");
  await swipe(-120, 20);
  assert.deepEqual(await unread(), ["hired/fred-trump"], "the next one is open");
  assert.deepEqual(errors, []);
  await context.close();
});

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

/** Where each kind of moment and receipt comes from. Between them they bring up every one there is. */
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
      state: { ...atWork("fred-trump", 245), cash: 1e6, mechanics: { ...begun, ...calm } },
      kinds: ["first-cent", "thing", "fired", "hired", "achievement", "unsaved"],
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
      state: lastEra({ wait: 1, judges: { "kennedy-center": 999, china: 74, arch: 6 } }),
      kinds: ["tribute", "blocked", "ruled"],
      steps: ["", ...Array(9).fill("e")],
    },
    {
      state: lastEra({ wait: 900, judges: { "kennedy-center": 999, china: 999, arch: 999 } }),
      kinds: ["fight"],
      steps: [...Array(4).fill(""), CALIFORNIA],
    },
    { state: SCENES["receipt-golden"].save, kinds: ["golden"], steps: ["3", ""] },
    {
      state: { ...rich, idle: 119, mechanics: { ...begun, ...calm } },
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

test("MORE on every kind of moment or receipt opens its story", { timeout: 300_000 }, async () => {
  const things = JSON.parse(
    await readFile(new URL("../src/mechanics/works/things.json", import.meta.url), "utf8"),
  );
  const seen = new Map();
  for (const { state, kinds, steps } of momentMakers(things)) {
    // Saved a little later than now, so that nothing happens before the screen is there to show it.
    const save = { version: 1, savedAt: Date.now() + 60_000, state };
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
        const receipts = (await stripOf(page)).filter(({ more }) => more);
        for (const { id, kind } of [...(await momentsUp(page)), ...receipts]) {
          if (seen.has(kind)) {
            continue;
          }
          // It flies in from its thing, and is printed again with what he says. Then MORE stands still.
          await play(page, 0.3);
          const now = [...(await momentsUp(page)), ...(await stripOf(page))].find(
            (each) => each.id === id,
          );
          if (!now) {
            continue;
          }
          seen.set(kind, now.more !== undefined);
          if (!now.more) {
            continue;
          }
          await page.mouse.click(...now.more);
          await play(page, 0.3);
          const opened = await page.evaluate(() => document.body.dataset.open);
          if (RECEIPT_KINDS.includes(kind)) {
            const { clicks } = await savedState(page);
            await page.keyboard.press("Space");
            assert.equal((await savedState(page)).clicks, clicks, `MORE on ${id} opens its page`);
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
  assert.deepEqual(
    new Set(seen.keys()),
    new Set([...MOMENT_KINDS, ...RECEIPT_KINDS]),
    "every kind came up",
  );
  assert.deepEqual(bare, ["first-cent", "woken", "unsaved"], "these have nothing more to say");
});

/** On the paper of the story of Shore Haven, at 1280 by 720. */
const STORY = [930, 370];

/** Two things he has bought and somebody he has hired, and the story of none of them read. */
const unopened = () => {
  const done = ["shore-haven", "beach-haven"];
  const unread = [...done.map((id) => `thing/${id}`), "hired/fred-trump"];
  return {
    version: 1,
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
      { ...save, state: { ...save.state, idle: 118 } },
      { hasTouch: true, isMobile: true },
    );
    await page.keyboard.press("Enter");
    await play(page, 4);
    const asleep = await savedState(page);
    const { at } = await dock(page, "receipts");
    await page.touchscreen.tap(...at);
    await play(page, 30);
    await page.keyboard.press("Escape");
    await page.keyboard.press("1");
    await play(page, 6);
    const later = await savedState(page);
    const [now, then] = [later, asleep].map(({ cash, mechanics }) => [cash, mechanics.works.done]);
    assert.deepEqual(now, then, "nothing moves");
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
      { ...save, state: { ...save.state, idle: 115 } },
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
    const [first] = Object.values(await room(page));
    const seat = [first.price, first.side];
    for (const at of [[1210, 27], row, ...seat, [820, 300]]) {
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
    // Waking would start it from zero. Asleep, rounding may leave it a hair under 120.
    assert.ok(idle > 119.99, `and wakes nobody: ${idle}`);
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
      { ...save, state: { ...save.state, idle: 115 } },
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
    await play(page, 125);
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
    await play(page, 125);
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
      version: 1,
      savedAt: Date.now() - 3_600_000,
      state: { cash: 0, clicks: 5, mechanics: begun },
    },
    { hasTouch: true, isMobile: true, scale: 3 },
  );
  await page.keyboard.press("Enter");
  await play(page, 2);
  assert.match(await page.evaluate(() => document.body.dataset.room), /fred-trump\/available/);
  const { data, width } = PNG.sync.read(await page.screenshot({ scale: "css" }));
  // His forehead and his hair, right under whoever is at the door.
  const dots = Array.from({ length: 60 * 32 }, (_, i) => {
    const at = ((377 + Math.floor(i / 60)) * width + 250 + (i % 60)) * 4;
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
      await readFile(new URL("../src/mechanics/works/things.json", import.meta.url), "utf8"),
    );
    const { page, errors, context } = await open(
      { width: 1280, height: 720 },
      {
        version: 1,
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
      await readFile(new URL("../src/mechanics/works/things.json", import.meta.url), "utf8"),
    );
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      {
        version: 1,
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
  version: 1,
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
  await page.goto(url);
  await reopened(page);
  await page.keyboard.press("Enter");
  await play(page, 1);
  await page.keyboard.press("3");
  assert.deepEqual((await savedState(page)).mechanics.works.done, [], "nothing without the money");
  for (let i = 0; i < 5; i++) {
    await page.mouse.click(150, 420);
  }
  for (let i = 0; i < 105; i++) {
    await page.keyboard.press("Space");
  }
  assert.equal((await savedState(page)).clicks, 110);
  await page.keyboard.press("3");
  const paid = await savedState(page);
  assert.deepEqual(paid.mechanics.works.done, ["shore-haven"]);
  assert.ok(paid.cash < 0.2, `paid for it, ${paid.cash} left`);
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
      const earned = { "self-made": 5 };
      const { state } = deciding;
      const { page, errors, context } = await openStill(viewport, {
        ...deciding,
        savedAt: Date.now(),
        state: { ...state, mechanics: { ...state.mechanics, achievements: { earned } } },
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
        await readFile(new URL("../src/mechanics/works/things.json", import.meta.url), "utf8"),
      );
      const [first, second] = ids;
      const bought = things.filter(({ era, kind }) => era === first && kind !== "finale");
      const rich = await savedState(page);
      rich.cash = 1e6;
      rich.mechanics.works.done = bought.map(({ id }) => id);
      const code = JSON.stringify({ version: 1, savedAt: Date.now(), state: rich });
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
      const aside = () => page.evaluate(() => localStorage.getItem("tmm2.game.own"));
      const { cash } = JSON.parse(await aside()).state;
      await page.click("[data-do=back]");
      await play(page, 1.5);
      const back = await savedState(page);
      assert.equal(await aside(), null);
      assert.ok(back.cash >= cash && back.cash < cash + 60, `${back.cash}, and ${cash} before`);
      assert.deepEqual(back.mechanics.works.done, deciding.state.mechanics.works.done);
      assert.deepEqual(back.mechanics.achievements.earned, earned);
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
    const { state } = deciding;
    const { works } = state.mechanics;
    const cheaper = ["grymes-hill", "trump-village", "sunnyside-towers", "wilshire-hall"];
    const mechanics = {
      ...state.mechanics,
      works: { ...works, done: [...works.done, ...cheaper] },
    };
    const { page, errors, context } = await openStill(
      { width: 1280, height: 720 },
      { version: 1, savedAt: Date.now(), state: { ...state, mechanics } },
    );
    await page.keyboard.press("Enter");
    await play(page, 0.3);
    await page.keyboard.press("3");
    const announced = [];
    for (let i = 0; i < 70 && (await cardUp(page)) !== "dilemma"; i++) {
      await play(page, 0.1);
      announced.push(...(await stripOf(page)).map(({ id }) => id));
    }
    assert.equal(await cardUp(page), "dilemma");
    assert.ok(!announced.includes("thing/convention-center"), "nothing announces the card");
    await page.keyboard.press("2");
    assert.equal((await savedState(page)).mechanics.works.open.said, null, "that came too soon");
    await play(page, 1);
    const asked = await savedState(page);
    assert.equal(asked.mechanics.works.open.thing, "convention-center");
    await page.keyboard.press("3");
    await page.keyboard.press("f");
    const held = await savedState(page);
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
    await page.keyboard.press("1");
    const { done } = (await savedState(page)).mechanics.works;
    assert.ok(done.length > asked.mechanics.works.done.length, "the shop is open again");
    assert.deepEqual(errors, []);
    await context.close();
  },
);

test("letters are evenly thick where a pixel of the game is two and a half", async () => {
  const size = sizeOf("1536x730@1.25");
  assert.equal(size.scale, 2.5);
  const [{ picture, problem }] = await shoot([{ dist: DIST, scene: "page-house", size }]);
  assert.equal(problem, undefined);
  const { width, data } = PNG.sync.read(picture);
  const wide = new Map();
  // The first lines of the story, beside its picture.
  for (let y = 400; y < 540; y++) {
    let run = 0;
    for (let x = 845; x < 1370; x++) {
      const at = (y * width + x) * 4;
      if (data[at] + data[at + 1] + data[at + 2] < 330) {
        run += 1;
      } else if (run > 0) {
        wide.set(run, (wide.get(run) ?? 0) + 1);
        run = 0;
      }
    }
  }
  assert.ok(wide.get(3) > 1500, `strokes three wide: ${wide.get(3)}`);
  assert.ok((wide.get(2) ?? 0) < wide.get(3) / 20, `strokes two wide: ${wide.get(2)}`);

  // Without a graphics card that would be too slow, and the game is blown up as it is.
  const { page, errors, context } = await open({ width: 1536, height: 730 }, null, { scale: 1.25 });
  assert.equal(await page.locator("canvas").count(), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("fills its window after a resize onto a zoom of exactly 1", { timeout: 90_000 }, async () => {
  const { page, errors, context } = await open({ width: 353, height: 429 }, null, { scale: 3 });
  await page.setViewportSize({ width: 369, height: 551 });
  await page.waitForFunction(() => document.querySelector("canvas").width === 369);
  const { width, height } = await page.locator("canvas").boundingBox();
  assert.deepEqual({ width, height }, { width: 369, height: 551 });
  assert.deepEqual(errors, []);
  await context.close();
});

// Every job takes its share of these, so that none has to wait for all of them.
void declare("every scene of pnpm pictures comes up", { timeout: 300_000 }, async () => {
  const mine = Object.keys(SCENES).filter((_, i) => i % GROUPS === GROUP % GROUPS);
  const size = sizeOf("390x664");
  const shots = mine.map((scene) => ({ dist: DIST, scene, size }));
  const failed = (await shoot(shots, { jobs: 2, looks: false })).filter(({ problem }) => problem);
  assert.deepEqual(
    failed.map(({ scene, problem }) => `${scene}: ${problem}`),
    [],
  );
});
