import type { SimEvent } from "../../sim/events.ts";
import type { RunResult } from "../../sim/meta/run.ts";
import { DISH_PRESSURE } from "../../sim/dishPressure.ts";
import type { Sim } from "../../sim/sim.ts";
import { STAGES } from "../../sim/stages.ts";
import { TUNING } from "../../sim/tuning.ts";
import type { ViewZone } from "../../sim/types.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { PlaytestClient } from "./client.ts";
import type { Reply, Transport } from "./client.ts";
import { buildEvent, PLAYTEST_PATH } from "./schema.ts";
import type { EventFields, EventName } from "./schema.ts";
import { PlaytestTracker } from "./tracker.ts";

declare const __GV_BUILD__: string;

const BUILD = typeof __GV_BUILD__ === "string" ? __GV_BUILD__ : "unknown";
const FLUSH_MS = 10_000;
const IID_KEY = "gigavirus.playtest.iid";
const WHO_KEY = "gigavirus.playtest.who";

let client: PlaytestClient | null = null;
let tracker: PlaytestTracker | null = null;
let stageSim: Sim | null = null;
let runId = "";
let runStartedAt = 0;
let tuning = "";

function now(): number {
  return performance.now();
}

function newId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function stored(key: string, fallback: () => string): string {
  try {
    const v = localStorage.getItem(key);
    if (v) {
      return v;
    }
    const fresh = fallback();
    if (fresh) {
      localStorage.setItem(key, fresh);
    }
    return fresh;
  } catch {
    return fallback();
  }
}

/** ?who=Name names the tester and is remembered on this device; ?who=- forgets it. */
function tester(param: string | null): string {
  if (param === "-") {
    try {
      localStorage.removeItem(WHO_KEY);
    } catch {
      return "";
    }
    return "";
  }
  const name = (param ?? "")
    .replaceAll(/[^\w .-]/g, "")
    .trim()
    .slice(0, 24);
  if (name) {
    try {
      localStorage.setItem(WHO_KEY, name);
    } catch {
      return name;
    }
    return name;
  }
  return stored(WHO_KEY, () => "");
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

function browser(): Transport {
  return {
    get: async (url) => reply(await fetch(url, { cache: "no-store" })),
    post: async (url, body) =>
      reply(
        await fetch(url, {
          method: "POST",
          body,
          keepalive: body.length < 60_000,
          headers: { "content-type": "application/json" },
        }),
      ),
    beacon: (url, body) =>
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(url, new Blob([body], { type: "text/plain;charset=UTF-8" })),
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
    void c.flush();
  }
}

function inputMode(): string {
  return services.layout.touch ? "touch" : "mouse+keys";
}

function startSession(): void {
  if (client || typeof window === "undefined") {
    return;
  }
  const params = new URLSearchParams(window.location.search);
  const who = tester(params.get("who"));
  params.delete("who");
  tuning = hash(JSON.stringify({ TUNING, DISH_PRESSURE, STAGES }));
  const url = new URL(PLAYTEST_PATH, document.baseURI).href;
  const iid = stored(IID_KEY, newId);
  client = new PlaytestClient(url, { sid: newId(), iid, build: BUILD, who }, browser());
  tracker = new PlaytestTracker(emit);
  emit("session", {
    build: BUILD,
    tuning,
    bundle: bundle(),
    who,
    ua: navigator.userAgent,
    vw: window.innerWidth,
    vh: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    touch: services.layout.touch,
    input: inputMode(),
    settings: { ...services.save.data.settings },
    params: params.toString(),
    debug: services.debug,
    bot: Number.isFinite(services.bot),
    started: new Date().toISOString(),
  });
  void client.probe();
  window.setInterval(() => void live()?.flush(), FLUSH_MS);
  window.addEventListener("pagehide", () => live()?.beacon());
  document.addEventListener("visibilitychange", () => {
    const hidden = document.visibilityState === "hidden";
    emit("page", { state: hidden ? "hidden" : "visible" });
    if (hidden && stageSim) {
      tracker?.part(stageSim);
    }
    if (hidden) {
      live()?.beacon();
    }
  });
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
  });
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
): void {
  if (tracker && sim === stageSim && live()) {
    tracker.frame(sim, events, deltaMs / 1000, run.input.scheme, zones);
  }
}

function event<K extends EventName>(type: K, fields: EventFields[K]): void {
  emit(type, fields);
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
}

function flush(): void {
  void live()?.flush();
}

/**
 * The only telemetry surface the game calls. Every call is a no-op until
 * startSession() finds a playtest server, and stays one when there is none.
 */
export const telemetry = { startSession, startRun, startStage, frame, event, endRun, flush };
