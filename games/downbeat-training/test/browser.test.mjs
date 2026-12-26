import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { DESKTOP, launch, PAGE, PHONE } from "./chrome.mjs";
import { COMBOS } from "../src/combos.ts";
import { inputs, LESSONS } from "./player.mjs";

const SIZES = [
  PHONE,
  { name: "small phone", width: 360, height: 640, touch: true },
  { name: "phone landscape", width: 844, height: 390, touch: true },
  DESKTOP,
  { name: "small desktop", width: 960, height: 540, touch: false },
];
/**
 * The sound clock of a live run, moved by hand. An input counts as made on the frame the clock was
 * last read at, so a slow runner cannot carry the game past the beat a press is for.
 */
const DRIVE = `(() => {
  let clock = 1000, sampled = performance.now();
  Object.defineProperty(AudioContext.prototype, "currentTime", { get: () => clock });
  AudioContext.prototype.getOutputTimestamp = () => ({ contextTime: clock, performanceTime: sampled });
  for (const type of ["keydown", "keyup", "pointerdown", "pointerup"]) {
    addEventListener(type, (event) => Object.defineProperty(event, "timeStamp", { value: sampled }), true);
  }
  window.moveClock = (seconds) => { clock += seconds; sampled = performance.now(); };
})()`;

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser.close();
  assert.deepEqual(browser.problems, [], "no runtime errors or network requests");
});

const fits = (combo, hero, advanced) => combo.hero === hero && (advanced || !combo.advanced);
const state = () => browser.evaluate("training.state()");
const start = (options) => browser.evaluate(`training.start(${JSON.stringify(options)})`);
const at = (beat) => browser.evaluate(`training.at(${beat})`);
const found = ({ events }) => events.filter(({ type }) => type === "combo").map(({ id }) => id);
const onScreen = (name) =>
  browser.until(`document.documentElement.dataset.screen === "${name}"`, `the ${name} screen`);

/** The middle of a pad on the screen, in CSS pixels. */
function middle({ layout }, button) {
  const { x, y, w, h } = layout.pads[button];
  return { x: (x + w / 2) * layout.scale, y: (y + h / 2) * layout.scale };
}

/** Plays inputs on the manual clock with real keys. */
async function typed(list) {
  for (const { op, button, beat } of list.toSorted((a, b) => a.beat - b.beat)) {
    await at(beat);
    await browser.key(op === "press" ? "keyDown" : "keyUp", button.toLowerCase());
  }
}

/** The same with real fingers, as many as are down at once. */
async function touched(list) {
  const fingers = new Map();
  const snapshot = await state();
  for (const { op, button, beat } of list.toSorted((a, b) => a.beat - b.beat)) {
    await at(beat);
    if (op === "press") {
      fingers.set(button, { ...middle(snapshot, button), id: button === "F" ? 1 : 2 });
      await browser.touch("touchStart", [...fingers.values()]);
    } else {
      fingers.delete(button);
      await browser.touch("touchEnd", [...fingers.values()]);
    }
  }
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const inside = (box, outer) =>
  box.x >= outer.x &&
  box.y >= outer.y &&
  box.x + box.w <= outer.x + outer.w &&
  box.y + box.h <= outer.y + outer.h;

test("lane, pads and the combo list fit every screen without touching each other", async () => {
  for (const size of SIZES) {
    await browser.open(size);
    const menu =
      await browser.evaluate(`[...document.querySelectorAll('[data-screen="menu"] button')]
      .every((button) => {
        const box = button.getBoundingClientRect();
        return box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth;
      })`);
    assert.ok(menu, `${size.name}: the whole menu is on screen`);
    for (const hero of ["tank", "archer"]) {
      for (const advanced of [false, true]) {
        await start({ hero, advanced });
        const { layout, list } = await state();
        const { lane, pads, stage, width, height, scale } = layout;
        const what = `${size.name} ${hero}${advanced ? " advanced" : ""}`;
        const regions = Object.entries({ stage, lane, ...pads });
        for (const [i, [name, box]] of regions.entries()) {
          const where = `${what}: ${name}`;
          assert.ok(box.x >= 0 && box.y >= 0 && box.w > 0 && box.h > 0, where);
          assert.ok(box.x + box.w <= width && box.y + box.h <= height, `${where} is off screen`);
          for (const [other, next] of regions.slice(i + 1)) {
            assert.ok(!overlaps(box, next), `${where} overlaps ${other}`);
          }
        }
        assert.ok(stage.h >= 66, `${size.name}: room for the fighter, got ${stage.h}`);
        // A note is 15 wide: two of them half a beat apart leave a gap between.
        assert.ok(lane.beatW / 2 >= 17, `${what}: notes would touch at ${lane.beatW}`);
        if (size.touch) {
          for (const pad of Object.values(pads)) {
            assert.ok(Math.min(pad.w, pad.h) * scale >= 96, `${size.name}: a thumb fits`);
          }
        }
        assert.equal(list, null, "the list starts closed");
        await browser.click(".combos");
        const open = (await state()).list;
        assert.deepEqual(
          open.entries.map((entry) => entry.name),
          [
            ...(hero === "tank" ? ["Strike"] : []),
            ...COMBOS.filter((c) => fits(c, hero, advanced)).map((c) => c.name),
          ],
        );
        assert.ok(inside(open.box, stage), `${what}: the list stays in the room`);
        for (const [i, entry] of open.entries.entries()) {
          assert.ok(inside(entry, open.box), `${what}: ${i} leaves the list`);
          for (const next of open.entries.slice(i + 1)) {
            assert.ok(!overlaps(entry, next), `${what}: entries overlap`);
          }
        }
        await browser.click(".combos");
        assert.equal((await state()).list, null);
      }
    }
  }
});

test("Escape closes the combo list first, and playing goes on behind it", async () => {
  await browser.open(DESKTOP);
  await start({ hero: "tank" });
  await browser.click(".combos");
  await typed(inputs({ F: "x==.", J: "..x." }, 0));
  await at(3);
  let snapshot = await state();
  assert.deepEqual(found(snapshot), ["bang"]);
  assert.ok(snapshot.list);
  await browser.key("keyDown", "Escape");
  snapshot = await state();
  assert.deepEqual([snapshot.screen, snapshot.list], ["play", null]);
  await browser.key("keyDown", "Escape");
  await onScreen("menu");
});

test("on a keyboard the tank bangs, finishes late and holds a whole bar", async () => {
  await browser.open(DESKTOP);
  for (const tempo of [80, 96, 116]) {
    await start({ hero: "tank", tempo });
    await typed([
      ...inputs({ F: "x==.", J: "..x." }, 0),
      ...inputs({ J: ".xx." }, 4),
      ...inputs({ F: "x=== ====" }, 8),
    ]);
    await at(12);
    const snapshot = await state();
    assert.equal(snapshot.bpm, tempo);
    assert.deepEqual(found(snapshot), ["bang", "late", "block", "wall"], `at ${tempo}`);
    assert.equal(snapshot.held, false);
  }
});

test("by touch the tank holds with one thumb and attacks with the other", async () => {
  for (const size of [PHONE, SIZES[2]]) {
    await browser.open(size);
    await start({ hero: "tank" });
    await at(0);
    const snapshot = await state();
    await browser.touch("touchStart", [{ ...middle(snapshot, "F"), id: 1 }]);
    assert.equal((await state()).held, true, "the shield is up");
    await at(1);
    await browser.touch("touchStart", [
      { ...middle(snapshot, "F"), id: 1 },
      { ...middle(snapshot, "J"), id: 2 },
    ]);
    assert.equal((await state()).held, true, "the second thumb does not drop it");
    await browser.touch("touchEnd", [{ ...middle(snapshot, "F"), id: 1 }]);
    await browser.touch("touchEnd", []);
    await at(2);
    assert.deepEqual(found(await state()), ["bang"], size.name);
    assert.equal((await state()).held, false);
  }
});

test("by touch the archer looses two arrows, and a third nock spills them", async () => {
  await browser.open(PHONE);
  await start({ hero: "archer" });
  await touched(inputs({ F: "xx..", J: "..x." }, 0));
  await at(2);
  let snapshot = await state();
  assert.deepEqual(found(snapshot), ["twin"]);
  const loose = snapshot.events.findLast(({ type }) => type === "press");
  assert.deepEqual(loose.damage, [0.75, 0.75]);
  await touched(inputs({ F: "xxx." }, 4));
  await touched(inputs({ F: "x...", J: "..x." }, 8));
  await at(6);
  snapshot = await state();
  assert.ok(snapshot.events.some(({ kind }) => kind === "fumble"));
  assert.deepEqual(found(snapshot), ["twin", "shot"], "she rejoins and shoots");
});

test("the advanced combos are played on the keys", async () => {
  await browser.open(DESKTOP);
  await start({ hero: "archer", advanced: true, tempo: 116 });
  await typed([
    ...inputs({ F: "x...", J: ".x.." }, 0),
    ...inputs({ F: "x.x.", J: ".x.x" }, 4),
    ...inputs({ F: "x=== ===.", J: ".... ..x." }, 8),
  ]);
  await at(12);
  assert.deepEqual(found(await state()), ["snap", "snap", "flurry", "longbow"]);
});

test("the tank's tutorial is played through by touch and leads to free play", async () => {
  await browser.open(PHONE);
  await start({ hero: "tank", tutorial: true });
  let tick = 0;
  for (let step = 0; step < LESSONS.tank.length;) {
    await touched(inputs(LESSONS.tank[step], tick));
    tick += 8;
    await at(tick / 2 - 0.3);
    const { lesson } = await state();
    step = lesson.index;
    assert.ok(tick <= 96, `stuck on ${LESSONS.tank[step]?.goal}`);
  }
  await at(tick / 2 + 6);
  await onScreen("done");
  await browser.click("#free");
  await onScreen("play");
  assert.equal((await state()).lesson, null);
});

test("the archer's tutorial ends on the joke", async () => {
  await browser.open(DESKTOP);
  await start({ hero: "archer", tutorial: true });
  let tick = 0;
  for (const step of LESSONS.archer) {
    const { lesson } = await state();
    for (let played = 0; played < 4 && (await state()).lesson.index === lesson.index; played++) {
      await typed(inputs(step, tick));
      tick += 8;
      await at(tick / 2 - 0.3);
    }
  }
  assert.equal((await state()).lesson.done, true);
});

test("the menu starts a live run whose groove and presses follow the sound clock", async () => {
  const { identifier } = await browser.send("Page.addScriptToEvaluateOnNewDocument", {
    source: DRIVE,
  });
  try {
    await browser.open(DESKTOP);
  } finally {
    await browser.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
  for (const choice of ['[data-hero="tank"]', '[data-tempo="96"]', '[data-level="advanced"]']) {
    await browser.click(choice);
  }
  await browser.click("#play");
  await onScreen("play");
  const spb = 60 / 96;
  /** Moves the clock in small steps until the game says it is on the beat. */
  const driveTo = async (beat) => {
    for (let i = 0; i < 600; i++) {
      const snapshot = await state();
      const left = beat - snapshot.beat;
      if (left <= 0.02) {
        return snapshot;
      }
      await browser.evaluate(`moveClock(${Math.min(left, 0.25) * spb})`);
      await delay(20);
    }
    assert.fail(`the clock stopped short of beat ${beat}`);
  };
  let snapshot = await driveTo(0);
  assert.deepEqual([snapshot.bpm, snapshot.advanced], [96, true]);
  assert.ok(snapshot.sounds > 4, "the count-in was scheduled");
  await browser.key("keyDown", "f");
  await driveTo(1);
  await browser.key("keyDown", "j");
  await browser.key("keyUp", "j");
  await browser.key("keyUp", "f");
  snapshot = await driveTo(1.2);
  assert.deepEqual(found(snapshot), ["bang"]);
  await browser.click(".combos");
  const before = snapshot.sounds;
  snapshot = await driveTo(4);
  assert.ok(snapshot.list, "the list of combos is open");
  assert.ok(snapshot.sounds > before, "the groove plays on behind it");
  await browser.click(".combos");
  await browser.click(".mute");
  await browser.key("keyDown", "Escape");
  await onScreen("menu");
});

test("an offline sandbox with no storage plays by touch", async () => {
  await browser.size(PHONE);
  const html = await readFile(PAGE, "utf8");
  assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB/);
  await browser.send("Target.setAutoAttach", {
    autoAttach: true,
    waitForDebuggerOnStart: true,
    flatten: true,
  });
  await browser.evaluate(`(() => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
    frame.srcdoc = ${JSON.stringify(html)};
    document.body.style.margin = "0";
    document.body.append(frame);
  })()`);
  for (let i = 0; i < 200 && !browser.frames.length; i++) {
    await delay(25);
  }
  const [frame] = browser.frames;
  assert.ok(frame, "the sandbox is independently inspected");
  await browser.until("Boolean(window.training)", "the sandboxed game started", frame);
  await browser.click("#play", frame);
  await browser.until('training.state().screen === "play"', "free play", frame);
  const { layout } = await browser.evaluate("training.state()", frame);
  await browser.touch("touchStart", [middle({ layout }, "J")]);
  await browser.touch("touchEnd", []);
  await browser.until(
    'training.state().events.length === 0 && training.state().screen === "play"',
    "a press during the count-in is harmless",
    frame,
  );
  await browser.until("training.state().beat >= 0.1", "the sound clock runs in the sandbox", frame);
  await browser.touch("touchStart", [middle({ layout }, "J")]);
  await browser.touch("touchEnd", []);
  await browser.until(
    'training.state().events.some(({ type }) => type === "press")',
    "the touch was played",
    frame,
  );
});

test("free play opens with one pattern and a count, the tutorial with the count", async () => {
  await browser.open(PHONE);
  for (const [hero, pattern] of [
    ["tank", "bang"],
    ["archer", "shot"],
  ]) {
    await start({ hero });
    assert.deepEqual([(await state()).intro, (await state()).count], [[pattern], null]);
    await at(-4);
    assert.deepEqual([(await state()).intro, (await state()).count], [[], 4]);
    await at(-0.5);
    assert.equal((await state()).count, 1);
    await at(0);
    assert.equal((await state()).count, null);
    await start({ hero, tutorial: true });
    assert.deepEqual([(await state()).intro, (await state()).count], [[], 4]);
  }
});
