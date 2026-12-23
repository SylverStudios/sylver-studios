import type { BarView, CoreEvent, Key, Layout, NoteView, Partner, View } from "./contract.ts";
import { judge, VERDICT_COLOR } from "./feedback.ts";
import type { Verdict } from "./feedback.ts";
import { RULES } from "./data/rules.ts";
import type { Painter } from "./painter.ts";
import { guardTexture, iconTexture, joinedTexture, plateTexture, textTexture } from "./plates.ts";
import {
  DUSK,
  FLOW_COLOR,
  HAND_COLOR,
  HAZE,
  INK,
  LIGHT,
  LIGHT_COLOR,
  MODE_COLOR,
  PICTURES,
  RED,
  TEAL,
  WHITE,
} from "./theme.ts";

const KEYS: Array<Key> = ["q", "w"];
const BAND: Array<Partner> = ["archer", "healer"];
const POP_MS: Record<Verdict, number> = {
  perfect: 300,
  early: 400,
  late: 400,
  shut: 400,
  free: 160,
  miss: 460,
};
const LAMP_MS = 220;
/** Room over the rows for the sign on each 1. */
const SIGN_Y = 4;

interface Pop {
  key: Key;
  verdict: Verdict;
  offset: number;
  age: number;
  /** A wild press while the other hand had a note to play. */
  other: boolean;
}
/** Which pads to point at on one 1: the first minute and the replay of a loss. */
export interface Coach {
  beat: number;
  keys: Array<Key>;
}
export interface LaneMood {
  coach: Coach | null;
  /** Keep counting 1 2 3 4: nobody has played the first 1 yet. */
  counting?: boolean;
}

/** The crash still to be answered by hand, if there is one. */
export function openCrash({ crash, warded }: View) {
  const live =
    crash?.state === "waiting" || crash?.state === "winding" || crash?.state === "landed";
  return live && !warded ? crash : null;
}

/** The rolling score. Notes travel right to left and are played on the hit line. */
export class Lane {
  #pops: Array<Pop> = [];
  #lamps: Record<Partner, { age: number; hit: boolean }> = {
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
      this.#lamps[name] = { age: Infinity, hit: true };
    }
  }

  event(event: CoreEvent, view: View) {
    const verdict = judge(event);
    if (verdict) {
      const other = view.bars.some(({ notes }) =>
        notes.some(
          ({ state, beat, keys }) =>
            state === "upcoming" &&
            Math.abs(beat - event.beat) <= RULES.windows.early &&
            !keys.includes(verdict.key),
        ),
      );
      this.#pops.push({ ...verdict, other, age: 0 });
    } else if (event.type === "hit" || event.type === "miss") {
      const { actor } = event;
      if (actor === "archer" || actor === "healer") {
        this.#lamps[actor] = { age: 0, hit: event.type === "hit" };
      }
    }
  }

  /** Moves the marks on by some milliseconds. */
  age(dt: number) {
    for (const mark of [...this.#pops, this.#lamps.archer, this.#lamps.healer]) {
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
    this.#line(view, beat, coach);
    for (const { start } of beat < 0.5 ? [{ start: -4 }] : []) {
      this.#count(start, 0);
    }
    for (const bar of view.bars) {
      if (counting && bar.start >= 0) {
        this.#count(bar.start, 1);
      }
      for (const note of bar.notes.filter(({ keys }) => keys.length === 1)) {
        this.#note(note, view);
      }
      this.#one(bar, view);
    }
    if (coach) {
      this.#point(coach, beat);
    }
    this.#burst();
    this.#band(view);
    paint.rect(x, y, w, 1, MODE_COLOR[view.mode]);
  }

  #ground({ start, mode, light, step4 }: BarView) {
    const paint = this.#painter;
    const { x, y, h } = this.#layout.lane;
    const left = Math.max(x, this.#at(start));
    const end = step4 === 4 ? left : Math.min(this.#right, this.#at(start + 4));
    if (end > left) {
      const color = MODE_COLOR[mode];
      paint.rect(left, y, end - left, h, color, mode === "attack" ? 0.07 : 0.15);
      paint.rect(left, y + 1, end - left, 2, color, 0.9);
      const filling = step4 === 3;
      paint.rect(left, y + h - 2, end - left, 2, LIGHT_COLOR[light], filling ? 1 : 0.45);
    }
    for (let step = 0; step < (step4 === 4 ? 1 : 4); step++) {
      const line = this.#at(start + step);
      if (line >= x && line < this.#right) {
        paint.rect(line, y + 3, 1, h - 5, step ? DUSK : HAZE, step ? 0.8 : 1);
      }
    }
  }

  /** Four notches that grow into the 1: red for the boss, teal under the ward, gold for the band. */
  #swells(view: View) {
    const paint = this.#painter;
    const { y } = this.#layout.lane;
    const crashes = [view.phrase.crash, view.crash].filter(
      (crash, i, all) => crash && all.findIndex((other) => other?.beat === crash.beat) === i,
    );
    for (const crash of crashes) {
      if (!crash) {
        continue;
      }
      const done = crash.beat < view.phrase.end && view.phrase.crash?.beat !== crash.beat;
      const safe = done ? crash.state === "blocked" : view.warded;
      const color = safe ? TEAL : RED;
      this.#swell(crash.beat, color, done);
      if (this.#seen(crash.beat)) {
        const sign = safe ? "signWard" : "signCrash";
        paint.image(iconTexture(sign), this.#at(crash.beat), y + SIGN_Y, {
          tint: done ? HAZE : safe ? 0x9f_f5_da : 0xff_85_61,
        });
      }
    }
    const closing = view.bars.find(({ step4 }) => step4 === 4);
    if (closing) {
      this.#swell(closing.start, LIGHT, false);
      if (this.#seen(closing.start)) {
        for (const [i, player] of (["archer", "tank", "healer"] as const).entries()) {
          paint.image(iconTexture("signFill"), this.#at(closing.start) + (i - 1) * 8, y + SIGN_Y, {
            tint: LIGHT_COLOR[player],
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
    const middle = y + h / 2 + 3;
    for (let i = 0; i < 4; i++) {
      const left = Math.max(x, this.#at(lands - 4 + i) + 1);
      const end = Math.min(this.#right, this.#at(lands - 3 + i));
      const half = ((h - 12) / 2) * ((i + 1) / 4);
      paint.rect(left, middle - half, end - left, half * 2, color, done ? 0.1 : 0.2 + i * 0.07);
    }
    const at = this.#at(lands);
    if (at > x - 12 && at < this.#right + 12) {
      const left = Math.max(x, at - 13);
      const end = Math.min(this.#right, at + 14);
      paint.rect(left, y + 7, end - left, h - 9, color, done ? 0.12 : 0.55);
    }
  }

  /** The hit line and one ring per hand. A shut pad is hatched until it opens again. */
  #line(view: View, beat: number, coach: Coach | null) {
    const paint = this.#painter;
    const { y, h, hitX, rows } = this.#layout.lane;
    const color = FLOW_COLOR[view.flow.tier];
    const pulse = 1 - (((beat % 1) + 1) % 1);
    paint.rect(hitX - 3, y + 3, 7, h - 5, color, 0.12 + pulse * 0.2);
    paint.rect(hitX, y + 1, 1, h - 3, WHITE);
    const one = view.bars.find(({ start }) => Math.abs(start - beat) <= 1 && start >= beat - 0.25);
    const both = one?.notes[0]?.state === "upcoming" && one.notes[0].keys.length === 2;
    for (const key of KEYS) {
      const until = view.closed[key];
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
      const open = both ? 1 - Math.max(0, one.start - beat) : 0;
      paint.rect(left + 1, top + 1, 19, 19, tint, 0.14 + open * 0.3);
      paint.frame(left, top, 21, 21, tint, 0.7 + open * 0.3);
      if (open > 0 && !coach) {
        const reach = Math.round((1 - open) * 8);
        paint.frame(left - 1 - reach, top - 1 - reach, 23 + reach * 2, 23 + reach * 2, tint, open);
      }
    }
  }

  /** Counts 1 2 3 4 through a bar. The 1 itself is left out where a note stands on it. */
  #count(start: number, first: number) {
    const paint = this.#painter;
    const { y, h, hitX } = this.#layout.lane;
    for (let i = first; i < 4; i++) {
      const left = this.#at(start + i);
      if (this.#seen(start + i)) {
        const now = Math.abs(left - hitX) < 9;
        paint.image(textTexture(String(i + 1), "#f7efd8"), left, y + h / 2 + 3, {
          scale: now ? 3 : 2,
          alpha: left < hitX - 9 ? 0.25 : 1,
        });
      }
    }
  }

  #fade(left: number) {
    const { x } = this.#layout.lane;
    return Math.max(0, Math.min(1, (this.#right - left) / 14, (left - x - 6) / 8));
  }

  /**
   * What a 1 asks for. A choice is a fork: two separate notes on two branches. A fill is one plate
   * across both rows. Before a crash the hand that stops it wears the shield the tank raises.
   */
  #one(bar: BarView, view: View) {
    const paint = this.#painter;
    const { y, rows, hitX } = this.#layout.lane;
    const at = this.#at(bar.start);
    const alpha = this.#fade(at);
    const ones = bar.notes.filter(({ step, keys }) => step === 0 && keys.length === 2);
    const offered = view.phrase.light === "tank" && view.phrase.offer?.beat === bar.start;
    const partner = bar.step4 === 3 && bar.light !== "tank";
    if (at < hitX - 14 || at > this.#right - 3) {
      return;
    }
    if (partner) {
      const tint = LIGHT_COLOR[bar.light];
      paint.image(iconTexture("signFill"), at, y + SIGN_Y, { alpha, tint });
    }
    const [note] = ones;
    if (!note || note.state !== "upcoming") {
      if (note?.state === "miss") {
        this.#note(note, view);
      }
      return;
    }
    const pictures = PICTURES[view.kit];
    const middle = (rows.q + rows.w) / 2;
    const beating = 0.5 + 0.5 * Math.cos(view.beat * Math.PI * 2);
    if (offered) {
      const plate = joinedTexture(pictures.q, pictures.w, rows.q - rows.w);
      // Under an open crash a fill is a risk, so it is only sketched over the choice.
      const safe = view.warded || !view.phrase.crash;
      if (safe) {
        const { width, height } = plate;
        const grow = Math.round(beating * 2);
        const left = at - width / 2 - grow;
        paint.frame(
          left,
          middle - height / 2 - grow,
          width + grow * 2,
          height + grow * 2,
          LIGHT,
          alpha,
        );
        paint.image(plate, at, middle, { alpha });
        return;
      }
      paint.frame(
        at - 13,
        rows.w - 13,
        27,
        rows.q - rows.w + 27,
        LIGHT,
        alpha * (0.4 + beating * 0.4),
      );
      paint.image(iconTexture("signFill"), at, y + SIGN_Y, { alpha, tint: LIGHT });
    }
    const danger = openCrash(view)?.beat === bar.start;
    for (const key of KEYS) {
      const quiet = danger && key === "q";
      const side = key === "w" ? -1 : 1;
      for (let i = 0; i < 6; i++) {
        const height = middle + side * (i * 1.2) - 1;
        paint.rect(at - 14 + i, height, 2, 3, WHITE, alpha * (quiet ? 0.25 : 1));
      }
      if (danger && key === "w") {
        paint.image(guardTexture(1), at, rows.w + 2, {
          alpha,
          tint: beating > 0.5 ? WHITE : 0xb8_ed_ff,
        });
      }
      const kind = key === "w" ? "guard" : "attack";
      paint.image(plateTexture(kind, pictures[key]), at, rows[key], {
        alpha: alpha * (quiet ? 0.35 : 1),
      });
    }
    paint.rect(at - 19, middle - 1, 6, 2, WHITE, alpha);
  }

  #note({ state, beat, key }: NoteView, view: View) {
    const { rows, x } = this.#layout.lane;
    const left = this.#at(beat);
    if (left > this.#right - 3 || left < x + 6 || state === "hit" || state === "locked") {
      return;
    }
    const missed = state === "miss";
    this.#painter.image(
      plateTexture(key, PICTURES[view.kit][key]),
      left,
      rows[key] + (missed ? Math.min(7, (view.beat - beat) * 7) : 0),
      { alpha: this.#fade(left) * (missed ? 0.4 : 1), tint: missed ? 0xc0_40_58 : WHITE },
    );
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
        const size = 13 + grow;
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
      const { key, verdict, offset } = pop;
      const p = pop.age / POP_MS[verdict];
      const y = rows[key];
      const color = VERDICT_COLOR[verdict];
      const fade = 1 - p * p;
      if (verdict === "perfect") {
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
        // The arrow points the way the press was off. The partners' column leaves it no room past a late edge.
        const tail = side > 0 ? edge + 4 : hitX + 9;
        for (let i = 0; i < 3; i++) {
          paint.rect(tail + side * i * 2, y - 5 + i * 2, 2, 11 - i * 4, color, fade);
        }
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
      } else {
        const shake = Math.floor(pop.age / 30) % 2 ? 1 : -1;
        paint.frame(hitX - 11 + shake, y - 11, 23, 23, color, fade);
        if (verdict === "shut" && pop.other) {
          // The other hand had the note: point across to its row.
          const way = key === "w" ? 1 : -1;
          for (let i = 0; i < 5; i++) {
            const wide = 11 - i * 2;
            const tip = y + way * (13 + i * 2 + Math.round(p * 4));
            paint.rect(
              hitX + 13 - wide / 2 + 4,
              tip,
              wide,
              2,
              HAND_COLOR[key === "w" ? "q" : "w"],
              fade,
            );
          }
        }
      }
    }
  }

  /** The other two players, beside the line: they light when they play and drop when they miss. */
  #band({ phrase: { light }, hold }: View) {
    const paint = this.#painter;
    const { x, h, y, rows } = this.#layout.lane;
    paint.rect(x, y + 1, 11, h - 1, INK, 0.9);
    for (const [i, name] of BAND.entries()) {
      const lamp = this.#lamps[name];
      const lit = Math.max(0, 1 - lamp.age / LAMP_MS);
      const color = LIGHT_COLOR[name];
      const top = i ? rows.q : rows.w;
      if (light === name) {
        paint.rect(x, top - 10, 11, 20, color, 0.45);
      }
      paint.rect(x, top - 8, 11, 16, lamp.hit ? color : RED, lit * 0.8);
      paint.image(iconTexture(name), x + 5.5, top + (lamp.hit ? -lit * 2 : lit * 3), {
        alpha: lit || light === name ? 1 : 0.55,
        tint: lamp.hit || !lit ? WHITE : 0xc0_40_58,
      });
      const full = hold[name] >= RULES.hold;
      paint.rect(x + 1, top + 8, Math.round(9 * hold[name]), 2, full ? color : DUSK);
    }
  }
}
