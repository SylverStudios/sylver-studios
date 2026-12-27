/** Screens, input and the loop. The sound clock says what beat it is, as in the main game. */
import { icon } from "../../downbeat-live/src/art.ts";
import { createTransport } from "../../downbeat-live/src/transport.ts";
import { loadArt, ownIcon, portrait } from "./art.ts";
import type { Button, Hero } from "./combos.ts";
import { COMBOS, INTROS, SOUNDS } from "./combos.ts";
import { BACK } from "./embed.ts";
import { createEngine, WINDOW } from "./engine.ts";
import type { Engine, GameEvent } from "./engine.ts";
import { canvasBrush, frame, rect, stamp } from "./draw.ts";
import type { Environment } from "./environment.ts";
import { ENVIRONMENTS } from "./environments/index.ts";
import { ghostsFor } from "./ghosts.ts";
import { lettering, LIGHT, WHITE } from "./groove/brush.ts";
import { countAt, demo, drawCountdown, drawIntro, LEAD, showing } from "./groove/intro.ts";
import { across, drawLane } from "./groove/lane.ts";
import { drawList, listIcon, placeList } from "./groove/list.ts";
import { createRewards } from "./groove/rewards.ts";
import type { Rewards } from "./groove/rewards.ts";
import { computeLayout } from "./layout.ts";
import type { Layout } from "./layout.ts";
import { createLesson } from "./lesson.ts";
import type { Lesson } from "./lesson.ts";
import { drawPads } from "./pads.ts";
import { coloursOf, MISSED, score } from "./score.ts";
import { COLOUR, entryOf, signsFor, strikeEntry } from "./signs.ts";
import { createSound } from "./sound.ts";
import { compose, createStage, targetAt } from "./stage.ts";
import type { Stage } from "./stage.ts";

export type Screen = "menu" | "play" | "done";
export interface Choice {
  hero: Hero;
  tempo: number;
  advanced: boolean;
}
export interface Start extends Partial<Choice> {
  tutorial?: boolean;
  /** Another place to play in, by its id. The menu does not offer this. */
  environment?: string;
  /** Silent clock, moved by `at()`. */
  manual?: boolean;
}

/** The tutorial is its own introduction, so it only counts. */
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

interface Played {
  button: Button;
  beat: number;
  /** When the button came up, for a hold. */
  until: number | null;
  ok: boolean;
  perfect: boolean;
}
/** A finished combo, from its first tick. */
interface Band {
  id: string;
  start: number;
  length: number;
  beat: number;
  crash: boolean;
  colour: string;
  /** The combo that set it up, and what that added. */
  from: string | null;
  extra: number;
  /** The mix bonus it was finished with. */
  mix: number;
  bonus: number;
}
/** The layers the room shows: a change waits for its bar line, then takes half a beat. */
interface Light {
  at: number;
  level: number;
  before: number;
  /** The last bar line a layer arrived on. */
  rose: number;
}

interface Session {
  /** The beat the run opens on. */
  from: number;
  engine: Engine;
  lesson: Lesson | null;
  stage: Stage;
  bpm: number;
  played: Array<Played>;
  finished: Array<Band>;
  events: Array<GameEvent>;
  rewards: Rewards;
  light: Light;
  coachFrom: number;
  /** When the last tutorial idea was learned, and when the whole tutorial was. */
  learned: number;
  over: number;
}

/** Tells the page this one is inside that the player is done. */
const back = () => window.parent.postMessage(BACK, "*");

/** `usual` is the environment the game opens in: swap it to play the Groove somewhere else. */
export async function createApp(canvas: HTMLCanvasElement, usual: Environment = ENVIRONMENTS[0]) {
  await loadArt();
  const ctx = canvas.getContext("2d")!;
  const brush = canvasBrush(ctx);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const coarse = matchMedia("(pointer: coarse)");
  const probe = $("#safe");
  const transport = createTransport();
  let place = usual;
  const sound = createSound(transport, place.song);

  let screen: Screen = "menu";
  const choice: Choice = { hero: "tank", tempo: place.tempos[0], advanced: false };
  let session = prepare(false);
  let layout: Layout;
  let manual = false;
  let clock = session.from;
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
      from: tutorial ? -COUNT_IN : LEAD,
      engine: createEngine({ hero, advanced: advanced && !tutorial }),
      lesson: tutorial ? createLesson(hero) : null,
      stage: createStage(hero, place, calm.matches),
      // The tutorial is slow, whatever the menu says.
      bpm: tutorial ? place.tempos[0] : tempo,
      played: [],
      finished: [],
      events: [],
      rewards: createRewards(),
      light: { at: 0, level: 0, before: 0, rose: -Infinity },
      coachFrom: 0,
      learned: -Infinity,
      over: Infinity,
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

  /** A finished combo: what it is worth in the mix, and everything that shows and sounds it. */
  function finish(event: Extract<GameEvent, { type: "combo" }>) {
    const { id, start, length, beat, size, from, extra } = event;
    const reward = score(session.rewards, event)!;
    const { mix, bonus } = reward;
    session.stage.combo(event, reward);
    sound.answer(event, soundAt(beat, Math.round(beat * 2)), mix);
    session.finished.push({
      id,
      start,
      length,
      beat,
      crash: size === "crash",
      colour: COMBOS.find((combo) => combo.id === id)!.colour,
      from,
      extra,
      mix,
      bonus,
    });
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
          ok: !MISSED.has(kind),
          perfect: grade === "perfect",
        });
      }
      score(session.rewards, event);
    } else if (event.type === "combo") {
      finish(event);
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
    const settled = manual ? beat : beat - LAG;
    for (const event of session.engine.advance(settled)) {
      take(event);
    }
    for (const { at, level, before } of session.rewards.advance(settled)) {
      const { rose } = session.light;
      session.light = { at, level, before, rose: level > before ? at : rose };
      sound.setLevel(level, at);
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

  /** The layers the room is lit for, in between while one arrives or leaves. */
  function lit(beat: number) {
    const { at, level, before } = session.light;
    return before + (level - before) * Math.max(0, Math.min(1, (beat - at) * 2));
  }

  const ghosts = (beat: number) => ghostsFor(session.engine, coach(), beat);

  /* --------------------------------- draw --------------------------------- */

  function pips(x: number, y: number, total: number, filled: number, size: number) {
    const left = Math.round(x - (total * (size + 3) - 3) / 2);
    for (let i = 0; i < total; i++) {
      rect(ctx, left + i * (size + 3), y, size, size, i < filled ? "#ffe680" : "#3d2f6b");
      frame(ctx, left + i * (size + 3) - 1, y - 1, size + 2, size + 2, "#120d1f");
    }
  }

  /** The pattern shown before the count. */
  function intro() {
    const { hero, patterns } = session.engine;
    return patterns
      .filter(({ combo }) => combo.id === INTROS[hero])
      .map((pattern) => entryOf(hero, pattern));
  }

  const opening = (beat: number) => (session.from === LEAD && showing(beat) ? intro() : []);

  function drawTrack(beat: number) {
    const { engine } = session;
    const signs = signsFor(engine.hero);
    const { lane } = layout;
    const at = (when: number) => across(lane, beat, when);
    drawLane(brush, lane, {
      beat,
      // Finished combos light the stretch of lane they were played over.
      under: () => {
        for (const band of session.finished) {
          const from = Math.max(lane.x, at(band.start / 2) - 8);
          const to = Math.min(lane.x + lane.w, at((band.start + band.length) / 2) - 9);
          const fresh = Math.max(0, 1 - (beat - band.beat) / 2);
          const { colour } = band;
          brush.rect(from, lane.y + 1, to - from, lane.h - 2, colour, 0.07 + fresh * 0.25);
          brush.rect(from, lane.y + lane.h - 3, to - from, 2, colour, 0.9);
          if (band.from) {
            // Set up: a gold edge, and two links of a chain where it joins the one before.
            brush.rect(from, lane.y + 1, to - from, 2, LIGHT, 0.9);
            const joint = at(band.start / 2) - 9;
            if (joint > lane.x + 6 && joint < lane.x + lane.w - 6) {
              for (const left of [joint - 6, joint - 1]) {
                frame(ctx, left, lane.y + 4, 8, 5, LIGHT);
              }
            }
          }
          if (band.crash && to > lane.x && to < lane.x + lane.w) {
            brush.image(ownIcon("cymbal"), to - 8, lane.y + 7, 1, 0.9);
          }
        }
      },
      holds: session.played
        .filter((note) => note.ok && note.button === "F")
        .map((note) => ({
          from: note.beat,
          to: note.until ?? beat,
          colour: COLOUR.F,
          alpha: note.until === null ? 0.95 : 0.55,
        })),
      // Where both are offered on one beat, F is on the left.
      ghosts: ghosts(beat)
        .toSorted((a, b) => a.button.localeCompare(b.button))
        .map(({ button, tick, until, alpha, glow }) => ({
          ...signs[button],
          beat: tick / 2,
          until: until / 2,
          alpha,
          // Pulsing with the half beats.
          glow: glow ? 1 - ((((beat * 2) % 1) + 1) % 1) * 0.8 : undefined,
        })),
      notes: session.played.map((note) => ({
        ...signs[note.button],
        beat: note.beat,
        ok: note.ok,
      })),
      // A ring opening out from a press that was spot on.
      over: () => {
        for (const note of session.played) {
          const left = at(note.beat);
          if (note.ok && note.perfect && beat - note.beat < 0.6 && left > lane.x) {
            const grow = Math.round((beat - note.beat) * 7);
            const size = 17 + grow * 2;
            frame(ctx, left - 8 - grow, lane.row - 8 - grow, size, size, WHITE, 0.8);
          }
        }
      },
      shutUntil: engine.lockedUntil / 2,
      // No numbers along the top: the bar and beat lines say enough.
      countFrom: Infinity,
    });
  }

  function draw(beat: number) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (screen === "menu") {
      place.backdrop(ctx, layout, compose(layout));
      rect(ctx, 0, 0, layout.width, layout.height, "#120d1f", 0.3);
      return;
    }
    const { engine, lesson, stage } = session;
    stage.draw(ctx, layout, {
      beat,
      beatMs: beatMs(),
      held: down("F"),
      arrows: engine.arrows,
      level: lit(beat),
      rose: session.light.rose,
      mix: session.rewards.mix,
      colours: coloursOf(session.rewards.recent),
    });
    const taught = coach();
    drawTrack(beat);
    const held = { F: down("F"), J: down("J") };
    drawPads(ctx, layout, signsFor(engine.hero), held, pressedAt, beat, taught);
    const scene = compose(layout);
    const shown = opening(beat);
    if (shown.length > 0) {
      drawIntro(brush, layout.stage, shown, beat);
    }
    drawCountdown(brush, layout.stage.x + layout.stage.w / 2, layout.stage.y + 30, beat);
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
      // What has been played of a combo under way lights up.
      const under = engine
        .live(now, beat)
        .filter(({ done }) => done.some(Boolean))
        .map(({ pattern, done }): [string, Array<boolean>] => [pattern.combo.id, done]);
      drawList(brush, list(), {
        played: new Map(under),
        done: session.finished.filter((done) => beat - done.beat < 2).map(({ id }) => id),
        taught: taught?.step.goal ?? null,
      });
    }
  }

  function list() {
    const { hero, patterns } = session.engine;
    const entries = patterns.map((pattern) => entryOf(hero, pattern));
    return placeList([...strikeEntry(hero), ...entries], layout.stage);
  }

  /** The open list without its pictures, for tests. */
  function listed() {
    const { box, entries } = list();
    const cells = entries.map(({ entry: { id, name }, x, y, w, h }) => ({ id, name, x, y, w, h }));
    return { box, entries: cells };
  }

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
    sound.pump();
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
    sound.use(place.song);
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
    clock = session.from;
    if (!manual) {
      audible = transport.running();
      transport.begin(session.from, session.bpm, LEAD_MS);
      sound.start(session.from, session.from === LEAD ? demo(intro()) : []);
    }
    show("play");
    measure();
    draw(session.from);
  }

  function home() {
    turn++;
    sound.stop();
    holding.clear();
    manual = false;
    move(usual);
    session = prepare(false);
    setListing(false);
    show("menu");
    measure();
  }

  /** Takes the game to another environment, at one of its tempos. */
  function move(next: Environment) {
    place = next;
    if (!place.tempos.includes(choice.tempo)) {
      choice.tempo = place.tempos[0];
    }
  }

  /** The menu's tempo buttons are the environment's. */
  function tempoButtons() {
    $(".tempos").replaceChildren(
      ...usual.tempos.map((tempo) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.tempo = String(tempo);
        button.setAttribute("aria-label", `${tempo} beats per minute`);
        const label = document.createElement("i");
        label.dataset.text = String(tempo);
        button.append(label);
        return button;
      }),
    );
  }

  function pictures() {
    for (const node of $$("[data-text]")) {
      picture(node, lettering(node.dataset.text!, node.dataset.color ?? "#f7efd8"));
    }
    picture($('[data-hero="tank"] i'), portrait("shield", "attack"));
    picture($('[data-hero="archer"] i'), portrait("allies", "archer.idle"));
    picture($("#mascot"), usual.target.picture());
    picture($('[data-level="basic"] i'), stars(1), 2);
    picture($('[data-level="advanced"] i'), stars(3), 2);
    picture($('[data-icon="learn"]'), ownIcon("learn"), 2);
    picture($('[data-icon="list"]'), listIcon());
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

  tempoButtons();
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
  const embedded = document.documentElement.dataset.embedded !== undefined;
  on(".exit", back);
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
      } else if (screen === "menu" && embedded) {
        back();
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
    async start({ tutorial = false, manual: byHand = true, environment, ...change }: Start = {}) {
      move(ENVIRONMENTS.find(({ id }) => id === environment) ?? usual);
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
      const { engine, lesson, events, bpm, rewards, finished } = session;
      const beat = screen === "menu" ? 0 : now();
      return structuredClone({
        screen,
        beat,
        bpm,
        hero: engine.hero,
        advanced: engine.advanced,
        arrows: engine.arrows,
        held: down("F"),
        environment: place.id,
        /** Layers over the drums: what is owed, what the band plays and how lit the room is. */
        level: rewards.level,
        band: sound.level,
        lit: lit(beat),
        groove: rewards.groove,
        mix: rewards.mix,
        finished,
        target: targetAt(place.target, beat),
        glowing: ghosts(beat)
          .filter(({ glow }) => glow)
          .map(({ button, tick }) => [button, tick]),
        sounds: sound.played,
        list: listing ? listed() : null,
        intro: screen === "play" ? opening(now()).map(({ id }) => id) : [],
        count: screen === "play" ? countAt(now()) : null,
        lesson: lesson ? { index: lesson.index, count: lesson.count, done: lesson.done } : null,
        events,
        layout,
      });
    },
  };
}
