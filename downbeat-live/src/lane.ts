import type { BarView, CoreEvent, Key, Layout, NoteView, Partner, View } from "./contract.ts";
import { judge, VERDICT_COLOR } from "./feedback.ts";
import type { Verdict } from "./feedback.ts";
import type { Painter } from "./painter.ts";
import { ghostTexture, iconTexture, plateTexture, textTexture } from "./plates.ts";
import {
  DUSK,
  EMBER,
  FLOW_COLOR,
  HAND_COLOR,
  HAZE,
  INK,
  LEAF,
  LIGHT,
  MINT,
  MODE_COLOR,
  PARTNER_COLOR,
  PICTURES,
  RED,
  SKY,
  TEAL,
  TYPE_COLOR,
  WHITE,
} from "./theme.ts";

const BAND: Array<Partner> = ["archer", "healer"];
const POP_MS: Record<Verdict, number> = {
  perfect: 300,
  early: 400,
  late: 400,
  shut: 400,
  free: 160,
  miss: 460,
  bare: 420,
};
const HOP_MS = 220;
/** Room over the rows for the sign on the 1 that closes the song. */
const SIGN_Y = 4;
/** The three openings on a 1, top to bottom. */
const FORK: Record<Key, number> = { guard: 10, heavy: 27, light: 44 };

interface Pop {
  key: Key;
  verdict: Verdict;
  offset: number;
  age: number;
  boosted: boolean;
}
/** What to point at on one 1: the first minute and the replay of a loss. */
export interface Coach {
  beat: number;
  keys: Array<Key>;
}
export interface LaneMood {
  coach: Coach | null;
  /** Keep counting 1 2 3 4: nobody has played the first 1 yet. */
  counting?: boolean;
}

/** The crash that still needs stacks, if there is one. */
export function openCrash({ crash, warded }: View) {
  const live =
    crash?.state === "waiting" || crash?.state === "winding" || crash?.state === "landed";
  return live && !crash.dome && !warded ? crash : null;
}

/** Would a solo started on this bar leave the tank open to a crash? */
export function soloRisk({ phrase, next }: View, start: number) {
  const crash = [phrase.crash, next?.crash].find(
    (each) => each && each.beat > start && each.beat <= start + 8,
  );
  return crash ? (crash.dome ? "dome" : "broken") : null;
}

/** The rolling score. Notes travel right to left and are played on the hit line. */
export class Lane {
  #pops: Array<Pop> = [];
  #hops: Record<Partner, { age: number; hit: boolean }> = {
    archer: { age: Infinity, hit: true },
    healer: { age: Infinity, hit: true },
  };
  #layout: Layout;
  #at: (beat: number) => number = () => 0;
  readonly #painter: Painter;

  constructor(painter: Painter, layout: Layout) {
    this.#painter = painter;
    this.#layout = layout;
  }

  resize(layout: Layout) {
    this.#layout = layout;
  }

  reset() {
    this.#pops = [];
    for (const name of BAND) {
      this.#hops[name] = { age: Infinity, hit: true };
    }
  }

  event(event: CoreEvent) {
    const verdict = judge(event);
    if (verdict) {
      this.#pops.push({ ...verdict, age: 0, boosted: false });
    } else if (event.type === "hit" && event.boosted) {
      this.#pops.push({ key: event.key, verdict: "free", offset: 0, age: 0, boosted: true });
    }
    if ((event.type === "hit" || event.type === "miss") && event.actor !== "tank") {
      if (event.actor !== "boss") {
        this.#hops[event.actor] = { age: 0, hit: event.type === "hit" };
      }
    }
  }

  /** Moves the marks on by some milliseconds. */
  age(dt: number) {
    for (const mark of [...this.#pops, this.#hops.archer, this.#hops.healer]) {
      mark.age += dt;
    }
    this.#pops = this.#pops.filter(({ age, verdict }) => age < POP_MS[verdict]);
  }

  get #right() {
    const { x, w } = this.#layout.lane;
    return x + w;
  }

  /** `beat` can differ from view.beat while the score rolls back in after a pause. */
  draw(view: View, beat: number, { coach, counting = false }: LaneMood) {
    const paint = this.#painter;
    const { x, y, w, h, hitX, beatW } = this.#layout.lane;
    this.#at = (when) => hitX + (when - beat) * beatW;
    paint.rect(x, y, w, h, INK, 0.88);
    for (const bar of view.bars) {
      this.#ground(bar);
    }
    this.#swells(view);
    this.#line(view, beat);
    for (const { start } of beat < 0.5 ? [{ start: -4 }] : []) {
      this.#count(start, 0);
    }
    for (const bar of view.bars) {
      if (counting && bar.start >= 0) {
        this.#count(bar.start, 1);
      }
      if (bar.chosen) {
        for (const note of bar.notes) {
          if (note.hold) {
            this.#tail(note, view, beat);
          }
        }
        for (const note of bar.notes) {
          this.#note(note, view);
        }
      } else {
        this.#preview(bar, view);
      }
    }
    if (coach) {
      this.#point(coach, beat);
    }
    this.#burst();
    paint.rect(x, y, w, 1, MODE_COLOR[view.mode]);
    this.#strip(view, beat);
  }

  #ground({ start, mode, chosen, step4, types }: BarView) {
    const paint = this.#painter;
    const { x, y, h } = this.#layout.lane;
    const left = Math.max(x, this.#at(start));
    const end = step4 === 4 ? left : Math.min(this.#right, this.#at(start + 4));
    if (end > left) {
      const color = chosen ? MODE_COLOR[mode] : HAZE;
      paint.rect(left, y, end - left, h, color, chosen ? (mode === "attack" ? 0.07 : 0.14) : 0.05);
      paint.rect(left, y + 1, end - left, 2, color, chosen ? 0.9 : 0.4);
      // The archer's support bar: the tank's strikes land harder here.
      if (types.archer === "support") {
        paint.rect(left, y + h - 2, end - left, 2, LEAF, 1);
      }
    }
    for (let step = 0; step < (step4 === 4 ? 1 : 4); step++) {
      const line = this.#at(start + step);
      if (line >= x && line < this.#right) {
        paint.rect(line, y + 3, 1, h - 5, step ? DUSK : HAZE, step ? 0.8 : 1);
      }
    }
  }

  /** Four notches that grow into the 1, with one pip for each stack the crash will take. */
  #swells(view: View) {
    const paint = this.#painter;
    const { y } = this.#layout.lane;
    const crashes = [view.phrase.crash, view.next?.crash, view.crash].filter(
      (crash, i, all) => crash && all.findIndex((other) => other?.beat === crash.beat) === i,
    );
    for (const crash of crashes) {
      if (!crash) {
        continue;
      }
      const done = crash.state === "blocked" || crash.state === "hit";
      const safe = crash.dome || crash.state === "blocked";
      const color = safe ? TEAL : RED;
      this.#swell(crash.beat, color, done);
      const left = this.#at(crash.beat - 0.55);
      if (!this.#seen(crash.beat - 0.55)) {
        continue;
      }
      if (crash.dome) {
        paint.image(iconTexture("dome"), left, y + 27, { tint: MINT, scale: 2 });
        continue;
      }
      for (let i = 0; i < crash.size; i++) {
        paint.image(iconTexture("pip"), left + (i - (crash.size - 1) / 2) * 7, y + 27, {
          alpha: done ? 0.4 : 1,
        });
      }
    }
    const closing = view.bars.find(({ step4 }) => step4 === 4);
    if (closing) {
      this.#swell(closing.start, LIGHT, false);
      if (this.#seen(closing.start)) {
        for (let i = -1; i <= 1; i++) {
          paint.image(iconTexture("signFill"), this.#at(closing.start) + i * 8, y + SIGN_Y, {
            tint: LIGHT,
          });
        }
      }
    }
  }

  #seen(beat: number) {
    const { x } = this.#layout.lane;
    const left = this.#at(beat);
    return left > x + 12 && left < this.#right - 4;
  }

  #swell(lands: number, color: number, done: boolean) {
    const paint = this.#painter;
    const { x, y, h } = this.#layout.lane;
    const middle = y + h / 2 + 1;
    for (let i = 0; i < 4; i++) {
      const left = Math.max(x, this.#at(lands - 4 + i) + 1);
      const end = Math.min(this.#right, this.#at(lands - 3 + i));
      const half = ((h - 40) / 2) * ((i + 1) / 4);
      paint.rect(left, middle - half, end - left, half * 2, color, done ? 0.1 : 0.22 + i * 0.09);
    }
    const at = this.#at(lands);
    if (at > x - 12 && at < this.#right + 12) {
      const left = Math.max(x, at - 3);
      const end = Math.min(this.#right, at + 4);
      paint.rect(left, y + 3, end - left, h - 5, color, done ? 0.12 : 0.55);
    }
  }

  /** The hit line, a ring for the guard and one for the strikes. A shut pad is hatched. */
  #line(view: View, beat: number) {
    const paint = this.#painter;
    const { y, h, hitX, rows } = this.#layout.lane;
    const color = FLOW_COLOR[view.flow.tier];
    const pulse = 1 - (((beat % 1) + 1) % 1);
    paint.rect(hitX - 3, y + 3, 7, h - 5, color, 0.12 + pulse * 0.2);
    paint.rect(hitX, y + 1, 1, h - 3, WHITE);
    for (const key of ["guard", "light"] as const) {
      const guard = key === "guard";
      const until = guard ? null : (view.closed.light ?? view.closed.heavy);
      const tint = HAND_COLOR[key];
      const top = rows[key] - 10;
      const left = hitX - 10;
      if (until !== null) {
        const shut = Math.min(1, until - beat);
        paint.rect(left + 1, top + 1, 19, 19, INK, 0.9);
        for (let i = 0; i < Math.ceil(shut * 10); i++) {
          paint.rect(left + 1, top + 1 + i * 2, 19, 1, HAZE, 0.8);
        }
        paint.frame(left, top, 21, 21, HAZE);
        paint.image(iconTexture("signNo"), hitX + 0.5, rows[key] + 0.5, { tint: 0xf7_ef_d8 });
        continue;
      }
      const down = guard && view.held;
      paint.rect(left + 1, top + 1, 19, 19, tint, down ? 0.5 : 0.14);
      paint.frame(left, top, 21, 21, down ? WHITE : tint, down ? 1 : 0.7);
    }
  }

  /** Counts 1 2 3 4 through a bar. The 1 itself is left out where a note stands on it. */
  #count(start: number, first: number) {
    const paint = this.#painter;
    const { y, hitX } = this.#layout.lane;
    for (let i = first; i < 4; i++) {
      const left = this.#at(start + i);
      if (this.#seen(start + i)) {
        const now = Math.abs(left - hitX) < 9;
        paint.image(textTexture(String(i + 1), "#f7efd8"), left, y + 27, {
          scale: now ? 2 : 1,
          alpha: left < hitX - 9 ? 0.25 : 1,
        });
      }
    }
  }

  #fade(left: number) {
    const { x } = this.#layout.lane;
    return Math.max(0, Math.min(1, (this.#right - left) / 14, (left - x - 6) / 8));
  }

  /** A held guard is drawn as a tail: bright while it is down, dim once let go early. */
  #tail({ beat, hold = 0, state }: NoteView, view: View, now: number) {
    const paint = this.#painter;
    const { rows, hitX, x } = this.#layout.lane;
    const down = state === "hit" || state === "locked";
    const from = Math.max(x + 2, down ? hitX : this.#at(beat));
    const to = Math.min(this.#right - 2, this.#at(beat + hold));
    if (to <= from || (down && now > beat + hold)) {
      return;
    }
    const live = down && view.held;
    const color = state === "miss" ? RED : down && !view.held ? HAZE : TEAL;
    const top = rows.guard - (live ? 5 : 4);
    const tall = live ? 11 : 9;
    paint.rect(from, top, to - from, tall, color, live ? 0.9 : 0.55);
    paint.rect(from, top, to - from, 2, live ? WHITE : MINT, state === "miss" ? 0.3 : 0.8);
    paint.rect(to - 2, top - 1, 2, tall + 2, live ? WHITE : color, 0.9);
    if (live) {
      paint.image(plateTexture("guard", PICTURES[view.kit].guard), hitX + 0.5, rows.guard + 0.5);
    }
  }

  #note({ state, beat, key, move }: NoteView, view: View) {
    const { rows, x } = this.#layout.lane;
    const left = this.#at(beat);
    if (left > this.#right - 3 || left < x + 6 || state === "hit" || state === "locked") {
      return;
    }
    const missed = state === "miss";
    const paint = this.#painter;
    const top = rows[key] + (missed ? Math.min(7, (view.beat - beat) * 7) : 0);
    if (move === "solo" && !missed) {
      paint.frame(left - 12, top - 12, 25, 25, LIGHT, 0.7);
    }
    paint.image(plateTexture(key, PICTURES[view.kit][key]), left, top, {
      alpha: this.#fade(left) * (missed ? 0.4 : 1),
      tint: missed ? 0xc0_40_58 : WHITE,
    });
  }

  /** An open bar: the last combo, faint, and the fork of three openings on its 1. */
  #preview(bar: BarView, view: View) {
    const paint = this.#painter;
    const { rows, x, hitX } = this.#layout.lane;
    const pictures = PICTURES[view.kit];
    for (const note of bar.ghosts) {
      const left = this.#at(bar.start + note.step);
      if (note.step > 0 && left < this.#right - 3 && left > x + 6) {
        paint.image(ghostTexture(note.key, pictures[note.key]), left, rows[note.key], {
          alpha: this.#fade(left),
        });
      }
    }
    const at = this.#at(bar.start);
    if (at < hitX - 14 || at > this.#right - 3) {
      return;
    }
    const alpha = this.#fade(at);
    const beating = 0.5 + 0.5 * Math.cos(view.beat * Math.PI * 2);
    const { y } = this.#layout.lane;
    paint.rect(at - 17, y + 27, 8, 1, WHITE, alpha);
    for (const { key, ready, combo } of bar.openings) {
      const top = y + FORK[key];
      const side = Math.sign(top - y - 27);
      for (let i = 0; i < 6; i++) {
        paint.rect(at - 11 + i, y + 26 + side * i * 2.4, 2, 3, WHITE, alpha * (ready ? 0.9 : 0.2));
      }
      const picture = pictures[key];
      if (!ready) {
        paint.image(ghostTexture(key, picture), at + 2, top, { alpha: alpha * 0.9 });
        continue;
      }
      if (combo === "solo") {
        paint.frame(at - 8, top - 10, 21, 21, LIGHT, alpha * (0.4 + beating * 0.6));
      }
      paint.image(plateTexture(key, picture, true), at + 2, top, { alpha });
      const risk = combo === "solo" ? soloRisk(view, bar.start) : null;
      if (risk) {
        paint.image(iconTexture(risk), at + 16, top, {
          alpha,
          tint: risk === "dome" ? MINT : WHITE,
        });
      }
    }
  }

  #point({ beat, keys }: Coach, now: number) {
    const { rows, hitX } = this.#layout.lane;
    const paint = this.#painter;
    if (now > beat + 0.5) {
      return;
    }
    const grow = Math.round(1 + Math.cos(now * Math.PI * 2));
    for (const key of keys) {
      for (const x of new Set([Math.max(hitX, this.#at(beat)), hitX])) {
        const size = 12 + grow;
        if (x < this.#right - 14) {
          for (const [sx, sy] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ]) {
            const cx = x + sx * size;
            const cy = rows[key] + sy * size;
            paint.rect(Math.min(cx, cx - sx * 5), cy - 1, 6, 2, WHITE);
            paint.rect(cx - 1, Math.min(cy, cy - sy * 5), 2, 6, WHITE);
          }
        }
      }
    }
  }

  #burst() {
    const paint = this.#painter;
    const { hitX, beatW, rows } = this.#layout.lane;
    for (const pop of this.#pops) {
      const { key, verdict, offset, boosted } = pop;
      const p = pop.age / POP_MS[verdict];
      const y = rows[key];
      const color = VERDICT_COLOR[verdict];
      const fade = 1 - p * p;
      if (boosted) {
        // Leaves fly up: the archer's support made it land harder.
        for (let i = 0; i < 6; i++) {
          const left = hitX - 10 + i * 4;
          paint.rect(left, y - 8 - p * (10 + (i % 3) * 5), 3, 3, LEAF, fade);
        }
      } else if (verdict === "perfect") {
        paint.rect(hitX - 10, y - 10, 21, 21, WHITE, (1 - p) * 0.9);
        const reach = 9 + p * 15;
        for (let i = 0; i < 12; i++) {
          const angle = (i / 12) * Math.PI * 2;
          paint.rect(
            Math.round(hitX + Math.cos(angle) * reach) - 1,
            Math.round(y + Math.sin(angle) * reach) - 1,
            3,
            3,
            i % 2 ? color : HAND_COLOR[key],
            fade,
          );
        }
      } else if (verdict === "early" || verdict === "late") {
        // The gap itself: early stops short of the line, late has gone past it.
        const side = verdict === "early" ? 1 : -1;
        const gap = Math.max(4, Math.abs(offset) * beatW);
        const edge = hitX + side * gap;
        paint.rect(Math.min(hitX, edge), y - 4, gap, 9, color, fade * 0.85);
        paint.rect(edge - 1, y - 10, 3, 21, WHITE, fade);
      } else if (verdict === "miss") {
        // The note breaks: two halves of an empty ring fall apart.
        for (let i = 0; i < 16; i++) {
          const angle = ((i + 0.5) / 16) * Math.PI * 2;
          const side = Math.cos(angle) > 0 ? 1 : -1;
          paint.rect(
            Math.round(hitX + Math.cos(angle) * 10 + side * (1 + p * 7)) - 1,
            Math.round(y + Math.sin(angle) * 10 + p * p * 9) - 1,
            3,
            3,
            color,
            fade,
          );
        }
      } else if (verdict === "bare") {
        // A bang with no shield up: point to the guard row.
        paint.frame(hitX - 11, y - 11, 23, 23, SKY, fade);
        paint.image(iconTexture("shield"), hitX + 0.5, rows.guard + 0.5, { alpha: fade });
        for (let i = 0; i < 4; i++) {
          paint.rect(hitX - 6 + i * 2, y - 13 - i * 2, 13 - i * 4, 2, SKY, fade);
        }
      } else {
        const shake = Math.floor(pop.age / 30) % 2 ? 1 : -1;
        paint.frame(hitX - 11 + shake, y - 11, 23, 23, color, fade);
      }
    }
  }

  /** The other two players, bar by bar: only the kind of thing each is doing. */
  #strip(view: View, beat: number) {
    const paint = this.#painter;
    const { x, y, w, h } = this.#layout.strip;
    const { hitX } = this.#layout.lane;
    const row = Math.floor(h / 2);
    paint.rect(x, y, w, h, INK, 0.92);
    for (const [i, name] of BAND.entries()) {
      const top = y + i * row;
      for (const bar of view.bars) {
        const from = Math.max(hitX - 8, this.#at(bar.start) + 1);
        const to = Math.min(this.#right, this.#at(bar.start + 4));
        if (bar.step4 === 4 || to - from < 2) {
          continue;
        }
        const type = bar.types[name];
        const current = beat >= bar.start && beat < bar.start + 4;
        const quiet = type === "offence";
        paint.rect(from, top + 1, to - from, row - 2, TYPE_COLOR[type], quiet ? 0.12 : 0.3);
        // The dome is the healer's own support, and stops a crash.
        const sign = name === "healer" && type === "support" ? "dome" : type;
        const tint = name === "healer" && type === "support" ? MINT : TYPE_COLOR[type];
        if (to - from >= 9) {
          paint.image(iconTexture(sign), from + 6, top + row / 2, {
            tint,
            alpha: current || !quiet ? 1 : 0.65,
          });
        }
      }
      const hop = this.#hops[name];
      const lit = Math.max(0, 1 - hop.age / HOP_MS);
      paint.rect(x, top + 1, 12, row - 2, hop.hit ? PARTNER_COLOR[name] : EMBER, lit * 0.7);
      paint.image(iconTexture(name), x + 6, top + row / 2 - (hop.hit ? lit * 2 : -lit * 2), {
        alpha: 0.9,
      });
    }
    paint.rect(x, y, w, 1, DUSK);
    paint.rect(hitX, y, 1, h, WHITE, 0.5);
    paint.rect(x, y + h - 1, w, 1, DUSK);
  }
}
