/** Where a press would mean something next: the tutorial's bar, or the combos that are open. */
import type { Button } from "./combos.ts";
import { BAR, HALF } from "./engine.ts";
import type { Engine } from "./engine.ts";
import type { Step } from "./lesson.ts";

/** Somewhere a press would mean something, in ticks. */
export interface Ghost {
  button: Button;
  tick: number;
  /** The last tick the button stays down for. */
  until: number;
  alpha: number;
  /** Part of a combo that has been set up. */
  glow?: true;
}

/** The tutorial's bar, shown from this tick on. */
export interface Coach {
  step: Step;
  from: number;
}

export function ghostsFor(engine: Engine, coach: Coach | null, beat: number): Array<Ghost> {
  if (beat <= -4) {
    return [];
  }
  const marks = new Map<string, Ghost>();
  const add = (
    button: Button,
    tick: number,
    until = tick,
    alpha = coach ? 1 : 0.35,
    glow = false,
  ) => {
    const id = `${button} ${tick}`;
    const old = marks.get(id);
    // A set-up combo's own shape wins over whatever else starts there.
    const keep = old?.glow && !glow;
    const mark: Ghost = {
      button,
      tick,
      until: keep ? old.until : glow ? until : Math.max(until, old?.until ?? 0),
      alpha: Math.max(alpha, old?.alpha ?? 0),
    };
    if (glow || old?.glow) {
      mark.glow = true;
    }
    marks.set(id, mark);
  };
  if (coach) {
    const from = Math.max(coach.from, Math.floor((beat * 2 - 2) / BAR) * BAR);
    for (let bar = from; bar < beat * 2 + 12; bar += BAR) {
      for (const button of ["F", "J"] as const) {
        const row = (coach.step[button] ?? "").replaceAll(" ", "");
        for (let i = 0; i < row.length; i++) {
          if (row[i] === "x") {
            let until = i;
            while (row[until + 1] === "=") {
              until++;
            }
            add(button, bar + i, bar + until);
          }
        }
      }
    }
  } else {
    const now = Math.max(0, Math.floor((beat + 0.25) * 2));
    for (const { pattern, start, done } of engine.live(now, beat)) {
      // What carries on a combo already under way stands out.
      const begun = done.some(Boolean);
      const set = Boolean(engine.primed(pattern, start, beat));
      for (const [i, note] of pattern.notes.entries()) {
        if (!done[i]) {
          const alpha = set ? 1 : begun ? 0.9 : 0.35;
          add(note.button, start + note.at, start + note.until, alpha, set);
        }
      }
    }
    const next = (Math.floor(now / HALF) + 1) * HALF;
    for (const pattern of engine.patterns) {
      const set = Boolean(engine.primed(pattern, next, beat));
      // One that only follows another is offered as soon as that one's last note is down.
      if (next % pattern.length === 0 && (set || engine.mayStart(pattern, next))) {
        for (const note of pattern.notes) {
          if (note.at < HALF) {
            const until = next + Math.min(note.until, HALF - 1);
            add(note.button, next + note.at, until, set ? 1 : 0.35, set);
          }
        }
      }
    }
  }
  // A half beat that has had its press asks for nothing more.
  return [...marks.values()].filter(
    ({ tick }) => !engine.presses.some((press) => press.tick === tick),
  );
}
