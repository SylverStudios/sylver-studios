import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const played = (beat, move) =>
  `document.querySelector('#bar [data-note="${beat}"][data-move="${move}"].hit')`;
const position = (from, to) => `(() => {
  const needle = document.querySelector('#needle');
  const position = parseFloat(needle.style.left);
  return !needle.hidden && position >= ${from} && position <= ${to};
})()`;

test(
  "offline Chromium: visible score, both kit inputs, Web Audio, and phone layout",
  { timeout: 35_000 },
  async () => {
    const profile = await mkdtemp(join(tmpdir(), "downbeat-tank-test-"));
    const chrome = spawn(
      process.env.CHROMIUM_BIN || "chromium",
      [
        "--headless",
        "--no-sandbox",
        "--disable-background-networking",
        "--disable-sync",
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
          await delay(30);
        }
      }
      assert.ok(port, "Chromium did not start");
      const [tab] = await (
        await fetch(`http://127.0.0.1:${Number.parseInt(port, 10)}/json/list`)
      ).json();
      ws = new WebSocket(tab.webSocketDebuggerUrl);
      await once(ws, "open");
      const calls = new Map();
      const exceptions = [];
      const requests = [];
      let serial = 0;
      ws.onmessage = ({ data }) => {
        const event = JSON.parse(data);
        const call = calls.get(event.id);
        if (call) {
          calls.delete(event.id);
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
          calls.set(++serial, { resolve, reject });
          ws.send(JSON.stringify({ id: serial, method, params }));
        });
      const evaluate = async (expression) => {
        const response = await send("Runtime.evaluate", { expression, returnByValue: true });
        assert.ok(!response.exceptionDetails, response.exceptionDetails?.exception?.description);
        return response.result.value;
      };
      const until = async (expression) => {
        const end = Date.now() + 4700;
        while (Date.now() < end) {
          if (await evaluate(expression)) {
            return;
          }
          await delay(12);
        }
        assert.fail(expression);
      };
      const key = async (value) => {
        const code = value === "Escape" ? value : `Key${value.toUpperCase()}`;
        for (const type of ["keyDown", "keyUp"]) {
          await send("Input.dispatchKeyEvent", { type, code, key: value });
        }
      };
      const click = async (selector) => {
        const [x, y] = await evaluate(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await send("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, x, y });
        }
      };
      const capture = async (name) => {
        const dir = process.env.DOWNBEAT_TANK_SCREENSHOTS;
        if (!dir) {
          return;
        }
        await mkdir(dir, { recursive: true });
        const { data } = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(join(dir, `${name}.png`), Buffer.from(data, "base64"));
      };
      const viewport = (width, height) =>
        send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
      await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable")]);
      await send("Network.emulateNetworkConditions", {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      });
      await viewport(1280, 720);
      await send("Page.navigate", { url: new URL("./tank.html", import.meta.url).href });
      await until(`document.querySelector('#bar [data-note="3"]')`);
      assert.equal(await evaluate("location.protocol"), "file:");
      await capture("01-menu");

      await evaluate(`(() => {
      window.peak = 0;
      window.runningAudio = false;
      window.handPans = [];
      Math.random = () => 0;
      const original = AudioNode.prototype.connect;
      const panner = AudioContext.prototype.createStereoPanner;
      AudioContext.prototype.createStereoPanner = function () {
        const node = panner.call(this);
        window.handPans.push(node.pan);
        return node;
      };
      AudioNode.prototype.connect = function (target, ...args) {
        if (!(target instanceof AudioDestinationNode)) return original.call(this, target, ...args);
        const analyzer = target.context.createAnalyser();
        const buffer = new Float32Array(analyzer.fftSize);
        original.call(this, analyzer);
        original.call(analyzer, target);
        const sample = () => {
          window.runningAudio ||= target.context.state === "running";
          analyzer.getFloatTimeDomainData(buffer);
          for (const value of buffer) window.peak = Math.max(window.peak, Math.abs(value));
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        return target;
      };
    })()`);
      await evaluate(`(() => {
      const selector = document.querySelector('#boss');
      selector.value = 'moth';
      selector.dispatchEvent(new Event('change'));
    })()`);
      await click("#start");
      await until(position(0, 5));
      await key("w");
      await until(played(0, "brace"));
      await until(position(19, 24));
      await key("w");
      await until(played(1, "strike"));
      assert.match(await evaluate(`document.querySelector('#story').textContent`), /Rally on 2/);
      assert.match(await evaluate(`document.querySelector('#next').textContent`), /CHARGE/);
      await capture("02-shield-rally");
      assert.equal(await evaluate("runningAudio && peak > 0.02"), true);
      await until(
        `document.querySelector('#score-kicker').textContent.endsWith('02') && ${position(1, 5)}`,
      );
      await key("q");
      await until(
        `document.querySelector('#bar [data-note="1"].alt.ready') && ${position(20, 24)}`,
      );
      await capture("03-shield-insert");
      await key("q");
      await until(played(1, "interrupt"));
      assert.match(await evaluate(`document.querySelector('#bar').textContent`), /BROKEN ×1.75/);

      await key("Escape");
      await click("#mace");
      await click("#practice");
      await until(position(13, 18));
      assert.equal(
        await evaluate(`Boolean(document.querySelector('#bar [data-note="0"].miss'))`),
        true,
      );
      await until(position(27, 30));
      await key("w");
      await until(position(39, 42));
      await key("q");
      await until(played(1.5, "strike"));
      assert.equal(await evaluate(`Boolean(${played(1, "strike")})`), true);
      assert.equal(
        await evaluate(`document.querySelector('[data-beat="2"] .rest').textContent`),
        "REST",
      );
      assert.equal(
        await evaluate("handPans.some(p => p.value < 0) && handPans.some(p => p.value > 0)"),
        true,
      );
      await capture("03b-maces-rehearsal");
      await key("Escape");

      await viewport(390, 844);
      await capture("04-phone-menu");
      await click("#start");
      await until(position(0, 5));
      await key("q");
      await until(played(0, "press"));
      await capture("05-phone-maces");
      assert.equal(await evaluate("document.documentElement.scrollWidth"), 390);
      assert.equal(
        await evaluate(`Array.from(document.querySelectorAll('.beat .mark')).every(mark =>
      mark.getBoundingClientRect().right <= mark.closest('.beat').getBoundingClientRect().right)`),
        true,
      );
      await click("#sound");
      assert.equal(await evaluate(`document.querySelector('#sound').textContent`), "Sound off");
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
