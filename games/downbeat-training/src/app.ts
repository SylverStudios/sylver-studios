/** Screens, input and the loop. The sound clock says what beat it is, as in the main game. */
import { icon } from "../../downbeat-live/src/art.ts";
import { createTransport } from "../../downbeat-live/src/transport.ts";
import { dummyPicture, loadArt, ownIcon, picture as buttonIcon, portrait } from "./art.ts";
import type { Button, Hero } from "./combos.ts";
import { SOUNDS } from "./combos.ts";
import { createEngine, HALF, WINDOW } from "./engine.ts";
import type { Engine, GameEvent } from "./engine.ts";
import { frame, lettering, rect, stamp } from "./draw.ts";
import { ghostsFor } from "./ghosts.ts";
import { drawLane } from "./lane.ts";
import type { Band, Played, Track } from "./lane.ts";
import { computeLayout } from "./layout.ts";
import type { Layout } from "./layout.ts";
import { createLesson } from "./lesson.ts";
import type { Lesson } from "./lesson.ts";
import { drawList, placeList } from "./list.ts";
import { drawPads } from "./pads.ts";
import { createSound } from "./sound.ts";
import { backdrop, compose, createStage } from "./stage.ts";
import type { Stage } from "./stage.ts";

export type Screen = "menu" | "play" | "done";
export interface Choice {
  hero: Hero;
  tempo: number;
  advanced: boolean;
}
export interface Start extends Partial<Choice> {
  tutorial?: boolean;
  /** Silent clock, moved by `at()`. */
  manual?: boolean;
}

const TEMPOS = [80, 96, 116];
/** The tutorial is slow, whatever the menu says. */
const LESSON_TEMPO = TEMPOS[0];
const COUNT_IN = 4;
const LEAD_MS = 140;
/** A press this little before its beat is held to sound on it. */
const SNAP_MS = 35;
/** The clock that finishes things runs this far behind, so a late-delivered press still counts. */
const LAG = 0.08;
const KEYS = new Map<string, Button>([
  ["f", "F"],
  ["j", "J"],
]);
/** Beats between the tutorial's last idea and the way out. */
const APPLAUSE = 4;

/** Event timestamps are earlier and steadier than the moment the handler runs. */
function stamped(event: Event) {
  const now = performance.now();
  return event.timeStamp > 0 && now - event.timeStamp < 1000 && event.timeStamp <= now
    ? event.timeStamp
    : now;
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const $$ = (selector: string) => document.querySelectorAll<HTMLElement>(selector);

function picture(node: HTMLElement, source: HTMLCanvasElement, size = 1) {
  const image = document.createElement("img");
  image.src = source.toDataURL();
  image.alt = "";
  image.draggable = false;
  image.style.setProperty("--w", String(source.width * size));
  image.style.setProperty("--h", String(source.height * size));
  node.replaceChildren(image);
}

const stars = (count: number) => {
  const node = document.createElement("canvas");
  node.width = count * 6 - 1;
  node.height = 5;
  const paint = node.getContext("2d")!;
  for (let i = 0; i < count; i++) {
    paint.drawImage(ownIcon("star"), i * 6, 0);
  }
  return node;
};

interface Session {
  engine: Engine;
  lesson: Lesson | null;
  stage: Stage;
  bpm: number;
  played: Array<Played>;
  finished: Array<Band & { id: string }>;
  events: Array<GameEvent>;
  coachFrom: number;
  /** When the last tutorial idea was learned, and when the whole tutorial was. */
  learned: number;
  over: number;
  chain: number;
  chainEnd: number;
}

export async function createApp(canvas: HTMLCanvasElement) {
  await loadArt();
  const ctx = canvas.getContext("2d")!;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const coarse = matchMedia("(pointer: coarse)");
  const probe = $("#safe");
  const transport = createTransport();
  const sound = createSound(transport);

  let screen: Screen = "menu";
  const choice: Choice = { hero: "tank", tempo: TEMPOS[0], advanced: false };
  let session = prepare(false);
  let layout: Layout;
  let manual = false;
  let clock = -COUNT_IN;
  let turn = 0;
  /** Is the list of combos open? The game carries on behind it. */
  let listing = false;
  /** Was the sound clock running when this run started? */
  let audible = false;
  /** Fingers and keys holding each button down, so two of them lift once. */
  const holding = new Map<string, Button>();
  const pressedAt: Record<Button, number> = { F: -Infinity, J: -Infinity };

  function prepare(tutorial: boolean): Session {
    const { hero, tempo, advanced } = choice;
    return {
      engine: createEngine({ hero, advanced: advanced && !tutorial }),
      lesson: tutorial ? createLesson(hero) : null,
      stage: createStage(hero, calm.matches),
      bpm: tutorial ? LESSON_TEMPO : tempo,
      played: [],
      finished: [],
      events: [],
      coachFrom: 0,
      learned: -Infinity,
      over: Infinity,
      chain: 0,
      chainEnd: -Infinity,
    };
  }

  function measure() {
    const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(probe);
    const dpr = devicePixelRatio || 1;
    layout = computeLayout({
      width: innerWidth,
      height: innerHeight,
      dpr,
      touch: coarse.matches || navigator.maxTouchPoints > 0,
      safe: {
        top: Number.parseFloat(paddingTop),
        right: Number.parseFloat(paddingRight),
        bottom: Number.parseFloat(paddingBottom),
        left: Number.parseFloat(paddingLeft),
      },
    });
    canvas.width = layout.width;
    canvas.height = layout.height;
    canvas.style.width = `${(layout.width * layout.scale) / dpr}px`;
    canvas.style.height = `${(layout.height * layout.scale) / dpr}px`;
    ctx.imageSmoothingEnabled = false;
  }

  const now = (at = performance.now()) => (manual ? clock : transport.heard(at));
  const beatMs = () => 60_000 / session.bpm;

  /* ---------------------------------- play -------------------------------- */

  /** A press sounds at once; one just ahead of its beat waits for it. */
  function soundAt(beat: number, tick: number) {
    const early = (tick / 2 - beat) * beatMs();
    return !manual && early > 0 && early < SNAP_MS ? transport.when(tick / 2) : undefined;
  }

  function take(event: GameEvent) {
    // A long session should not grow without end; only the newest are ever read back.
    if (session.events.push(event) > 1000) {
      session.events.splice(0, 500);
    }
    session.stage.event(event);
    if (event.type === "press") {
      const { kind, button, beat, tick, grade } = event;
      sound.answer(event, soundAt(beat, tick));
      if (kind !== "scramble") {
        session.played.push({
          button,
          beat,
          until: button === "F" ? null : beat,
          ok: !["whiff", "dry", "wobble", "fumble"].includes(kind),
          perfect: grade === "perfect",
        });
      }
    } else if (event.type === "combo") {
      sound.answer(event, soundAt(event.beat, Math.round(event.beat * 2)));
      const { id, start, length, beat, size } = event;
      session.finished.push({ id, start, length, beat, crash: size === "crash" });
      session.chain = Math.floor(start / HALF) * HALF <= session.chainEnd ? session.chain + 1 : 1;
      session.chainEnd = start + length;
    } else if (event.type === "release") {
      const held = session.played.findLast(
        (note) => note.button === event.button && note.until === null,
      );
      if (held) {
        held.until = event.beat;
      }
      sound.answer(event);
    }
    const { lesson } = session;
    if (lesson && !lesson.done && lesson.take(event)) {
      const { beat } = event as { beat: number };
      session.learned = beat;
      session.coachFrom = Math.ceil((beat * 2 + 2) / 8) * 8;
      if (lesson.done) {
        session.over = beat + APPLAUSE;
      }
    }
  }

  const coach = () => {
    const step = session.lesson?.step;
    return step ? { step, from: session.coachFrom } : null;
  };

  function update(beat: number) {
    for (const event of session.engine.advance(manual ? beat : beat - LAG)) {
      take(event);
    }
    const half = Math.floor(beat * 2) - (Math.floor(beat * 2) % HALF);
    if (half > session.chainEnd + HALF) {
      session.chain = 0;
    }
    session.played = session.played.filter((note) => note.until === null || note.until > beat - 6);
    session.finished = session.finished.filter((done) => done.beat > beat - 10);
    if (beat >= session.over) {
      session.over = Infinity;
      show("done");
    }
  }

  function press(button: Button, at: number, source: string) {
    if (screen !== "play" || holding.has(source)) {
      return;
    }
    const again = [...holding.values()].includes(button);
    holding.set(source, button);
    if (again) {
      return;
    }
    const beat = now(at);
    pressedAt[button] = beat;
    if (beat < -WINDOW) {
      // Still counting in: it sounds, and counts for nothing.
      sound.play(session.engine.hero === "tank" && button === "F" ? SOUNDS.guard : SOUNDS.nock);
      return;
    }
    for (const event of session.engine.press(button, beat)) {
      take(event);
    }
  }

  function lift(source: string, at: number) {
    const button = holding.get(source);
    holding.delete(source);
    if (button && screen === "play" && ![...holding.values()].includes(button)) {
      for (const event of session.engine.release(button, now(at))) {
        take(event);
      }
    }
  }

  const down = (button: Button) => [...holding.values()].includes(button);

  /* --------------------------------- draw --------------------------------- */

  function pips(x: number, y: number, total: number, filled: number, size: number) {
    const left = Math.round(x - (total * (size + 3) - 3) / 2);
    for (let i = 0; i < total; i++) {
      rect(ctx, left + i * (size + 3), y, size, size, i < filled ? "#ffe680" : "#3d2f6b");
      frame(ctx, left + i * (size + 3) - 1, y - 1, size + 2, size + 2, "#120d1f");
    }
  }

  function draw(beat: number) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (screen === "menu") {
      const scene = compose(layout);
      backdrop(ctx, layout, scene);
      return;
    }
    const { engine, lesson, stage } = session;
    stage.draw(ctx, layout, {
      beat,
      beatMs: beatMs(),
      held: down("F"),
      arrows: engine.arrows,
    });
    const taught = coach();
    const art = icons();
    drawLane(ctx, layout.lane, {
      beat,
      icons: art,
      holds: ["F"],
      played: session.played,
      ghosts: ghostsFor(engine, taught, beat),
      bands: session.finished,
      shutUntil: engine.lockedUntil / 2,
    });
    drawPads(ctx, layout, art, { F: down("F"), J: down("J") }, pressedAt, beat, taught);
    const scene = compose(layout);
    if (beat < 0) {
      const count = Math.max(1, Math.min(4, Math.floor(beat + COUNT_IN) + 1));
      const y = layout.stage.y + 22;
      stamp(ctx, lettering(String(count), "#ffe680"), layout.stage.x + layout.stage.w / 2, y, 4);
    }
    if (lesson) {
      const x = layout.stage.x + layout.stage.w / 2;
      const y = layout.stage.y + 4;
      pips(x, y, lesson.total, lesson.index, 4);
      const step = lesson.step;
      if (step) {
        pips(x, y + 9, step.need, lesson.count, 6);
      }
      if ((beat - session.learned) * beatMs() < 1400 && beat >= session.learned) {
        stamp(ctx, ownIcon("check"), scene.hero, scene.ground - 70 * scene.zoom, scene.zoom * 2);
      }
    }
    if (listing) {
      const now = Math.max(0, Math.floor((beat + 0.25) * 2));
      drawList(ctx, list(), {
        icons: art,
        live: engine.live(now, beat),
        done: session.finished.filter((done) => beat - done.beat < 2).map(({ id }) => id),
        taught: taught?.step.goal ?? null,
      });
    }
  }

  const icons = (): Track["icons"] => {
    const { hero } = session.engine;
    return { F: buttonIcon(hero, "F"), J: buttonIcon(hero, "J"), crash: ownIcon("cymbal") };
  };
  const list = () => placeList(session.engine.patterns, layout.stage);

  function setListing(open: boolean) {
    listing = open;
    $(".combos").setAttribute("aria-pressed", String(open));
    if (screen === "play") {
      draw(manual ? clock : transport.heard(performance.now()));
    }
  }

  let last = performance.now();
  function loop(at: number) {
    requestAnimationFrame(loop);
    const gap = at - last;
    last = at;
    if (screen === "menu") {
      draw(0);
      return;
    }
    if (manual) {
      return;
    }
    // A call or an alarm took the sound away, and the beat with it.
    if (audible && !transport.running()) {
      home();
      return;
    }
    transport.sync();
    const beat = transport.heard(at);
    // Nothing to catch up on after the page was away.
    if (gap < 1000) {
      update(beat);
    }
    sound.pump(session.engine.hero, Math.min(3, Math.floor(session.chain / 2)));
    draw(beat);
  }

  /* -------------------------------- screens ------------------------------- */

  function show(next: Screen) {
    screen = next;
    document.documentElement.dataset.screen = next;
    for (const node of $$("section[data-screen]")) {
      node.hidden = node.dataset.screen !== next;
    }
    refresh();
  }

  async function play(tutorial: boolean, byHand = false) {
    const mine = ++turn;
    sound.stop();
    holding.clear();
    manual = byHand;
    if (!manual) {
      await transport.unlock();
      await sound.warm();
      if (mine !== turn) {
        return;
      }
    }
    session = prepare(tutorial);
    setListing(false);
    pressedAt.F = -Infinity;
    pressedAt.J = -Infinity;
    clock = -COUNT_IN;
    if (!manual) {
      audible = transport.running();
      transport.begin(-COUNT_IN, session.bpm, LEAD_MS);
      sound.start(-COUNT_IN);
    }
    show("play");
    measure();
    draw(-COUNT_IN);
  }

  function home() {
    turn++;
    sound.stop();
    holding.clear();
    manual = false;
    session = prepare(false);
    setListing(false);
    show("menu");
    measure();
  }

  function pictures() {
    for (const node of $$("[data-text]")) {
      picture(node, lettering(node.dataset.text!, node.dataset.color ?? "#f7efd8"));
    }
    picture($('[data-hero="tank"] i'), portrait("shield", "attack"));
    picture($('[data-hero="archer"] i'), portrait("allies", "archer.idle"));
    picture($("#dummy"), dummyPicture());
    picture($('[data-level="basic"] i'), stars(1), 2);
    picture($('[data-level="advanced"] i'), stars(3), 2);
    picture($('[data-icon="learn"]'), ownIcon("learn"), 2);
    picture($('[data-icon="list"]'), ownIcon("list"));
    for (const name of ["play", "home"] as const) {
      for (const node of $$(`[data-icon="${name}"]`)) {
        picture(node, icon(name));
      }
    }
  }

  function refresh() {
    for (const node of $$("[data-hero]")) {
      node.setAttribute("aria-pressed", String(node.dataset.hero === choice.hero));
    }
    for (const node of $$("[data-tempo]")) {
      node.setAttribute("aria-pressed", String(node.dataset.tempo === String(choice.tempo)));
    }
    for (const node of $$("[data-level]")) {
      node.setAttribute(
        "aria-pressed",
        String((node.dataset.level === "advanced") === choice.advanced),
      );
    }
    for (const node of $$(".mute")) {
      picture(node, icon(sound.muted ? "mute" : "sound"));
      node.setAttribute("aria-label", sound.muted ? "Turn sound on" : "Turn sound off");
    }
  }

  const on = (selector: string, act: (node: HTMLElement) => void) => {
    for (const node of $$(selector)) {
      node.addEventListener("click", () => {
        act(node);
        refresh();
        // So Space and Enter never press a button twice.
        node.blur();
      });
    }
  };
  on("[data-hero]", (node) => {
    choice.hero = node.dataset.hero === "archer" ? "archer" : "tank";
  });
  on("[data-tempo]", (node) => {
    choice.tempo = Number(node.dataset.tempo);
  });
  on("[data-level]", (node) => {
    choice.advanced = node.dataset.level === "advanced";
  });
  on("#learn", () => void play(true));
  on("#play", () => void play(false));
  on("#free", () => void play(false));
  on(".home", home);
  on(".combos", () => setListing(!listing));
  on(".mute", () => sound.setMuted(!sound.muted));

  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (event.button !== 0 || screen !== "play") {
      return;
    }
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * layout.width;
    const y = ((event.clientY - bounds.top) / bounds.height) * layout.height;
    const { pads, keys, width } = layout;
    if (listing) {
      const { box } = list();
      if (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) {
        setListing(false);
        return;
      }
    }
    let button: Button | null = null;
    if (keys) {
      const hit = (["F", "J"] as const).find((each) => {
        const { x: left, y: top, w, h } = pads[each];
        return x >= left && x < left + w && y >= top && y < top + h;
      });
      button = hit ?? null;
    } else if (y >= pads.F.y - 6) {
      // Thumbs are not precise: each half of the screen is a pad.
      button = x < width / 2 ? "F" : "J";
    }
    if (button) {
      // The finger stays ours if it slides off, so its lift is never lost.
      canvas.setPointerCapture(event.pointerId);
      press(button, stamped(event), `pointer ${event.pointerId}`);
    }
  });
  // Up, cancelled by the system or capture taken away: all of them are the finger leaving.
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, (event) => lift(`pointer ${event.pointerId}`, stamped(event)));
  }
  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === "Escape") {
      if (listing) {
        setListing(false);
      } else {
        home();
      }
      return;
    }
    const button = KEYS.get(event.key.toLowerCase());
    if (button && screen === "play") {
      event.preventDefault();
      press(button, stamped(event), `key ${button}`);
    }
  });
  window.addEventListener("keyup", (event) => {
    const button = KEYS.get(event.key.toLowerCase());
    if (button) {
      lift(`key ${button}`, stamped(event));
    }
  });
  const letGo = () => {
    for (const source of holding.keys()) {
      lift(source, performance.now());
    }
  };
  window.addEventListener("blur", () => {
    if (!manual) {
      letGo();
    }
  });
  for (const type of ["touchstart", "touchmove", "gesturestart", "contextmenu"]) {
    canvas.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener("visibilitychange", () => {
    // Nothing is at stake, so coming back to the menu loses nothing.
    if (document.hidden && screen !== "menu") {
      home();
    }
  });
  window.addEventListener("resize", () => {
    measure();
    draw(manual ? clock : transport.heard(performance.now()));
  });

  pictures();
  show("menu");
  measure();
  requestAnimationFrame(loop);

  /** For agents and tests. */
  return {
    async start({ tutorial = false, manual: byHand = true, ...change }: Start = {}) {
      Object.assign(choice, change);
      await play(tutorial, byHand);
    },
    /** Moves a manual clock on to a beat. */
    at(beat: number) {
      while (manual && clock < beat) {
        clock = Math.min(beat, clock + 1 / 16);
        update(clock);
      }
      if (manual) {
        draw(clock);
      }
    },
    state() {
      const { engine, lesson, events, bpm, chain } = session;
      return structuredClone({
        screen,
        beat: screen === "menu" ? 0 : now(),
        bpm,
        hero: engine.hero,
        advanced: engine.advanced,
        arrows: engine.arrows,
        held: down("F"),
        chain,
        sounds: sound.played,
        list: listing ? list() : null,
        lesson: lesson ? { index: lesson.index, count: lesson.count, done: lesson.done } : null,
        events,
        layout,
      });
    },
  };
}
