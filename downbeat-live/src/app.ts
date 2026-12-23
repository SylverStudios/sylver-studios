import { RenderTexture, Sprite, TextureSource, WebGLRenderer, Container } from "pixi.js";
import "pixi.js/unsafe-eval";
import { CALIBRATE_TAPS, createCalibration, median } from "./calibrate.ts";
import type {
  BossId,
  CoreEvent,
  CreateStage,
  Density,
  Key,
  KitId,
  Stage,
  View,
} from "./contract.ts";
import { createRun } from "./core.ts";
import type { Run } from "./core.ts";
import { RULES, TEMPOS } from "./data/rules.ts";
import { createPercussion } from "./kits/percussion.ts";
import { createStage as createKit } from "./kits/stage.ts";
import { Lane } from "./lane.ts";
import { computeLayout } from "./layout.ts";
import { Pads } from "./pads.ts";
import { Painter } from "./painter.ts";
import { createSound } from "./sound.ts";
import { createTransport } from "./transport.ts";
import { createMenus } from "./ui.ts";

export type Screen = "menu" | "play" | "paused" | "result" | "calibrate";

export interface Choice {
  kit: KitId;
  boss: BossId;
  tempo: number;
  density: Density;
}
export interface Summary {
  won: boolean;
  hits: number;
  misses: number;
  /** Median timing error in ms, positive when late. Null with too few notes to tell. */
  drift: number | null;
}
export interface TestOptions extends Partial<Choice> {
  seed?: number;
  practice?: boolean;
  manual?: boolean;
}

const LEAD_MS = 140;
const PICKUP = 2;
const MAX_STEP = 100;
/** A kit may prepare its art before the stage is ready. */
const createStage: CreateStage = createKit;
const KEYS = new Set(["q", "w", "e", "r"]);
const isKey = (key: string): key is Key => KEYS.has(key);

const sorted = (values: Array<number>) => values.toSorted((a, b) => a - b);
const quantile = (values: Array<number>, share: number) =>
  values.length ? values[Math.min(values.length - 1, Math.floor(values.length * share))] : 0;
const spread = (values: Array<number>) => ({
  p50: quantile(values, 0.5),
  p95: quantile(values, 0.95),
  max: quantile(values, 1),
});

/** Event timestamps are earlier and steadier than the moment the handler runs. */
function stamp(event: Event) {
  const now = performance.now();
  return event.timeStamp > 0 && now - event.timeStamp < 400 && event.timeStamp <= now
    ? event.timeStamp
    : now;
}

export async function createApp(canvas: HTMLCanvasElement) {
  TextureSource.defaultOptions.scaleMode = "nearest";
  const renderer = new WebGLRenderer();
  await renderer.init({
    canvas,
    width: 16,
    height: 16,
    antialias: false,
    background: 0x12_0d_1f,
    preferWebGLVersion: 2,
    powerPreference: "high-performance",
  });

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const coarse = matchMedia("(pointer: coarse)");
  const probe = document.querySelector("#safe")!;
  const root = new Container();
  const world = new Sprite();
  const overlay = new Painter();
  root.addChild(world, overlay.view);

  function measure() {
    const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(probe);
    return computeLayout({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio || 1,
      touch: coarse.matches || navigator.maxTouchPoints > 0,
      safe: {
        top: Number.parseFloat(paddingTop),
        right: Number.parseFloat(paddingRight),
        bottom: Number.parseFloat(paddingBottom),
        left: Number.parseFloat(paddingLeft),
      },
    });
  }

  let layout = measure();
  let target = RenderTexture.create({ width: layout.width, height: layout.height });
  const transport = createTransport();
  const sound = createSound(transport, createPercussion);
  const calibration = createCalibration(transport, sound);
  const lane = new Lane(overlay, layout);
  const pads = new Pads(overlay, layout);

  let screen: Screen = "menu";
  let choice: Choice = { kit: "shield", boss: "gate", tempo: TEMPOS[0], density: 2 };
  let practice = false;
  let run: Run = createRun({ practice: true });
  let view: View = run.view();
  let stage: Stage | null = null;
  let mounted = "";
  let eventCursor = 0;
  let offsets: Array<number> = [];
  let manual = false;
  /** Set while the score rolls back in after a pause. */
  let resumeAt: number | null = null;
  let rollFrom = 0;
  let last = performance.now();
  let turn = 0;
  let inputs: Array<{ beat: number; key: Key; accepted: boolean }> = [];
  const spent: Array<number> = [];
  const gaps: Array<number> = [];

  function fit() {
    layout = measure();
    renderer.resize(
      Math.round(innerWidth * devicePixelRatio),
      Math.round(innerHeight * devicePixelRatio),
    );
    root.scale.set(layout.scale);
    overlay.grid = layout.scale;
    target.destroy(true);
    target = RenderTexture.create({ width: layout.width, height: layout.height });
    world.texture = target;
    stage?.resize(layout);
    lane.resize(layout);
    pads.resize(layout);
    menus.layout(layout);
  }

  async function mount({ kit, boss }: Choice) {
    const wanted = `${kit} ${boss}`;
    if (wanted === mounted) {
      return;
    }
    mounted = wanted;
    const next = await createStage({
      kit,
      boss,
      layout,
      quality: "high",
      reducedMotion: calm.matches,
    });
    if (mounted !== wanted) {
      next.destroy();
      return;
    }
    stage?.destroy();
    stage = next;
    stage.resize(layout);
    stage.reset(view);
  }

  function show(next: Screen) {
    screen = next;
    menus.show(next);
  }

  /** The fight idles behind the menu, long before its count-in. */
  function idle() {
    sound.stop();
    manual = false;
    resumeAt = null;
    run = createRun({ ...choice, bpm: choice.tempo, practice: true });
    view = run.view();
    eventCursor = 0;
    lane.reset();
    stage?.reset(view);
    show("menu");
  }

  function prepare(options: { seed: number; practice: boolean }) {
    ({ practice } = options);
    run = createRun({ ...choice, bpm: choice.tempo, ...options });
    view = run.view();
    eventCursor = 0;
    offsets = [];
    inputs = [];
    resumeAt = null;
    lane.reset();
    stage?.reset(view);
  }

  async function play(rehearse: boolean) {
    const mine = ++turn;
    sound.stop();
    await Promise.all([transport.unlock(), mount(choice)]);
    if (mine !== turn) {
      return;
    }
    const seed = Math.floor(Math.random() * 2 ** 32);
    prepare({ seed, practice: rehearse });
    sound.load(view, seed);
    transport.begin(view.beat, view.bpm, LEAD_MS);
    sound.start(view.beat);
    show("play");
  }

  function pause() {
    if (screen !== "play" || manual) {
      return;
    }
    turn++;
    resumeAt = null;
    sound.stop();
    show("paused");
  }

  async function resume() {
    const mine = ++turn;
    await transport.unlock();
    if (mine !== turn || screen !== "paused") {
      return;
    }
    resumeAt = view.beat;
    rollFrom = Math.ceil(view.beat) - PICKUP;
    transport.begin(rollFrom, view.bpm, LEAD_MS);
    sound.start(view.beat);
    for (let i = 0; i < PICKUP; i++) {
      sound.tick(rollFrom + i, i, PICKUP);
    }
    show("play");
  }

  function finish() {
    turn++;
    const drift = offsets.length >= 12 ? Math.round(median(offsets)) : null;
    menus.result({ won: view.phase === "won", hits: view.hits, misses: view.misses, drift });
    show("result");
  }

  function drain() {
    for (; eventCursor < run.events.length; eventCursor++) {
      const event: CoreEvent = run.events[eventCursor];
      if (event.type === "armed") {
        offsets.push(event.offset * view.beatMs);
      }
      stage?.event(event, view);
      lane.event(event);
      if (!manual) {
        sound.event(event, view);
      }
    }
  }

  function press(key: Key, beat: number) {
    const accepted = run.press(key, beat);
    inputs.push({ beat, key, accepted });
    pads.press(key);
    view = run.view();
    drain();
    return accepted;
  }

  function strike(key: Key, at: number) {
    if (screen === "calibrate") {
      if (calibration.tap(at) >= CALIBRATE_TAPS) {
        transport.setOffset(calibration.result());
        menus.calibrated(transport.offset);
      } else {
        menus.tapped(calibration.count);
      }
      return;
    }
    const beat = transport.heard(at);
    const rolling = resumeAt !== null && beat < resumeAt - RULES.windows.early;
    if (screen === "play" && !manual && !rolling) {
      press(key, beat);
    }
  }

  function draw(beat: number, dt: number) {
    if (stage) {
      renderer.render({ container: stage.view, target, clear: true });
    }
    overlay.begin();
    if (screen === "play" || screen === "paused") {
      lane.draw(view, beat, dt);
      pads.draw(view, beat, dt);
    }
    overlay.end();
    renderer.render(root);
  }

  function paint(beat: number, dt: number) {
    stage?.update(view, dt);
    draw(beat, dt);
  }

  /** Move the fight to a beat. */
  function advance(beat: number) {
    run.advance(beat);
    view = run.view();
    drain();
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    const gap = now - last;
    const dt = Math.min(MAX_STEP, Math.max(0, gap));
    last = now;
    if (manual) {
      return;
    }
    const began = performance.now();
    transport.sync();
    if (screen === "play") {
      const heard = transport.heard(now);
      if (resumeAt !== null && heard >= resumeAt) {
        resumeAt = null;
      }
      if (resumeAt === null) {
        advance(heard);
        paint(view.beat, dt);
      } else {
        const settle = Math.max(0, Math.min(1, (heard - rollFrom) * 2));
        paint(view.beat + (heard - view.beat) * settle, dt);
      }
      sound.pump(view);
      if (view.phase === "won" || view.phase === "lost") {
        finish();
      }
      if (transport.context && !transport.running() && screen === "play") {
        pause();
      }
    } else if (screen === "paused") {
      paint(view.beat, 0);
    } else {
      if (screen === "calibrate") {
        calibration.pump();
      } else if (screen === "menu") {
        view = { ...view, beat: now / view.beatMs - 1e6, phase: "count" };
      }
      paint(view.beat, dt);
    }
    if (screen === "play") {
      spent.push(performance.now() - began);
      gaps.push(gap);
      if (spent.length > 4000) {
        spent.shift();
        gaps.shift();
      }
    }
  }

  const menus = createMenus({
    choice: () => choice,
    choose(change) {
      choice = { ...choice, ...change };
      idle();
      void mount(choice);
    },
    play,
    resume,
    again: () => play(practice),
    home: idle,
    muted: () => sound.muted,
    mute() {
      sound.setMuted(!sound.muted);
    },
    offset: () => transport.offset,
    setOffset(ms) {
      transport.setOffset(ms);
    },
    async calibrate() {
      const mine = ++turn;
      await transport.unlock();
      if (mine !== turn) {
        return;
      }
      sound.stop();
      sound.load(view, 1);
      calibration.begin();
      show("calibrate");
    },
    async audition(key) {
      await transport.unlock();
      sound.load(createRun({ ...choice, bpm: choice.tempo, practice: true }).view(), 1);
      sound.audition(key);
    },
    tap: (at) => strike("q", at),
  });

  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (event.button !== 0) {
      return;
    }
    const x = (event.clientX * devicePixelRatio) / layout.scale;
    const y = (event.clientY * devicePixelRatio) / layout.scale;
    const { pause: corner } = layout;
    if (x > corner.x - 8 && y < corner.y + corner.h + 8) {
      pause();
      return;
    }
    const key = pads.at(x, y);
    if (key) {
      strike(key, stamp(event));
    }
  });
  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === "Escape") {
      if (screen === "play") {
        pause();
      } else if (screen !== "menu") {
        idle();
      }
      return;
    }
    const key = event.key.toLowerCase();
    if (screen === "calibrate" && (key === " " || isKey(key))) {
      event.preventDefault();
      strike("q", stamp(event));
    } else if (screen === "play" && isKey(key)) {
      event.preventDefault();
      strike(key, stamp(event));
    }
  });
  for (const type of ["touchstart", "touchmove", "gesturestart", "contextmenu"]) {
    canvas.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (screen === "calibrate") {
        idle();
      }
      pause();
    }
  });
  let shape = `${innerWidth > innerHeight}`;
  window.addEventListener("resize", () => {
    const next = `${innerWidth > innerHeight}`;
    if (next !== shape) {
      shape = next;
      pause();
    }
    fit();
    if (manual) {
      paint(view.beat, 0);
    }
  });
  calm.addEventListener("change", () => stage?.configure({ reducedMotion: calm.matches }));

  fit();
  await mount(choice);
  show("menu");
  requestAnimationFrame(frame);

  /** For agents and tests. Manual mode is silent and only moves on step(). */
  const playtest = {
    async reset(options: TestOptions = {}) {
      turn++;
      sound.stop();
      const { seed = 42, practice: rehearse = false, manual: byHand = true, ...change } = options;
      choice = { ...choice, ...change };
      manual = byHand;
      await mount(choice);
      prepare({ seed, practice: rehearse });
      if (!manual) {
        await transport.unlock();
        sound.load(view, seed);
        transport.begin(view.beat, view.bpm, LEAD_MS);
        sound.start(view.beat);
      }
      show("play");
      paint(view.beat, 0);
      return playtest.state();
    },
    step(ms: number) {
      for (let rest = ms; manual && rest > 0; rest -= 16) {
        const dt = Math.min(16, rest);
        advance(view.beat + dt / view.beatMs);
        stage?.update(view, dt);
      }
      draw(view.beat, ms);
      if (view.phase === "won" || view.phase === "lost") {
        finish();
      }
      return playtest.state();
    },
    press(key: string) {
      const name = key.toLowerCase();
      if (!isKey(name) || screen !== "play") {
        return false;
      }
      const accepted = press(name, manual ? view.beat : transport.heard(performance.now()));
      paint(view.beat, 0);
      return accepted;
    },
    state() {
      const { beatMs } = view;
      const ms = (beat: number) => (beat + 4) * beatMs;
      return structuredClone({
        ms: ms(view.beat),
        beatMs,
        phase: view.phase === "count" ? "playing" : view.phase,
        screen,
        hp: view.hp.now,
        bossHp: view.bossHp.now,
        view,
        layout,
        inputs: inputs.map((input) => ({ ...input, ms: ms(input.beat) })),
        events: run.events.map((event) => ({ ...event, ms: ms(event.beat) })),
      });
    },
    /** Script time and time between frames during live play, in ms. */
    timing(clear = false) {
      const timing = {
        frames: spent.length,
        work: spread(sorted(spent)),
        gap: spread(sorted(gaps)),
        renderer: String(renderer.gl.getParameter(renderer.gl.VERSION)),
      };
      if (clear) {
        spent.length = 0;
        gaps.length = 0;
      }
      return timing;
    },
    clock: () => ({
      running: transport.running(),
      offset: transport.offset,
      heard: transport.heard(performance.now()),
      edge: transport.edge(),
      latency: transport.context?.outputLatency ?? null,
    }),
    output: () => sound.output,
  };
  return playtest;
}
