/**
 * Plays the page's sound. The song, the player's noises and how a layer comes and goes are the game's
 * (`sound.ts`): it is handed a clock that lets one sixteenth through at a time, and the song as it
 * should be heard in that bar. A composer's own files loop beside it and are switched on the same bar
 * lines.
 */
import { createTransport } from "../../../downbeat-live/src/transport.ts";
import type { Transport } from "../../../downbeat-live/src/transport.ts";
import type { Song } from "../../src/groove/band.ts";
import { createSound } from "../../src/sound.ts";
import { blockAt, PIECES } from "./blocks.ts";
import type { Block } from "./blocks.ts";
import { barSeconds, BARS, NIGHT, TEMPOS, YARD } from "./facts.ts";
import { toLoop } from "./loops.ts";
import { createPerformer } from "./performer.ts";
import type { Performer, Played, Way } from "./performer.ts";
import { ALL, mask, only, startingAt, upTo } from "./songs.ts";
import type { Mask } from "./songs.ts";

/** Who decides which layers are on. */
export type Who = "you" | Way;

/** As far ahead as the game schedules, in beats. */
const AHEAD = 0.35;
/** A page in the background is only woken now and then. */
const AHEAD_HIDDEN = 4;
/** The game's own fades: how quickly a layer comes and goes. */
const FADE_IN = 0.012;
const FADE_OUT = 0.08;

export interface BarPlan {
  bar: number;
  /** Which block of the sequence, or -1 when the loop is just going round. */
  block: number;
  song: Song;
  heard: Mask;
  /** Layers that are the composer's file. */
  files: Mask;
  /** The bar a file's loop starts from. */
  origin: number;
  /** The game's rules decide the layers. */
  rules: boolean;
}

interface Run {
  blocks: Array<Block> | null;
  performer: Performer;
  bpm: number;
  /** The next sixteenth to schedule. */
  next: number;
  bars: Map<number, BarPlan>;
  log: Array<Played>;
  end: number;
}

export interface OwnFile {
  name: string;
  buffer: AudioBuffer;
  use: boolean;
}

interface Looping {
  source: AudioBufferSourceNode;
  gain: GainNode;
  origin: number;
  file: OwnFile;
}

export function createConductor(changed: () => void) {
  const transport = createTransport();
  /** What the game's sound is told the clock says. */
  let pretend = 0;
  const stepping: Transport = {
    get context() {
      return transport.context;
    },
    get offset() {
      return transport.offset;
    },
    prime: () => transport.prime(),
    unlock: () => transport.unlock(),
    running: () => transport.running(),
    setOffset: (ms) => transport.setOffset(ms),
    begin: (beat, bpm, lead) => transport.begin(beat, bpm, lead),
    heard: (at) => transport.heard(at),
    when: (beat) => transport.when(beat),
    edge: () => pretend,
    sync: () => transport.sync(),
  };
  const sound = createSound(stepping, YARD);
  const settings = {
    bpm: TEMPOS[1],
    who: "clean" as Who,
    switches: [...ALL] as Mask,
    hits: true,
    volume: 0.7,
  };
  const files: Array<OwnFile | null> = [null, null, null, null];
  const looping: Array<Looping | null> = [null, null, null, null];
  let fileBus: GainNode | null = null;
  let run: Run | null = null;
  let timer = 0;
  let turn = 0;
  let warmed = false;

  function bus(context: AudioContext) {
    if (!fileBus) {
      fileBus = context.createGain();
      fileBus.gain.value = settings.volume;
      // So that four loud files played together do not crackle.
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 14;
      fileBus.connect(limiter).connect(context.destination);
    }
    return fileBus;
  }

  function quit(layer: number, at: number) {
    const loop = looping[layer];
    if (loop) {
      loop.gain.gain.setTargetAtTime(0, at, 0.02);
      loop.source.stop(at + 0.15);
      looping[layer] = null;
    }
  }

  /** Starts, stops and switches the files for a bar, on its bar line. */
  function applyFiles(current: Run, plan: BarPlan) {
    const { context } = transport;
    if (!context) {
      return;
    }
    const at = transport.when(plan.bar * 4);
    for (const [layer, file] of files.entries()) {
      const wanted = plan.files[layer] ? file : null;
      const old = looping[layer];
      if (old && (old.file !== wanted || old.origin !== plan.origin)) {
        quit(layer, at);
      }
      if (wanted && !looping[layer]) {
        const source = context.createBufferSource();
        source.buffer = toLoop(context, wanted.buffer, current.bpm);
        source.loop = true;
        const gain = context.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(bus(context));
        // Where the song is, so that bar 3 of the file lies under the third chord.
        source.start(at, ((plan.bar - plan.origin) % BARS) * barSeconds(current.bpm));
        looping[layer] = { source, gain, origin: plan.origin, file: wanted };
      }
      const on = plan.heard[layer];
      looping[layer]?.gain.gain.setTargetAtTime(on ? 1 : 0, at, on ? FADE_IN : FADE_OUT);
    }
  }

  const mine = (layer: number) => Boolean(files[layer]?.use);

  /** Decides what a bar plays, as its first sixteenth comes up. */
  function planBar(current: Run, bar: number) {
    const { blocks, performer } = current;
    let plan: BarPlan;
    if (blocks) {
      const found = blockAt(blocks, bar);
      if (!found) {
        return null;
      }
      const { index, block, start } = found;
      const piece = PIECES[block.kind];
      const heard: Mask = piece.layered ? [...block.layers] : [true, false, false, false];
      const own = mask((i) => heard[i] && block.kind === "mine" && mine(i));
      const synth = mask((i) => heard[i] && !own[i]);
      const song = only(startingAt(piece.song, start), synth);
      plan = { bar, block: index, song, heard, files: own, origin: start, rules: false };
    } else {
      const rules = settings.who !== "you";
      const own = mask(mine);
      const heard: Mask = rules ? upTo(performer.rewards.level) : [...settings.switches];
      // Under the game's rules every layer is played and its volume says whether it is heard.
      const synth = mask((i) => (rules || heard[i]) && !own[i]);
      plan = { bar, block: -1, song: only(YARD, synth), heard, files: own, origin: 0, rules };
      performer.plan(bar, settings.who === "you" ? "clean" : settings.who);
    }
    sound.setLevel(plan.rules ? performer.rewards.level : 3, bar * 4);
    current.bars.set(bar, plan);
    current.bars.delete(bar - 24);
    applyFiles(current, plan);
    return plan;
  }

  function tick() {
    const current = run;
    if (!current) {
      return;
    }
    transport.sync();
    const edge = transport.edge();
    const ahead = document.hidden ? AHEAD_HIDDEN : AHEAD;
    for (; current.next / 4 < Math.min(edge + ahead, current.end); current.next++) {
      const beat = current.next / 4;
      if (current.next % 16 === 0 && !planBar(current, beat / 4)) {
        current.end = beat;
        break;
      }
      const plan = current.bars.get(Math.floor(beat / 4))!;
      // After a stall, what was missed is left out.
      if (beat >= edge - 0.1) {
        sound.use(plan.song);
        pretend = beat - AHEAD + 0.001;
        sound.pump();
      }
      if (!current.blocks) {
        for (const played of current.performer.until(beat)) {
          current.log.push(played);
          if (settings.hits && beat >= edge - 0.1) {
            sound.answer(played.event, transport.when(played.beat), played.reward?.mix);
          }
        }
      }
    }
    if (!current.blocks) {
      for (const { at, level } of current.performer.rewards.advance(edge)) {
        const plan = current.bars.get(at / 4);
        if (plan?.rules) {
          sound.setLevel(level, at);
          plan.heard = upTo(level);
          applyFiles(current, plan);
        }
      }
    }
    if (current.log.length > 600) {
      current.log.splice(0, 200);
    }
    if (transport.heard(performance.now()) >= current.end) {
      stop();
    }
  }

  function halt() {
    clearInterval(timer);
    run = null;
    sound.stop();
    const now = transport.context?.currentTime ?? 0;
    for (const layer of looping.keys()) {
      quit(layer, now);
    }
  }

  function stop() {
    turn++;
    halt();
    changed();
  }

  async function warm() {
    if (warmed) {
      return;
    }
    for (const song of [NIGHT, YARD]) {
      sound.use(song);
      await sound.warm();
    }
    warmed = true;
  }

  /** Call from a tap. With blocks it plays them in order; without, the loop goes round. */
  async function start(blocks: Array<Block> | null = null) {
    const mine = ++turn;
    halt();
    await transport.unlock();
    await warm();
    if (mine !== turn) {
      return false;
    }
    if (!transport.running()) {
      return false;
    }
    transport.begin(0, settings.bpm, 140);
    sound.start(0);
    run = {
      // Not copied: a change to the list is heard from the next bar.
      blocks,
      performer: createPerformer(),
      bpm: settings.bpm,
      next: 0,
      bars: new Map(),
      log: [],
      end: Infinity,
    };
    timer = window.setInterval(tick, 25);
    tick();
    changed();
    return true;
  }

  return {
    settings,
    files,
    start,
    stop,
    get run() {
      return run;
    },
    /** The beat being heard. */
    beat: () => transport.heard(performance.now()),
    /** How many of the game's sounds have been started, for tests. */
    get sounds() {
      return sound.played;
    },
    /** The files looping now, for tests. */
    get loops() {
      return looping.flatMap((loop, layer) =>
        loop ? [{ layer, seconds: loop.source.buffer!.duration, origin: loop.origin }] : [],
      );
    },
    setVolume(volume: number) {
      settings.volume = volume;
      const { context } = transport;
      if (fileBus && context) {
        fileBus.gain.setTargetAtTime(volume, context.currentTime, 0.01);
      }
    },
    /** One of the player's noises on its own. Call from a tap. */
    async audition(spec: string, tick: number) {
      await transport.unlock();
      sound.use(run?.bars.get(Math.floor(transport.heard(performance.now()) / 4))?.song ?? YARD);
      sound.play(spec, { tick });
    },
    async decode(data: ArrayBuffer) {
      transport.prime();
      return transport.context!.decodeAudioData(data);
    },
  };
}
export type Conductor = ReturnType<typeof createConductor>;
