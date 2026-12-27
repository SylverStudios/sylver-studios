import { RenderTexture, Sprite, TextureSource, WebGLRenderer, Container } from "pixi.js";
import "pixi.js/unsafe-eval";
import {
  countAt,
  demo,
  drawCountdown,
  drawIntro,
  LEAD,
  showing,
} from "../../downbeat-training/src/groove/intro.ts";
import { drawList, listIcon, placeList } from "../../downbeat-training/src/groove/list.ts";
import { brushFor } from "./brush.ts";
import { CALIBRATE_TAPS, createCalibration, median } from "./calibrate.ts";
import type { BossId, CoreEvent, Form, Key, KitId, Seat, Stage, View } from "./contract.ts";
import { createRun } from "./core.ts";
import type { Run, RunOptions } from "./core.ts";
import { RULES, TEMPOS } from "./data/rules.ts";
import { createPercussion, prepare } from "./percussion/percussion.js";
import { heldBy, Lane, openCrash, sideOf } from "./lane.ts";
import type { Coach } from "./lane.ts";
import { computeLayout } from "./layout.ts";
import { Pads } from "./pads.ts";
import { recall, remember } from "./memory.ts";
import { Painter } from "./painter.ts";
import { iconTexture, textTexture } from "./plates.ts";
import { createTape, losingMoment } from "./replay.ts";
import type { Clip, Input, Tape } from "./replay.ts";
import { createSound } from "./sound.ts";
import { createTraining } from "./training.ts";
import { createStage } from "./stage/stage.js";
import { createTransport } from "./transport.ts";
import { OPENINGS } from "./data/combos.ts";
import { entriesOf, entryOf } from "./signs.ts";
import {
  BONE,
  DUO_KEYS,
  DUSK,
  EMBER,
  GOLD,
  HAZE,
  INK,
  LIGHT,
  MINT,
  RED,
  SEAT_COLOR,
  SOLO_KEYS,
  WHITE,
} from "./theme.ts";
import { createMenus } from "./ui.ts";

export type Screen = "menu" | "play" | "paused" | "ready" | "result" | "calibrate";
/** lesson = the first minute. */
export type Mode = "fight" | "lesson";

/** Who is at the keys: one character, or two people with one each. */
export type Who = Seat | "both";
export const playersOf = (who: Who): Array<Seat> => (who === "both" ? ["tank", "healer"] : [who]);

export interface Choice {
  who: Who;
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
  players: Array<Seat>;
}
interface Lesson {
  /** An offence or Mend combo was finished, then a stack or ward built, then it stopped a crash. */
  first: boolean;
  stacked: boolean;
  blocked: number | null;
}
const newLesson = (): Record<Seat, Lesson> => ({
  tank: { first: false, stacked: false, blocked: null },
  healer: { first: false, stacked: false, blocked: null },
});
export interface TestOptions extends Partial<Choice> {
  seed?: number;
  practice?: boolean;
  lesson?: boolean;
  manual?: boolean;
  /** Open with the pattern and the count, as a fight from the menu does. */
  intro?: boolean;
}

const LEAD_MS = 140;
const LAG_MS = 250;
const PICKUP = 2;
const MAX_STEP = 100;
const ALL_KEYS: Array<Key> = ["guard", "light", "heavy"];
const CALIBRATE_KEYS = new Set([" ", "f", "d", "s", "j", "k", "l"]);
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

const learned = (players: Array<Seat>) =>
  players.every((seat) => (seat === "tank" ? recall().learned : recall().mended));
const rememberLearned = (players: Array<Seat>) =>
  remember({
    ...(players.includes("tank") && { learned: true }),
    ...(players.includes("healer") && { mended: true }),
  });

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
  let choice: Choice = { who: "tank", kit: "shield", boss: "gate", tempo: TEMPOS[0], form: 24 };
  const root = new Container();
  const world = new Sprite();
  const overlay = new Painter();
  root.addChild(world, overlay.view);
  const brush = brushFor(overlay);
  const listButton = listIcon();
  /** Is the list of combos open? The fight carries on behind it. */
  let listing = false;
  /** The beat a fight's opening has reached, before the song's own count; null once past it. */
  let opening: number | null = null;
  /** Does this run open with the pattern? */
  let led = false;

  function measure() {
    const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(probe);
    return computeLayout({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio || 1,
      duo: choice.who === "both",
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
  const lanes = {
    tank: new Lane(overlay, layout, "tank"),
    healer: new Lane(overlay, layout, "healer"),
  };
  const pads = {
    tank: new Pads(overlay, layout, "tank"),
    healer: new Pads(overlay, layout, "healer"),
  };
  /** The layout as one character sees it: with two, the healer's side is on the right. */
  const sideFor = (seat: Seat) =>
    seat === "healer" && layout.duo ? { ...layout, ...layout.duo } : layout;

  let screen: Screen = "menu";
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
  let coaches: Partial<Record<Seat, Coach>> = {};
  /** The lesson is learned by doing it: finish a combo, build a stack, let it stop a crash. */
  let lessons = newLesson();
  /** Crashes that still get the words in a fight: one if no stack was ever built, one after a hit. */
  let reminders = 0;
  let reminded = false;
  let words: Partial<Record<Seat, string>> = {};
  /** Fingers and keys holding each input down, so two of them lift once. */
  const holding = new Map<string, { seat: Seat; key: Key }>();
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
    for (const seat of ["tank", "healer"] as const) {
      lanes[seat].resize(sideFor(seat));
      pads[seat].resize(sideFor(seat));
      pads[seat].keys = layout.duo ? DUO_KEYS[seat] : SOLO_KEYS;
    }
    menus.layout(layout);
  }

  const clearMarks = () => {
    for (const seat of ["tank", "healer"] as const) {
      lanes[seat].reset();
      pads[seat].reset();
    }
  };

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

  /** The run behind the menu. */
  const sample = () =>
    createRun({ ...choice, players: playersOf(choice.who), bpm: choice.tempo, practice: true });

  function idle() {
    sound.stop();
    manual = false;
    resumeAt = null;
    run = sample();
    view = run.view();
    replay = null;
    eventCursor = 0;
    clearMarks();
    stage?.reset(pulse(last));
    show("menu");
  }

  function prepareRun(change: Partial<RunOptions>) {
    const players = playersOf(choice.who);
    options = { ...choice, players, bpm: choice.tempo, ...change };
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
    coaches = {};
    lessons = newLesson();
    const { guarded, warded } = recall();
    const unsure = players.some((seat) => !(seat === "tank" ? guarded : warded));
    reminders = mode === "fight" && unsure ? 1 : 0;
    reminded = false;
    holding.clear();
    listing = false;
    led = false;
    opening = null;
    words = {};
    replay = null;
    cues = new Map();
    resumeAt = null;
    ended = null;
    menus.mode(mode);
    clearMarks();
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
    begin(mode === "fight");
    show("play");
  }

  /** One bar of each player's pattern, then the count. The fight itself starts where it always did. */
  function intro() {
    return view.players.map((seat) => [entryOf(view.kit, seat, OPENINGS[seat][0])]);
  }

  /** Starts the sound clock, ahead of the count if this run opens with the pattern. */
  function begin(withIntro: boolean) {
    led = withIntro;
    const from = led ? LEAD : view.beat;
    opening = led ? LEAD : null;
    transport.begin(from, view.bpm, LEAD_MS);
    sound.start(from, led ? intro().flatMap(demo) : []);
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
    // Stopped before the count was over: it opens again from the top.
    if (led && view.beat <= -4) {
      begin(true);
      show("play");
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

  /** What to point at now for one character, and the few words that go with it. */
  function teach(seat: Seat) {
    const crash = openCrash(view);
    const bars = view.bars.map((bar) => sideOf(bar, seat));
    const open = bars.find(({ chosen, start }) => !chosen && start > view.beat - 0.25);
    const short = crash ? crash.size > view.stacks.now + view.claim : false;
    const held = heldBy(view, seat);
    const hold = seat === "tank" ? "Hold guard" : "Hold";
    const lesson = lessons[seat];
    delete coaches[seat];
    delete words[seat];
    if (mode === "lesson") {
      if (lesson.blocked === null && open) {
        if (!lesson.first) {
          coaches[seat] = { beat: open.start, keys: ["light"] };
          words[seat] = "Light on 1";
        } else if (!lesson.stacked) {
          coaches[seat] = { beat: open.start, keys: ["guard"] };
          words[seat] = hold;
        }
      }
      const bar = bars.find(({ index }) => index === view.bar);
      const shielding = bar?.combo === "defence" || bar?.combo === "ward";
      if (lesson.blocked === null && !lesson.stacked && bar?.chosen && shielding) {
        words[seat] = held ? "Tap light" : hold;
      }
    } else if (reminders > 0 && !held && crash && short && open && crash.beat - open.start <= 8) {
      coaches[seat] = { beat: open.start, keys: ["guard"] };
      words[seat] = hold;
    }
  }

  /** Follows what the players have shown they can do. */
  function learn(event: CoreEvent) {
    const seat = view.players.find((each) => each === event.actor);
    if (event.type === "hit" && seat === "tank" && event.key === "heavy") {
      lessons.tank.first = true;
    } else if (event.type === "hit" && seat === "healer" && event.step === 2.5) {
      const bar = view.bars.find(({ index }) => index === event.bar);
      lessons.healer.first ||= bar?.healer?.combo === "mend";
    } else if (event.type === "stack" && event.why === "earned" && seat) {
      lessons[seat].stacked = true;
      reminders = 0;
      if (!manual) {
        remember(seat === "tank" ? { guarded: true } : { warded: true });
      }
    } else if (event.type === "clean" && seat && !manual) {
      const { finished } = recall();
      remember({ finished: { ...finished, [event.combo]: finished[event.combo] + 1 } });
    } else if (event.type === "block") {
      // A block ends the first minute only once the first combo has been played too. A stack left
      // standing counts: with two, her ward is spent first and may be all the crash takes.
      const by = new Set<string>([...(event.by ?? [event.actor]), ...view.stacks.by]);
      for (const each of view.players.filter((player) => by.has(player))) {
        if (lessons[each].first) {
          lessons[each].blocked ??= event.beat;
        }
      }
    } else if (event.type === "stack" && event.why !== "earned") {
      for (const each of view.players) {
        lessons[each].stacked &&= view.stacks.by.includes(each);
      }
    } else if (event.type === "impact" && mode === "fight") {
      reminders = reminded ? 0 : 1;
      reminded = true;
    }
  }

  /** The beat everyone had done their part of the first minute by, or null. */
  function done() {
    const blocked = view.players.map((seat) => lessons[seat].blocked);
    const beats = blocked.filter((beat) => beat !== null);
    return beats.length < blocked.length ? null : Math.max(...beats);
  }

  function graduate() {
    turn++;
    rememberLearned(view.players);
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
      players: view.players,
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
      reach(event, view);
      if (!manual) {
        sound.event(event, view);
      }
    }
  }

  /** Shows an event on the stage and on every person's own lane and pads. */
  function reach(event: CoreEvent, seen: View) {
    // The stage acts out the tank's hands. Of the healer's it only needs what she lands or misses.
    const own = event.type === "armed" || event.type === "stray" || event.type === "guard";
    if (!(event.actor === "healer" && (own || event.type === "combo"))) {
      stage?.event(event, seen);
    }
    for (const seat of seen.players) {
      lanes[seat].event(event);
      pads[seat].event(event);
    }
  }

  function press(seat: Seat, key: Key, beat: number, down = true) {
    const now = view.beat;
    let accepted = true;
    if (down) {
      accepted = run.press(key, beat, seat);
    } else {
      run.release(key, beat, seat);
    }
    inputs.push({ beat, now, key, down, accepted, seat });
    view = run.view();
    drain();
    return accepted;
  }

  /** A finger or key came up. The input is released when the last one holding it has. */
  function lift(source: string, at: number) {
    const lifted = holding.get(source);
    if (!lifted) {
      return;
    }
    holding.delete(source);
    const still = [...holding.values()].some(
      ({ seat, key }) => seat === lifted.seat && key === lifted.key,
    );
    if (screen === "play" && !manual && ended === null && opening === null && !still) {
      press(lifted.seat, lifted.key, transport.heard(at), false);
    }
  }

  /** Pause, a lost window or a new screen: no hand counts as down any more. */
  function letGo() {
    holding.clear();
    for (const seat of view.players) {
      if (heldBy(view, seat)) {
        press(seat, "guard", view.beat, false);
      }
    }
  }

  function strike(seat: Seat, key: Key, at: number, source: string) {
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
      pads[seat].touch(key);
      return;
    }
    const rolling =
      (resumeAt !== null && beat < resumeAt - RULES.windows.early) ||
      (led && beat < -4 - RULES.windows.early);
    holding.set(source, { seat, key });
    if (!manual) {
      if (rolling) {
        pads[seat].touch(key);
      } else {
        press(seat, key, beat);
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
  function prompt(seat: Seat, said: string) {
    const { hitX, y } = sideFor(seat).lane;
    const texture = textTexture(said.toUpperCase(), "#f7efd8");
    const left = hitX - 11;
    const top = y - 40;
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
   * that adds up to, and a block for each bar left to answer it. With a person as healer the marks say
   * whose: gold shields are the tank's, mint seals her wards, and a gold outline is one he means to
   * take.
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
    const tall = orientation === "portrait" && !layout.duo;
    // A short screen has less open wall beside the boss.
    const size = tall && fight.h < 180 ? 2 : 3;
    const apart = size * 7 + 3;
    const domed = crash.dome || Boolean(shown.healer?.dome.up);
    const short = domed ? 0 : Math.max(0, crash.size - shown.stacks.now);
    const bars = Math.max(1, Math.ceil((crash.beat - Math.max(0, shown.beat)) / 4));
    const urgent = bars <= 1 && short > 0;
    const beating = ((shown.beat % 1) + 1) % 1 < 0.5;
    const wide = tall ? Math.max(crash.size * apart + 4, 50) : Math.max(crash.size * apart + 6, 62);
    // Beside the boss, never over his head: on the open wall to his left on a tall screen, and past
    // him on a wide one, under the pause button.
    const middle = Math.round(tall ? fight.x + wide / 2 + 2 : fight.x + fight.w - wide / 2 - 2);
    const top = tall ? stage.bossBar.y + 18 : layout.list.y + layout.list.h + 2;
    overlay.rect(middle - wide / 2, top, wide, size * 7 + 24, INK, 0.82);
    if (urgent && beating) {
      overlay.frame(middle - wide / 2, top, wide, size * 7 + 24, RED);
    }
    const row = top + 3 + (size * 7) / 2;
    for (let i = 0; i < crash.size; i++) {
      const x = middle + (i - (crash.size - 1) / 2) * apart;
      pip(shown, i, domed, x, row, size);
    }
    if (domed) {
      overlay.image(iconTexture("dome"), middle, row, { scale: size + 1, tint: MINT });
    }
    const word = domed ? "DOME" : short ? `NEED ${short}` : "BLOCKED";
    const color = domed ? "#9fffe0" : short ? "#ff6a6a" : "#9fffe0";
    overlay.image(textTexture(word, color), middle, top + size * 7 + 11);
    const count = Math.min(bars, 4);
    for (let i = 0; i < count; i++) {
      const x = middle + (i - (count - 1) / 2) * 12;
      overlay.rect(x - 5, top + size * 7 + 18, 10, 4, urgent ? RED : BONE);
    }
  }

  /** One pip of the coming crash: who has it, if anyone. */
  function pip(shown: View, i: number, domed: boolean, x: number, y: number, size: number) {
    const stopped = i < shown.stacks.now;
    const shared = Boolean(shown.healer);
    if (domed) {
      overlay.image(iconTexture("stack"), x, y, { scale: size, tint: MINT, alpha: 0.45 });
    } else if (stopped && shared) {
      const by = shown.stacks.by[i];
      const mark = iconTexture(by === "tank" ? "kite" : "seal");
      overlay.image(mark, x, y, { scale: size, tint: SEAT_COLOR[by] });
    } else if (stopped) {
      overlay.image(iconTexture("stack"), x, y, { scale: size });
    } else {
      overlay.image(iconTexture("pip"), x, y, { scale: size });
      // The bot tank has this one, if he does not fumble it.
      if (i < shown.stacks.now + shown.claim) {
        overlay.image(iconTexture("kite"), x, y, {
          scale: size,
          tint: SEAT_COLOR.tank,
          alpha: 0.5,
        });
        overlay.frame(x - 4 * size, y - 4 * size, 8 * size, 8 * size, SEAT_COLOR.tank);
      }
    }
  }

  /** A mark over each person's own character, and a ring round a healer who is holding. */
  function seats(shown: View, beat: number) {
    if (!stage || !shown.healer) {
      return;
    }
    for (const seat of shown.players) {
      const at = stage.anchor(seat);
      const bob = (((beat % 1) + 1) % 1 < 0.5 ? 0 : 1) - 34;
      for (let i = 0; i < 4; i++) {
        overlay.rect(at.x - 4 + i, at.y + bob + i - 1, 9 - i * 2, 3, INK);
      }
      for (let i = 0; i < 4; i++) {
        overlay.rect(at.x - 3 + i, at.y + bob + i, 7 - i * 2, 1, SEAT_COLOR[seat]);
      }
    }
    if (shown.healer.held) {
      const at = stage.anchor("healer");
      // A ring of bells' light turning round her while the ward is held.
      for (let i = 0; i < 16; i++) {
        const angle = ((i + beat) / 16) * Math.PI * 2;
        const x = Math.round(at.x + Math.cos(angle) * 17);
        const y = Math.round(at.y - 3 + Math.sin(angle) * 21);
        overlay.rect(x - 1, y - 1, 3, 3, INK, 0.7);
        overlay.rect(x, y, 2, 2, MINT);
      }
    }
  }

  /**
   * Where each player's part of the room is: all of it alone, their own side with two. A short screen
   * needs the whole height; a tall one leaves the health bars showing.
   */
  function rooms(players: Array<Seat>) {
    const { fight, list, lane, orientation } = layout;
    const top = orientation === "portrait" && !layout.duo ? list.y + 2 : fight.y;
    const w = Math.floor(fight.w / players.length);
    return players.map((_, i) => ({ x: fight.x + i * w, y: top, w, h: lane.y - top }));
  }

  function combos(shown: View) {
    const against = layout.orientation === "portrait" && !layout.duo ? "top" : "middle";
    // The players share the room short of the pause and list buttons, which stay on top.
    const { fight, list } = layout;
    const right = Math.min(fight.x + fight.w, list.x - 2);
    const w = Math.floor((right - fight.x) / shown.players.length);
    return rooms(shown.players).map((room, i) =>
      placeList(
        entriesOf(shown.kit, shown.players[i]),
        { ...room, x: fight.x + i * w, w },
        against,
      ),
    );
  }

  /** The button, and the list behind it with names. */
  function listOfCombos(shown: View) {
    const { list, pause: corner } = layout;
    for (const [i, placed] of (listing ? combos(shown) : []).entries()) {
      const seat = shown.players[i];
      const whole = shown.bars.find(({ index }) => index === shown.bar);
      const bar = whole && sideOf(whole, seat);
      const earned = seat === "tank" ? shown.solo : shown.healer!.dome;
      const playing = seat === "tank" && Boolean(shown.solo.playing);
      drawList(brush, placed, {
        // The one being played.
        taught: bar?.chosen && shown.beat >= 0 ? bar.combo : null,
        dim: earned.ready || playing ? [] : [OPENINGS[seat][2]],
      });
    }
    // Both buttons stay on top, so either can always be reached.
    for (const box of [list, corner]) {
      overlay.rect(box.x, box.y, box.w, box.h, listing && box === list ? DUSK : INK, 0.85);
    }
    brush.image(listButton, list.x + list.w / 2, list.y + list.h / 2);
    overlay.image(iconTexture("pause"), corner.x + corner.w / 2, corner.y + corner.h / 2);
  }

  /** The pattern to start with, and the count into the first beat. */
  function lead(beat: number) {
    const { fight } = layout;
    if (led && showing(beat)) {
      const sides = rooms(view.players);
      for (const [i, entries] of intro().entries()) {
        drawIntro(brush, sides[i], entries, beat);
      }
    }
    drawCountdown(brush, fight.x + fight.w / 2, fight.y + Math.round(fight.h * 0.4), beat);
  }

  function draw(shown: View, beat: number) {
    if (stage) {
      renderer.render({ container: stage.view, target, clear: true });
    }
    overlay.begin();
    if (screen === "play" || screen === "paused") {
      witness(shown);
      seats(shown, beat);
      threat(shown);
      for (const seat of shown.players) {
        const coach = coaches[seat] ?? null;
        lanes[seat].draw(shown, beat, { coach });
        pads[seat].draw(shown, beat, coach);
        const said = words[seat];
        if (said) {
          prompt(seat, said);
        }
      }
      song(shown, beat);
      lead(beat);
      listOfCombos(shown);
    } else if (replay) {
      threat(shown);
      song(shown, beat);
      for (const seat of shown.players) {
        lanes[seat].draw(shown, beat, { coach: replay.clip.coach });
        pads[seat].draw(shown, beat, replay.clip.coach);
      }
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

  function age(dt: number) {
    for (const seat of ["tank", "healer"] as const) {
      lanes[seat].age(dt);
      pads[seat].age(dt);
    }
  }

  function paint(shown: View, beat: number, dt: number) {
    const over = shown.phase === "won" || shown.phase === "lost";
    stage?.update(over ? { ...shown, beat } : shown, dt);
    age(dt);
    draw(shown, beat);
  }

  function rewind(clip: Clip) {
    const tape = createTape(options, inputs);
    tape.advance(clip.from);
    const { run: again } = tape;
    replay = { clip, tape, cursor: again.events.length, beat: clip.from };
    clearMarks();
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
      reach(tape.run.events[show.cursor], shown);
    }
    paint(shown, beat, dt);
  }

  /** Move the fight to a beat. */
  function advance(beat: number) {
    run.advance(beat);
    view = run.view();
    drain();
    for (const seat of view.players) {
      teach(seat);
    }
    menus.say(
      view.players
        .map((seat) => words[seat] ?? "")
        .join(" ")
        .trim(),
    );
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

  const training = createTraining(() => idle());

  function frame(now: number) {
    requestAnimationFrame(frame);
    // Nothing of this game is seen or heard behind the training room.
    if (training.open) {
      last = now;
      return;
    }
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
      opening = led && heard < -4 ? heard : null;
      if (opening !== null) {
        paint({ ...view, beat: opening }, opening, dt);
      } else if (ended !== null) {
        paint(view, ended + (now - endedAt) / view.beatMs, dt);
        if (now - endedAt > CURTAIN_MS) {
          finish();
        }
      } else if (resumeAt === null) {
        advance(heard);
        paint(view, view.beat, dt);
        const blocked = done();
        if (blocked !== null && mode === "lesson" && heard > blocked + APPLAUSE) {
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
      if (change.who) {
        fit();
      }
      idle();
      void mount(choice);
    },
    play,
    resume,
    learned: () => learned(playersOf(choice.who)),
    skip: () => rememberLearned(playersOf(choice.who)),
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
    async audition(key, seat = "tank") {
      await transport.unlock();
      sound.load(sample().view(), 1);
      sound.audition(key, seat);
    },
    tap: (at) => strike("tank", "light", at, "tap"),
    train() {
      turn++;
      sound.stop();
      training.enter();
    },
  });

  function setListing(open: boolean) {
    listing = open;
    if (manual) {
      draw(shownView(), shownView().beat);
    }
  }

  /** The view as it is drawn: during the opening the clock is ahead of the song's. */
  const shownView = (): View => (opening === null ? view : { ...view, beat: opening });

  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (event.button !== 0) {
      return;
    }
    const x = (event.clientX * devicePixelRatio) / layout.scale;
    const y = (event.clientY * devicePixelRatio) / layout.scale;
    const { pause: corner, list } = layout;
    if (x > corner.x - 8 && y < corner.y + corner.h + 1) {
      pause();
      return;
    }
    if (screen === "play") {
      const button = x > list.x - 8 && y >= list.y - 1 && y < list.y + list.h + 6;
      const onList =
        listing &&
        combos(view).some(
          ({ box }) => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h,
        );
      if (button || onList) {
        setListing(!listing);
        return;
      }
    }
    for (const seat of view.players) {
      const key = pads[seat].at(x, y);
      if (key) {
        // The finger stays ours if it slides off, so its lift is never lost.
        canvas.setPointerCapture(event.pointerId);
        strike(seat, key, stamp(event), `pointer ${event.pointerId}`);
        return;
      }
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
      if (screen === "play" && listing) {
        setListing(false);
      } else if (screen === "play") {
        pause();
      } else if (screen !== "menu") {
        idle();
      }
      return;
    }
    const name = event.key.toLowerCase();
    if (screen === "calibrate" && CALIBRATE_KEYS.has(name)) {
      event.preventDefault();
      strike("tank", "light", stamp(event), `key ${name}`);
      return;
    }
    for (const seat of view.players) {
      const keys = layout.duo ? DUO_KEYS[seat] : SOLO_KEYS;
      const key = ALL_KEYS.find((each) => keys[each] === name);
      if (screen === "play" && key) {
        event.preventDefault();
        strike(seat, key, stamp(event), `key ${name}`);
        return;
      }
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
      const { who, kit, boss, tempo, form } = { ...choice, ...test };
      const moved = who !== choice.who;
      choice = { who, kit, boss, tempo, form };
      if (moved) {
        fit();
      }
      manual = byHand;
      await mount(choice);
      mode = learn ? "lesson" : "fight";
      prepareRun({ seed, practice });
      if (!manual) {
        await transport.unlock();
        sound.load(view, seed);
        begin(Boolean(test.intro));
      } else if (test.intro) {
        led = true;
        opening = LEAD;
      }
      show("play");
      paint(shownView(), shownView().beat, 0);
      return playtest.state();
    },
    step(ms: number) {
      for (let rest = ms; manual && rest > 0; rest -= 16) {
        const dt = Math.min(16, rest);
        if (opening === null) {
          advance(view.beat + dt / view.beatMs);
        } else {
          const next = opening + dt / view.beatMs;
          opening = next < -4 ? next : null;
        }
        stage?.update(shownView(), dt);
        age(dt);
      }
      draw(shownView(), shownView().beat);
      if (view.phase === "won" || view.phase === "lost") {
        finish();
      }
      return playtest.state();
    },
    press(key: string, seat: Seat = view.players[0]) {
      const name = key.toLowerCase();
      if (!isKey(name) || screen !== "play") {
        return false;
      }
      const beat = manual ? view.beat : transport.heard(performance.now());
      const accepted = press(seat, name, beat);
      paint(view, view.beat, 0);
      return accepted;
    },
    release(key: string, seat: Seat = view.players[0]) {
      const name = key.toLowerCase();
      if (isKey(name) && screen === "play") {
        press(seat, name, manual ? view.beat : transport.heard(performance.now()), false);
        paint(view, view.beat, 0);
      }
    },
    state() {
      const { beatMs } = view;
      const ms = (beat: number) => (beat + 4) * beatMs;
      const { beat } = shownView();
      return structuredClone({
        intro:
          screen === "play" && led && showing(beat)
            ? intro().flatMap((each) => each.map(({ id }) => id))
            : [],
        count: screen === "play" ? countAt(beat) : null,
        /** The open list, without its pictures. */
        list: listing
          ? combos(view).map(({ box, entries }) => ({
              box,
              entries: entries.map(({ entry: { id, name }, x, y, w, h }) => ({
                id,
                name,
                x,
                y,
                w,
                h,
              })),
            }))
          : null,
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
