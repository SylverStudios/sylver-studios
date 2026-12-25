import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const uri = new URL("../tank-mobile.html", import.meta.url);
const mark = (bar, step, state) =>
  `document.querySelector('[data-bar="${bar}"] [data-step="${step}"].${state}')`;
const stance = (mode) => `document.querySelector('#mode-display .${mode}')`;
const pad = (key) => `#thumb-deck button[data-key="${key}"]`;
const near = (bar, step) => `(() => {
  const note = ${mark(bar, step, "ready")};
  if (!note) return false;
  const box = note.getBoundingClientRect();
  const line = document.querySelector('.hit-line').getBoundingClientRect().left;
  return Math.abs(box.left + box.width / 2 - line) < 6;
})()`;
const inGame = `document.documentElement.classList.contains('thumb-playing')`;
const audioProbe = `(() => {
  window.audioPeak = 0;
  const create = NightScore.create;
  window.NightScore = { create(options) {
    const analyser = options.context.createAnalyser();
    analyser.connect(options.destination);
    const samples = new Float32Array(analyser.fftSize);
    function read() {
      analyser.getFloatTimeDomainData(samples);
      for (const n of samples) window.audioPeak = Math.max(window.audioPeak, Math.abs(n));
      requestAnimationFrame(read);
    }
    requestAnimationFrame(read);
    return create({...options, destination: analyser});
  } };
})()`;
const layoutProbe = `(() => {
  const viewport = { w: visualViewport.width, h: visualViewport.height };
  const bounds = (q) => document.querySelector(q).getBoundingClientRect();
  const rects = ['.mast', '#arena', '#party', '#enemy', '#lane', '#mode-display',
    '#thumb-deck', '${pad("q")}', '${pad("w")}', '${pad("e")}', '${pad("r")}'].map(bounds);
  const touches = ['${pad("q")}', '${pad("w")}'].map(bounds);
  const lane = bounds('#lane');
  const line = bounds('.hit-line').left;
  const bars = Array.from(document.querySelectorAll('#strip .bar'), (bar) => bar.getBoundingClientRect());
  return {
    fits: rects.every(r => r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 &&
      r.right <= viewport.w + 1 && r.bottom <= viewport.h + 1),
    targets: touches.every(r => r.height >= 65 && r.width >= 65 && r.top >= lane.bottom),
    scroll: [scrollX, scrollY, document.documentElement.scrollHeight - innerHeight],
    preview: bars.some(bar => bar.left >= line + 1 && bar.right <= lane.right),
    touch: getComputedStyle(document.querySelector('${pad("q")}')).touchAction,
    selection: getComputedStyle(document.body).userSelect,
    zoom: visualViewport.scale,
  };
})()`;

async function connect(profile) {
  let port;
  for (let i = 0; i < 125 && !port; i++) {
    port = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
    if (!port) {
      await delay(22);
    }
  }
  assert.ok(port, "Chromium did not start");
  const [tab] = await (
    await fetch(`http://127.0.0.1:${Number.parseInt(port, 10)}/json/list`)
  ).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await once(ws, "open");
  const pending = new Map();
  const exceptions = [];
  const requests = [];
  const contexts = new Map();
  let serial = 0;
  ws.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    const call = pending.get(event.id);
    if (call) {
      pending.delete(event.id);
      if (event.error) {
        call.reject(new Error(event.error.message));
      } else {
        call.resolve(event.result);
      }
    }
    if (event.method === "Target.attachedToTarget" && event.params.targetInfo.type === "iframe") {
      const { sessionId } = event.params;
      void Promise.all([
        send("Runtime.enable", {}, sessionId),
        send("Network.enable", {}, sessionId),
      ]).catch(() => exceptions.push("Could not enable iframe runtime and network events"));
    } else if (event.method === "Runtime.exceptionThrown") {
      exceptions.push(event.params.exceptionDetails.text);
    } else if (event.method === "Runtime.executionContextCreated") {
      const { context } = event.params;
      if (context.auxData?.isDefault) {
        contexts.set(context.auxData.frameId, {
          contextId: context.id,
          sessionId: event.sessionId,
        });
      }
    } else if (event.method === "Runtime.executionContextsCleared") {
      for (const [frameId, entry] of contexts) {
        if (entry.sessionId === event.sessionId) {
          contexts.delete(frameId);
        }
      }
    } else if (event.method === "Network.requestWillBeSent") {
      requests.push(event.params.request.url);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      pending.set(++serial, { resolve, reject });
      ws.send(JSON.stringify({ id: serial, method, params, sessionId }));
    });
  return { send, ws, exceptions, requests, contexts };
}

test(
  "phone touch battle, rehearsal, rotation and an offline opaque sandbox",
  { timeout: 55_000 },
  async () => {
    const profile = await mkdtemp(join(tmpdir(), "downbeat-touch-"));
    const chrome = spawn(
      process.env.CHROMIUM_BIN || "chromium",
      [
        "--headless",
        "--no-sandbox",
        "--disable-background-networking",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    const end = once(chrome, "exit");
    end.catch(() => {});
    let socket;
    try {
      const { send, ws, exceptions, requests, contexts } = await connect(profile);
      socket = ws;
      const context = { child: undefined };
      const evaluate = async (expression) => {
        const result = await send(
          "Runtime.evaluate",
          { expression, contextId: context.child?.contextId, returnByValue: true },
          context.child?.sessionId,
        );
        assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
        return result.result.value;
      };
      const until = async (expression) => {
        const deadline = Date.now() + 5300;
        while (Date.now() < deadline) {
          if (await evaluate(expression)) {
            return;
          }
          await delay(12);
        }
        assert.fail(expression);
      };
      const viewport = async (width, height, dpr) => {
        await send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          mobile: true,
          deviceScaleFactor: dpr,
          screenWidth: width,
          screenHeight: height,
          screenOrientation: {
            type: width > height ? "landscapePrimary" : "portraitPrimary",
            angle: width > height ? 90 : 0,
          },
        });
      };
      const touchDown = async (selector) => {
        const point = await evaluate(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      })()`);
        await send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ ...point, id: 0 }],
        });
      };
      const touchUp = () => send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      const tap = async (selector) => {
        await touchDown(selector);
        await touchUp();
      };
      const capture = async (name) => {
        const dir = process.env.DOWNBEAT_TOUCH_SCREENSHOTS;
        if (!dir) {
          return;
        }
        await mkdir(dir, { recursive: true });
        const { data } = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(join(dir, `${name}.png`), Buffer.from(data, "base64"));
      };
      const inspectLayout = async (layout) => {
        const screen = await evaluate(layoutProbe);
        assert.equal(screen.fits, true, `${layout} clipping: ${JSON.stringify(screen)}`);
        assert.equal(screen.targets, true, layout);
        assert.deepEqual(screen.scroll, [0, 0, 0], layout);
        assert.equal(screen.preview, true, layout);
        assert.equal(screen.touch, "none");
        assert.equal(screen.selection, "none");
        assert.equal(screen.zoom, 1);
      };
      await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable")]);
      await send("Target.setAutoAttach", {
        autoAttach: true,
        waitForDebuggerOnStart: false,
        flatten: true,
      });
      await send("Network.emulateNetworkConditions", {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      });
      await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await viewport(375, 667, 1);
      await send("Page.navigate", { url: uri.href });
      await until("document.querySelector('#thumb-deck')");
      assert.equal(await evaluate("location.protocol"), "file:");
      await evaluate(audioProbe);
      await tap("#mace");
      await tap("#practice");
      await until(inGame);
      await inspectLayout("iPhone portrait");
      await until(near(1, 0));
      await touchDown(pad("e"));
      await until(`${stance("brace")} && ${mark(1, 0, "hit")}`);
      await touchUp();
      await until(near(1, 1));
      await touchDown(pad("w"));
      await until(mark(1, 1, "hit"));
      await touchUp();
      await until(near(1, 1.5));
      await tap(pad("q"));
      await until(mark(1, 1.5, "hit"));
      await capture("01-iphone-portrait");

      await until(near(2, 0));
      await tap(pad("r"));
      await until(stance("fill"));
      await viewport(667, 375, 1);
      await until(`!document.querySelector('#touch-dialog').hidden`);
      await capture("02-iphone-rotated-paused");
      await tap("#touch-resume");
      await until(`document.querySelector('#touch-dialog').hidden`);
      await until(`document.querySelector('#score-title').textContent === 'Play at the line'`);
      await inspectLayout("iPhone landscape");
      assert.equal(await evaluate(`Boolean(${stance("fill")})`), true);
      await capture("03-iphone-landscape");
      await until(
        `${stance("brace")} && document.querySelector('[data-bar="3"][data-mode="brace"]')`,
      );
      assert.match(
        await evaluate(`document.querySelector('${pad("r")}').textContent`),
        /Ready bar 5/,
      );
      assert.ok((await evaluate("audioPeak")) > 0.02);

      await tap("#touch-pause");
      await tap("#touch-setup");
      await until(`!(${inGame})`);
      await viewport(360, 800, 1);
      await tap("#shield");
      await tap("#start");
      await until(mark(1, 0, "miss"));
      await until(near(1, 1));
      await tap(pad("w"));
      await until(mark(1, 1, "hit"));
      assert.match(
        await evaluate("document.querySelector('#stage-event').textContent"),
        /Cantor rally/,
      );
      await inspectLayout("Android portrait");
      await capture("04-android-battle");
      await viewport(640, 360, 1);
      await until(`!document.querySelector('#touch-dialog').hidden`);
      await tap("#touch-resume");
      await until(`document.querySelector('#touch-dialog').hidden`);
      await until(`document.querySelector('#score-title').textContent === 'Play at the line'`);
      await inspectLayout("Android short landscape");
      await capture("05-android-landscape");
      await tap("#touch-pause");
      await tap("#touch-retry");
      await until(`document.querySelector('#score-title').textContent.startsWith('Count in')`);
      await until(near(1, 0));
      await tap(pad("q"));
      await until(mark(1, 0, "hit"));

      await viewport(390, 844, 1);
      const { frameId: topFrame } = await send("Page.navigate", { url: "about:blank" });
      await until(`location.href === 'about:blank' && document.body`);
      const payload = (await readFile(uri, "utf8")).replace(
        "<head>",
        `<head><base href="about:srcdoc"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">`,
      );
      await evaluate(`(() => {
      document.documentElement.style.margin = document.body.style.margin = '0';
      const meta = document.createElement('meta');
      meta.name = 'viewport';
      meta.content = 'width=device-width, initial-scale=1';
      document.head.append(meta);
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.style = 'width:100vw;height:100dvh;border:0;display:block';
      frame.srcdoc = ${JSON.stringify(payload)};
      document.body.append(frame);
    })()`);
      let child;
      for (let i = 0; i < 70 && !child; i++) {
        child = [...contexts].find(([frameId]) => frameId !== topFrame)?.[1];
        if (!child) {
          await delay(25);
        }
      }
      assert.ok(child, "sandbox frame had no execution context");
      context.child = child;
      await until("document.querySelector('#thumb-deck')");
      assert.equal(await evaluate("self.origin"), "null");
      assert.equal(
        await evaluate(
          `(() => { try { return Boolean(localStorage); } catch (error) { return error.name; } })()`,
        ),
        "SecurityError",
      );
      await evaluate(audioProbe);
      await send("Page.captureScreenshot", { format: "jpeg" });
      await tap("#start");
      await until(inGame);
      await until(near(1, 0));
      await tap(pad("q"));
      await until(mark(1, 0, "hit"));
      await until("audioPeak > 0.02");
      await inspectLayout("sandbox portrait");
      await capture("06-sandbox-portrait");
      assert.deepEqual(
        requests.filter((url) => /^https?:/.test(url)),
        [],
      );
      assert.deepEqual(exceptions, []);
    } finally {
      socket?.close();
      chrome.kill();
      await end.catch(() => {});
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    }
  },
);
