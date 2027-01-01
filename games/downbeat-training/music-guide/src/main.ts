/** Wires the page to the game's music. */
import { loadArt } from "../../src/art.ts";
import { createRewards } from "../../src/groove/rewards.ts";
import { PIECES } from "./blocks.ts";
import { createBoard } from "./board.ts";
import { createConductor } from "./conductor.ts";
import type { BarPlan, Who } from "./conductor.ts";
import { $, $$, make, say } from "./dom.ts";
import { BARS, chordName, FULL, RUNGS, TEMPOS, YARD } from "./facts.ts";
import { createFiles } from "./files.ts";
import { createPerformer } from "./performer.ts";
import type { Played } from "./performer.ts";
import { drawPicture, LAYERS } from "./picture.ts";
import { createScene, drawMascot } from "./scene.ts";
import { DRUMS, upTo } from "./songs.ts";
import type { Mask } from "./songs.ts";
import { facts, headings, hitList, ranges } from "./words.ts";

const WHO = new Map<string | undefined, { who: Who; say: string }>(
  (
    [
      ["clean", "A clean player: every bar in time, so layers build."],
      ["sloppy", "A sloppy player: presses between the beats, so a layer drops each bar."],
      ["rest", "A resting player: one free bar, then the music slowly thins."],
      ["you", "You are the switches. Each one acts on the next bar line."],
    ] as const
  ).map(([who, words]) => [who, { who, say: words }]),
);

/** What a view shows while nothing is playing. */
const NOTHING: Array<Played> = [];
/** The layers over the drums. */
const count = (mask: Mask) => mask.slice(1).filter(Boolean).length;

/** The groove after each bar of clean play from nothing, which is what the picture shows at rest. */
function preview() {
  const rewards = createRewards();
  const levels: Array<number> = [];
  for (let bar = 0; bar < 8; bar++) {
    levels.push(rewards.level);
    rewards.press(bar * 8, true);
    rewards.press(bar * 8 + 2, true);
    rewards.advance(bar * 4 + 3.8);
  }
  return levels;
}

/** The light for a count of layers: it changes on the bar line and takes half a beat. */
function createLight() {
  let at = 0;
  let level = 0;
  let before = 0;
  let rose = -Infinity;
  return (beat: number, next: number) => {
    if (next !== level) {
      before = level;
      level = next;
      at = Math.floor(beat / 4) * 4;
      rose = level > before ? at : rose;
    }
    const share = Math.max(0, Math.min(1, (beat - at) * 2));
    return { level: before + (level - before) * share, rose };
  };
}

/** The silent loop at the top: eight bars of clean play, which at 96 BPM is 20 seconds. */
const createDemo = () => ({
  performer: createPerformer(),
  log: [] as Array<Played>,
  light: createLight(),
  since: performance.now(),
  planned: 0,
});

/** What is on screen, so that nothing else is drawn. */
function watcher(selectors: Array<string>) {
  const inView = new Set<Element>();
  const watch = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        inView.add(target);
      } else {
        inView.delete(target);
      }
    }
  });
  for (const selector of selectors) {
    watch.observe($(selector));
  }
  return (selector: string) => inView.has($(selector));
}

async function start() {
  await loadArt();
  headings();
  facts();
  ranges();

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const conductor = createConductor(() => refresh());
  const { settings } = conductor;
  const demoView = createScene($<HTMLCanvasElement>("#demo"), calm);
  const roomView = createScene($<HTMLCanvasElement>("#room"), calm);
  const picture = $<HTMLCanvasElement>("#picture");
  const idle = preview();
  const board = createBoard(() => conductor.stop());
  const files = createFiles(conductor);
  hitList((spec) => void conductor.audition(spec, 0));

  /* ------------------------------- transport ------------------------------ */

  const playing = (mode: "live" | "sequence") =>
    conductor.run !== null && (conductor.run.blocks !== null) === (mode === "sequence");

  async function play(sequence: boolean) {
    // The first time, every sound is made before the first one plays.
    $(sequence ? "#run" : "#play").textContent = "Loading…";
    const ok = await conductor.start(sequence ? board.blocks : null);
    if (!ok && !conductor.run) {
      refresh();
      say($("#status"), "This browser did not let the sound start. Tap Play again.");
    }
  }

  function toggle(mode: "live" | "sequence") {
    if (playing(mode)) {
      conductor.stop();
    } else {
      void play(mode === "sequence");
    }
  }

  $("#play").addEventListener("click", () => toggle("live"));
  $("#run").addEventListener("click", () => toggle("sequence"));
  $("#stop").addEventListener("click", () => conductor.stop());
  $("#mine").addEventListener("click", () => {
    settings.who = "you";
    void play(false);
  });

  for (const group of $$(".tempos")) {
    group.replaceChildren(
      ...TEMPOS.map((tempo) => {
        const button = make("button", { type: "button", textContent: `${tempo} BPM` });
        button.dataset.tempo = String(tempo);
        button.addEventListener("click", () => {
          if (settings.bpm !== tempo) {
            settings.bpm = tempo;
            files.describe();
            if (conductor.run) {
              void play(conductor.run.blocks !== null);
            }
            refresh();
          }
        });
        return button;
      }),
    );
  }

  for (const button of $$("[data-who]")) {
    button.addEventListener("click", () => {
      settings.who = WHO.get(button.dataset.who)!.who;
      refresh();
    });
  }

  /* --------------------------------- layers ------------------------------- */

  /** What the current bar sounds like, or the switches when nothing is playing. */
  function current(): Mask {
    const plan = playing("live")
      ? conductor.run!.bars.get(Math.max(0, Math.floor(conductor.beat() / 4)))
      : undefined;
    return plan?.heard ?? (settings.who === "you" ? settings.switches : DRUMS);
  }

  const switches = LAYERS.map(({ name, colour, layer }) => {
    const button = make("button", { type: "button" });
    const note = make("small");
    button.dataset.layer = String(layer);
    button.style.setProperty("--colour", colour);
    button.append(make("span", { textContent: name }), note);
    button.addEventListener("click", () => {
      if (settings.who !== "you") {
        // Taking over starts from what is playing now.
        settings.switches = [...current()];
        settings.who = "you";
      }
      settings.switches[layer] = !settings.switches[layer];
      refresh();
    });
    return { button, note, layer };
  });
  $(".switches").replaceChildren(...switches.map(({ button }) => button));

  const hits = $<HTMLInputElement>("#hits");
  hits.addEventListener("change", () => {
    settings.hits = hits.checked;
  });

  $("#meter").replaceChildren(
    ...Array.from({ length: FULL }, (_, i) => {
      const rung = RUNGS.indexOf(i + 1);
      return make("li", { textContent: rung < 0 ? "" : ["BAS", "CHD", "MEL"][rung] });
    }),
  );

  function layerState() {
    const heard = current();
    const live = playing("live");
    for (const { button, note, layer } of switches) {
      const wanted = settings.who === "you" ? settings.switches[layer] : heard[layer];
      const waiting = live && wanted !== heard[layer];
      button.setAttribute("aria-pressed", String(wanted));
      button.classList.toggle("waiting", waiting);
      const state = wanted ? "on" : "off";
      const next = wanted ? "joins on the next bar" : "leaves on the next bar";
      const own = conductor.files[layer]?.use ? ", your file" : "";
      say(note, `${waiting ? next : state}${own}`);
    }
    const groove = live ? conductor.run!.performer.rewards.groove : 0;
    for (const [i, step] of $$("#meter li").entries()) {
      step.classList.toggle("on", i < groove);
    }
    $(".meter").hidden = settings.who === "you";
  }

  function status() {
    let text = WHO.get(settings.who)!.say;
    if (playing("live")) {
      const { bars, performer } = conductor.run!;
      const plan = bars.get(Math.max(0, Math.floor(conductor.beat() / 4)));
      const names = LAYERS.toReversed()
        .filter(({ layer }) => plan?.heard[layer])
        .map(({ name }) => name.toLowerCase());
      text += ` Now playing: ${names.join(", ") || "nothing"}.`;
      if (settings.who === "sloppy" && performer.rewards.level === 0) {
        text += " Nothing left to lose: pick the clean player to build again.";
      }
    } else if (settings.who !== "you") {
      text += " Press Play.";
    }
    say($("#status"), text);
  }

  /* ---------------------------------- frames ------------------------------ */

  let silent = createDemo();
  let roomLight = createLight();
  let lit: object | null = null;
  const inView = watcher(["#mascot", "#demo", "#room", "#picture"]);

  function barFor(index: number): Pick<BarPlan, "heard" | "song"> & { known: boolean } {
    const live = playing("live");
    const plan = live ? conductor.run!.bars.get(index) : undefined;
    const song = plan?.song ?? YARD;
    let heard = plan?.heard ?? DRUMS;
    if (!plan && settings.who === "you") {
      heard = settings.switches;
    } else if (!plan && live) {
      heard = upTo(conductor.run!.performer.rewards.level);
    } else if (!plan && settings.who === "clean") {
      heard = upTo(idle[Math.min(index, idle.length - 1)]);
    }
    return { heard, song, known: Boolean(plan) || !live };
  }

  /** Presses the silent loop up to now. */
  function quietly(at: number) {
    let beat = (at - silent.since) / (60_000 / TEMPOS[1]);
    if (beat >= 32) {
      silent = createDemo();
      beat = 0;
    }
    while (silent.planned * 4 <= beat + 4) {
      silent.performer.plan(silent.planned++, "clean");
    }
    silent.log.push(...silent.performer.until(beat + 0.3));
    const level = idle[Math.max(0, Math.floor(beat / 4))];
    const coming = silent.performer.coming(beat);
    return { beat, bpm: TEMPOS[1], log: silent.log, coming, ...silent.light(beat, level) };
  }

  let demoLight = createLight();

  function draw(at: number) {
    requestAnimationFrame(draw);
    const run = conductor.run;
    if (lit !== run) {
      lit = run;
      demoLight = createLight();
      roomLight = createLight();
    }
    const beat = run ? conductor.beat() : 0;
    const bar = Math.max(0, Math.floor(beat / 4));
    const plan = run?.bars.get(bar);
    const layers = plan ? count(plan.heard) : 0;
    const coming = run?.performer.coming(beat) ?? [];
    const look = run
      ? { beat, bpm: run.bpm, log: run.log, coming, ...demoLight(beat, layers) }
      : quietly(at);
    if (inView("#demo")) {
      demoView.draw(look);
    }
    if (inView("#mascot")) {
      drawMascot($<HTMLCanvasElement>("#mascot"), look.beat);
    }
    if (inView("#room")) {
      const log = run?.log ?? NOTHING;
      roomView.draw({ beat, bpm: settings.bpm, log, coming, ...roomLight(beat, layers) });
    }
    const live = playing("live");
    if (inView("#picture")) {
      drawPicture(picture, {
        beat: live ? beat : 0,
        bar: barFor,
        log: live ? run!.log : [],
        playing: live,
      });
    }
    layerState();
    status();
    const found = board.follow(playing("sequence") ? beat : null);
    if (run && plan) {
      const chord = chordName(plan.song.chords[bar % plan.song.chords.length]);
      const piece = found && PIECES[found.block.kind];
      const where = piece
        ? `${piece.name}, bar ${bar + 1}`
        : `Loop bar ${(bar % BARS) + 1} of ${BARS}`;
      const tuned = piece && !piece.layered ? "" : `, ${chord}`;
      say($("#where"), `${where}${tuned}, beat ${(Math.floor(Math.max(0, beat)) % 4) + 1}`);
    }
  }

  function refresh() {
    for (const button of $$("[data-tempo]")) {
      button.setAttribute("aria-pressed", String(button.dataset.tempo === String(settings.bpm)));
    }
    for (const button of $$("[data-who]")) {
      button.setAttribute("aria-pressed", String(button.dataset.who === settings.who));
    }
    $("#play").textContent = playing("live") ? "■ Stop" : "▶ Play";
    $("#run").textContent = playing("sequence") ? "■ Stop" : "▶ Play in order";
    $("#now").hidden = !conductor.run;
    layerState();
    status();
  }

  refresh();
  requestAnimationFrame(draw);

  /** For tests. */
  window.guide = {
    state: () => ({
      playing: conductor.run ? (conductor.run.blocks ? "sequence" : "live") : null,
      beat: conductor.run ? conductor.beat() : 0,
      bpm: settings.bpm,
      who: settings.who,
      groove: conductor.run?.performer.rewards.groove ?? 0,
      bars: [...(conductor.run?.bars.values() ?? [])].map(({ song, ...plan }) => ({
        ...plan,
        chord: chordName(song.chords[plan.bar % song.chords.length]),
        synth: [
          song.drums.length > 0,
          /[1-9]/.test(song.bass.grid),
          song.harmony.pad.level > 0,
          song.melody.bars.some((line) => /\d/.test(line)),
        ],
      })),
      loops: conductor.loops,
      sounds: conductor.sounds,
      presses: conductor.run?.log.filter(({ event }) => event.type === "press").length ?? 0,
    }),
  };
}

/** What a test reads. */
interface Guide {
  state: () => {
    playing: "live" | "sequence" | null;
    beat: number;
    bpm: number;
    who: Who;
    groove: number;
    bars: Array<Omit<BarPlan, "song"> & { chord: string; synth: Array<boolean> }>;
    loops: Array<{ layer: number; seconds: number; origin: number }>;
    sounds: number;
    presses: number;
  };
}

declare global {
  interface Window {
    guide?: Guide;
  }
}

try {
  await start();
} catch (error) {
  console.error(error);
  const note = make("p", { id: "failed", textContent: "This page needs a newer browser." });
  document.body.prepend(note);
}
