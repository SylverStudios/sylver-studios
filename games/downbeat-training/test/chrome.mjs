/** Just enough of Chrome's debugging protocol to drive the built file, with the network off. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const PAGE = new URL("../downbeat-training.html", import.meta.url);
export const PHONE = { name: "phone portrait", width: 390, height: 844, touch: true };
export const DESKTOP = { name: "desktop", width: 1280, height: 720, touch: false };
const OFFLINE = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 };

export async function launch() {
  const profile = await mkdtemp(join(tmpdir(), "downbeat-training-"));
  const chrome = spawn(
    process.env.CHROMIUM_BIN || "chromium",
    [
      "--headless",
      "--no-sandbox",
      "--remote-debugging-port=0",
      "--site-per-process",
      "--autoplay-policy=no-user-gesture-required",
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
  for (let i = 0; i < 400 && !port && !launchError && chrome.exitCode === null; i++) {
    const text = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
    port = Number.parseInt(text, 10) || 0;
    if (!port) {
      await delay(50);
    }
  }
  assert.ok(port, launchError?.message ?? "Chromium did not open a debugging port");
  const [page] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket, "open");

  let nextId = 0;
  const waiting = new Map();
  /** Errors thrown or logged, and anything that reached for the network. */
  const problems = [];
  const frames = [];

  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  async function watch(sessionId) {
    for (const domain of ["Runtime.enable", "Network.enable"]) {
      await send(domain, {}, sessionId);
    }
    await send("Network.emulateNetworkConditions", OFFLINE, sessionId);
  }

  async function inspectFrame({ sessionId, targetInfo }) {
    try {
      if (targetInfo.type === "iframe") {
        await watch(sessionId);
        frames.push(sessionId);
      }
      await send("Runtime.runIfWaitingForDebugger", {}, sessionId);
    } catch (error) {
      problems.push(String(error));
    }
  }

  socket.addEventListener("message", ({ data }) => {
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
    } else if (
      method === "Network.requestWillBeSent" &&
      /^(https?|wss?):/.test(params.request.url)
    ) {
      problems.push(`${sessionId ?? "page"} asked the network for ${params.request.url}`);
    } else if (method === "Network.webSocketCreated") {
      problems.push(`${sessionId ?? "page"} opened a socket to ${params.url}`);
    }
  });

  await send("Page.enable");
  await watch();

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
    for (let i = 0; i < 400; i++) {
      try {
        const result = await evaluate(expression, sessionId);
        if (result) {
          return result;
        }
      } catch (error_) {
        error = error_;
      }
      await delay(25);
    }
    assert.fail(`${message}${error ? `: ${error.message}` : ""}`);
  }

  async function size({ width, height, touch }) {
    await send("Page.navigate", { url: "about:blank" });
    await until("location.href === 'about:blank'", "the last page unloaded");
    await send("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: 5 });
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: touch,
    });
  }

  /** Opens the built file from disk at a screen size. */
  async function open(screen) {
    await size(screen);
    await send("Page.navigate", { url: PAGE.href });
    await until("Boolean(window.training)", "the offline file started");
  }

  const touch = (type, touchPoints) => send("Input.dispatchTouchEvent", { type, touchPoints });
  const key = (type, letter) =>
    send("Input.dispatchKeyEvent", {
      type,
      key: letter,
      code: letter === "Escape" ? letter : `Key${letter.toUpperCase()}`,
    });

  /** A real click. `sessionId` is where the element is; the pointer is always the page's own. */
  async function click(selector, sessionId) {
    const point = await evaluate(
      `(() => {
        const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      })()`,
      sessionId,
    );
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    }
  }

  async function screenshot() {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    return Buffer.from(data, "base64");
  }

  async function close() {
    socket.close();
    if (chrome.pid && chrome.exitCode === null) {
      const gone = once(chrome, "exit");
      chrome.kill();
      await gone;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }

  return {
    send,
    evaluate,
    until,
    size,
    open,
    touch,
    key,
    click,
    screenshot,
    close,
    problems,
    frames,
  };
}
