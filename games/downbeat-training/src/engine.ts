/**
 * Recognises combos from what was pressed and when. No DOM and no sound: presses and the clock go in,
 * events come out. All times are in beats, beat 0 being the first downbeat. A tick is half a beat.
 */
import { COMBOS, LINKS, SOUNDS, STRIKES } from "./combos.ts";
import type { Button, Combo, Hero, Link } from "./combos.ts";

/** How far from its half beat a press still counts, and how near it must be to be perfect. */
export const WINDOW = 0.25;
export const PERFECT = 0.1;
/** A shield let go this close before the attack still counts as held. */
const GRACE = 0.05;
export const HALF = 4;
export const BAR = 8;

export interface Note {
  /** Ticks from the combo's start. */
  at: number;
  button: Button;
  /** The last tick the button stays down for. Equal to `at` for a tap. */
  until: number;
  damage: Array<number>;
  sound: string;
}

export interface Pattern {
  combo: Combo;
  length: typeof HALF | typeof BAR;
  notes: Array<Note>;
}

/** Turns a combo's two rows of text into notes. Throws on a row or a list that does not add up. */
export function compile(combo: Combo): Pattern {
  const rows = (["F", "J"] as const).map((button) => ({
    button,
    row: (combo[button] ?? "").replaceAll(" ", ""),
  }));
  const length = Math.max(...rows.map(({ row }) => row.length));
  if (length !== HALF && length !== BAR) {
    throw new Error(`${combo.id}: a pattern is ${HALF} or ${BAR} steps`);
  }
  const notes: Array<Omit<Note, "damage" | "sound">> = [];
  for (const { button, row } of rows) {
    if (row && (row.length !== length || /[^x=.]/.test(row) || /(^|\.)=/.test(row))) {
      throw new Error(`${combo.id}: bad ${button} pattern "${row}"`);
    }
    for (let at = 0; at < row.length; at++) {
      if (row[at] === "x") {
        let until = at;
        while (row[until + 1] === "=") {
          until++;
        }
        notes.push({ at, button, until });
      }
    }
  }
  notes.sort((a, b) => a.at - b.at || a.button.localeCompare(b.button));
  if (notes.length !== combo.damage.length || notes.length !== combo.sound.length) {
    throw new Error(`${combo.id}: needs ${notes.length} damage and sound entries`);
  }
  return {
    combo,
    length,
    notes: notes.map((note, i) => ({
      ...note,
      damage: [combo.damage[i]].flat().filter((value) => value > 0),
      sound: combo.sound[i],
    })),
  };
}

export type Kind =
  | "note"
  | "strike"
  | "shield"
  | "nock"
  | "loose"
  | "whiff"
  | "dry"
  | "wobble"
  | "fumble"
  | "scramble";

export type Size = "small" | "big" | "crash";

export type GameEvent =
  | {
      type: "press";
      kind: Kind;
      button: Button;
      beat: number;
      tick: number;
      grade: "perfect" | "good" | "off";
      /** One number for each thing that hits the dummy. */
      damage: Array<number>;
      sound: string;
      /** The combo this press looks to be part of. */
      combo: string | null;
      /** Arrows on the string afterwards. */
      arrows: number;
    }
  | {
      type: "combo";
      id: string;
      beat: number;
      /** First tick and length in ticks. */
      start: number;
      length: number;
      size: Size;
      damage: number;
      /** The combo that set this one up, and what that adds. */
      from: string | null;
      extra: number;
    }
  | { type: "drop"; beat: number }
  | { type: "release"; button: Button; beat: number };

export interface Press {
  button: Button;
  tick: number;
  beat: number;
  released: number | null;
  /** It matched nothing. */
  stray: boolean;
}

export interface Candidate {
  pattern: Pattern;
  start: number;
  /** Which of its notes have been played. */
  done: Array<boolean>;
}

const startOf = (tick: number, length: number) => Math.floor(tick / length) * length;
/** The bigger of two combos, for choosing which one to answer: more notes, then longer. */
const bigger = (a: Candidate, b: Candidate) =>
  b.pattern.notes.length - a.pattern.notes.length || b.pattern.length - a.pattern.length;
const played = ({ done }: Candidate) => done.filter(Boolean).length;
/** What a combo counts as, for links and for mixing. */
export const kindOf = ({ id, like }: Combo) => like ?? id;
const sum = (values: Array<number>) => values.reduce((total, value) => total + value, 0);

/** A combo is finished once every note is down, and a closing hold has been held to its end. */
function complete({ pattern, start, done }: Candidate, now: number) {
  if (!done.every(Boolean)) {
    return false;
  }
  const lastPress = Math.max(...pattern.notes.map((note) => note.at));
  return pattern.notes.every((note) => note.until <= lastPress || now >= (start + note.until) / 2);
}

/** Whether a combo's pattern lies on this tick: the right half of the right bar. */
const fits = ({ combo, length }: Pattern, start: number) =>
  start >= 0 && start % length === 0 && (!combo.half || (start % BAR) / HALF + 1 === combo.half);

export function createEngine({
  hero,
  advanced = false,
  combos = COMBOS,
}: {
  hero: Hero;
  advanced?: boolean;
  combos?: Array<Combo>;
}) {
  const patterns = combos
    .filter((combo) => combo.hero === hero && (advanced || !combo.advanced))
    .map(compile);
  const strike = STRIKES[hero];
  let presses: Array<Press> = [];
  let finished: Array<{ id: string; kind: string; start: number; length: number }> = [];
  let arrows = 0;
  let nockedAt = 0;
  /** Presses before this tick are lost: she is picking up her arrows. */
  let lockedUntil = -Infinity;
  let clock = -Infinity;

  /** Whether a combo may start at this tick at all. */
  function mayStart(pattern: Pattern, start: number) {
    const { combo } = pattern;
    if (!fits(pattern, start)) {
      return false;
    }
    return (
      !combo.after ||
      finished.some(({ id, start: at, length: span }) => id === combo.after && at + span === start)
    );
  }

  /** The link this combo is played under if it starts here: its first half has just been finished. */
  function setUp({ combo }: Pattern, start: number): Link | null {
    const found = LINKS.find(
      ({ from, to }) =>
        to === combo.id &&
        finished.some(({ kind, start: at, length }) => kind === from && at + length === start),
    );
    return found ?? null;
  }

  /** The combo as played so far from `start`, or null if what was pressed or missed rules it out. */
  function fit(pattern: Pattern, start: number, log: Array<Press>, now: number): Candidate | null {
    if (!mayStart(pattern, start)) {
      return null;
    }
    const { notes, length } = pattern;
    const by: Array<Press | null> = notes.map(() => null);
    for (const press of log) {
      if (press.tick < start || press.tick >= start + length) {
        continue;
      }
      const i = notes.findIndex(
        (note, at) => !by[at] && note.button === press.button && start + note.at === press.tick,
      );
      if (i < 0) {
        return null;
      }
      by[i] = press;
    }
    for (const [i, note] of notes.entries()) {
      const press = by[i];
      if (!press) {
        if ((start + note.at) / 2 + WINDOW < now) {
          return null;
        }
        continue;
      }
      if (note.until === note.at) {
        continue;
      }
      // Notes under a hold need the button still down when they are played.
      let covered = false;
      for (const [j, other] of notes.entries()) {
        if (other !== note && other.at > note.at && other.at <= note.until) {
          covered = true;
          const under = by[j];
          if (under && press.released !== null && press.released < under.beat - GRACE) {
            return null;
          }
        }
      }
      const enough = (start + note.until) / 2 - WINDOW;
      const last = !covered || notes.some((other, j) => other.at <= note.until && !by[j]);
      if (last && press.released !== null && press.released < enough) {
        return null;
      }
    }
    return { pattern, start, done: by.map(Boolean) };
  }

  /** Everything still possible in the half bar or bar around this tick. */
  function live(tick: number, now: number): Array<Candidate> {
    return patterns.flatMap((pattern) => {
      const found = fit(pattern, startOf(tick, pattern.length), presses, now);
      return found ? [found] : [];
    });
  }

  function finish(tick: number, beat: number): Array<GameEvent> {
    const fresh = live(tick, beat)
      .filter(
        (candidate) =>
          complete(candidate, beat) &&
          !finished.some(
            ({ id, start }) => id === candidate.pattern.combo.id && start === candidate.start,
          ),
      )
      .toSorted(bigger);
    if (fresh.length === 0) {
      return [];
    }
    for (const { pattern, start } of fresh) {
      const { combo } = pattern;
      finished.push({ id: combo.id, kind: kindOf(combo), start, length: pattern.length });
    }
    const [{ pattern, start }] = fresh;
    const damage = sum(pattern.notes.flatMap((note) => note.damage));
    const size = pattern.combo.crash
      ? "crash"
      : damage > 0 || pattern.length === BAR
        ? "big"
        : "small";
    const link = setUp(pattern, start);
    const { id } = pattern.combo;
    return [
      {
        type: "combo",
        id,
        beat,
        start,
        length: pattern.length,
        size,
        damage,
        from: link?.from ?? null,
        extra: link?.extra ?? 0,
      },
    ];
  }

  /**
   * The link to show for a combo from `start`: set up already, or about to be, every note of the first
   * one being down and only its hold left to finish.
   */
  function primed(pattern: Pattern, start: number, beat: number): Link | null {
    const done = fits(pattern, start) ? setUp(pattern, start) : null;
    if (done || start === 0 || !fits(pattern, start)) {
      return done;
    }
    const ready = live(start - 1, beat).filter(
      ({ pattern: first, start: at, done: notes }) =>
        at + first.length === start && notes.every(Boolean),
    );
    const found = LINKS.find(
      ({ from, to }) =>
        to === pattern.combo.id && ready.some(({ pattern: each }) => kindOf(each.combo) === from),
    );
    return found ?? null;
  }

  /** The tick a press belongs to and what it plays there. The nearer half beat wins. */
  function place(button: Button, beat: number) {
    const near = [Math.floor(beat * 2), Math.ceil(beat * 2)]
      .filter((tick) => tick >= 0 && Math.abs(beat - tick / 2) <= WINDOW)
      .toSorted((a, b) => Math.abs(beat - a / 2) - Math.abs(beat - b / 2));
    for (const tick of new Set(near)) {
      if (presses.some((press) => press.button === button && press.tick === tick)) {
        continue;
      }
      const log = [...presses, { button, tick, beat, released: null, stray: false }];
      const options = patterns.flatMap((pattern) => {
        const found = fit(pattern, startOf(tick, pattern.length), log, beat);
        const note = pattern.notes.find(
          (each) => each.button === button && startOf(tick, pattern.length) + each.at === tick,
        );
        return found && note ? [{ ...found, note }] : [];
      });
      const plain = button === "J" && strike?.J[tick % HALF] === "x";
      if (options.length === 0 && !plain) {
        continue;
      }
      const ending = options.filter((option) => complete(option, beat)).toSorted(bigger)[0];
      // Otherwise it belongs to the combo furthest along, then the one nearest its end.
      const going = options.toSorted(
        (a, b) => played(b) - played(a) || a.pattern.notes.length - b.pattern.notes.length,
      )[0];
      return { tick, ending, going, plain };
    }
    return null;
  }

  function press(button: Button, beat: number): Array<GameEvent> {
    const events = advance(beat);
    const nearest = Math.max(0, Math.round(beat * 2));
    const base = { type: "press" as const, button, beat, damage: [], combo: null };
    if (nearest < lockedUntil) {
      events.push({
        ...base,
        kind: "scramble",
        tick: nearest,
        grade: "off",
        sound: SOUNDS.scramble,
        arrows,
      });
      return events;
    }
    const found = place(button, beat);
    const tick = found?.tick ?? nearest;
    const grade = !found ? "off" : Math.abs(beat - tick / 2) <= PERFECT ? "perfect" : "good";
    const chosen = found?.ending ?? (found?.plain ? undefined : found?.going);
    const note = chosen?.note;
    const combo = (found?.ending ?? found?.going)?.pattern.combo.id ?? null;
    let kind: Kind;
    let sound: string;
    let damage: Array<number> = note?.damage ?? [];

    if (hero === "tank") {
      if (button === "F") {
        kind = "shield";
        sound = note?.sound ?? SOUNDS.guard;
      } else if (note) {
        kind = "note";
        sound = note.sound;
      } else if (found?.plain) {
        kind = "strike";
        sound = strike!.sound;
        damage = [strike!.damage];
      } else {
        kind = "whiff";
        sound = SOUNDS.whiff;
      }
    } else if (button === "F") {
      // A third arrow, or an arrow nocked off the beat with no combo asking for it.
      if (!found && (arrows >= 2 || tick % 2 !== 0)) {
        kind = "fumble";
        sound = SOUNDS.fumble;
        arrows = 0;
        lockedUntil = startOf(tick, HALF) + HALF;
      } else {
        kind = "nock";
        sound = note?.sound ?? SOUNDS.nock;
        arrows++;
        nockedAt = tick;
      }
    } else if (note) {
      kind = "loose";
      sound = note.sound;
      arrows = 0;
    } else {
      kind = arrows > 0 ? "wobble" : "dry";
      sound = arrows > 0 ? SOUNDS.wobble : SOUNDS.dry;
      arrows = 0;
    }

    presses.push({ button, tick, beat, released: null, stray: !found });
    events.push(
      { ...base, kind, tick, grade, damage, sound, combo, arrows },
      ...finish(tick, beat),
    );
    return events;
  }

  function release(button: Button, beat: number): Array<GameEvent> {
    const events = advance(beat);
    const held = presses.findLast((each) => each.button === button && each.released === null);
    if (held) {
      held.released = beat;
      events.push({ type: "release", button, beat });
    }
    return events;
  }

  /** Moves the clock on: finishes held combos and lowers arrows that can no longer be used. */
  function advance(beat: number): Array<GameEvent> {
    if (beat <= clock) {
      return [];
    }
    const tick = Math.max(0, Math.floor(beat * 2));
    // Bars and half bars end on their last half beat, so look at every tick since the last call.
    const from = Math.max(0, tick - BAR, Math.floor(Math.max(0, clock) * 2) - 1);
    clock = beat;
    const events: Array<GameEvent> = [];
    for (let at = from; at <= tick; at++) {
      events.push(...finish(at, beat));
    }
    if (arrows > 0 && beat >= (startOf(nockedAt, HALF) + HALF) / 2 - WINDOW) {
      const wanted = live(nockedAt, beat).some(({ done }) => done.some(Boolean));
      if (!wanted) {
        arrows = 0;
        events.push({ type: "drop", beat });
      }
    }
    const keep = startOf(tick, BAR) - BAR;
    presses = presses.filter((each) => each.tick >= keep || each.released === null);
    finished = finished.filter(({ start }) => start >= keep);
    return events;
  }

  return {
    hero,
    advanced,
    patterns,
    press,
    release,
    advance,
    /** What can still be played around a tick, judged at a beat. For the lane and the combo cards. */
    live,
    /** Whether a combo could be started at this tick. */
    mayStart,
    primed,
    get arrows() {
      return arrows;
    },
    get held() {
      return presses.some((each) => each.button === "F" && each.released === null);
    },
    get lockedUntil() {
      return lockedUntil;
    },
    get presses(): ReadonlyArray<Press> {
      return presses;
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;
