import { createRun } from "../src/core.ts";
import { comboOf } from "../src/data/combos.ts";

/** Repeatable numbers for the scripted players. */
export function dice(seed) {
  let state = (seed * 2_654_435_761) >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

/** The pips the coming crash still needs, and the bars left to find them in. */
function threat(view, bar) {
  const { crash } = view.phrase;
  if (!crash || view.warded || crash.beat <= bar.start) {
    return { short: 0, bars: Infinity };
  }
  return { short: crash.size - view.stacks.now - view.claim, bars: (crash.beat - bar.start) / 4 };
}

/** How each kind of player picks on a 1. */
export const PICKS = {
  offence: () => "offence",
  defence: () => "defence",
  /**
   * Watches the boss: defends once the bars left are only as many as the stacks still needed. With a
   * healer to share the work, only his half of them.
   */
  reads(view, bar) {
    const { short, bars } = threat(view, bar);
    const share = view.players.includes("healer") ? Math.ceil(short / 2) : short;
    if (short > 0 && bars <= share + 1) {
      return "defence";
    }
    const solo = bar.openings.find(({ combo }) => combo === "solo")?.ready;
    return solo && bar.start >= 0 ? "solo" : "offence";
  },
};

export const HEALS = {
  mend: () => "mend",
  ward: () => "ward",
  /** The same, from her side: wards in time for the pips nobody else has, raises the dome for two. */
  reads(view, bar) {
    const { short, bars } = threat(view, bar);
    const dome = bar.healer.openings.find(({ combo }) => combo === "dome")?.ready;
    if (dome && (short >= 2 || (short > 0 && bars <= 1))) {
      return "dome";
    }
    const share = view.players.includes("tank") ? Math.ceil(short / 2) : short;
    return short > 0 && bars <= share + 1 ? "ward" : "mend";
  },
};

/**
 * Plays bar by bar for every person in the run: picks on each 1, then plays that combo, hitting a
 * share of the notes. `stuck` never lifts guard once it is down.
 */
export function perform(
  run,
  { pick = "offence", heal = "mend", accuracy = 1, until = 100, seed = 1, stuck = false } = {},
) {
  const seats = run.view().players.map((seat) => ({
    seat,
    roll: dice(seat === "tank" ? seed : seed + 7919),
    pick: seat === "tank" ? pick : heal,
    picks: seat === "tank" ? PICKS : HEALS,
    down: false,
  }));
  for (let index = 0; index < 64; index++) {
    const start = index * 4;
    if (start >= until) {
      break;
    }
    run.advance(start);
    const opened = run.view();
    const first = opened.bars.find((each) => each.index === index);
    if (!first || opened.phase === "won" || opened.phase === "lost") {
      break;
    }
    const moves = [];
    for (const player of seats) {
      const view = run.view();
      const bar = view.bars.find((each) => each.index === index);
      const side = player.seat === "tank" ? bar : bar.healer;
      if (side.chosen) {
        continue;
      }
      const combo = (typeof player.pick === "function" ? player.pick : player.picks[player.pick])(
        view,
        bar,
      );
      const { open } = comboOf(view.kit, combo);
      if (player.roll() < accuracy) {
        if (open.key === "guard" && player.down) {
          run.release("guard", start, player.seat);
          player.down = false;
        }
        run.press(open.key, start, player.seat);
        player.down ||= open.key === "guard";
        if (open.hold) {
          moves.push({ at: start + open.hold, key: "guard", down: false, player });
        }
      } else {
        run.advance(start + 0.3);
      }
    }
    for (const player of seats) {
      const bar = run.view().bars.find((each) => each.index === index);
      const notes = (player.seat === "tank" ? bar?.notes : bar?.parts.healer) ?? [];
      for (const note of notes.filter(({ state }) => state === "upcoming")) {
        if (player.roll() >= accuracy) {
          continue;
        }
        moves.push({ at: note.beat, key: note.key, down: true, player });
        if (note.key === "guard" && note.hold) {
          moves.push({ at: note.beat + note.hold, key: "guard", down: false, player });
        }
      }
    }
    const inOrder = moves.toSorted((a, b) => a.at - b.at || Number(a.down) - Number(b.down));
    for (const { at, key, down, player } of inOrder) {
      if (at >= until) {
        continue;
      }
      if (!down) {
        if (!stuck) {
          run.release(key, at, player.seat);
          player.down = false;
        }
        continue;
      }
      if (key === "guard" && player.down) {
        // A stuck thumb cannot press again.
        if (stuck) {
          continue;
        }
        run.release("guard", at - 0.05, player.seat);
      }
      run.press(key, at, player.seat);
      player.down ||= key === "guard";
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
