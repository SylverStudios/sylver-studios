// Opens the built game in headless Chrome, which draws in software, so it needs no graphics card.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { serve } from "./serve.mjs";

/** `CHROMIUM_BIN`, else a browser that Playwright downloaded, else `chromium`. */
function browser() {
  if (process.env.CHROMIUM_BIN) {
    return process.env.CHROMIUM_BIN;
  }
  const cache = join(homedir(), ".cache/ms-playwright");
  const folders = existsSync(cache)
    ? readdirSync(cache).filter((name) => name.startsWith("chromium"))
    : [];
  const places = [
    "chrome-headless-shell-linux64/chrome-headless-shell",
    "chrome-linux64/chrome",
    "chrome-linux/headless_shell",
    "chrome-linux/chrome",
  ];
  const found = folders.flatMap((folder) => places.map((place) => join(cache, folder, place)));
  const installed = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  return found.find((path) => existsSync(path)) ?? (existsSync(installed) ? installed : "chromium");
}

/** Software drawing is the same everywhere. `VVD_GPU=1` uses the machine's graphics card instead. */
const drawing = process.env.VVD_GPU
  ? ["--enable-gpu", "--ignore-gpu-blocklist"]
  : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"];

async function until(check, limit, what) {
  const end = performance.now() + limit;
  while (performance.now() < end) {
    const value = await check();
    if (value) {
      return value;
    }
    await delay(50);
  }
  throw new Error(`${what} took more than ${limit / 1000} seconds`);
}

/**
 * Runs `visit` with a page showing the game at `query`, once it has drawn its first picture. The
 * first start on a CI machine is slow, so it waits up to two minutes for Chrome. A visit that is
 * still going after `patience` milliseconds is given up, so that Chrome is never left running.
 */
export async function withGame(
  { query = "", width = 960, height = 540, phone = false, patience = 170_000 },
  visit,
) {
  const server = await serve(0);
  const profile = await mkdtemp(join(tmpdir(), "vinyl-ducks-"));
  const chrome = spawn(
    browser(),
    [
      "--headless",
      "--no-sandbox",
      "--disable-background-networking",
      ...drawing,
      "--hide-scrollbars",
      "--autoplay-policy=no-user-gesture-required",
      "--remote-debugging-port=0",
      `--window-size=${width},${height}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const problems = [];
  chrome.once("error", (error) => problems.push(error.message));
  // Chrome also writes the port to a file in its profile, but the headless shell does not.
  let said = "";
  chrome.stderr.setEncoding("utf8").on("data", (text) => {
    said += text;
  });
  let stopping = false;
  chrome.once("exit", (code) => {
    if (!stopping) {
      problems.push(`Chrome stopped with code ${code}: ${said.trim()}`);
    }
  });
  let socket;
  const impatient = new AbortController();
  try {
    const port = await until(
      () => {
        if (problems.length > 0) {
          throw new Error(problems[0]);
        }
        return said.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/)?.[1];
      },
      120_000,
      "Starting Chrome",
    );
    const pages = await fetch(`http://127.0.0.1:${port}/json/list`);
    const page = (await pages.json()).find(({ type }) => type === "page");
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, "open");
    const waiting = new Map();
    let last = 0;
    socket.addEventListener("message", ({ data }) => {
      const { id, method, params, result, error } = JSON.parse(data);
      if (id) {
        const { resolve, reject } = waiting.get(id);
        waiting.delete(id);
        if (error) {
          reject(new Error(error.message));
        } else {
          resolve(result);
        }
      } else if (method === "Runtime.exceptionThrown") {
        problems.push(
          params.exceptionDetails.exception?.description ?? params.exceptionDetails.text,
        );
      } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
        problems.push(params.args.map(({ value, description }) => value ?? description).join(" "));
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        last += 1;
        waiting.set(last, { resolve, reject });
        socket.send(JSON.stringify({ id: last, method, params }));
      });
    const run = async (expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }
      return result.value;
    };
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: phone ? 2 : 1,
      mobile: phone,
    });
    if (phone) {
      await send("Emulation.setTouchEmulationEnabled", { enabled: true });
    }
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/${query}` });
    const state = await until(
      () => run("document.documentElement.dataset.state").catch(() => null),
      60_000,
      "The first picture",
    );
    if (state === "failed") {
      throw new Error(await run("document.getElementById('trouble').textContent"));
    }
    const picture = async () => {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      return Buffer.from(data, "base64");
    };
    const late = delay(patience, null, { signal: impatient.signal }).then(() => {
      throw new Error(`The visit was still going after ${patience / 1000} seconds`);
    });
    return await Promise.race([visit({ run, send, picture, problems }), late]);
  } finally {
    impatient.abort();
    stopping = true;
    socket?.close();
    if (chrome.exitCode === null && chrome.pid) {
      const gone = once(chrome, "exit");
      chrome.kill();
      await gone;
    }
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
