import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const selector = (bar, step) => `[data-bar="${bar}"] [data-step="${step}"]`;
const note = (bar, step, state) =>
  `document.querySelector(${JSON.stringify(`${selector(bar, step)}.${state}`)})`;
const mode = (name) => `document.querySelector('#mode-display strong.${name}')`;
const near = (bar, step, margin = 0.13) => `(() => {
  const mark = document.querySelector(${JSON.stringify(selector(bar, step))});
  if (!mark || !mark.classList.contains('ready')) return false;
  const r = mark.getBoundingClientRect();
  const lane = document.querySelector('#lane').getBoundingClientRect();
  const line = document.querySelector('.hit-line').getBoundingClientRect().left;
  return Math.abs(r.x + r.width / 2 - line) < (lane.width / 8.78) * ${margin};
})()`;
const nextVisible = (bar) => `(() => {
  const lane = document.querySelector('#lane').getBoundingClientRect();
  const next = document.querySelector('[data-bar="${bar}"]').getBoundingClientRect();
  return next.left >= lane.left && next.right <= lane.right;
})()`;

// The test drives the game's clock. It moves only while the test is waiting for something, no more
// than 90ms a frame, and stops on the frame where that thing is true. A stalled frame or a slow
// runner then cannot carry a cue past the hit line between two looks.
const DRIVE = `(() => {
  let audio = null, clock = null, last = 0, wanted = null, spent = 0;
  const step = (now) => {
    if (wanted) {
      if (wanted()) {
        wanted = null;
      } else if (clock !== null) {
        const moved = Math.min(Math.max(0, now - last), 90) / 1000;
        clock = Math.min(audio.currentTime, clock + moved);
        spent += moved;
      }
    }
    last = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  AudioContext.prototype.getOutputTimestamp = function () {
    audio = this;
    clock ??= this.currentTime;
    return { contextTime: clock, performanceTime: performance.now() };
  };
  window.drive = {
    to(expression) { spent = 0; wanted = new Function("return " + expression); },
    state: () => ({ arrived: !wanted, spent }),
    now: () => clock * 1000,
    sync() { clock = null; },
  };
})()`;

test(
  "offline rolling score: tempo, real E/R and hands, distinct backing, cooldown and narrow preview",
  { timeout: 48_000 },
  async () => {
    const profile = await mkdtemp(join(tmpdir(), "downbeat-rolling-"));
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
    const exit = once(chrome, "exit");
    exit.catch(() => {});
    let ws;
    try {
      let port;
      for (let i = 0; i < 400 && !port && chrome.exitCode === null; i++) {
        port = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
        if (!port) {
          await delay(28);
        }
      }
      assert.ok(port, "Chromium did not start");
      const [tab] = await (
        await fetch(`http://127.0.0.1:${Number.parseInt(port, 10)}/json/list`)
      ).json();
      ws = new WebSocket(tab.webSocketDebuggerUrl);
      await once(ws, "open");
      const pending = new Map();
      const exceptions = [];
      const requests = [];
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
        if (event.method === "Runtime.exceptionThrown") {
          exceptions.push(event.params.exceptionDetails.text);
        }
        if (event.method === "Network.requestWillBeSent") {
          requests.push(event.params.request.url);
        }
      };
      const send = (method, params = {}) =>
        new Promise((resolve, reject) => {
          pending.set(++serial, { resolve, reject });
          ws.send(JSON.stringify({ id: serial, method, params }));
        });
      const evaluate = async (expression) => {
        const value = await send("Runtime.evaluate", { expression, returnByValue: true });
        assert.ok(!value.exceptionDetails, value.exceptionDetails?.exception?.description);
        return value.result.value;
      };
      const until = async (expression) => {
        await evaluate(`drive.to(${JSON.stringify(expression)})`);
        const deadline = Date.now() + 20_000;
        let state = { arrived: false, spent: 0 };
        while (!state.arrived && state.spent < 6 && Date.now() < deadline) {
          await delay(11);
          state = await evaluate("drive.state()");
        }
        assert.ok(state.arrived, `after ${state.spent.toFixed(1)}s of play: ${expression}`);
      };
      const key = async (value) => {
        const code = value === "Escape" ? value : `Key${value.toUpperCase()}`;
        for (const type of ["keyDown", "keyUp"]) {
          await send("Input.dispatchKeyEvent", { type, code, key: value });
        }
      };
      const click = async (id) => {
        const [x, y] = await evaluate(`(() => {
        const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await send("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, x, y });
        }
      };
      const selectTempo = (bpm) =>
        evaluate(`(() => {
      const dropdown = document.getElementById('tempo');
      dropdown.value = '${bpm}';
      dropdown.dispatchEvent(new Event('change'));
    })()`);
      const viewport = (width, height) =>
        send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
      const capture = async (name) => {
        const dir = process.env.DOWNBEAT_ROLLING_SCREENSHOTS;
        if (!dir) {
          return;
        }
        await mkdir(dir, { recursive: true });
        const { data } = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(join(dir, `${name}.png`), Buffer.from(data, "base64"));
      };

      await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable")]);
      await send("Network.emulateNetworkConditions", {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      });
      await send("Page.addScriptToEvaluateOnNewDocument", { source: DRIVE });
      const play = async (id) => {
        await evaluate("drive.sync()");
        await click(id);
      };
      await viewport(1280, 720);
      await send("Page.navigate", { url: new URL("../tank-rolling.html", import.meta.url).href });
      await until(`document.querySelector('[data-bar="2"]')`);
      assert.equal(await evaluate("location.protocol"), "file:");
      assert.equal(await evaluate(nextVisible(2)), true);
      assert.equal(await evaluate(`document.querySelector('#tempo').value`), "80");
      await capture("01-rolling-menu");

      await evaluate(`(() => {
      window.peak = 0;
      window.hats = [];
      window.bpms = [];
      const create = NightScore.create;
      window.NightScore = { create(options) {
        const monitor = options.context.createAnalyser();
        monitor.connect(options.destination);
        const samples = new Float32Array(monitor.fftSize);
        function inspect() {
          monitor.getFloatTimeDomainData(samples);
          for (const value of samples) window.peak = Math.max(window.peak, Math.abs(value));
          requestAnimationFrame(inspect);
        }
        requestAnimationFrame(inspect);
        window.bpms.push(options.bpm);
        return create({...options, destination: monitor});
      } };
      const native = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = function () {
        const item = native.call(this);
        const start = item.start.bind(item);
        const stop = item.stop.bind(item);
        let scheduled;
        item.start = (at, ...args) => { scheduled = at; start(at, ...args); };
        item.stop = (at) => { hats.push(Math.round((at - scheduled) * 1000)); stop(at); };
        return item;
      };
    })()`);
      await play("start");
      await until(near(1, 0));
      await key("e");
      await until(`${mode("brace")} && ${note(1, 0, "hit")}`);
      await until(near(1, 1));
      await key("w");
      await until(note(1, 1, "hit"));
      assert.equal(await evaluate(nextVisible(2)), true);
      await capture("02-rolling-brace");
      await until(near(2, 0));
      await key("q");
      await until(note(2, 0, "hit"));
      assert.equal(await evaluate(`Boolean(${mode("brace")})`), true);
      assert.equal(await evaluate(nextVisible(3)), true);
      await until(near(3, 0));
      await key("r");
      await until(`${mode("fill")} && document.querySelector('[data-bar="3"] [data-step="2.5"]')`);
      await capture("03-rolling-fill");
      await until(near(4, 0));
      await key("r");
      await key("q");
      await until(note(4, 0, "hit"));
      assert.equal(await evaluate(`Boolean(${mode("brace")})`), true);
      assert.match(
        await evaluate(`document.querySelector('[data-key="r"].optional').textContent`),
        /Ready bar 6/,
      );
      assert.equal(
        await evaluate(
          "peak > 0.02 && hats.includes(340) && hats.includes(75) && hats.includes(170)",
        ),
        true,
      );
      await key("Escape");

      await viewport(390, 844);
      await click("mace");
      await selectTempo(96);
      await play("practice");
      await until(note(1, 0, "miss"));
      await until(near(1, 1));
      const wAt = await evaluate("drive.now()");
      await key("w");
      await until(near(1, 1.5));
      const qAt = await evaluate("drive.now()");
      await key("q");
      await until(note(1, 1.5, "hit"));
      assert.equal(await evaluate(`Boolean(${note(1, 1, "hit")})`), true);
      assert.ok(Math.abs(qAt - wAt - 312.5) < 135, `96 BPM eighth measured ${qAt - wAt}ms`);
      assert.equal(await evaluate(nextVisible(2)), true);
      assert.equal(await evaluate("document.documentElement.scrollWidth"), 390);
      assert.equal(await evaluate("hats.includes(85)"), true);
      await capture("04-rolling-phone-maces");
      await key("Escape");
      await selectTempo(116);
      await play("practice");
      await until(near(1, 0));
      await key("q");
      await until(note(1, 0, "hit"));
      assert.deepEqual(await evaluate("bpms"), [80, 96, 116]);
      assert.deepEqual(
        requests.filter((url) => /^https?:/.test(url)),
        [],
      );
      assert.deepEqual(exceptions, []);
    } finally {
      ws?.close();
      chrome.kill();
      await exit.catch(() => {});
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    }
  },
);
