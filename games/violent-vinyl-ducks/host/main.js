import { Gpu } from "./gl.js";
import { pageImports } from "./page.js";
import { Sound } from "./sound.js";
import { explain, Memory } from "./wasm.js";

/** Enough detail for a sharp picture without drawing four times the pixels on a dense screen. */
const MOST_DENSITY = 2;
const FONTS = [
  "1em Caprasimo",
  "500 1em 'Barlow Condensed'",
  "700 1em 'Barlow Condensed'",
  "500 1em Fraunces",
  "italic 1em Fraunces",
];
const PRESSES = { pointerdown: 0, pointermove: 1, pointerup: 2, pointercancel: 2 };

const canvas = document.getElementById("pool");
const trouble = document.getElementById("trouble");
const options = new URLSearchParams(location.search);
let game = null;
let stopped = false;

function fail(error) {
  stopped = true;
  const reason = explain(game, error);
  trouble.textContent = reason.message;
  trouble.hidden = false;
  document.documentElement.dataset.state = "failed";
  throw reason;
}

/** Runs one call into the game. After a trap the game's memory cannot be trusted, so it stops. */
function guarded(call) {
  return (...args) => {
    if (stopped) {
      return undefined;
    }
    try {
      return call(...args);
    } catch (error) {
      return fail(error);
    }
  };
}

function size() {
  const density = Math.min(devicePixelRatio, MOST_DENSITY);
  return [canvas.clientWidth, canvas.clientHeight].map((edge) =>
    Math.max(1, Math.round(edge * density)),
  );
}

async function load(imports) {
  const response = await fetch(new URL("game.wasm", import.meta.url));
  if (!response.ok) {
    throw new Error(`game.wasm did not load: ${response.status}`);
  }
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    env: imports,
  });
  return instance.exports;
}

/** The address options, and what the visitor's system asks for unless the address says otherwise. */
function wishes() {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches && !options.has("motion");
  return location.search.slice(1) + (calm ? "&motion=reduced" : "");
}

/** Shows how long frames take, with `?stats`. */
function meter(gpu) {
  if (!options.has("stats")) {
    return () => {};
  }
  const box = document.createElement("pre");
  box.id = "stats";
  document.body.append(box);
  let frames = 0;
  let work = 0;
  let slowest = 0;
  let since = performance.now();
  return (now, gap, spent) => {
    frames += 1;
    work += spent;
    slowest = Math.max(slowest, gap);
    if (now - since >= 1000) {
      const rate = (frames * 1000) / (now - since);
      // The scene may be drawn smaller than the page under load; target 1 is the scene.
      const { width, height } = gpu.targets.get(1) ?? canvas;
      box.textContent = `${rate.toFixed(1)} fps  slowest ${slowest.toFixed(1)} ms\nour share ${(work / frames).toFixed(2)} ms  ${width}x${height}`;
      [frames, work, slowest, since] = [0, 0, 0, now];
    }
  };
}

function listen(handle, gpu, memory) {
  for (const [name, press] of Object.entries(PRESSES)) {
    canvas.addEventListener(
      name,
      guarded((event) => {
        if (press === 0) {
          canvas.setPointerCapture(event.pointerId);
        }
        // In pixels of the picture, which a dense screen has more of than the page.
        const scale = canvas.width / canvas.clientWidth;
        game.vvd_pointer(
          handle,
          press,
          event.pointerId,
          event.clientX * scale,
          event.clientY * scale,
        );
      }),
    );
  }
  canvas.addEventListener(
    "wheel",
    guarded((event) => {
      event.preventDefault();
      game.vvd_wheel(handle, event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY);
    }),
    { passive: false },
  );
  addEventListener(
    "keydown",
    guarded((event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      // A button under the keyboard presses itself, and text boxes keep their letters.
      const pressing = event.code === "Enter" || event.code === "Space";
      if ((pressing && event.target.closest?.("button, a")) || event.target.closest?.("input")) {
        return;
      }
      if (memory.lend(event.code, (at, length) => game.vvd_key(handle, at, length)) === 1) {
        event.preventDefault();
      }
    }),
  );
  addEventListener(
    "click",
    guarded((event) => {
      const { action, value = "" } = event.target.closest?.("[data-action]")?.dataset ?? {};
      if (action) {
        memory.lend(action, (name, nameLength) =>
          memory.lend(value, (at, length) => game.vvd_action(handle, name, nameLength, at, length)),
        );
      }
    }),
  );
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener(
    "webglcontextrestored",
    guarded(() => {
      gpu.reset();
      game.vvd_restore(handle);
    }),
  );
}

async function start() {
  const memory = new Memory(() => game);
  const gpu = new Gpu(canvas, memory);
  const sound = new Sound(memory);
  game = await load({ ...gpu.imports(), ...pageImports(memory), ...sound.imports() });
  // The words must not change shape after the first picture.
  await Promise.allSettled(FONTS.map((font) => document.fonts.load(font)));
  game.__wasm_call_ctors?.();
  [canvas.width, canvas.height] = size();
  const [chance] = crypto.getRandomValues(new Uint32Array(1));
  const handle = memory.lend(wishes(), (at, length) =>
    game.vvd_open(at, length, chance, canvas.width, canvas.height),
  );
  const frame = guarded((seconds) => {
    const [width, height] = size();
    if (width !== canvas.width || height !== canvas.height) {
      [canvas.width, canvas.height] = [width, height];
      game.vvd_resize(handle, width, height);
    }
    if (!gpu.gl.isContextLost()) {
      game.vvd_frame(handle, seconds);
    }
  });
  listen(handle, gpu, memory);

  // `?at=12` shows the match 12 seconds in and holds it there, which makes repeatable pictures.
  if (options.has("at")) {
    game.vvd_skip(handle, Math.round(Number(options.get("at")) * 60));
    frame(0);
    document.documentElement.dataset.state = "held";
    return { game, handle, frame, sound };
  }
  const measure = meter(gpu);
  let last = performance.now();
  const tick = (now) => {
    if (stopped) {
      return;
    }
    requestAnimationFrame(tick);
    const before = performance.now();
    frame(Math.max(0, now - last) / 1000);
    measure(now, now - last, performance.now() - before);
    last = now;
  };
  requestAnimationFrame(tick);
  document.documentElement.dataset.state = "running";
  return { game, handle, frame, sound };
}

try {
  // For tests and the console.
  globalThis.ducks = await start();
} catch (error) {
  if (!stopped) {
    fail(error);
  }
}
