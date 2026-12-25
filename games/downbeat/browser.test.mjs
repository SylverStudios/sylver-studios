import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

test(
  "offline file renders, judges live physical input, and schedules on the same beat as its score",
  { timeout: 35_000 },
  async () => {
    const profile = await mkdtemp(join(tmpdir(), "downbeat-test-"));
    const chrome = spawn(
      process.env.CHROMIUM_BIN || "chromium",
      [
        "--headless",
        "--no-sandbox",
        "--disable-background-networking",
        "--disable-default-apps",
        "--disable-sync",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    const exited = once(chrome, "exit");
    exited.catch(() => {});
    let ws;
    try {
      let port;
      for (let i = 0; i < 400 && !port; i++) {
        port = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
        if (!port) {
          await Promise.race([
            delay(30),
            exited.then(() => {
              throw new Error("Chromium exited");
            }),
          ]);
        }
      }
      assert.ok(port, "Chromium launched");
      const [tab] = await (
        await fetch(`http://127.0.0.1:${Number.parseInt(port, 10)}/json/list`)
      ).json();
      ws = new WebSocket(tab.webSocketDebuggerUrl);
      await once(ws, "open");
      const pending = new Map();
      const errors = [];
      const requests = [];
      let id = 0;
      ws.addEventListener("message", ({ data }) => {
        const message = JSON.parse(data);
        const call = pending.get(message.id);
        if (call) {
          pending.delete(message.id);
          if (message.error) {
            call.reject(new Error(message.error.message));
          } else {
            call.resolve(message.result);
          }
        }
        if (message.method === "Runtime.exceptionThrown") {
          errors.push(message.params.exceptionDetails);
        }
        if (message.method === "Network.requestWillBeSent") {
          requests.push(message.params.request.url);
        }
      });
      const send = (method, params = {}) =>
        new Promise((resolve, reject) => {
          pending.set(++id, { resolve, reject });
          ws.send(JSON.stringify({ id, method, params }));
        });
      const evaluate = async (expression) => {
        const result = await send("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
        return result.result.value;
      };
      const until = async (expression, message) => {
        const deadline = Date.now() + 5500;
        while (Date.now() < deadline) {
          if (await evaluate(expression)) {
            return;
          }
          await delay(15);
        }
        assert.fail(message);
      };
      const capture = async (name) => {
        const output = process.env.DOWNBEAT_SCREENSHOTS;
        if (!output) {
          return;
        }
        await mkdir(output, { recursive: true });
        const { data } = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(join(output, `${name}.png`), Buffer.from(data, "base64"));
      };
      const key = async (code, key, windowsVirtualKeyCode) => {
        for (const type of ["keyDown", "keyUp"]) {
          await send("Input.dispatchKeyEvent", { type, code, key, windowsVirtualKeyCode });
        }
      };
      await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable")]);
      await send("Network.emulateNetworkConditions", {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      });
      await send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send("Page.navigate", { url: new URL("./downbeat.html", import.meta.url).href });
      for (let i = 0; i < 100 && !(await evaluate('typeof playtest !== "undefined"')); i++) {
        await delay(25);
      }
      assert.equal(await evaluate("location.protocol"), "file:");
      await capture("01-menu");
      await evaluate(`(() => {
      const create = NightScore.create;
      window.trace = [];
      window.mixPeak = 0;
      window.scoreLifecycle = [];
      window.NightScore = { create(options) {
        const monitor = options.context.createAnalyser();
        monitor.connect(options.destination);
        const samples = new Float32Array(monitor.fftSize);
        window.outputPeak = () => {
          monitor.getFloatTimeDomainData(samples);
          return samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
        };
        const sample = () => {
          monitor.getFloatTimeDomainData(samples);
          for (const value of samples) mixPeak = Math.max(mixPeak, Math.abs(value));
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        const score = create({ ...options, destination: monitor });
        return {
          ...score,
          start(at, tick = 0) {
            trace.push(["start", at, options.context.currentTime, { tick }]);
            scoreLifecycle.push("start");
            return score.start(at, tick);
          },
          stop(at) { scoreLifecycle.push("stop"); return score.stop(at); },
          cue(name, at, detail) { trace.push([name, at, options.context.currentTime, detail]); return score.cue(name, at, detail); }
        };
      } };
    })()`);

      const [x, y] = await evaluate(`(() => {
      const r = document.getElementById("start").getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
      await send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        button: "left",
        x,
        y,
        clickCount: 1,
      });
      await send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        button: "left",
        x,
        y,
        clickCount: 1,
      });
      const ready = await evaluate(`new Promise(resolve => {
      const expires = performance.now() + 5500;
      const watch = () => {
        const state = playtest.state();
        if (state && state.ms >= state.beatMs * 4 - 125) resolve(true);
        else if (performance.now() > expires) resolve(false);
        else requestAnimationFrame(watch);
      };
      watch();
    })`);
      assert.equal(ready, true, "live clock reaches the guard window");
      await key("KeyW", "w", 87);
      await delay(225);
      const live = await evaluate("playtest.state()");
      assert.ok(
        live.events.some((event) => event.type === "input" && event.key === "w" && event.accepted),
      );
      assert.ok(live.events.some((event) => event.type === "hit" && event.key === "w"));
      const trace = await evaluate("trace");
      const [startAt, ...counts] = trace.filter(([name]) => name === "start" || name === "count");
      assert.deepEqual(
        counts.slice(0, 4).map((note) => note[3].step),
        [0, 1, 2, 3],
      );
      assert.ok(counts.slice(0, 4).every((note) => note[3].percussive === true));
      const guardSound = trace.find(([name]) => name === "tank");
      assert.ok(
        Math.abs(guardSound[1] - startAt[1] - (4 * live.beatMs) / 1000) < 0.025,
        "guard accent aligns to the one",
      );
      assert.ok(
        trace.every(([, at, cursor]) => at >= cursor - 0.01),
        "no audio scheduled retroactively",
      );
      const peak = await evaluate("mixPeak");
      assert.ok(
        peak > 0.02 && peak < 0.98,
        `live mix is audible without full-scale samples (peak ${peak})`,
      );

      const { targetId: otherTab } = await send("Target.createTarget", {
        url: "about:blank",
        background: true,
      });
      await until("playtest.state().ms >= 3185", "live fight reaches the reported switch point");
      await send("Target.activateTarget", { targetId: otherTab });
      await until("document.hidden", "another real tab hides the game");
      const paused = await evaluate("playtest.state().ms");
      await delay(145);
      assert.equal(await evaluate("playtest.state().ms"), paused);
      assert.ok(
        (await evaluate("outputPeak()")) < 0.001,
        "the hidden score has no audible stale notes",
      );
      await send("Target.activateTarget", { targetId: tab.id });
      await until(
        "!document.hidden && scoreLifecycle.length === 3",
        "one score restarts on tab return",
      );
      const resumed = await evaluate(`(() => {
        const index = trace.findLastIndex(note => note[0] === "start");
        return trace.slice(index, index + 3);
      })()`);
      const expectedBeat = Math.ceil(paused / (live.beatMs / 2) - 1e-7);
      assert.equal(
        resumed[0][3].tick,
        expectedBeat,
        "the score retains its absolute phrase position",
      );
      assert.deepEqual(
        resumed.slice(1).map((note) => note[3].step),
        [1, 3],
      );
      assert.ok(Math.abs(resumed[0][1] - resumed[1][1] - live.beatMs / 1000) < 1e-6);
      assert.ok(Math.abs(resumed[0][1] - resumed[2][1] - live.beatMs / 2000) < 1e-6);
      await delay(115);
      assert.equal(
        await evaluate("playtest.state().ms"),
        paused,
        "the audible pickup does not advance gameplay",
      );
      assert.equal(await evaluate('playtest.press("w")'), false);
      await capture("16-rejoining");
      await send("Target.activateTarget", { targetId: otherTab });
      await until("document.hidden", "switching away again cancels the first pickup");
      assert.equal(await evaluate("playtest.state().ms"), paused);
      await evaluate('document.getElementById("sound").click()');
      await send("Target.activateTarget", { targetId: tab.id });
      await until(
        "!document.hidden && scoreLifecycle.length === 5",
        "only one muted pickup starts",
      );
      assert.equal(await evaluate("playtest.state().ms"), paused);
      await delay(250);
      assert.ok((await evaluate("outputPeak()")) < 0.001, "pickup respects mute");
      await until(
        `playtest.state().ms >= ${paused + 100}`,
        "the fight advances after the muted visual pickup",
      );
      assert.deepEqual(await evaluate("scoreLifecycle"), [
        "start",
        "stop",
        "start",
        "stop",
        "start",
      ]);
      assert.ok((await evaluate("outputPeak()")) < 0.001, "the resumed groove stays muted");
      await evaluate('document.getElementById("sound").click()');
      await until("outputPeak() > .02", "unmuting restores the same active score");
      assert.equal(await evaluate('scoreLifecycle.filter(x => x === "start").length'), 3);

      await evaluate("playtest.reset({ seed: 42, humans: 1, manual: false })");
      await until(
        `(() => {
        const state = playtest.state();
        return state.cues[0]?.signal === "tap" && state.ms < state.cues[0].dueMs && playtest.press("w");
      })()`,
        "the fresh live guard is locked before contact",
      );
      await send("Target.activateTarget", { targetId: otherTab });
      await until("document.hidden", "the armed hit is paused before its contact");
      const armed = await evaluate("playtest.state()");
      assert.equal(armed.cues[0].armed, true);
      assert.equal(
        armed.events.some((event) => event.type === "hit" && event.kind === "guard"),
        false,
      );
      await delay(170);
      assert.ok(
        (await evaluate("outputPeak()")) < 0.001,
        "the old armed accent cannot play on its canceled bus",
      );
      const mark = await evaluate("trace.length");
      await send("Target.activateTarget", { targetId: tab.id });
      await until(
        'playtest.state().events.some(event => event.type === "hit" && event.kind === "guard")',
        "the requeued armed hit resolves",
      );
      const requeued = await evaluate(`trace.slice(${mark}).filter(note => note[0] === "tank")`);
      assert.equal(requeued.length, 1, "exactly one guard accent is requeued");
      const afterResume = await evaluate("playtest.state()");
      const guardHits = afterResume.events.filter(
        (event) => event.type === "hit" && event.kind === "guard",
      );
      assert.equal(guardHits.length, 1);
      assert.equal(guardHits[0].ms, armed.cues[0].resolveMs);
      await send("Target.closeTarget", { targetId: otherTab });

      await evaluate("playtest.reset({ seed: 42, humans: 1, manual: false })");
      await until(
        `(() => {
        const state = playtest.state();
        return state.ms >= state.beatMs * 4 + 130;
      })()`,
        "live clock reaches the extended late window",
      );
      await key("KeyW", "w", 87);
      const lateInput = await evaluate(
        'playtest.state().events.find(event => event.type === "input" && event.key === "w")',
      );
      assert.equal(lateInput.accepted, true, `live input at ${lateInput.offsetMs} ms is accepted`);
      assert.ok(lateInput.offsetMs >= 130);
      await until(
        'playtest.state().events.some(event => event.type === "hit" && event.kind === "guard")',
        "the extended late hit resolves",
      );
      const lateHit = await evaluate(
        'playtest.state().events.find(event => event.type === "hit" && event.kind === "guard")',
      );
      assert.equal(lateHit.ms, lateInput.resolveMs);
      assert.ok(Math.abs(lateHit.ms - lateHit.dueMs - live.beatMs * 0.375) < 1e-6);

      const approach = await evaluate(`(() => {
      const drawText = CanvasRenderingContext2D.prototype.fillText;
      let labels = [];
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
        if (this.canvas.id === "arena") labels.push({ text, x, y });
        return drawText.call(this, text, x, y, ...rest);
      };
      window.timingFrame = action => {
        labels = [];
        action();
        const cue = playtest.state().cues[0];
        const keys = labels.filter(({ text }) => text === cue?.key.toUpperCase());
        const context = document.getElementById("arena").getContext("2d");
        const cap = keys.length === 1
          ? context.getImageData(Math.ceil(keys[0].x) - 8, Math.floor(keys[0].y) - 8, 1, 1).data
          : null;
        return {
          keyCount: keys.length,
          luminance: cap ? cap[0] + cap[1] + cap[2] : null,
          count: labels.map(({ text }) => text).filter(text => /^[1-4]$/.test(text)),
          status: labels.map(({ text }) => text).filter(text => ["WAIT", "TAP", "LOCKED", "LATE"].includes(text)),
          signal: cue?.signal || null,
        };
      };
      playtest.reset({ seed: 42, humans: 1, manual: true });
      playtest.step(660);
      return timingFrame(() => playtest.press("w"));
    })()`);
      assert.deepEqual(approach.count, ["1", "2", "3", "4"]);
      assert.deepEqual(approach.status, ["WAIT"]);
      assert.equal(approach.keyCount, 1, "approach uses one fixed key, not a duplicate moving key");
      await capture("12-opening-wait");
      const before = await evaluate(`timingFrame(() => {
      const state = playtest.state();
      playtest.step(state.cues[0].dueMs - state.ms - 186);
    })`);
      assert.deepEqual(before.status, ["WAIT"]);
      const after = await evaluate("timingFrame(() => playtest.step(2))");
      assert.deepEqual(after.status, ["TAP"]);
      assert.equal(after.keyCount, 1);
      assert.ok(after.luminance - before.luminance > 400, "the fixed cap visibly snaps bright");
      await capture("13-opening-tap");

      const result = await evaluate(`(() => {
      const { beatMs, cues: [guard] } = playtest.reset({ seed: 42, humans: 1, manual: true });
      playtest.step(guard.dueMs - 105);
      return { beatMs, sideKeys: [...document.querySelectorAll("#controls button")].map(b => b.firstChild.data) };
    })()`);
      assert.deepEqual(result.sideKeys, ["Q", "W"]);
      await capture("02-parry");
      await key("KeyW", "w", 87);
      assert.equal(await evaluate("playtest.state().cues[0].armed"), true);
      await capture("03-locked");
      await evaluate("playtest.step(105)");
      assert.equal(await evaluate("playtest.state().cues[0].linked"), true);
      await capture("04-echo");
      await evaluate(`playtest.step(${result.beatMs * 4 - 140})`);
      await capture("05-break");
      await evaluate(
        `playtest.reset({ seed: 42, humans: 3, boss: "moth", manual: true }); playtest.step(1600);`,
      );
      await capture("06-moth");
      await evaluate(`(() => {
      playtest.reset({ seed: 42, humans: 3, boss: "gate", weapon: "bright", manual: true });
      for (let i = 0; i < 7; i++) {
        let state = playtest.state();
        while (!state.cues.length) state = playtest.step(60);
        const cue = state.cues[0];
        playtest.step(cue.dueMs - state.ms);
        playtest.press(cue.key);
      }
    })()`);
      assert.equal(await evaluate("playtest.state().cues[0].fillTotal"), 3);
      const soloWait = await evaluate("timingFrame(() => playtest.step(155))");
      assert.deepEqual(soloWait.status, ["WAIT"]);
      assert.equal(soloWait.keyCount, 1);
      await capture("08-rally");
      const soloOpen = await evaluate(`timingFrame(() => {
      const state = playtest.state();
      playtest.step(state.cues[0].dueMs + 168 - state.ms);
    })`);
      assert.deepEqual(soloOpen.status, ["TAP"]);
      const soloLocked = await evaluate(
        "timingFrame(() => playtest.press(playtest.state().cues[0].key))",
      );
      assert.deepEqual(soloLocked.status, ["LOCKED"]);
      await capture("14-solo-late-lock");
      const nextSolo = await evaluate("timingFrame(() => playtest.step(28))");
      assert.deepEqual(nextSolo.status, ["TAP"]);
      assert.equal(nextSolo.keyCount, 1);
      assert.equal(await evaluate("playtest.state().cues[0].fillIndex"), 2);
      await capture("15-solo-next-tap");

      await send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      assert.equal(await evaluate("document.documentElement.scrollWidth"), 390);
      await capture("07-phone");
      await send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const clear = await evaluate(`(() => {
      for (let i = 0; i < 700 && playtest.state().phase === "playing"; i++) {
        const state = playtest.state();
        const cue = state.cues[0];
        if (!cue) { playtest.step(80); continue; }
        playtest.step(cue.dueMs - state.ms);
        playtest.press(cue.key);
      }
      return {
        phase: playtest.state().phase, ms: playtest.state().ms,
        summary: document.getElementById("summary-title").textContent,
      };
    })()`);
      assert.equal(clear.phase, "won");
      assert.ok(clear.ms >= 45_000);
      assert.equal(clear.summary, "In time.");
      await capture("09-clear");
      const matched = await evaluate(`(() => {
        const state = playtest.reset({ seed: 42, humans: 3, manual: true });
        playtest.step(state.cues[0].dueMs);
        playtest.press("w");
        playtest.step(130);
        const { key, target, dueMs } = playtest.state().cues[0];
        return { key, target, dueMs };
      })()`);
      assert.equal(matched.key, "f");
      assert.equal(matched.target, "boss");
      await capture("10-branch-echo");
      const rescued = await evaluate(`(() => {
        const state = playtest.reset({ seed: 42, humans: 3, manual: true });
        playtest.step(state.cues[0].dueMs + 205);
        const { key, target, dueMs } = playtest.state().cues[0];
        return { key, target, dueMs };
      })()`);
      assert.deepEqual(rescued, { key: "g", target: "tank", dueMs: matched.dueMs });
      await capture("11-branch-rescue");
      const outside = await evaluate('timingFrame(() => playtest.press("w"))');
      assert.ok(outside.status.includes("LATE"));
      assert.equal(await evaluate("playtest.state().events.at(-1).accepted"), false);
      await capture("17-outside-late");
      assert.deepEqual(errors, []);
      assert.deepEqual(
        requests.filter((url) => /^https?:/.test(url)),
        [],
      );
    } finally {
      ws?.close();
      chrome.kill();
      await exited.catch(() => {});
      await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
