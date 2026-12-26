/**
 * What playing well brings, worked out from what was played. No DOM, no sound and no game's rules.
 *
 * Timing: a bar is judged once nothing more can belong to it. A clean one adds to the groove, a sloppy
 * one takes from it, and a long rest lets it run down. That says how many layers the band has from the
 * next bar line. The drums are not a layer: they never stop.
 *
 * Mixing: the last few finished combos are remembered, and every change from one to the next is a step
 * of the bonus. Repeating one lets it settle back to nothing, never below.
 */

/** Bass, chords and melody. */
export const LAYERS = 3;
/** What the groove needs to hold to have one, two and three layers. */
const RUNGS = [1, 3, 5];
/** It holds no more than this, so that one bad bar from the top only takes one layer. */
export const FULL = 6;
const CLEAN = 1;
/** Two, which is exactly one layer from anywhere. */
const SLOPPY = 2;
/** A quiet bar costs nothing until this many have been quiet in a row. */
const REST = 1;
/** A bar is half beats. */
const BAR = 8;
/** Beats into a bar after which no press can still belong to it. */
const SETTLED = 3.75;

/** How many finished combos the bonus looks back over. */
const RECALL = 4;
/** Half beats without finishing one, after which they are forgotten. */
const FORGET = 2 * BAR;
/** What each step of the bonus adds to a combo's damage. */
export const BONUS = 0.25;

export const layersFor = (groove: number) => RUNGS.filter((rung) => groove >= rung).length;

export interface Judged {
  /** The beat the layers change on: the next bar line. */
  at: number;
  level: number;
  before: number;
}

interface Bar {
  hits: number;
  misses: number;
  finished: boolean;
}

export function createRewards() {
  const bars = new Map<number, Bar>();
  let next = 0;
  let groove = 0;
  let quiet = 0;
  let history: Array<{ kind: string; start: number; end: number }> = [];

  const barOf = (tick: number) => {
    const at = Math.floor(tick / BAR);
    let bar = bars.get(at);
    if (!bar) {
      bar = { hits: 0, misses: 0, finished: false };
      bars.set(at, bar);
    }
    return bar;
  };

  /** Changes from one combo to the next among the last few. */
  const mix = () => history.filter((each, i) => i > 0 && each.kind !== history[i - 1].kind).length;

  function judge({ hits, misses, finished }: Bar) {
    // One slip in a bar is nothing: it takes two, and a good share of what was played.
    if (misses >= 2 && misses * 3 >= hits + misses) {
      quiet = 0;
      groove = Math.max(0, groove - SLOPPY);
    } else if (hits >= 2 || finished) {
      quiet = 0;
      groove = Math.min(FULL, groove + CLEAN);
    } else if (++quiet > REST) {
      groove = Math.max(0, groove - 1);
    }
  }

  return {
    get level() {
      return layersFor(groove);
    },
    get groove() {
      return groove;
    },
    get mix() {
      return mix();
    },
    /** The different combos the bonus is made of, newest first. */
    get recent() {
      return [...new Set(history.map(({ kind }) => kind).toReversed())];
    },
    /** A press on a half beat, and whether it was in time and meant something. */
    press(tick: number, good: boolean) {
      if (tick >= next * BAR) {
        barOf(tick)[good ? "hits" : "misses"]++;
      }
    },
    /** A finished combo. Returns the bonus it is played with. */
    combo(kind: string, start: number, length: number) {
      const end = start + length;
      if (end > next * BAR) {
        barOf(end - 1).finished = true;
      }
      // One that lies inside this one was only its first half.
      history = history.filter((each) => each.start < start && start - each.end <= FORGET);
      history.push({ kind, start, end });
      history = history.slice(-RECALL);
      return { mix: mix(), recent: this.recent };
    },
    /** Judges every bar that is over by this beat. */
    advance(beat: number) {
      const judged: Array<Judged> = [];
      while (beat > next * 4 + SETTLED) {
        const before = layersFor(groove);
        judge(bars.get(next) ?? { hits: 0, misses: 0, finished: false });
        bars.delete(next);
        next++;
        judged.push({ at: next * 4, level: layersFor(groove), before });
      }
      const last = history.at(-1);
      if (last && beat * 2 - last.end > FORGET) {
        history = [];
      }
      return judged;
    },
  };
}
export type Rewards = ReturnType<typeof createRewards>;
