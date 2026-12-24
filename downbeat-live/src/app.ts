import { RenderTexture, Sprite, TextureSource, WebGLRenderer, Container } from "pixi.js";
import "pixi.js/unsafe-eval";
import { CALIBRATE_TAPS, createCalibration, median } from "./calibrate.ts";
import type { BossId, CoreEvent, Form, Key, KitId, Stage, View } from "./contract.ts";
import { createRun } from "./core.ts";
import type { Run, RunOptions } from "./core.ts";
import { RULES, TEMPOS } from "./data/rules.ts";
import { createPercussion, prepare } from "./percussion/percussion.js";
import { Lane, openCrash } from "./lane.ts";
import type { Coach } from "./lane.ts";
import { computeLayout } from "./layout.ts";
import { Pads } from "./pads.ts";
import { recall, remember } from "./memory.ts";
import { Painter } from "./painter.ts";
import { cardTexture, iconTexture, textTexture } from "./plates.ts";
import { createTape, losingMoment } from "./replay.ts";
import type { Clip, Input, Tape } from "./replay.ts";
import { createSound } from "./sound.ts";
import { createStage } from "./stage/stage.js";
import { createTransport } from "./transport.ts";
import { OPENINGS } from "./data/combos.ts";
import { BONE, DUSK, EMBER, GOLD, HAZE, INK, LIGHT, MINT, RED, WHITE } from "./theme.ts";
import { createMenus } from "./ui.ts";

export type Screen = "menu" | "play" | "paused" | "ready" | "result" | "calibrate";
/** lesson = the first minute. */
export type Mode = "fight" | "lesson";

export interface Choice {
  kit: KitId;
  boss: BossId;
  tempo: number;
  form: Form;
}
export interface Summary {
  won: boolean;
  /** The song ended with the boss still up, rather than on a crash. */
  stands: boolean;
  hits: number;
  misses: number;
  /** Median timing error in ms, positive when late. Null with too few notes to tell. */
  drift: number | null;
}
interface Lesson {
  /** An offence combo was finished, then a stack was built, then it stopped a crash. */
  offence: boolean;
  stacked: boolean;
  blocked: number | null;
}
export interface TestOptions extends Partial<Choice> {
  seed?: number;
  practice?: boolean;
  lesson?: boolean;
  manual?: boolean;
}

const LEAD_MS = 140;
const LAG_MS = 250;
/** Clean offence and defence bars after which the combo list thins to the one in hand. */
const KNOWN = 3;
const PICKUP = 2;
const MAX_STEP = 100;
const KEYS = { f: "guard", j: "light", k: "heavy" } as const;
const isInput = (name: string): name is keyof typeof KEYS => Object.hasOwn(KEYS, name);
/** Time to see the boss fall, or the party, before the result covers it. */
const CURTAIN_MS = 2200;
/** Beats between the block that ends the lesson and the way into the fight. */
const APPLAUSE = 2.5;
/** Beats the card after the first minute waits before the fight starts by itself. */
const READY_BEATS = 6;
/** The replay of a loss runs a little slower than the fight and rests before it starts over. */
const REPLAY_SPEED = 0.8;
const REPLAY_REST = 3;
/** A second and a half of frames is enough to tell a slow phone from one hiccup. */
const TRIAL = 90;
/** Median time between frames, in ms, above which effects are cut to get 60 a second back. */
const SLOW_GAP = 21;
const PHRASE_BARS = 4;
const isKey = (key: string): key is Key => key === "guard" || key === "light" || key === "heavy";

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
  return event.timeStamp > 0 && now - event.timeStamp < 1000 && event.timeStamp <= now
    ? event.timeStamp
    : now;
}

/** Every combo finished a few times, the solo once: the list is no longer needed. */
function knows() {
  const { offence, defence, solo } = recall().finished;
  return offence >= KNOWN && defence >= KNOWN && solo >= 1;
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
  transport.prime();
  transport.setOffset(recall().offset);
  const sound = createSound(transport, { createPercussion, prepare });
  const calibration = createCalibration(transport, sound);
  const lane = new Lane(overlay, layout);
  const pads = new Pads(overlay, layout);

  let screen: Screen = "menu";
  let choice: Choice = { kit: "shield", boss: "gate", tempo: TEMPOS[0], form: 24 };
  let mode: Mode = "fight";
  let options: RunOptions = { practice: true };
  let run: Run = createRun(options);
  let view: View = run.view();
  let stage: Stage | null = null;
  let mounted = "";
  let eventCursor = 0;
  let offsets: Array<number> = [];
  let manual = false;
  /** Set while the score rolls back in after a pause. */
  let resumeAt: number | null = null;
  let rollFrom = 0;
  /** When the fight ended, so the band can ring out. */
  let ended: number | null = null;
  /** When the card after the first minute goes on to the fight by itself. */
  let onward = Infinity;
  let endedAt = 0;
  let last = performance.now();
  let turn = 0;
  let inputs: Array<Input> = [];
  let coach: Coach | null = null;
  /** The lesson is learned by doing it: finish a combo, build a stack, let it stop a crash. */
  let lesson: Lesson = { offence: false, stacked: false, blocked: null };
  /** Crashes that still get the words in a fight: one if no stack was ever built, one after a hit. */
  let reminders = 0;
  let reminded = false;
  let practised = knows();
  let words = "";
  /** Fingers and keys holding each input down, so two of them lift once. */
  const holding = new Map<string, Key>();
  let replay: { clip: Clip; tape: Tape; cursor: number; beat: number } | null = null;
  /** When each crash could first be seen, by the 1 it lands on. For playtests. */
  let cues = new Map<number, { lane: number; windup: number | null; ward: number | null }>();
  let quality: "high" | "low" = "high";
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
      quality,
      reducedMotion: calm.matches,
    });
    if (mounted !== wanted) {
      next.destroy();
      return;
    }
    stage?.destroy();
    stage = next;
    stage.resize(layout);
    stage.reset(screen === "menu" ? pulse(last) : view);
  }

  function show(next: Screen) {
    screen = next;
    onward = Infinity;
    menus.show(next, view.beatMs);
  }

  /** Behind a menu the stage only keeps the pulse, long before any count-in. */
  function pulse(now: number): View {
    return { ...view, beat: now / view.beatMs - 1e6, phase: "count" };
  }

  function idle() {
    sound.stop();
    manual = false;
    resumeAt = null;
    run = createRun({ ...choice, bpm: choice.tempo, practice: true });
    view = run.view();
    replay = null;
    eventCursor = 0;
    lane.reset();
    pads.reset();
    stage?.reset(pulse(last));
    show("menu");
  }

  function prepareRun(change: Partial<RunOptions>) {
    options = { ...choice, bpm: choice.tempo, ...change };
    if (mode === "lesson") {
      // Slow, whatever the menu says.
      options = { ...options, lesson: true, practice: true, bpm: TEMPOS[0] };
    }
    // A press made in time still counts when a slow frame hands it over late.
    options = { ...options, lag: LAG_MS / (60_000 / (options.bpm ?? TEMPOS[0])) };
    run = createRun(options);
    view = run.view();
    eventCursor = 0;
    offsets = [];
    inputs = [];
    coach = null;
    lesson = { offence: false, stacked: false, blocked: null };
    reminders = mode === "fight" && !recall().guarded ? 1 : 0;
    reminded = false;
    holding.clear();
    words = "";
    replay = null;
    cues = new Map();
    resumeAt = null;
    ended = null;
    menus.mode(mode);
    lane.reset();
    pads.reset();
    stage?.reset(view);
  }

  /** Finishes the drums a slice at a time, so a quick Play does not freeze the screen. */
  async function warmUp(kit: KitId) {
    while (!sound.warm(kit)) {
      await new Promise((resolve) => {
        setTimeout(resolve);
      });
    }
  }

  async function play(next: Mode) {
    const mine = ++turn;
    sound.stop();
    await Promise.all([transport.unlock(), mount(choice), warmUp(choice.kit)]);
    if (mine !== turn) {
      return;
    }
    mode = next;
    const seed = Math.floor(Math.random() * 2 ** 32);
    prepareRun({ seed });
    sound.load(view, seed);
    transport.begin(view.beat, view.bpm, LEAD_MS);
    sound.start(view.beat);
    show("play");
  }

  function pause() {
    if (screen !== "play" || manual || ended !== null) {
      return;
    }
    turn++;
    resumeAt = null;
    letGo();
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

  /** What to point at now, and the few words that go with it. */
  function teach() {
    const crash = openCrash(view);
    const open = view.bars.find(({ chosen, start }) => !chosen && start > view.beat - 0.25);
    const short = crash ? crash.size > view.stacks.now : false;
    coach = null;
    words = "";
    if (mode === "lesson") {
      if (lesson.blocked === null && open) {
        if (!lesson.offence) {
          coach = { beat: open.start, keys: ["light"] };
          words = "Light on 1";
        } else if (!lesson.stacked) {
          coach = { beat: open.start, keys: ["guard"] };
          words = "Hold guard";
        }
      }
      const bar = view.bars.find(({ index }) => index === view.bar);
      if (!lesson.stacked && bar?.chosen && bar.combo === "defence") {
        words = view.held ? "Tap light" : "Hold guard";
      }
    } else if (
      reminders > 0 &&
      !view.held &&
      crash &&
      short &&
      open &&
      crash.beat - open.start <= 8
    ) {
      coach = { beat: open.start, keys: ["guard"] };
      words = "Hold guard";
    }
    menus.say(words);
  }

  /** Follows what the player has shown they can do. */
  function learn(event: CoreEvent) {
    if (event.type === "hit" && event.actor === "tank" && event.key === "heavy") {
      lesson.offence = true;
    } else if (event.type === "stack" && event.why === "earned") {
      lesson.stacked = true;
      reminders = 0;
      if (!manual) {
        remember({ guarded: true });
      }
    } else if (event.type === "clean" && !manual) {
      const { finished } = recall();
      remember({ finished: { ...finished, [event.combo]: finished[event.combo] + 1 } });
      practised = knows();
    } else if (event.type === "block" && event.actor === "tank") {
      // A block ends the first minute only once the offence combo has been played too.
      if (lesson.offence) {
        lesson.blocked ??= event.beat;
      }
    } else if (event.type === "stack" && event.why !== "earned" && event.now === 0) {
      lesson.stacked = false;
    } else if (event.type === "impact" && mode === "fight") {
      reminders = reminded ? 0 : 1;
      reminded = true;
    }
  }

  function graduate() {
    turn++;
    remember({ learned: true });
    sound.stop();
    stage?.reset(pulse(last));
    show("ready");
    onward = performance.now() + READY_BEATS * view.beatMs;
  }

  function finish() {
    turn++;
    const clip = losingMoment(run.events);
    if (clip) {
      rewind(clip);
    }
    const drift = offsets.length >= 12 ? Math.round(median(offsets)) : null;
    const lost = run.events.at(-1);
    menus.result({
      won: view.phase === "won",
      stands: lost?.type === "lost" && lost.why === "outlasted",
      hits: view.hits,
      misses: view.misses,
      drift,
    });
    show("result");
  }

  function drain() {
    for (; eventCursor < run.events.length; eventCursor++) {
      const event: CoreEvent = run.events[eventCursor];
      if (event.type === "armed") {
        offsets.push(event.offset * view.beatMs);
      }
      learn(event);
      stage?.event(event, view);
      lane.event(event);
      pads.event(event);
      if (!manual) {
        sound.event(event, view);
      }
    }
  }

  function press(key: Key, beat: number, down = true) {
    const now = view.beat;
    let accepted = true;
    if (down) {
      accepted = run.press(key, beat);
    } else {
      run.release(key, beat);
    }
    inputs.push({ beat, now, key, down, accepted });
    view = run.view();
    drain();
    return accepted;
  }

  /** A finger or key came up. The input is released when the last one holding it has. */
  function lift(source: string, at: number) {
    const key = holding.get(source);
    if (!key) {
      return;
    }
    holding.delete(source);
    if (screen === "play" && !manual && ended === null && ![...holding.values()].includes(key)) {
      press(key, transport.heard(at), false);
    }
  }

  /** Pause, a lost window or a new screen: no hand counts as down any more. */
  function letGo() {
    holding.clear();
    if (view.held) {
      press("guard", view.beat, false);
    }
  }

  function strike(key: Key, at: number, source: string) {
    if (screen === "calibrate") {
      if (calibration.tap(at) >= CALIBRATE_TAPS) {
        transport.setOffset(calibration.result());
        remember({ offset: transport.offset });
        menus.calibrated(transport.offset);
      } else {
        menus.tapped(calibration.count);
      }
      return;
    }
    const beat = transport.heard(at);
    if (screen !== "play") {
      return;
    }
    if (ended !== null) {
      pads.touch(key);
      return;
    }
    const rolling = resumeAt !== null && beat < resumeAt - RULES.windows.early;
    holding.set(source, key);
    if (!manual) {
      if (rolling) {
        pads.touch(key);
      } else {
        press(key, beat);
      }
    }
  }

  /** Notes when each warning reached the screen. */
  function witness(seen: View) {
    const { crash, start } = seen.phrase;
    const { w, x, hitX, beatW } = layout.lane;
    if (!crash || seen.beat < crash.from - (x + w - hitX) / beatW || seen.beat < start) {
      return;
    }
    const cue = cues.get(crash.beat) ?? { lane: seen.beat, windup: null, ward: null };
    if (crash.state === "winding") {
      cue.windup ??= seen.beat;
    }
    if (seen.warded) {
      cue.ward ??= seen.beat;
    }
    cues.set(crash.beat, cue);
  }

  /** The few words, over the hit line where the eyes are and clear of the bars above the lane. */
  function prompt(said: string) {
    const { hitX, y } = layout.lane;
    const texture = textTexture(said.toUpperCase(), "#f7efd8");
    const left = hitX - 11;
    const top = y - (layout.orientation === "portrait" ? layout.cards.h + 35 : 28);
    overlay.rect(left, top, texture.width * 2 + 6, 21, INK, 0.92);
    overlay.image(texture, left + 3 + texture.width, top + 11, { scale: 2 });
  }

  /** An empty bar is an order: strike together on the last 1, which wears the same bolts on the lane. */
  function finisher(beat: number) {
    if (!stage) {
      return;
    }
    const { x, y, w } = stage.bossBar;
    const middle = x + w / 2;
    const beating = 1 - (((beat % 1) + 1) % 1);
    overlay.rect(x - 1, y - 4, w + 2, 12, INK);
    overlay.rect(x, y - 3, w, 10, GOLD);
    overlay.rect(x, y - 3, w, 10, WHITE, beating * 0.6);
    const word = textTexture("FINISH", "#fffbe8");
    overlay.image(word, middle, y + 2);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const left = middle + side * (word.width / 2 + 9 + i * 10);
        overlay.image(iconTexture("signFill"), left, y + 2, { tint: INK });
      }
    }
  }

  /** One mark per phrase, filling as the song goes. The last one warns while the boss still stands. */
  function song(shown: View, beat: number) {
    if (!stage || shown.practice) {
      return;
    }
    const { x, y, w } = stage.bossBar;
    const count = shown.form / PHRASE_BARS;
    const { index, start, end } = shown.phrase;
    const done = Math.max(0, Math.min(1, (beat - start) / (end - start)));
    const step = (w - 10) / count;
    const top = y + 11;
    for (let i = 0; i < count; i++) {
      const left = Math.round(x + i * step);
      const wide = Math.round(x + (i + 1) * step) - left - 2;
      const late = i === count - 1 && index === i && shown.bossHp.now > 0;
      const tint = late ? (((beat % 1) + 1) % 1 < 0.5 ? RED : EMBER) : BONE;
      overlay.rect(left - 1, top - 1, wide + 2, 6, INK);
      overlay.rect(left, top, wide, 4, DUSK);
      overlay.rect(left, top, wide * (i < index ? 1 : i > index ? 0 : done), 4, tint);
    }
    const tint = index === count - 1 ? LIGHT : HAZE;
    overlay.image(iconTexture("signFill"), x + w - 4, top + 2, { tint });
  }

  /**
   * The coming crash, big, over the boss: a mark for each pip, teal where a stack will take it, what
   * that adds up to, and a block for each bar left to answer it.
   */
  function threat(shown: View) {
    if (!stage || (shown.practice && mode !== "lesson")) {
      return;
    }
    const crash = [shown.phrase.crash, shown.next?.crash].find(
      (each) => each && (each.state === "waiting" || each.state === "winding"),
    );
    if (!crash) {
      return;
    }
    const { fight, orientation } = layout;
    const size = orientation === "portrait" ? 4 : 3;
    const apart = size * 7 + 3;
    const short = crash.dome ? 0 : Math.max(0, crash.size - shown.stacks.now);
    const bars = Math.max(1, Math.ceil((crash.beat - Math.max(0, shown.beat)) / 4));
    const urgent = bars <= 1 && short > 0;
    const beating = ((shown.beat % 1) + 1) % 1 < 0.5;
    const wide = Math.max(crash.size * apart + 6, 62);
    const boss = stage.anchor("boss");
    // Over the boss's head on a tall screen; on a wide one there is no room there, so beside him,
    // under his health and clear of the pause button.
    const tall = orientation === "portrait";
    const edge = fight.x + fight.w - wide / 2 - 2;
    const middle = Math.round(
      tall ? Math.min(edge, Math.max(fight.x + wide / 2 + 2, boss.x)) : edge,
    );
    const top = Math.round(
      tall ? Math.max(stage.bossBar.y + 10, boss.y - 88) : layout.pause.y + layout.pause.h + 2,
    );
    overlay.rect(middle - wide / 2, top, wide, size * 7 + 24, INK, 0.82);
    if (urgent && beating) {
      overlay.frame(middle - wide / 2, top, wide, size * 7 + 24, RED);
    }
    const row = top + 3 + (size * 7) / 2;
    for (let i = 0; i < crash.size; i++) {
      const x = middle + (i - (crash.size - 1) / 2) * apart;
      const stopped = crash.dome || i < shown.stacks.now;
      overlay.image(iconTexture(stopped ? "stack" : "pip"), x, row, {
        scale: size,
        tint: crash.dome ? MINT : WHITE,
        alpha: crash.dome ? 0.45 : 1,
      });
    }
    if (crash.dome) {
      overlay.image(iconTexture("dome"), middle, row, { scale: size + 1, tint: MINT });
    }
    const word = crash.dome ? "DOME" : short ? `NEED ${short}` : "BLOCKED";
    const color = crash.dome ? "#9fffe0" : short ? "#ff6a6a" : "#9fffe0";
    overlay.image(textTexture(word, color), middle, top + size * 7 + 11);
    const count = Math.min(bars, 4);
    for (let i = 0; i < count; i++) {
      const x = middle + (i - (count - 1) / 2) * 12;
      overlay.rect(x - 5, top + size * 7 + 18, 10, 4, urgent ? RED : BONE);
    }
  }

  /** The weapon's combos, small, with the one being played lit. */
  function combos(shown: View) {
    const { cards, orientation } = layout;
    const bar = shown.bars.find(({ index }) => index === shown.bar);
    const tall = orientation === "portrait";
    // A row on a tall screen; on a wide one a column, filled from the bottom.
    let x = cards.x + 2;
    let bottom = cards.y + cards.h - 1;
    if (tall) {
      overlay.rect(0, cards.y, layout.width, cards.h, INK);
    }
    // Once each has been finished a few times, only the one in hand stays.
    const playing = bar?.combo ?? "offence";
    const listed = practised ? [playing] : tall ? OPENINGS : OPENINGS.toReversed();
    for (const id of listed) {
      const texture = cardTexture(shown.kit, id);
      const lit = bar?.chosen && bar.combo === id && shown.beat >= 0;
      const ready = id !== "solo" || shown.solo.ready || shown.solo.playing;
      const left = tall ? x : cards.x + Math.round((cards.w - texture.width) / 2);
      const top = bottom - texture.height;
      overlay.rect(left, top, texture.width + 1, texture.height, INK, 0.72);
      if (lit) {
        overlay.frame(left - 1, top - 1, texture.width + 3, texture.height + 2, LIGHT);
      }
      overlay.image(texture, left + texture.width / 2, top + texture.height / 2, {
        alpha: practised ? 0.5 : lit ? 1 : ready ? 0.75 : 0.35,
      });
      if (tall) {
        x += texture.width + 3;
      } else {
        bottom = top - 3;
      }
    }
  }

  function draw(shown: View, beat: number) {
    if (stage) {
      renderer.render({ container: stage.view, target, clear: true });
    }
    overlay.begin();
    if (screen === "play" || screen === "paused") {
      witness(shown);
      const counting = mode === "lesson" && !lesson.offence && shown.beat < 4;
      threat(shown);
      combos(shown);
      lane.draw(shown, beat, { coach, counting });
      pads.draw(shown, beat, coach);
      if (words) {
        prompt(words);
      }
      song(shown, beat);
    } else if (replay) {
      threat(shown);
      song(shown, beat);
      lane.draw(shown, beat, { coach: replay.clip.coach });
      pads.draw(shown, beat, replay.clip.coach);
      const { lane: strip } = layout;
      if (performance.now() % 1000 < 650) {
        overlay.rect(strip.x + strip.w - 24, strip.y + 5, 22, 14, INK, 0.9);
        overlay.image(iconTexture("rewind"), strip.x + strip.w - 13, strip.y + 12);
      }
    }
    if (
      shown.bossHp.reeling &&
      shown.phase === "playing" &&
      (screen === "play" || screen === "paused")
    ) {
      finisher(beat);
    }
    overlay.end();
    renderer.render(root);
  }

  function paint(shown: View, beat: number, dt: number) {
    const over = shown.phase === "won" || shown.phase === "lost";
    stage?.update(over ? { ...shown, beat } : shown, dt);
    lane.age(dt);
    pads.age(dt);
    draw(shown, beat);
  }

  function rewind(clip: Clip) {
    const tape = createTape(options, inputs);
    tape.advance(clip.from);
    const { run: again } = tape;
    replay = { clip, tape, cursor: again.events.length, beat: clip.from };
    lane.reset();
    pads.reset();
    stage?.reset(again.view());
  }

  function playBack(show: NonNullable<typeof replay>, dt: number) {
    const { clip, tape } = show;
    show.beat += (dt / view.beatMs) * REPLAY_SPEED;
    if (show.beat > clip.to + REPLAY_REST) {
      rewind(clip);
      return;
    }
    const beat = Math.min(show.beat, clip.to);
    tape.advance(beat);
    const shown = tape.run.view();
    for (; show.cursor < tape.run.events.length; show.cursor++) {
      const event = tape.run.events[show.cursor];
      stage?.event(event, shown);
      lane.event(event);
      pads.event(event);
    }
    paint(shown, beat, dt);
  }

  /** Move the fight to a beat. */
  function advance(beat: number) {
    run.advance(beat);
    view = run.view();
    drain();
    teach();
  }

  /** Fewer effects for the rest of the visit when the phone cannot hold 60 frames a second. */
  function pace() {
    if (quality === "low" || gaps.length < TRIAL || gaps.length % 30) {
      return;
    }
    if (quantile(sorted(gaps.slice(-TRIAL)), 0.5) > SLOW_GAP) {
      quality = "low";
      stage?.configure({ quality });
    }
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    const gap = now - last;
    const dt = Math.min(MAX_STEP, Math.max(0, gap));
    last = now;
    if (manual && !replay) {
      return;
    }
    const began = performance.now();
    transport.sync();
    if (screen === "play") {
      const heard = transport.heard(now);
      if (resumeAt !== null && heard >= resumeAt) {
        resumeAt = null;
      }
      if (ended !== null) {
        paint(view, ended + (now - endedAt) / view.beatMs, dt);
        if (now - endedAt > CURTAIN_MS) {
          finish();
        }
      } else if (resumeAt === null) {
        advance(heard);
        paint(view, view.beat, dt);
        if (lesson.blocked !== null && mode === "lesson" && heard > lesson.blocked + APPLAUSE) {
          graduate();
        } else if (view.phase === "won" || view.phase === "lost") {
          ended = view.beat;
          endedAt = now;
        }
      } else {
        const settle = Math.max(0, Math.min(1, (heard - rollFrom) * 2));
        paint(view, view.beat + (heard - view.beat) * settle, dt);
      }
      if (ended === null && screen === "play") {
        sound.pump(view);
      }
      if (transport.context && !transport.running() && screen === "play") {
        pause();
      }
    } else if (screen === "paused") {
      paint(view, view.beat, 0);
    } else if (replay) {
      playBack(replay, dt);
    } else {
      if (screen === "calibrate") {
        calibration.pump();
      } else if (screen === "menu" || screen === "ready") {
        view = pulse(now);
        sound.warm(choice.kit);
      }
      paint(view, view.beat, dt);
      if (now > onward) {
        onward = Infinity;
        void play("fight");
      }
    }
    if (screen === "play") {
      spent.push(performance.now() - began);
      gaps.push(gap);
      if (spent.length > 4000) {
        spent.shift();
        gaps.shift();
      }
      pace();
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
    learned: () => recall().learned,
    again: () => play(mode),
    home: idle,
    muted: () => sound.muted,
    mute() {
      sound.setMuted(!sound.muted);
    },
    offset: () => transport.offset,
    setOffset(ms) {
      transport.setOffset(ms);
      remember({ offset: ms });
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
    tap: (at) => strike("light", at, "tap"),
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
      // The finger stays ours if it slides off, so its lift is never lost.
      canvas.setPointerCapture(event.pointerId);
      strike(key, stamp(event), `pointer ${event.pointerId}`);
    }
  });
  // Up, cancelled by the system or capture taken away: all of them are the finger leaving.
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, (event) => lift(`pointer ${event.pointerId}`, stamp(event)));
  }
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
    const name = event.key.toLowerCase();
    const key = isInput(name) ? KEYS[name] : null;
    if (screen === "calibrate" && (name === " " || key)) {
      event.preventDefault();
      strike("light", stamp(event), `key ${name}`);
    } else if (screen === "play" && key) {
      event.preventDefault();
      strike(key, stamp(event), `key ${name}`);
    }
  });
  window.addEventListener("keyup", (event) => lift(`key ${event.key.toLowerCase()}`, stamp(event)));
  window.addEventListener("blur", () => {
    if (screen === "play" && !manual) {
      letGo();
    }
  });
  for (const type of ["touchstart", "touchmove", "gesturestart", "contextmenu"]) {
    canvas.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener("visibilitychange", () => {
    if (screen === "ready") {
      // Nobody watched the card while the page was away.
      show("ready");
      onward = performance.now() + READY_BEATS * view.beatMs;
    }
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
      paint(view, view.beat, 0);
    }
  });
  calm.addEventListener("change", () => stage?.configure({ reducedMotion: calm.matches }));

  fit();
  await mount(choice);
  show("menu");
  requestAnimationFrame(frame);

  /** For agents and tests. Manual mode is silent and only moves on step(). */
  const playtest = {
    async reset(test: TestOptions = {}) {
      turn++;
      sound.stop();
      const { seed = 42, practice, lesson: learn = false, manual: byHand = true } = test;
      const { kit, boss, tempo, form } = { ...choice, ...test };
      choice = { kit, boss, tempo, form };
      manual = byHand;
      await mount(choice);
      mode = learn ? "lesson" : "fight";
      prepareRun({ seed, practice });
      if (!manual) {
        await transport.unlock();
        sound.load(view, seed);
        transport.begin(view.beat, view.bpm, LEAD_MS);
        sound.start(view.beat);
      }
      show("play");
      paint(view, view.beat, 0);
      return playtest.state();
    },
    step(ms: number) {
      for (let rest = ms; manual && rest > 0; rest -= 16) {
        const dt = Math.min(16, rest);
        advance(view.beat + dt / view.beatMs);
        stage?.update(view, dt);
        lane.age(dt);
        pads.age(dt);
      }
      draw(view, view.beat);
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
      paint(view, view.beat, 0);
      return accepted;
    },
    release(key: string) {
      const name = key.toLowerCase();
      if (isKey(name) && screen === "play") {
        press(name, manual ? view.beat : transport.heard(performance.now()), false);
        paint(view, view.beat, 0);
      }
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
        /** Every crash so far: when it was first on screen, and when its 1 could be played. */
        cues: [...cues].map(([one, { lane: seen, windup, ward }]) => ({
          one: ms(one),
          lane: ms(seen),
          windup: windup === null ? null : ms(windup),
          ward: ward === null ? null : ms(ward),
          opens: ms(one - RULES.windows.early),
          closes: ms(one + RULES.windows.late),
        })),
      });
    },
    /** Script time and time between frames during live play, in ms. */
    timing(clear = false) {
      const timing = {
        frames: spent.length,
        work: spread(sorted(spent)),
        gap: spread(sorted(gaps)),
        quality,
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
