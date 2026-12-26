import type { SimEvent } from "../../sim/events.ts";
import type { RunResult } from "../../sim/meta/run.ts";
import { DISH_PRESSURE } from "../../sim/dishPressure.ts";
import { SAVE_KEY, parseSave } from "../../sim/save.ts";
import type { Sim } from "../../sim/sim.ts";
import { STAGES } from "../../sim/stages.ts";
import { TUNING } from "../../sim/tuning.ts";
import type { ViewZone } from "../../sim/types.ts";
import { playVariant, steerMode } from "../input/touchVariant.ts";
import { run } from "../run.ts";
import { applyAudioSettings, services } from "../services.ts";
import { PlaytestClient, withKeepaliveCopy } from "./client.ts";
import { FrameDiagnostics, displayRow, glInfo } from "./display.ts";
import type { Reply, Transport } from "./client.ts";
import { SaveSync, parseConfirmed, storageStash } from "./saves.ts";
import type { SaveDisk, SaveLedger } from "./saves.ts";
import { buildEvent, ID_PATTERN, PLAYTEST_PATH, PROBE_TIMEOUT_MS, SAVE_PATH } from "./schema.ts";
import type { EventFields, EventName } from "./schema.ts";
import { PlaytestTracker } from "./tracker.ts";
import { PLAYTEST } from "../playtest.ts";
import { unlockField } from "../playtestUnlock.ts";

declare const __GV_BUILD__: string;

const BUILD = typeof __GV_BUILD__ === "string" ? __GV_BUILD__ : "unknown";
const FLUSH_MS = 10_000;
/** A batch post that takes longer, response body included, is aborted and retried with the same sequence number. */
const POST_TIMEOUT_MS = 8000;
const IID_KEY = "gigavirus.playtest.iid";
const WHO_KEY = "gigavirus.playtest.who";
/** What the playtest server last confirmed for this device's save (SaveSync). */
const SYNC_KEY = "gigavirus.save.sync";

let client: PlaytestClient | null = null;
let saves: SaveSync | null = null;
let tracker: PlaytestTracker | null = null;
let stageSim: Sim | null = null;
let runId = "";
let runStartedAt = 0;
let tuning = "";
let stepAt = 0;
let draws = 0;
const clock = { rawMs: 0, workMs: 0, draws: 0, focused: true };
/** The display row as it stands now; its `hz` is 0 until frames have been timed. */
let display: (() => EventFields["display"]) | null = null;

function now(): number {
  return performance.now();
}

function newId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function readKey(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeKey(key: string, value: string): void {
  try {
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Private mode or storage off: the values only last for this page.
  }
}

/**
 * The tester alias from ?who=Alias, else the one this device remembers; ?who=-
 * forgets it at once. Nothing is stored until the playtest server answers.
 */
interface Alias {
  who: string;
  /** A new alias from the URL, to remember once the server answers. */
  keep: boolean;
}

function alias(param: string | null): Alias {
  if (param === "-") {
    writeKey(WHO_KEY, "");
    return { who: "", keep: false };
  }
  const name = (param ?? "")
    .replaceAll(/[^\w .-]/g, "")
    .trim()
    .slice(0, 24);
  return name ? { who: name, keep: true } : { who: readKey(WHO_KEY), keep: false };
}

/** Platform and browser family only, such as "android-chrome". */
function device(): string {
  const ua = navigator.userAgent;
  const os =
    /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? "ios"
      : /Android/.test(ua)
        ? "android"
        : /CrOS/.test(ua)
          ? "chromeos"
          : /Windows/.test(ua)
            ? "windows"
            : /Macintosh|Mac OS X/.test(ua)
              ? "mac"
              : /Linux/.test(ua)
                ? "linux"
                : "other";
  const browser = /Edg\//.test(ua)
    ? "edge"
    : /Firefox\/|FxiOS/.test(ua)
      ? "firefox"
      : /Chrome\/|CriOS/.test(ua)
        ? "chrome"
        : /Safari\//.test(ua)
          ? "safari"
          : "other";
  return `${os}-${browser}`;
}

function hash(text: string): string {
  let h = 0x81_1c_9d_c5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01_00_01_93);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function bundle(): string {
  const src = document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src ?? "";
  return src.slice(src.lastIndexOf("/") + 1);
}

async function reply(r: Response): Promise<Reply> {
  return { ok: r.ok, status: r.status, text: await r.text() };
}

async function probe(url: string): Promise<Reply> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS);
  try {
    return await reply(
      await fetch(url, { cache: "no-store", redirect: "error", signal: abort.signal }),
    );
  } finally {
    window.clearTimeout(timer);
  }
}

/** A keepalive POST that outlives the page, sent and forgotten. */
function keepalivePost(url: string, body: string): void {
  if (body.length >= 60_000) {
    return;
  }
  try {
    void fetch(url, {
      method: "POST",
      body,
      redirect: "error",
      keepalive: true,
      headers: { "content-type": "application/json" },
    }).catch(() => undefined);
  } catch {
    // The beacon already carries the batch.
  }
}

function browser(): Transport {
  return {
    get: probe,
    post: async (url, body) => {
      const abort = new AbortController();
      const timer = window.setTimeout(() => abort.abort(), POST_TIMEOUT_MS);
      try {
        return await reply(
          await fetch(url, {
            method: "POST",
            body,
            redirect: "error",
            keepalive: body.length < 60_000,
            headers: { "content-type": "application/json" },
            signal: abort.signal,
          }),
        );
      } finally {
        window.clearTimeout(timer);
      }
    },
    beacon: withKeepaliveCopy(
      (url, body) =>
        typeof navigator.sendBeacon === "function" &&
        navigator.sendBeacon(url, new Blob([body], { type: "text/plain;charset=UTF-8" })),
      keepalivePost,
    ),
    defer: (work) => {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(work, { timeout: 1000 });
      } else {
        window.setTimeout(work, 0);
      }
    },
    now,
  };
}

function live(): PlaytestClient | null {
  return client && client.state !== "off" ? client : null;
}

function emit<K extends EventName>(type: K, fields: EventFields[K]): void {
  const c = live();
  if (!c) {
    return;
  }
  c.record(
    buildEvent(type, fields, {
      t: stageSim?.time ?? 0,
      at: now(),
      run: runId,
      stage: stageSim?.stage.id ?? "",
    }),
  );
  if (type === "stageEnd" || type === "runEnd") {
    c.soon();
  }
}

function inputMode(): string {
  return services.layout.touch
    ? `touch:${steerMode(playVariant(services.save.data.settings))}`
    : "mouse+keys";
}

function startSession(): void {
  if (client || typeof window === "undefined") {
    return;
  }
  const url = new URL(PLAYTEST_PATH, document.baseURI);
  if (url.origin !== window.location.origin) {
    markSettled();
    return;
  }
  const { who, keep } = alias(new URLSearchParams(window.location.search).get("who"));
  if (!who) {
    markSettled();
  }
  tuning = hash(JSON.stringify({ TUNING, DISH_PRESSURE, STAGES }));
  client = new PlaytestClient(url.href, { sid: newId(), build: BUILD }, browser());
  tracker = new PlaytestTracker(emit);
  emit("session", {
    build: BUILD,
    tuning,
    bundle: bundle(),
    who,
    device: device(),
    vw: window.innerWidth,
    vh: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    touch: services.layout.touch,
    input: inputMode(),
    settings: { ...services.save.data.settings },
    debug: services.debug,
    bot: Number.isFinite(services.bot),
    started: new Date().toISOString(),
    ...unlockField(services.unlockAll),
  });
  const ids = { iid: "", who };
  void client
    .probe(() => {
      const known = readKey(IID_KEY);
      ids.iid = ID_PATTERN.test(known) ? known : newId();
      writeKey(IID_KEY, ids.iid);
      if (keep) {
        writeKey(WHO_KEY, who);
      }
      return ids;
    })
    .then((on) => (on ? startSaves(ids.iid, ids.who) : undefined))
    .finally(() => markSettled());
  window.setInterval(() => void live()?.flush(), FLUSH_MS);
  window.addEventListener("pagehide", () => {
    leave();
    live()?.beacon();
  });
  document.addEventListener("visibilitychange", () => {
    const hidden = document.visibilityState === "hidden";
    emit("page", { state: hidden ? "hidden" : "visible" });
    if (hidden && stageSim) {
      tracker?.part(stageSim);
    }
    if (hidden) {
      leave();
      live()?.beacon();
      void saves?.push(services.save.data);
    } else if (runId === "") {
      void saves?.restore(reloadingDisk, () => runId !== "");
    }
  });
}

const disk: SaveDisk = {
  read: () => {
    try {
      return localStorage.getItem(SAVE_KEY);
    } catch {
      return undefined;
    }
  },
  write: (text) => {
    services.save.adopt(parseSave(text));
    applyAudioSettings();
    return true;
  },
};

/** After the start gate: a save taken from the server is written, then the page reloads onto it. */
const reloadingDisk: SaveDisk = {
  read: () => disk.read(),
  write: (text) => replaceSave(text),
};

function replaceSave(text: string): boolean {
  if (runId !== "") {
    return false;
  }
  services.save.adopt(parseSave(text));
  window.location.reload();
  return true;
}

function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

const ledger: SaveLedger = {
  read: () => {
    try {
      return parseConfirmed(localStorage.getItem(SYNC_KEY));
    } catch {
      return null;
    }
  },
  write: (confirmed) => {
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify(confirmed));
    } catch {
      return;
    }
  },
};

let settleClosed = false;
let markSettled: () => void = () => undefined;
const settled = new Promise<void>((resolve) => {
  markSettled = resolve;
});

/**
 * Resolves once this device's save is settled against the alias's stored saves
 * (or there is nothing to settle), or after `ms`, whichever comes first. After
 * that, a late answer is never applied: the page plays on the save it has, and
 * an unsettled import is checked again on the next load.
 */
function savesSettled(ms: number): Promise<void> {
  const deadline = new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
  return Promise.race([settled, deadline]).then(() => {
    settleClosed = true;
  });
}

/**
 * Keeps an aliased tester's save on the playtest server. Before the start gate
 * opens, the device's save is checked against the alias's (SaveSync.restore) and
 * any save taken from the server is applied in place, with no reload. Then the
 * save is posted. Later, when the page comes back into view outside a run, it is
 * checked again, and a save taken from the server then reloads the page onto it,
 * as does one the server answers with after refusing a stale post.
 */
async function startSaves(iid: string, who: string): Promise<void> {
  if (!who) {
    return;
  }
  const sync = new SaveSync(
    new URL(SAVE_PATH, document.baseURI).href,
    browser(),
    { iid, who },
    {
      ledger,
      replace: replaceSave,
      stash: storageStash(browserStorage()),
      diskMatches: () => services.save.inSync(),
      conflict: () => window.location.reload(),
      current: () => services.save.data,
      disk,
    },
  );
  await sync.restore(disk, () => runId !== "" || settleClosed);
  markSettled();
  saves = sync;
  await sync.push(services.save.data);
}

function startRun(sim: Sim, granted: ReadonlyArray<string>): void {
  if (!live()) {
    return;
  }
  if (runId && stageSim) {
    endRun(stageSim, null);
  }
  runId = newId();
  runStartedAt = now();
  stageSim = sim;
  const save = services.save.data;
  const meta = save.meta;
  const config = run.ctx?.config;
  emit("runStart", {
    seed: sim.seed,
    tuning,
    strain: config?.strain ?? "classic",
    resistance: config?.resistance ?? 0,
    attempt: save.stats.runs,
    tier: Object.values(meta.genes).reduce((a, b) => a + b, 0),
    deaths: save.stats.deaths,
    wins: save.stats.wins,
    cleared: save.stats.stagesCleared,
    best: save.stats.bestScore,
    dna: meta.dna,
    genes: meta.genes,
    agility: run.ctx?.mods.agility ?? 0,
    strains: meta.strains.length,
    feats: meta.feats.length,
    dashed: meta.dashed,
    onboarded: meta.onboardingDone,
    granted: [...granted],
    input: inputMode(),
    vw: window.innerWidth,
    vh: window.innerHeight,
    settings: { ...services.save.data.settings },
    debug: services.debug,
    bot: Number.isFinite(services.bot),
    ...unlockField(services.unlockAll),
  });
  resendDisplay();
  void saves?.push(save);
}

function startStage(sim: Sim): void {
  if (!live() || !tracker) {
    return;
  }
  if (!runId) {
    startRun(sim, []);
  }
  if (stageSim && stageSim !== sim) {
    tracker.end(stageSim, "left");
  }
  stageSim = sim;
  tracker.begin(sim);
}

function frame(
  sim: Sim,
  events: ReadonlyArray<SimEvent>,
  deltaMs: number,
  zones: ReadonlyArray<ViewZone>,
  dashFrom = "",
): void {
  if (tracker && sim === stageSim && live()) {
    tracker.frame(
      sim,
      events,
      deltaMs / 1000,
      run.input.scheme,
      zones,
      dashFrom,
      stepAt > 0 ? clock : undefined,
    );
  }
}

type DrawCall = (...args: Array<never>) => void;

/** The WebGL renderer's two draw entry points; every batch and filter pass goes through them. */
interface DrawCalls {
  type: number;
  gl?: WebGLRenderingContext;
  drawElements?: DrawCall;
  drawInstancedArrays?: DrawCall;
}

interface FrameLoop {
  events: { on(event: "prestep" | "postrender", fn: () => void): void };
  loop: { rawDelta: number };
  renderer?: DrawCalls | null;
  canvas?: HTMLCanvasElement | null;
  scene: {
    isActive(key: string): boolean;
    getScenes(isActive: boolean): ReadonlyArray<{ scene: { key: string } }>;
  };
}

/** The scenes running this frame, bottom to top. */
function activeScenes(game: FrameLoop): Array<string> {
  return game.scene.getScenes(true).map((s) => s.scene.key);
}

/** The tier of each card the draft screen last put up. */
let tierRow: Array<string> = [];

/** The draft screen put up these tiers, for the hitch row. */
function draftRow(row: ReadonlyArray<string>): void {
  tierRow = [...row];
}

/** Sends the display row again, so one dropped post cannot lose it. */
function resendDisplay(): void {
  if (display) {
    emit("display", display());
  }
}

/** Times each frame from the game loop's step to the end of its render, so samples can tell a slow frame from a capped one. */
function watchFrames(game: FrameLoop): void {
  let counting = false;
  const diag = new FrameDiagnostics();
  display = () =>
    displayRow(glInfo(game.renderer?.gl), game.renderer?.type, game.canvas, diag.timedIntervals);
  watchContext(game.canvas);
  game.events.on("prestep", () => {
    stepAt = performance.now();
    clock.rawMs = game.loop.rawDelta;
    clock.focused = document.hasFocus();
    if (!counting && game.renderer) {
      countDraws(game.renderer);
      counting = true;
    }
  });
  game.events.on("postrender", () => {
    clock.draws = draws;
    draws = 0;
    if (stepAt > 0) {
      clock.workMs = performance.now() - stepAt;
      const { timed, slow, hitch } = diag.frame({
        ...clock,
        visible: document.visibilityState === "visible",
        inGame: game.scene.isActive("Title") || game.scene.isActive("Play"),
      });
      if (timed && display) {
        live()?.record(buildEvent("display", display(), { t: 0, at: now(), run: "", stage: "" }));
      }
      if (slow) {
        emit("slowDevice", slow);
      }
      if (hitch) {
        emit("hitch", {
          ...hitch,
          scenes: activeScenes(game),
          row: game.scene.isActive("Draft") ? tierRow : [],
        });
      }
    }
  });
}

/** Sends a row each time the browser takes the WebGL context away or gives it back. */
function watchContext(canvas: HTMLCanvasElement | null | undefined): void {
  const counts = { lost: 0, restored: 0 };
  canvas?.addEventListener("webglcontextlost", () => {
    counts.lost++;
    emit("glContext", { state: "lost", ...counts });
    flush();
  });
  canvas?.addEventListener("webglcontextrestored", () => {
    counts.restored++;
    emit("glContext", { state: "restored", ...counts });
    resendDisplay();
  });
}

function counted(renderer: DrawCalls, draw: DrawCall | undefined): DrawCall | undefined {
  return (
    draw &&
    ((...args) => {
      draws++;
      draw.apply(renderer, args);
    })
  );
}

function countDraws(renderer: DrawCalls): void {
  renderer.drawElements = counted(renderer, renderer.drawElements);
  renderer.drawInstancedArrays = counted(renderer, renderer.drawInstancedArrays);
}

function event<K extends EventName>(type: K, fields: EventFields[K]): void {
  emit(type, fields);
}

/** Marks the open run as left, so a run whose page never comes back still has an end. */
function leave(): void {
  const sim = stageSim;
  if (!runId || !sim) {
    return;
  }
  emit("runLeft", {
    reached: sim.stage.id,
    score: Math.round(sim.score),
    cleared: sim.run.stagesCleared,
    simS: sim.run.timeAlive,
    wallClockS: (now() - runStartedAt) / 1000,
  });
}

function endRun(sim: Sim, result: RunResult | null): void {
  if (!runId || !live()) {
    return;
  }
  const ending = result?.ending ?? "quit";
  tracker?.end(sim, ending === "victory" ? "clear" : ending);
  emit("runEnd", {
    result: ending,
    score: result?.score ?? Math.round(sim.score),
    cleared: result?.stagesCleared ?? sim.run.stagesCleared,
    reached: sim.stage.id,
    cause: result?.cause ?? "",
    dna: result?.dna.total ?? 0,
    simS: sim.run.timeAlive,
    wallClockS: (now() - runStartedAt) / 1000,
    mut: Object.fromEntries(sim.stacks),
  });
  runId = "";
  stageSim = null;
  void saves?.push(services.save.data);
}

function flush(): void {
  void live()?.flush();
}

/**
 * Every call is a no-op until startSession() finds a playtest server, and stays
 * one when there is none.
 */
const playtest = {
  startSession,
  savesSettled,
  watchFrames,
  draftRow,
  startRun,
  startStage,
  frame,
  event,
  endRun,
  flush,
};

const nothing = (): void => undefined;

const off: typeof playtest = {
  startSession: nothing,
  savesSettled: () => Promise.resolve(),
  watchFrames: nothing,
  draftRow: nothing,
  startRun: nothing,
  startStage: nothing,
  frame: nothing,
  event: nothing,
  endRun: nothing,
  flush: nothing,
};

/** The only telemetry surface the game calls. The public build has none: nothing is probed, recorded or sent. */
export const telemetry = PLAYTEST ? playtest : off;
