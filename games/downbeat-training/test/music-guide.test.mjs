/** The page for a composer: it opens from disk, plays in step with the bar and takes their files. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { DESKTOP, launch, PHONE } from "./chrome.mjs";

const PAGE = new URL("../music-guide/downbeat-music.html", import.meta.url);
/**
 * The sound clock, moved by hand, and a note of every layer fade and every looping file: the game and
 * this page fade a layer with time constants nothing else uses.
 */
const DRIVE = `(() => {
  let clock = 1000, sampled = performance.now();
  Object.defineProperty(AudioContext.prototype, "currentTime", { get: () => clock });
  AudioContext.prototype.getOutputTimestamp = () => ({ contextTime: clock, performanceTime: sampled });
  window.moveClock = (seconds) => { clock += seconds; sampled = performance.now(); };
  window.ramps = [];
  const ramp = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime = function (value, time, constant) {
    if (constant === 0.012 || constant === 0.08) window.ramps.push({ value, time });
    return ramp.call(this, value, time, constant);
  };
  window.looped = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when, offset) {
    if (this.loop) window.looped.push({ when, offset, seconds: this.buffer.duration });
    return start.call(this, when, offset);
  };
})()`;

let browser;
let folder;
before(async () => {
  browser = await launch();
  folder = await mkdtemp(join(tmpdir(), "downbeat-music-"));
  await browser.send("DOM.enable");
  await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: DRIVE });
});
after(async () => {
  await browser.close();
  await rm(folder, { recursive: true, force: true });
  assert.deepEqual(browser.problems, [], "no runtime errors or network requests");
});

const state = () => browser.evaluate("guide.state()");
const barPlan = async (bar) => (await state()).bars.find((plan) => plan.bar === bar);
const heard = async (bar) => (await barPlan(bar)).heard;
/** The kind of each block on the timeline and the bars it covers. */
const blocks = () =>
  browser.evaluate(
    `[...document.querySelectorAll(".block")].map((b) => [b.dataset.kind, b.querySelector(".bars").textContent])`,
  );

async function open(screen = DESKTOP) {
  await browser.size(screen);
  await browser.send("Page.navigate", { url: PAGE.href });
  await browser.until("Boolean(window.guide)", "the offline page started");
}

/** A real click, on something brought into view first. */
async function click(selector) {
  await browser.evaluate(
    `document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center" })`,
  );
  await browser.click(selector);
}

const playing = (mode) =>
  browser.until(`guide.state().playing === ${JSON.stringify(mode)}`, `${mode} playback`);

/** Moves the clock in small steps until the page says it is on the beat. */
async function driveTo(beat) {
  for (let i = 0; i < 900; i++) {
    const snapshot = await state();
    const left = beat - snapshot.beat;
    if (left <= 0.02 || !snapshot.playing) {
      return snapshot;
    }
    await browser.evaluate(`moveClock(${(Math.min(left, 0.25) * 60) / snapshot.bpm})`);
    await delay(40);
  }
  assert.fail(`the clock stopped short of beat ${beat}`);
}

/** Every fade lies a whole number of bars from the first. */
async function onBarLines(bpm) {
  const ramps = await browser.evaluate("window.ramps");
  assert.ok(ramps.length > 0, "something faded");
  for (const { time } of ramps) {
    const bars = (time - ramps[0].time) / (240 / bpm);
    assert.ok(Math.abs(bars - Math.round(bars)) < 1e-6, `a fade ${bars} bars on`);
  }
}

/** A mono WAV of a quiet tone, as a composer's export would be. */
async function wav(name, seconds) {
  const rate = 48_000;
  const length = Math.round(seconds * rate);
  const data = Buffer.alloc(44 + length * 2);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + length * 2, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    data.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 110) * 3000), 44 + i * 2);
  }
  const path = join(folder, name);
  await writeFile(path, data);
  return path;
}

async function choose(layer, path) {
  const { root } = await browser.send("DOM.getDocument");
  const { nodeId } = await browser.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: `.file[data-layer="${layer}"] input[type="file"]`,
  });
  await browser.send("DOM.setFileInputFiles", { files: [path], nodeId });
}

const verdict = (layer) =>
  browser.evaluate(`document.querySelector('.file[data-layer="${layer}"] .verdict').textContent`);
const judged = (layer, words) =>
  browser.until(
    `document.querySelector('.file[data-layer="${layer}"] .verdict').textContent.includes(${JSON.stringify(words)})`,
    `"${words}" for layer ${layer}`,
  );

test("the committed page is what the game's code builds today", async () => {
  // Run apart: the build's types would otherwise change how every test file is linted.
  const build = fileURLToPath(new URL("../music-guide/build.ts", import.meta.url));
  await promisify(execFile)(process.execPath, [build, "--check"]);
});

test("it fits a phone and a laptop, and says nothing it should not", async () => {
  for (const screen of [PHONE, DESKTOP]) {
    await open(screen);
    const { wide, empty } = await browser.evaluate(`({
      wide: document.documentElement.scrollWidth,
      empty: [...document.querySelectorAll("[data-fact]")].filter((n) => !n.textContent).length,
    })`);
    assert.ok(wide <= screen.width, `${screen.name} scrolls sideways: ${wide}`);
    assert.equal(empty, 0, "every fact was filled in from the game");
    assert.equal((await state()).playing, null, "no sound before a tap");
  }
  const html = await readFile(PAGE, "utf8");
  assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB|\beval\(|new Function/);
});

test("the player's bars bring layers in and take them out on bar lines", async () => {
  await open();
  await click("#play");
  await playing("live");
  await driveTo(22);
  assert.deepEqual(await heard(0), [true, false, false, false], "drums alone");
  assert.deepEqual(await heard(1), [true, true, false, false], "bass after one clean bar");
  assert.deepEqual(await heard(3), [true, true, true, false], "chords after three");
  assert.deepEqual(await heard(5), [true, true, true, true], "melody after five");
  assert.ok((await state()).presses > 8, "the player's hits are made");
  await click('[data-who="sloppy"]');
  await driveTo(38);
  assert.deepEqual(
    [await heard(7), await heard(8), await heard(9)].map((mask) => mask.filter(Boolean).length),
    [3, 2, 1],
    "one layer a sloppy bar",
  );
  await onBarLines(96);
  await click("#stop");
  await playing(null);
});

test("a layer switched by hand joins on the next bar line", async () => {
  await open(PHONE);
  await click('[data-who="you"]');
  await click('.switches [data-layer="3"]');
  await click("#play");
  await playing("live");
  await driveTo(1.5);
  await click('.switches [data-layer="3"]');
  assert.deepEqual((await barPlan(0)).heard, [true, true, true, false], "not in this bar");
  await browser.until(
    `document.querySelector('.switches [data-layer="3"]').textContent.includes("next bar")`,
    "it says it is waiting",
  );
  await driveTo(5);
  const next = await barPlan(1);
  assert.deepEqual(
    [next.heard, next.synth],
    [
      [true, true, true, true],
      [true, true, true, true],
    ],
  );
});

test("blocks are placed, moved and switched on the bar timeline, and play in order", async () => {
  await open();
  assert.deepEqual(await blocks(), [
    ["count", "1"],
    ["yard", "2–5"],
    ["yard", "6–9"],
    ["yard", "10–13"],
    ["night", "14–17"],
  ]);
  // Down to a count, one yard of drums and bass, the night yard and a planned warning.
  for (const index of [2, 2]) {
    await click(`.block:nth-child(${index}) .title`);
    await click('[data-edit="remove"]');
  }
  await click('[data-add="warning"]');
  await click('[data-edit="left"]');
  await click('[data-edit="right"]');
  assert.deepEqual(
    (await blocks()).map(([kind]) => kind),
    ["count", "yard", "night", "warning"],
  );
  await click('.block:nth-child(2) .cell[data-layer="1"]');
  await click('.block:nth-child(2) .cell[data-layer="1"]');
  await click('.block:nth-child(2) .cell[data-layer="2"]');
  await click('.block:nth-child(2) .cell[data-layer="2"]');
  await click('.block:nth-child(2) .cell[data-layer="3"]');
  await click("#run");
  await playing("sequence");
  const seen = new Map();
  for (let beat = 2; beat < 52; beat += 4) {
    for (const plan of (await driveTo(beat)).bars) {
      seen.set(plan.bar, plan);
    }
  }
  assert.deepEqual(
    [0, 1, 4, 5, 9].map((bar) => [seen.get(bar).block, seen.get(bar).chord]),
    [
      [0, "Am"],
      [1, "Am"],
      [1, "G"],
      [2, "Dm"],
      [3, "Am"],
    ],
    "each block starts on its own first chord",
  );
  assert.deepEqual(seen.get(1).synth, [true, true, true, false]);
  assert.deepEqual(seen.get(5).synth, [true, true, true, true]);
  await driveTo(60);
  await playing(null);
});

test("a file from the device loops in place of its layer, switched on bar lines", async () => {
  await open(PHONE);
  await choose(1, await wav("bass.wav", 10));
  await judged(1, "Fits.");
  await click("#mine");
  await playing("live");
  const snapshot = await driveTo(9);
  assert.deepEqual(snapshot.loops, [{ layer: 1, seconds: 10, origin: 0 }]);
  const plan = await barPlan(1);
  assert.deepEqual([plan.files[1], plan.synth[1], plan.synth[2]], [true, false, true]);
  assert.equal((await browser.evaluate("looped")).length, 1, "one loop, running on");
  await click('.switches [data-layer="1"]');
  await driveTo(14);
  assert.equal((await barPlan(3)).heard[1], false);
  await onBarLines(96);
  await click("#stop");

  // As a block of the timeline, the file starts with its block.
  for (let i = 0; i < 5; i++) {
    await click('[data-edit="remove"]');
  }
  await click('[data-add="yard"]');
  await click('[data-add="mine"]');
  await click("#run");
  await playing("sequence");
  assert.deepEqual((await driveTo(2)).loops, [], "not before its block");
  assert.deepEqual((await driveTo(18)).loops, [{ layer: 1, seconds: 10, origin: 4 }]);
  await click("#stop");
});

test("a loop of the wrong length is named, by how much, and still plays in time", async () => {
  await open();
  await choose(3, await wav("long.wav", 10.5));
  await judged(3, "Does not fit.");
  assert.match(await verdict(3), /0\.500 s too long \(0\.80 beats\)/);
  await choose(2, await wav("short.wav", 9));
  await judged(2, "1.000 s too short (1.60 beats)");
  await choose(0, await wav("slow.wav", 12));
  await judged(0, "exactly 4 bars at 80 BPM");
  await click("#mine");
  await playing("live");
  await driveTo(1);
  assert.deepEqual(
    (await state()).loops.map(({ layer, seconds }) => [layer, seconds]),
    [
      [0, 10],
      [2, 10],
      [3, 10],
    ],
    "each is cut or padded to the loop",
  );
  await click('#try [data-tempo="80"]');
  await judged(0, "Fits.");
  await playing("live");
  await click("#stop");
});

test("in a sandbox with no network the art, sound and controls work", async () => {
  await browser.size(PHONE);
  const html = await readFile(PAGE, "utf8");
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
  await browser.until("Boolean(window.guide)", "the sandboxed page started", frame);
  await browser.evaluate('document.querySelector("#play").click()', frame);
  await browser.until('guide.state().playing === "live"', "the sound starts", frame);
  await browser.until("guide.state().sounds > 4", "notes are scheduled", frame);
});
