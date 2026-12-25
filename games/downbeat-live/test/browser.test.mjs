import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const PAGE = new URL("../downbeat-live.html", import.meta.url).href;
const SIZES = [
  { name: "phone", width: 390, height: 844, touch: true },
  { name: "small phone", width: 360, height: 640, touch: true },
  { name: "phone on its side", width: 844, height: 390, touch: true },
  { name: "desktop", width: 1280, height: 720, touch: false },
];

let chrome;
let profile;
let socket;
let session;
let nextId = 0;
const waiting = new Map();
const children = [];
const problems = [];

/** Talks to one page, or to the frame inside it. */
function send(method, params = {}, sessionId = session) {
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
  for (let i = 0; i < 300; i++) {
    if (await evaluate(expression, sessionId).catch(() => false)) {
      return;
    }
    await delay(50);
  }
  assert.fail(message);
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
    children.push(params.sessionId);
    for (const domain of ["Runtime.enable", "Network.enable"]) {
      void send(domain, {}, params.sessionId).catch(() => {});
    }
  } else if (method === "Runtime.exceptionThrown") {
    const { exception, text } = params.exceptionDetails;
    problems.push(exception?.description ?? text);
  } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
    problems.push(params.args.map(({ value, description }) => value ?? description).join(" "));
  } else if (method === "Network.requestWillBeSent" && /^(http|ws)/.test(params.request.url)) {
    problems.push(`${sessionId ?? "page"} asked the network for ${params.request.url}`);
  }
}

async function open({ width, height, touch }) {
  await send("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: 5 });
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: touch,
  });
  await send("Page.navigate", { url: PAGE });
  await until("Boolean(window.playtest)", "the game did not start");
}
async function touch(x, y) {
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function key(name, code = `Key${name.toUpperCase()}`) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code });
}
async function click(selector) {
  const { x, y } = await evaluate(`(() => {
    const shown = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .map((node) => node.getBoundingClientRect())
      .find(({ width }) => width > 0);
    return { x: shown.x + shown.width / 2, y: shown.y + shown.height / 2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
}
/** A panel ignores presses for its first beat. */
const listening = () =>
  until("!document.documentElement.hasAttribute('data-deaf')", "the panel listens");
/** Where the open card is, against everything it must leave in view. */
const cardFits = () =>
  evaluate(`(() => {
    const { layout } = playtest.state();
    const { fight, lane, pads, scale } = layout;
    const { left, right, top, bottom } = [...document.querySelectorAll(".card")]
      .map((node) => node.getBoundingClientRect())
      .find(({ width }) => width > 0);
    const k = scale / devicePixelRatio;
    const covers = ({ x, y, w, h }) =>
      left < (x + w) * k && right > x * k && top < (y + h) * k && bottom > y * k;
    return {
      bars: top >= (fight.y + 17) * k && bottom <= (fight.y + fight.h - 11) * k,
      controls: ![lane, pads.q, pads.w].some(covers),
      screen: left >= 0 && right <= innerWidth,
    };
  })()`);
const CLEAR = { bars: true, controls: true, screen: true };
/** Plays a whole fight by hand: the pads for a 1, or none, and whether to play the other notes. */
const fightOut = (one, rest) =>
  evaluate(`(async () => {
    await playtest.reset({ seed: 3 });
    const done = new Set();
    while (playtest.state().screen === "play") {
      const { view, beatMs } = playtest.state();
      const next = view.bars
        .flatMap(({ notes }) => notes)
        .filter(({ id, state }) => state === "upcoming" && !done.has(id))
        .toSorted((a, b) => a.beat - b.beat)[0];
      playtest.step(Math.max(1, ((next?.beat ?? view.beat + 1) - view.beat) * beatMs));
      if (next) {
        done.add(next.id);
        const keys = next.keys.length === 2 ? (${one})(view, next.beat) : ${rest} ? next.key : "";
        for (const key of keys) playtest.press(key);
      }
    }
  })()`);
const ENDS = [
  {
    verdict: "Boss down",
    one: `({ phrase: { light, offer }, crash }, beat) =>
      light === "tank" && offer?.beat === beat ? "qw" : crash?.beat === beat ? "w" : "q"`,
    rest: true,
  },
  { verdict: "They fell", one: `() => "q"`, rest: true },
  { verdict: "Boss got away", one: `(_, beat) => (beat > 90 ? "" : "w")`, rest: false },
];
const onScreen = (name) => until(`document.documentElement.dataset.screen === "${name}"`, name);

before(async () => {
  profile = await mkdtemp(join(tmpdir(), "downbeat-live-"));
  chrome = spawn(
    process.env.CHROMIUM_BIN ?? "chromium",
    [
      "--headless",
      "--no-sandbox",
      "--remote-debugging-port=0",
      "--enable-unsafe-swiftshader",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let port = 0;
  for (let i = 0; i < 300 && !port; i++) {
    const text = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
    port = Number.parseInt(text, 10) || 0;
    await delay(50);
  }
  const [page] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket, "open");
  socket.addEventListener("message", listen);
  for (const domain of ["Page.enable", "Runtime.enable", "Network.enable"]) {
    await send(domain);
  }
});
after(async () => {
  socket?.close();
  if (chrome) {
    const gone = once(chrome, "exit");
    chrome.kill();
    await gone;
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
});

test("pads, lane and fight fit every screen without covering each other", async () => {
  for (const size of SIZES) {
    await open(size);
    const { layout } = await evaluate("playtest.reset({ seed: 7 })");
    const { pads, lane, fight, scale, width, height } = layout;
    for (const pad of [pads.q, pads.w]) {
      assert.ok(pad.x >= 0 && pad.x + pad.w <= width && pad.y + pad.h <= height, size.name);
      if (size.touch) {
        assert.ok(Math.min(pad.w, pad.h) * scale >= 64, `${size.name}: a thumb fits`);
      }
      const apart = pad.y >= lane.y + lane.h || pad.x + pad.w <= lane.x || pad.x >= lane.x + lane.w;
      assert.ok(apart, `${size.name}: pads stay off the lane`);
    }
    assert.ok(fight.y + fight.h <= lane.y, `${size.name}: the lane sits under the fight`);
    assert.equal(pads.q.w * pads.q.h, pads.w.w * pads.w.h);
  }
});

test("the first Play teaches the 1, a skip starts the fight, and pause holds it", async () => {
  await open(SIZES[3]);
  await evaluate("localStorage.clear()");
  await click('[data-tempo="80"]');
  await click("#play");
  await onScreen("play");
  assert.equal(await evaluate("document.documentElement.dataset.mode"), "lesson");
  await until(`document.querySelector("#say").textContent === "Tap on 1"`, "the first words");
  await click(".skip");
  await until(`document.documentElement.dataset.mode === "fight"`, "the fight");
  await until("playtest.state().view.beat > 0", "the first bar");
  await key("w");
  await until("playtest.state().inputs.length > 0", "the key press");
  await key("Escape", "Escape");
  await onScreen("paused");
  const held = await evaluate("playtest.state().view.beat");
  await delay(400);
  assert.equal(await evaluate("playtest.state().view.beat"), held);
  await listening();
  await click("#resume");
  await onScreen("play");
  await until(`playtest.state().view.beat > ${held + 1}`, "the fight goes on");
  assert.equal(await evaluate("playtest.clock().running"), true);
});

test("the lesson ends with the block and the way into the fight", async () => {
  await open(SIZES[0]);
  await evaluate("playtest.reset({ lesson: true })");
  const words = await evaluate(`(() => {
    const seen = new Set();
    const to = (beat) => {
      while (playtest.state().view.beat < beat) {
        playtest.step(50);
        seen.add(document.querySelector("#say").textContent);
      }
    };
    to(0);
    playtest.press("q");
    to(16);
    playtest.press("w");
    return [...seen];
  })()`);
  assert.deepEqual(words, ["Tap on 1", "", "Guard on 1"]);
  const { events } = await evaluate("playtest.state()");
  assert.equal(events.findLast(({ type }) => type === "block").actor, "tank");
});

test("the card after the lesson ignores a thumb on the beat and goes on to the fight", async () => {
  await open(SIZES[0]);
  await evaluate("localStorage.clear()");
  await evaluate("playtest.reset({ lesson: true, manual: false })");
  await until("playtest.clock().heard > -0.05", "the first 1");
  await evaluate("playtest.press('q')");
  await until("playtest.clock().heard > 15.95", "the crash");
  await evaluate("playtest.press('w')");
  await onScreen("ready");
  assert.deepEqual(await cardFits(), CLEAR);
  const pad = await evaluate(`(() => {
    const { pads: { q }, scale } = playtest.state().layout;
    return { x: (q.x + q.w / 2) * scale, y: (q.y + q.h / 2) * scale };
  })()`);
  for (let i = 0; i < 3; i++) {
    await touch(pad.x, pad.y);
    await delay(300);
    assert.equal(await evaluate("document.documentElement.dataset.screen"), "ready");
  }
  await until(`document.documentElement.dataset.mode === "fight"`, "the fight starts by itself");
  await onScreen("play");
});

test("each ending has its own words, and its card leaves the fight and the pads alone", async () => {
  for (const size of [SIZES[0], SIZES[2]]) {
    await open(size);
    for (const { verdict, one, rest } of ENDS) {
      await fightOut(one, rest);
      await onScreen("result");
      assert.equal(await evaluate(`document.querySelector("#verdict img").alt`), verdict);
      assert.deepEqual(await cardFits(), CLEAR, `${size.name}: ${verdict}`);
    }
  }
});

test("a result ignores presses for a beat", async () => {
  await open(SIZES[0]);
  await fightOut(ENDS[0].one, true);
  await click('section[data-screen="result"] .home');
  await delay(50);
  assert.equal(await evaluate("document.documentElement.dataset.screen"), "result");
  await listening();
  await click('section[data-screen="result"] .home');
  await onScreen("menu");
});

test("warnings are on screen before the 1 they are about", async () => {
  await open(SIZES[0]);
  await evaluate("playtest.reset({ seed: 11 })");
  await evaluate("(() => { for (let i = 0; i < 480; i++) playtest.step(100); })()");
  const { cues, beatMs } = await evaluate("playtest.state()");
  const shown = cues.filter(({ windup }) => windup !== null);
  assert.ok(shown.length >= 2);
  for (const { one, lane, windup, ward, opens, closes } of shown) {
    assert.ok(one - windup >= 3.8 * beatMs, "the windup shows a bar ahead");
    assert.ok(lane <= windup);
    assert.ok(ward === null || one - ward >= 7.8 * beatMs, "the ward shows two bars ahead");
    assert.ok(Math.abs(one - opens - beatMs / 4) < 1 && Math.abs(closes - one - beatMs / 4) < 1);
  }
});

test("a loss replays its crash", async () => {
  await open(SIZES[0]);
  await evaluate("playtest.reset({ seed: 5 })");
  await evaluate(`(() => {
    while (playtest.state().screen === "play") playtest.step(400);
  })()`);
  await onScreen("result");
  assert.deepEqual(await cardFits(), CLEAR);
});

test("tapping late along with the click sets a late offset", async () => {
  await open(SIZES[0]);
  await click('[data-screen="menu"] .timing');
  await onScreen("calibrate");
  await until("playtest.clock().running", "the clock");
  await evaluate(`(async () => {
    const card = document.querySelector("#calibrate");
    for (let beat = Math.ceil(playtest.clock().heard) + 1, i = 0; i < 8; i++, beat++) {
      const wait = (beat - playtest.clock().heard) * 750 + 70;
      const at = performance.now() + wait;
      await new Promise((resolve) => setTimeout(resolve, wait));
      const tap = new PointerEvent("pointerdown", { button: 0, bubbles: true });
      Object.defineProperty(tap, "timeStamp", { value: at });
      card.dispatchEvent(tap);
    }
  })()`);
  const offset = await evaluate("playtest.clock().offset");
  assert.ok(Math.abs(offset - 70) <= 25, `expected about 70 ms, got ${offset}`);
});

test("it runs by touch inside a sandboxed frame, offline and without storage", async () => {
  await open(SIZES[0]);
  await send("Target.setAutoAttach", {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });
  const html = await readFile(fileURLToPath(PAGE), "utf8");
  await send("Page.navigate", { url: "about:blank" });
  await delay(300);
  await evaluate(`(() => {
    document.body.style.margin = 0;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.style.cssText = "border:0;width:390px;height:844px";
    frame.srcdoc = ${JSON.stringify(html)};
    document.body.append(frame);
  })()`);
  for (let i = 0; i < 200 && children.length === 0; i++) {
    await delay(50);
  }
  const frame = children.at(-1);
  assert.ok(frame, "the sandboxed frame has its own process");
  await until("Boolean(window.playtest)", "the framed game", frame);
  assert.equal(await evaluate("window.origin", frame), "null");
  const box = await evaluate(
    `(() => { const { x, y, width, height } = document.querySelector("#play").getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 }; })()`,
    frame,
  );
  await touch(box.x, box.y);
  await until(`document.documentElement.dataset.screen === "play"`, "play in the frame", frame);
  await until("playtest.clock().running", "sound in the frame", frame);
  await touch(290, 760);
  await until("playtest.state().inputs.length > 0", "a touch in the frame", frame);
});

test("nothing failed and nothing was fetched", () => {
  assert.deepEqual(problems, []);
});
