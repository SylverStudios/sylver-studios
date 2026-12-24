import { createRun } from "../src/core.ts";
import { WEAPON_SETS } from "../src/data/combos.ts";

/** Repeatable numbers for the scripted players. */
export function dice(seed) {
  let state = (seed * 2_654_435_761) >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

/** Does a solo started on this bar have a crash it would leave the tank open to? */
function exposed(view, bar) {
  return [view.phrase.crash, view.next?.crash].some(
    (crash) => crash && !crash.dome && crash.beat > bar.start && crash.beat <= bar.start + 8,
  );
}

/** How each kind of player picks on a 1. */
export const PICKS = {
  offence: () => "offence",
  defence: () => "defence",
  /** Watches the boss: defends once the bars left are only as many as the stacks still needed. */
  reads(view, bar) {
    const { crash, start } = view.phrase;
    if (crash && !crash.dome && crash.beat > bar.start) {
      const short = crash.size - view.stacks.now;
      const bars = (crash.beat - bar.start) / 4;
      if (short > 0 && bars <= short + 1) {
        return "defence";
      }
    }
    const solo = bar.openings.find(({ combo }) => combo === "solo")?.ready;
    return solo && !exposed(view, bar) && start >= 0 ? "solo" : "offence";
  },
};

/**
 * Plays bar by bar: picks on each 1, then plays that combo, hitting a share of the notes.
 * `stuck` never lifts guard once it is down.
 */
export function perform(
  run,
  { pick = "offence", accuracy = 1, until = 100, seed = 1, stuck = false } = {},
) {
  const roll = dice(seed);
  let down = false;
  for (let index = 0; index < 64; index++) {
    const start = index * 4;
    if (start >= until) {
      break;
    }
    run.advance(start);
    let view = run.view();
    const bar = view.bars.find((each) => each.index === index);
    if (!bar || view.phase === "won" || view.phase === "lost") {
      break;
    }
    const moves = [];
    const push = (note) => {
      moves.push({ at: note.beat, key: note.key, down: true });
      if (note.key === "guard" && note.hold) {
        moves.push({ at: note.beat + note.hold, key: "guard", down: false });
      }
    };
    if (!bar.chosen) {
      const combo = (typeof pick === "function" ? pick : PICKS[pick])(view, bar);
      const { open } = WEAPON_SETS[view.kit][combo];
      if (roll() < accuracy) {
        if (open.key === "guard" && down) {
          run.release("guard", start);
          down = false;
        }
        run.press(open.key, start);
        down ||= open.key === "guard";
        if (open.hold) {
          moves.push({ at: start + open.hold, key: "guard", down: false });
        }
      } else {
        run.advance(start + 0.3);
      }
    }
    view = run.view();
    const written = view.bars.find((each) => each.index === index)?.notes ?? [];
    for (const note of written.filter(({ state }) => state === "upcoming")) {
      if (roll() < accuracy) {
        push(note);
      }
    }
    for (const move of moves.toSorted((a, b) => a.at - b.at || Number(a.down) - Number(b.down))) {
      if (move.at >= until) {
        continue;
      }
      if (!move.down) {
        if (!stuck) {
          run.release(move.key, move.at);
          down = false;
        }
        continue;
      }
      if (move.key === "guard" && down) {
        // A stuck thumb cannot press again.
        if (stuck) {
          continue;
        }
        run.release("guard", move.at - 0.05);
      }
      run.press(move.key, move.at);
      down ||= move.key === "guard";
    }
    run.advance(Math.min(until, start + 3.9));
  }
  run.advance(until);
  return run;
}

export const wins = (count, options, player) =>
  Array.from({ length: count }, (_, seed) =>
    perform(createRun({ ...options, seed }), { ...player, seed }),
  ).filter((run) => run.view().phase === "won").length;
