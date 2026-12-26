import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createRun } from "../src/core.ts";
import { perform } from "./players.mjs";

const PAGE = new URL("../downbeat-live.html", import.meta.url);
const PHONE = { name: "phone portrait", width: 390, height: 844, touch: true };
const DESKTOP = { name: "desktop", width: 1280, height: 720, touch: false };
const SIZES = [
  PHONE,
  { name: "small phone", width: 360, height: 640, touch: true },
  { name: "phone landscape", width: 844, height: 390, touch: true },
  DESKTOP,
];
const TEMPOS = [80, 96, 116];
const OFFLINE = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 };
// The sound clock of a live fight, moved by hand. It moves only towards the beat a test asks for, no
// more than 90ms a frame, and an input counts as made on the frame the clock stopped at. A slow
// runner then cannot carry the game past the beat a press is for. The clock starts far ahead of the
// sound card's, so nothing the game schedules on it falls in the card's past.
const DRIVE = `(() => {
  let clock = 1000, last = 0, sampled = 0, target = null;
  const step = (now) => {
    if (target !== null) {
      const left = ((target - playtest.clock().edge) * playtest.state().beatMs) / 1000;
      if (left > 0) {
        clock += Math.min(left, Math.max(0, now - last) / 1000, 0.09);
      } else {
        target = null;
      }
    }
    last = now;
    sampled = performance.now();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  Object.defineProperty(AudioContext.prototype, "currentTime", { get: () => clock });
  AudioContext.prototype.getOutputTimestamp = () => ({ contextTime: clock, performanceTime: performance.now() });
  for (const type of ["keydown", "keyup", "pointerdown", "pointerup", "pointercancel", "lostpointercapture"]) {
    addEventListener(type, (event) => Object.defineProperty(event, "timeStamp", { value: sampled }), true);
  }
  window.driveTo = (beat) => { target = beat; };
})()`;

let chrome;
let profile;
let socket;
let nextId = 0;
const waiting = new Map();
const children = [];
const problems = [];

function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}

async function evaluate(expression, sessionId) {
  const { result, exceptionDetails } = await send(
    "Runtime.evaluate",
    { expression, awaitPromise: true, returnByValue: true, userGesture: true },
    sessionId,
  );
  assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
  return result.value;
}

async function until(expression, message, sessionId) {
  let error;
  for (let i = 0; i < 200; i++) {
    try {
      const result = await evaluate(expression, sessionId);
      if (result) {
        return result;
      }
    } catch (error_) {
      error = error_;
    }
    await delay(50);
  }
  assert.fail(`${message}${error ? `: ${error.message}` : ""}`);
}

function listen({ data }) {
  const { id, error, result, method, params, sessionId } = JSON.parse(data);
  if (id) {
    const call = waiting.get(id);
    waiting.delete(id);
    if (error) {
      call.reject(new Error(error.message));
    } else {
      call.resolve(result);
    }
  } else if (method === "Target.attachedToTarget") {
    void inspectFrame(params);
  } else if (method === "Runtime.exceptionThrown") {
    const { exception, text } = params.exceptionDetails;
    problems.push(exception?.description ?? text);
  } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
    problems.push(params.args.map(({ value, description }) => value ?? description).join(" "));
  } else if (method === "Network.requestWillBeSent" && /^(https?|wss?):/.test(params.request.url)) {
    problems.push(`${sessionId ?? "page"} asked the network for ${params.request.url}`);
  } else if (method === "Network.webSocketCreated") {
    problems.push(`${sessionId ?? "page"} opened a socket to ${params.url}`);
  }
}

async function inspectFrame({ sessionId, targetInfo }) {
  try {
    if (targetInfo.type === "iframe") {
      await send("Runtime.enable", {}, sessionId);
      await send("Network.enable", {}, sessionId);
      await send("Network.emulateNetworkConditions", OFFLINE, sessionId);
      children.push(sessionId);
    }
    await send("Runtime.runIfWaitingForDebugger", {}, sessionId);
  } catch (error) {
    problems.push(String(error));
  }
}

async function open({ width, height, touch }) {
  await send("Page.navigate", { url: "about:blank" });
  await until("location.href === 'about:blank'", "the last game unloaded");
  await send("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: 5 });
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: touch,
  });
  await send("Page.navigate", { url: PAGE.href });
  await until("Boolean(window.playtest)", "the offline file started");
}

async function openDriven(size) {
  const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", { source: DRIVE });
  try {
    await open(size);
  } finally {
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}

async function driveTo(beat) {
  await evaluate(`driveTo(${beat})`);
  for (let edge = -Infinity, still = 0; still < 200;) {
    const next = await evaluate("playtest.clock().edge");
    if (next >= beat - 0.001) {
      return;
    }
    still = next > edge ? 0 : still + 1;
    edge = next;
    await delay(20);
  }
  assert.fail(`the clock stopped short of beat ${beat}`);
}

const state = (sessionId) => evaluate("playtest.state()", sessionId);
const reset = (options = {}) =>
  evaluate(
    `playtest.reset(${JSON.stringify({ seed: 7, kit: "shield", tempo: 80, form: 24, ...options })})`,
  );
const onScreen = (name, sessionId) =>
  until(`document.documentElement.dataset.screen === ${JSON.stringify(name)}`, name, sessionId);
const listening = () =>
  until("!document.documentElement.hasAttribute('data-deaf')", "panel listens");
const epoch = () => Date.now() / 1000;

async function atBeat(beat) {
  const timestamp = await evaluate(`(() => {
    const now = performance.now();
    const ms = ((${beat}) - playtest.clock().heard) * playtest.state().beatMs;
    return (performance.timeOrigin + now + ms) / 1000;
  })()`);
  await delay(Math.max(0, timestamp * 1000 - Date.now()));
  return timestamp;
}

const touch = (type, touchPoints, timestamp = epoch()) =>
  send("Input.dispatchTouchEvent", { type, touchPoints, timestamp });
const key = (type, key, timestamp = epoch()) =>
  send("Input.dispatchKeyEvent", {
    type,
    key,
    code: key === "Escape" ? key : `Key${key.toUpperCase()}`,
    timestamp,
  });

const center = ({ x, y, w, h }, scale) => ({
  x: (x + w / 2) * scale,
  y: (y + h / 2) * scale,
});
const buttonCenter = (selector, sessionId) =>
  evaluate(
    `(() => {
    const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  })()`,
    sessionId,
  );

async function click(selector) {
  const point = await buttonCenter(selector);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: "left",
      clickCount: 1,
      timestamp: epoch(),
    });
  }
}

const barAt = ({ view }, index) => view.bars.find((bar) => bar.index === index);
const held = (value) =>
  until(`playtest.state().view.held === ${value}`, `guard is ${value ? "down" : "up"}`);

function assertPress({ inputs }, note, beat) {
  const match = inputs.find(
    ({ key, down, accepted, beat: actual }) =>
      key === note && down && accepted && Math.abs(actual - beat) < 0.25,
  );
  assert.ok(match, `${note} accepted on beat ${beat}: ${JSON.stringify(inputs)}`);
}

async function assertBang() {
  // A tap a moment early is held until its beat, so the clock has to reach it.
  await driveTo(1.25);
  await until(
    `playtest.state().view.bars.find(({ index }) => index === 0)?.notes.some(
      ({ beat, key, guarded, state }) => beat === 1 && key === "light" && guarded && state === "hit"
    )`,
    "a Light tap while Guard was held landed the first bang",
  );
  const snapshot = await state();
  assert.equal(barAt(snapshot, 0).combo, "defence");
  assert.equal(snapshot.view.held, true, "the Light tap did not release Guard");
  assertPress(snapshot, "guard", 0);
  assertPress(snapshot, "light", 1);
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r, width, height) =>
  r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= width && r.y + r.h <= height;

async function partyMeter(scale) {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  return evaluate(`(async () => {
    const image = new Image();
    image.src = "data:image/png;base64,${data}";
    await image.decode();
    const canvas = document.createElement("canvas");
    const { width, height } = image;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    const scale = ${scale};
    let meter = null;
    for (let y = 0; y < height; y++) {
      let left = Infinity;
      let right = -Infinity;
      let count = 0;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]) === 7331946) {
          left = Math.min(x, left);
          right = x + 1;
          count++;
        }
      }
      if (count > 40 * scale && count > (right - left) * 0.9) {
        meter ??= { left, right, top: y, bottom: y + 1 };
        meter.bottom = y + 1;
      }
    }
    return meter && {
      x: meter.left / scale, y: meter.top / scale,
      w: (meter.right - meter.left) / scale, h: (meter.bottom - meter.top) / scale,
    };
  })()`);
}

before(async () => {
  profile = await mkdtemp(join(tmpdir(), "downbeat-live-"));
  chrome = spawn(
    process.env.CHROMIUM_BIN ?? "chromium",
    [
      "--headless",
      "--no-sandbox",
      "--remote-debugging-port=0",
      "--enable-unsafe-swiftshader",
      "--site-per-process",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let port = 0;
  let launchError;
  chrome.on("error", (error) => {
    launchError = error;
  });
  for (let i = 0; i < 200 && !port && !launchError && chrome.exitCode === null; i++) {
    const text = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
    port = Number.parseInt(text, 10) || 0;
    if (!port) {
      await delay(50);
    }
  }
  assert.ok(port, launchError?.message ?? "Chromium did not open a debugging port");
  const [page] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket, "open");
  socket.addEventListener("message", listen);
  for (const domain of ["Page.enable", "Runtime.enable", "Network.enable"]) {
    await send(domain);
  }
  await send("Network.emulateNetworkConditions", OFFLINE);
});

after(async () => {
  socket?.close();
  if (chrome?.pid && chrome.exitCode === null) {
    const gone = once(chrome, "exit");
    chrome.kill();
    await gone;
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  assert.deepEqual(problems, [], "no runtime errors or network requests");
});

test("party health, the combo button and all three pads fit with no overlap", async () => {
  for (const size of SIZES) {
    await open(size);
    const { layout, view } = await reset();
    const { list, pause, pads, lane, strip, width, height, scale } = layout;
    assert.deepEqual(view.hp, { now: 100, max: 100 });
    assert.equal(layout.controls, size.touch ? "thumbs" : "keys", size.name);
    assert.equal(
      layout.orientation,
      size.height > size.width ? "portrait" : "landscape",
      size.name,
    );
    const meter = await partyMeter(scale);
    assert.ok(meter, `${size.name}: rendered party meter`);
    const regions = Object.entries({ list, pause, ...pads, lane, strip, "party meter": meter });
    for (const [i, [name, rect]] of regions.entries()) {
      assert.ok(inside(rect, width, height), `${size.name}: ${name} fits`);
      for (const [other, box] of regions.slice(i + 1)) {
        assert.ok(!overlaps(rect, box), `${size.name}: ${name} overlaps ${other}`);
      }
    }
    if (size.touch) {
      for (const [name, pad] of Object.entries(pads)) {
        assert.ok(Math.min(pad.w, pad.h) * scale >= 64, `${size.name}: ${name} fits a thumb`);
      }
    }
  }
});

test("each weapon opens offence, then defence and lands a bang at every tempo", async () => {
  await open(DESKTOP);
  for (const kit of ["shield", "mace"]) {
    for (const tempo of TEMPOS) {
      await reset({ kit, tempo });
      const result = await evaluate(`(() => {
        const to = (beat) => {
          const { view, beatMs } = playtest.state();
          playtest.step((beat - view.beat) * beatMs);
        };
        to(0);
        const light = playtest.press("light");
        playtest.release("light");
        to(4);
        const guard = playtest.press("guard");
        to(5);
        const bang = playtest.press("light");
        playtest.release("light");
        playtest.release("guard");
        to(5.1);
        return { light, guard, bang, snapshot: playtest.state() };
      })()`);
      const { light, guard, bang, snapshot } = result;
      assert.deepEqual([snapshot.view.kit, snapshot.view.bpm], [kit, tempo]);
      assert.deepEqual([light, guard, bang], [true, true, true], `${kit} at ${tempo} BPM`);
      assert.deepEqual(
        snapshot.events.filter(({ type }) => type === "combo").map(({ combo, by }) => [combo, by]),
        [
          ["offence", "press"],
          ["defence", "press"],
        ],
      );
      assert.equal(barAt(snapshot, 0).notes.find(({ beat }) => beat === 0)?.state, "hit");
      const note = barAt(snapshot, 1).notes.find(({ beat }) => beat === 5);
      assert.deepEqual([note?.key, note?.guarded, note?.state], ["light", true, "hit"]);
      for (const [name, beat] of [
        ["light", 0],
        ["guard", 4],
        ["light", 5],
      ]) {
        assertPress(snapshot, name, beat);
      }
      assert.equal(snapshot.view.held, false);
    }
  }
});

test("two real touches can hold Guard and tap Light, then touchCancel releases Guard", async () => {
  await openDriven(PHONE);
  const {
    layout: { pads, scale },
  } = await reset({ manual: false });
  const guard = { ...center(pads.guard, scale), id: 1 };
  const light = { ...center(pads.light, scale), id: 2 };
  await driveTo(0);
  await touch("touchStart", [guard]);
  await held(true);
  await driveTo(1);
  await touch("touchStart", [guard, light]);
  await touch("touchEnd", [light]);
  await assertBang();
  await touch("touchCancel", []);
  await held(false);
  assert.deepEqual(
    (await state()).inputs.map(({ key, down }) => [key, down]),
    [
      ["guard", true],
      ["light", true],
      ["light", false],
      ["guard", false],
    ],
  );
});

test("holding real F and tapping J lands a bang, then losing window focus releases F", async () => {
  await openDriven(DESKTOP);
  await reset({ manual: false });
  await driveTo(0);
  await key("keyDown", "f");
  await held(true);
  await driveTo(1);
  await key("keyDown", "j");
  await key("keyUp", "j");
  await assertBang();
  const blurred = await evaluate(`(() => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    document.body.append(frame);
    let blurred = false;
    window.addEventListener("blur", (event) => { blurred = event.isTrusted; }, { once: true });
    frame.contentWindow.focus();
    return blurred;
  })()`);
  assert.equal(blurred, true, "window lost focus without a key-up");
  await held(false);
  const snapshot = await state();
  assert.equal(snapshot.screen, "play", "blur alone does not pause");
  assert.deepEqual(
    snapshot.inputs.map(({ key, down }) => [key, down]),
    [
      ["guard", true],
      ["light", true],
      ["light", false],
      ["guard", false],
    ],
  );
});

const played = ({ events }, actor) =>
  events.filter((event) => event.type === "hit" && event.actor === actor);
const chosen = ({ events }) =>
  events.filter(({ type }) => type === "combo").map(({ actor, combo }) => `${actor} ${combo}`);

test("the healer's pads, and two players' lanes and key caps, fit with no overlap", async () => {
  for (const [who, size] of [...SIZES.map((each) => ["healer", each]), ["both", DESKTOP]]) {
    await open(size);
    const { layout } = await reset({ who });
    const { list, pause, pads, lane, strip, duo, width, height, scale } = layout;
    const meter = await partyMeter(scale);
    assert.ok(meter, `${who}, ${size.name}: rendered party meter`);
    const sides = duo
      ? { lane, strip, ...pads, "her lane": duo.lane, "her strip": duo.strip }
      : { lane, strip, ...pads };
    for (const [name, rect] of Object.entries(duo?.pads ?? {})) {
      sides[`her ${name}`] = rect;
    }
    const regions = Object.entries({ list, pause, ...sides, "party meter": meter });
    for (const [i, [name, rect]] of regions.entries()) {
      assert.ok(inside(rect, width, height), `${who}, ${size.name}: ${name} fits`);
      for (const [other, box] of regions.slice(i + 1)) {
        assert.ok(!overlaps(rect, box), `${who}, ${size.name}: ${name} overlaps ${other}`);
      }
    }
    assert.equal(Boolean(duo), who === "both");
  }
});

test("two people at one keyboard hold and tap at the same time", async () => {
  await openDriven(DESKTOP);
  await reset({ who: "both", practice: true, manual: false });
  // [beat, down or up, key]: the tank on F and D, the healer on J and K.
  for (const [beat, type, name] of [
    [0, "keyDown", "d"],
    [0, "keyDown", "k"],
    [0.2, "keyUp", "d"],
    [0.2, "keyUp", "k"],
    [4, "keyDown", "f"],
    [4, "keyDown", "j"],
    [5, "keyDown", "d"],
    [5.2, "keyUp", "d"],
    [5.5, "keyDown", "k"],
    [5.5, "keyUp", "f"],
    [5.7, "keyUp", "k"],
    [6, "keyDown", "f"],
    [6.5, "keyDown", "k"],
    [6.7, "keyUp", "k"],
    [7, "keyDown", "d"],
    [7, "keyUp", "j"],
    [7.2, "keyUp", "d"],
    [7.5, "keyDown", "d"],
    [7.7, "keyUp", "d"],
    [7.75, "keyUp", "f"],
  ]) {
    await driveTo(beat);
    await key(type, name);
  }
  await driveTo(8.5);
  const snapshot = await state();
  assert.deepEqual(chosen(snapshot).slice(0, 4).toSorted(), [
    "healer mend",
    "healer ward",
    "tank defence",
    "tank offence",
  ]);
  assert.deepEqual(snapshot.view.stacks.by.toSorted(), ["healer", "tank"]);
  assert.ok(snapshot.inputs.every(({ accepted, down }) => accepted || !down));
  assert.equal(played(snapshot, "healer").length, 4);
  assert.deepEqual([snapshot.view.held, snapshot.view.healer.held], [false, false]);
});

test("one person on a phone rings a Ward with two thumbs as the healer", async () => {
  await openDriven(PHONE);
  const {
    layout: { pads, scale },
  } = await reset({ who: "healer", practice: true, manual: false });
  const hold = { ...center(pads.guard, scale), id: 1 };
  const bell = { ...center(pads.light, scale), id: 2 };
  await driveTo(0);
  await touch("touchStart", [hold]);
  for (const beat of [1.5, 2.5]) {
    await driveTo(beat);
    await touch("touchStart", [hold, bell]);
    await touch("touchEnd", [bell]);
  }
  await driveTo(3);
  await touch("touchEnd", []);
  await driveTo(3.5);
  const snapshot = await state();
  assert.ok(chosen(snapshot).includes("healer ward"), chosen(snapshot).join());
  assert.deepEqual(snapshot.view.stacks.by, ["healer"]);
  assert.equal(snapshot.view.healer.held, false);
});

test("picking the healer on the start screen teaches her Mend and Ward, once", async () => {
  await openDriven(PHONE);
  await evaluate("localStorage.clear()");
  await click('[data-who="healer"]');
  await click("#play");
  await onScreen("play");
  assert.equal(await evaluate("document.documentElement.dataset.mode"), "lesson");
  assert.deepEqual((await state()).view.players, ["healer"]);
  const say = () => evaluate("document.querySelector('#say').textContent");
  const play = async (moves) => {
    for (const [beat, type, name] of moves) {
      await driveTo(beat);
      await key(type, name);
    }
  };
  await driveTo(-0.5);
  assert.equal(await say(), "Light on 1");
  // Alone, she is on today's keys: J rings, F holds.
  await play([
    [0, "keyDown", "j"],
    [0.2, "keyUp", "j"],
    [1.5, "keyDown", "j"],
    [1.7, "keyUp", "j"],
    [2.5, "keyDown", "j"],
    [2.7, "keyUp", "j"],
  ]);
  await driveTo(3.5);
  assert.equal(await say(), "Hold");
  await play([[4, "keyDown", "f"]]);
  await driveTo(4.5);
  assert.equal(await say(), "Tap light");
  await play([
    [5.5, "keyDown", "j"],
    [5.7, "keyUp", "j"],
    [6.5, "keyDown", "j"],
    [6.7, "keyUp", "j"],
    [7, "keyUp", "f"],
  ]);
  await driveTo(18.75);
  await onScreen("ready");
  const block = (await state()).events.findLast(({ type }) => type === "block");
  assert.deepEqual(block?.by, ["healer"], "her ward stopped the crash");
  await assertCardClear("ready", "after her lesson");
  await until("document.documentElement.dataset.mode === 'fight'", "the fight starts by itself");
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('downbeat-live')).mended"), true);
  await evaluate("localStorage.clear()");
});

const holds = (name, from, to) => [
  [from, "keyDown", name],
  [to, "keyUp", name],
];
const taps = (name, ...beats) => beats.flatMap((beat) => holds(name, beat, beat + 0.2));

test("two players finish the first minute when one crash takes only her ward", async () => {
  await openDriven(DESKTOP);
  await evaluate("localStorage.clear()");
  await reset({ who: "both", lesson: true, manual: false });
  // His cuts and his two bangs on D and F, her bells and her ward on K and J.
  const moves = [
    ...taps("d", 0, 1, 2, 5, 7, 7.5),
    ...taps("s", 3),
    ...taps("k", 0, 1.5, 2.5, 5.5, 6.5),
    ...holds("f", 4, 5.5),
    ...holds("f", 6, 7.75),
    ...holds("j", 4, 7),
  ];
  for (const [beat, type, name] of moves.toSorted((a, b) => a[0] - b[0])) {
    await driveTo(beat);
    await key(type, name);
  }
  await driveTo(18.75);
  await onScreen("ready");
  const block = (await state()).events.findLast(({ type }) => type === "block");
  assert.deepEqual(block?.by, ["healer"]);
  assert.deepEqual((await state()).view.stacks.by, ["tank"]);
  await evaluate("localStorage.clear()");
});

test("Escape pauses and clears a held Guard; resume picks up without a stuck key", async () => {
  await open(DESKTOP);
  await reset({ manual: false });
  await key("keyDown", "f", await atBeat(0));
  await held(true);
  await key("keyDown", "Escape");
  await key("keyUp", "Escape");
  await onScreen("paused");
  const paused = await state();
  assert.equal(paused.view.held, false);
  assertPress(paused, "guard", 0);
  await listening();
  assert.equal((await state()).view.beat, paused.view.beat);
  await click("#resume");
  await onScreen("play");
  await until(
    `playtest.state().view.beat > ${paused.view.beat + 0.25}`,
    "fight advances after pickup",
  );
  assert.equal(await evaluate("playtest.clock().running"), true);
  assert.equal((await state()).view.held, false);
  await key("keyUp", "f");
  await key("keyDown", "f");
  await held(true);
  await key("keyUp", "f");
  await held(false);
  assert.deepEqual(
    (await state()).inputs.map(({ key, down }) => [key, down]),
    [
      ["guard", true],
      ["guard", false],
      ["guard", true],
      ["guard", false],
    ],
  );
});

test("the first minute does not end on a block until the offence combo has been played", async () => {
  await open(PHONE);
  await evaluate("localStorage.clear()");
  await click("#play");
  await onScreen("play");
  await until("playtest.clock().running", "the clock runs");
  // Defence only, on the first bar: F on 1 and 3, J on 2, 4 and 4&.
  for (const [beat, type, name] of [
    [0, "keyDown", "f"],
    [1, "keyDown", "j"],
    [1.2, "keyUp", "j"],
    [1.5, "keyUp", "f"],
    [2, "keyDown", "f"],
    [3, "keyDown", "j"],
    [3.2, "keyUp", "j"],
    [3.5, "keyDown", "j"],
    [3.7, "keyUp", "j"],
    [3.75, "keyUp", "f"],
  ]) {
    await key(type, name, await atBeat(beat));
  }
  // The stack stops the crash on beat 16, and the applause would be over by 19.
  await delay(await evaluate("(20 - playtest.clock().heard) * playtest.state().beatMs"));
  const { screen, events } = await state();
  assert.ok(
    events.some(({ type }) => type === "block"),
    "the stack stopped the crash",
  );
  assert.equal(screen, "play", "the lesson is still waiting for the offence combo");
});

test("an offline sandbox with no storage can start the lesson and play a note by touch", async () => {
  await open(PHONE);
  await send("Target.setAutoAttach", {
    autoAttach: true,
    waitForDebuggerOnStart: true,
    flatten: true,
  });
  const html = await readFile(fileURLToPath(PAGE), "utf8");
  await send("Page.navigate", { url: "about:blank" });
  await until("location.href === 'about:blank'", "sandbox host was loaded");
  await evaluate(`(() => {
    document.body.style.margin = 0;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.style.cssText = "border:0;width:${PHONE.width}px;height:${PHONE.height}px";
    frame.srcdoc = ${JSON.stringify(html)};
    document.body.append(frame);
  })()`);
  for (let i = 0; i < 200 && children.length === 0; i++) {
    await delay(50);
  }
  const frame = children.at(-1);
  assert.ok(frame, "the sandbox is independently inspected");
  await until("Boolean(window.playtest)", "the framed game started", frame);
  assert.equal(await evaluate("window.origin", frame), "null");
  assert.equal(await evaluate("navigator.onLine", frame), false);
  assert.equal(
    await evaluate(
      `(() => {
    try { localStorage.getItem("probe"); } catch (error) { return error.name; }
  })()`,
      frame,
    ),
    "SecurityError",
  );
  // The script runs before the frame is laid out and before input reaches it.
  await until(
    `innerWidth === ${PHONE.width} && document.querySelector("#play").getBoundingClientRect().width > 0`,
    "the frame was laid out",
    frame,
  );
  await evaluate("addEventListener('pointermove', () => { window.reached = true; })", frame);
  for (let i = 0; i < 200 && !(await evaluate("window.reached === true", frame)); i++) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1 + (i % 2), y: 1 });
    await delay(50);
  }
  assert.ok(await evaluate("window.reached", frame), "input reaches the frame");
  const play = await buttonCenter("#play", frame);
  await touch("touchStart", [play]);
  await touch("touchEnd", []);
  await onScreen("play", frame);
  assert.equal(await evaluate("document.documentElement.dataset.mode", frame), "lesson");
  await until(
    "document.querySelector('#say').textContent === 'Light on 1'",
    "the lesson teaches the first input",
    frame,
  );
  await until("playtest.clock().running", "the clock runs inside the frame", frame);
  const {
    layout: { pads, scale },
  } = await state(frame);
  await touch("touchStart", [center(pads.light, scale)]);
  await touch("touchEnd", []);
  await until(
    "playtest.state().inputs.some(({ key }) => key === 'light')",
    "the frame received Light",
    frame,
  );
});

test("crashes are telegraphed and a fatal crash shows the defence hint", async () => {
  await open(PHONE);
  const { beatMs } = await reset();
  const { cues, events, phase } = await evaluate(`(() => {
    for (let i = 0; i < 480 && playtest.state().screen === "play"; i++) {
      playtest.step(100);
    }
    return playtest.state();
  })()`);
  const shown = cues.filter(({ windup }) => windup !== null);
  assert.ok(shown.length >= 2, "crashes were shown before impact");
  for (const { one, lane, windup, ward, opens, closes } of shown) {
    assert.ok(lane <= windup && one - windup >= 3.8 * beatMs);
    assert.ok(ward === null || one - ward >= 7.8 * beatMs);
    assert.ok(Math.abs(one - opens - beatMs / 4) < 1);
    assert.ok(Math.abs(closes - one - beatMs / 4) < 1);
  }
  assert.equal(phase, "lost");
  assert.equal(events.at(-1).why, "fell");
  await onScreen("result");
  assert.equal(await evaluate("document.querySelector('#verdict img').alt"), "They fell");
  assert.match(
    await evaluate("document.querySelector('#cause').getAttribute('aria-label')"),
    /crash.*defence/i,
  );
  await assertCardClear("result", "they fell");
});

/** The presses a scripted player makes in the fight below, as [beat, key, down]. */
function presses(pick) {
  const run = createRun({
    seed: 3,
    kit: "shield",
    boss: "gate",
    bpm: 80,
    form: 24,
    lag: 250 / 750,
  });
  const list = [];
  const player = {
    view: () => run.view(),
    advance: (beat) => run.advance(beat),
    press(key, beat) {
      list.push([beat, key, true]);
      run.press(key, beat);
    },
    release(key, beat) {
      list.push([beat, key, false]);
      run.release(key, beat);
    },
  };
  perform(player, { pick });
  return list;
}

async function fight(pick) {
  await reset({ seed: 3, boss: "gate" });
  await evaluate(`(() => {
    const to = (beat) => {
      const { view, beatMs } = playtest.state();
      playtest.step((beat - view.beat) * beatMs);
    };
    for (const [beat, key, down] of ${JSON.stringify(presses(pick))}) {
      to(beat);
      playtest[down ? "press" : "release"](key);
    }
    for (let beat = 0; beat < 120 && playtest.state().screen === "play"; beat++) {
      to(beat);
    }
  })()`);
  await onScreen("result");
}

async function assertCardClear(screen, message) {
  const { layout } = await state();
  const card = await evaluate(`(() => {
    const { x, y, width: w, height: h } = document.querySelector('section[data-screen="${screen}"] .card').getBoundingClientRect();
    const scale = playtest.state().layout.scale / devicePixelRatio;
    return { x: x / scale, y: y / scale, w: w / scale, h: h / scale };
  })()`);
  assert.ok(inside(card, layout.width, layout.height), `${message}: the card fits`);
  for (const region of [layout.lane, ...Object.values(layout.pads)]) {
    assert.ok(!overlaps(card, region), `${message}: the card leaves the score and controls clear`);
  }
}

test("a skip from the first Play starts the fight", async () => {
  await open(PHONE);
  await evaluate("localStorage.clear()");
  await click("#play");
  await onScreen("play");
  assert.equal(await evaluate("document.documentElement.dataset.mode"), "lesson");
  await click(".skip");
  await until("document.documentElement.dataset.mode === 'fight'", "the fight");
});

test("the card after the lesson ignores a thumb on the beat and goes on to the fight", async () => {
  await openDriven(PHONE);
  await evaluate("localStorage.clear()");
  const {
    layout: { pads, scale },
  } = await reset({ lesson: true, manual: false });
  const say = () => evaluate("document.querySelector('#say').textContent");
  const play = async (moves) => {
    for (const [beat, type, name] of moves) {
      await driveTo(beat);
      await key(type, name);
    }
  };
  await driveTo(-0.5);
  assert.equal(await say(), "Light on 1");
  await play([
    [0, "keyDown", "j"],
    [0.2, "keyUp", "j"],
    [1, "keyDown", "j"],
    [1.2, "keyUp", "j"],
    [2, "keyDown", "j"],
    [2.2, "keyUp", "j"],
    [3, "keyDown", "k"],
    [3.2, "keyUp", "k"],
  ]);
  await driveTo(3.5);
  assert.equal(await say(), "Hold guard");
  await play([[4, "keyDown", "f"]]);
  await driveTo(4.5);
  assert.equal(await say(), "Tap light");
  await play([
    [5, "keyDown", "j"],
    [5.2, "keyUp", "j"],
    [5.5, "keyUp", "f"],
    [6, "keyDown", "f"],
    [7, "keyDown", "j"],
    [7.2, "keyUp", "j"],
    [7.5, "keyDown", "j"],
    [7.7, "keyUp", "j"],
    [7.75, "keyUp", "f"],
    [8, "keyDown", "f"],
    [9, "keyDown", "j"],
    [9.2, "keyUp", "j"],
    [9.5, "keyUp", "f"],
    [10, "keyDown", "f"],
    [11, "keyDown", "j"],
    [11.2, "keyUp", "j"],
    [11.5, "keyDown", "j"],
    [11.7, "keyUp", "j"],
    [11.75, "keyUp", "f"],
  ]);
  await evaluate(`(() => {
    const root = document.documentElement;
    window.shown = {};
    window.thumbs = [];
    new MutationObserver(() => {
      shown[root.dataset.screen] ??= performance.now();
    }).observe(root, { attributes: true, attributeFilter: ["data-screen"] });
    addEventListener("touchstart", () => thumbs.push(root.dataset.screen), true);
  })()`);
  await driveTo(18.75);
  await onScreen("ready");
  const { events, beatMs } = await state();
  assert.equal(events.findLast(({ type }) => type === "block")?.actor, "tank");
  await assertCardClear("ready", "after the lesson");
  for (let i = 0; i < 3; i++) {
    await touch("touchStart", [center(pads.light, scale)]);
    await touch("touchEnd", []);
    await delay(300);
  }
  await until("document.documentElement.dataset.mode === 'fight'", "the fight starts by itself");
  await onScreen("play");
  const { shown, thumbs } = await evaluate("({ shown: window.shown, thumbs: window.thumbs })");
  assert.equal(thumbs[0], "ready", "a thumb landed on the card");
  assert.ok(shown.play - shown.ready >= 6 * beatMs - 100, "no thumb cut the card short");
});

test("a won fight and an outlasted one have their own words and leave the controls clear", async () => {
  for (const [pick, verdict] of [
    ["reads", "Boss down"],
    ["defence", "Boss got away"],
  ]) {
    await open(PHONE);
    await fight(pick);
    assert.equal(await evaluate("document.querySelector('#verdict img').alt"), verdict);
    await assertCardClear("result", `portrait: ${verdict}`);
    const { width, height } = SIZES[2];
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await until("playtest.state().layout.orientation === 'landscape'", "the phone was turned");
    await assertCardClear("result", `landscape: ${verdict}`);
  }
});

test("a result ignores presses for a beat", async () => {
  await open(PHONE);
  await reset();
  const after = await evaluate(`(() => {
    playtest.step(100_000);
    document.querySelector('section[data-screen="result"] .home').click();
    return document.documentElement.dataset.screen;
  })()`);
  assert.equal(after, "result");
  await listening();
  await click('section[data-screen="result"] .home');
  await onScreen("menu");
});

test("calibration reads the time of eight real key presses", async () => {
  await open(DESKTOP);
  try {
    await click('[data-screen="menu"] .timing');
    await onScreen("calibrate");
    await until("playtest.clock().running", "the calibration clock started");
    const next = await evaluate("Math.ceil(playtest.clock().heard) + 1");
    for (let n = 0; n < 8; n++) {
      await key("keyDown", "j", await atBeat(next + n + 70 / 750));
      await key("keyUp", "j");
    }
    await until(
      "document.querySelector('#calibrate').dataset.done === 'true'",
      "calibration finished",
    );
    const offset = await evaluate("playtest.clock().offset");
    assert.ok(Math.abs(offset - 70) <= 25, `expected about 70 ms, got ${offset}`);
  } finally {
    await evaluate("localStorage.clear()");
  }
});

/** Clicks something inside the training room, which fills the page. */
async function clickInRoom(selector) {
  const point = await evaluate(`(() => {
    const box = document.querySelector('#training-room').contentDocument
      .querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
}

const roomReady = () =>
  until(
    "Boolean(document.querySelector('#training-room')?.contentWindow?.training)",
    "the training room started",
  );
const roomGone = () => until("!document.querySelector('#training-room')", "back from training");

test("the training room opens from the start screen and home comes back", async () => {
  await open(PHONE);
  await click("#train");
  await roomReady();
  const room = "document.querySelector('#training-room').contentWindow";
  assert.equal(await evaluate(`${room}.training.state().screen`), "menu");
  await clickInRoom("#play");
  await until(`${room}.training.state().screen === "play"`, "free play");
  await clickInRoom('section[data-screen="play"] .home');
  await until(`${room}.training.state().screen === "menu"`, "the training menu");
  await clickInRoom(".exit");
  await roomGone();
  await onScreen("menu");
  // Escape on its menu leaves too, and it can be opened again.
  await click("#train");
  await roomReady();
  await until("document.activeElement.id === 'training-room'", "the room has the keyboard");
  await key("keyDown", "Escape");
  await roomGone();
  await onScreen("menu");
});

test("each player has one row for three buttons, with the named combos behind a button", async () => {
  for (const [who, size] of [...SIZES.map((each) => ["tank", each]), ["both", DESKTOP]]) {
    await open(size);
    const { layout, list } = await reset({ who });
    for (const lane of [layout.lane, ...(layout.duo ? [layout.duo.lane] : [])]) {
      assert.equal(lane.rows, undefined, "there are no rows per button");
      assert.ok(lane.row > lane.y && lane.row < lane.y + lane.h);
      assert.ok(lane.beatW / 2 >= 17, `${who}, ${size.name}: half beats touch at ${lane.beatW}`);
    }
    assert.equal(list, null, "the list starts closed");
    const corner = center(layout.list, layout.scale);
    const tap = async () => {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, ...corner, button: "left", clickCount: 1 });
      }
    };
    if (size.touch) {
      await touch("touchStart", [corner]);
      await touch("touchEnd", []);
    } else {
      await tap();
    }
    const opened = (await state()).list;
    assert.deepEqual(
      opened.map(({ entries }) => entries.map(({ name }) => name)),
      who === "both"
        ? [
            ["Offence", "Defence", "Solo"],
            ["Mend", "Ward", "Dome"],
          ]
        : [["Offence", "Defence", "Solo"]],
    );
    for (const { box, entries } of opened) {
      assert.ok(inside(box, layout.width, layout.height), `${who}, ${size.name}: list fits`);
      for (const button of [layout.list, layout.pause]) {
        assert.ok(!overlaps(box, button), `${who}, ${size.name}: list covers a button`);
      }
      for (const [i, entry] of entries.entries()) {
        for (const next of entries.slice(i + 1)) {
          assert.ok(!overlaps(entry, next), `${who}, ${size.name}: entries overlap`);
        }
      }
    }
    // Escape closes the list before it pauses anything.
    await key("keyDown", "Escape");
    const after = await state();
    assert.deepEqual([after.screen, after.list], ["play", null]);
  }
});

test("a fight opens with one pattern, then counts down to the first beat", async () => {
  await open(DESKTOP);
  for (const [who, patterns] of [
    ["tank", ["offence"]],
    ["healer", ["mend"]],
    ["both", ["offence", "mend"]],
  ]) {
    const start = await reset({ who, intro: true });
    assert.deepEqual([start.intro, start.count], [patterns, null], who);
    const at = (ms) => evaluate(`playtest.step(${ms})`);
    const { beatMs } = start;
    const counting = await at(4.5 * beatMs);
    assert.deepEqual([counting.intro, counting.count], [[], 4]);
    assert.equal((await at(3 * beatMs)).count, 1);
    const playing = await at(beatMs);
    assert.equal(playing.count, null);
    assert.ok(playing.view.beat >= 0 && playing.view.beat < 0.5, `beat ${playing.view.beat}`);
  }
});

test("a press during the pattern counts for nothing, and the fight starts on time", async () => {
  await openDriven(DESKTOP);
  await reset({ manual: false, intro: true });
  await driveTo(-6);
  assert.deepEqual((await state()).intro, ["offence"]);
  await key("keyDown", "j");
  await key("keyUp", "j");
  assert.deepEqual((await state()).inputs, []);
  await driveTo(0);
  await key("keyDown", "j");
  await key("keyUp", "j");
  await until("playtest.state().inputs.length > 0", "the first press counts");
  assertPress(await state(), "light", 0);
});
