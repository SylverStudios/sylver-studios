import type { BarView, CoreEvent, Key, Layout, NoteView, Partner, View } from "./contract.ts";
import { judge, VERDICT_COLOR } from "./feedback.ts";
import type { Verdict } from "./feedback.ts";
import { RULES } from "./data/rules.ts";
import type { Painter } from "./painter.ts";
import { iconTexture, plateTexture, textTexture } from "./plates.ts";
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
  early: 340,
  late: 340,
  shut: 260,
  free: 160,
  miss: 340,
};
const LAMP_MS = 220;
/** Room over the rows for the sign on each 1. */
const SIGN_Y = 4;

interface Pop {
  key: Key;
  verdict: Verdict;
  offset: number;
  age: number;
}
/** Which pads to point at on one 1: the first minute and the replay of a loss. */
export interface Coach {
  beat: number;
  keys: Array<Key>;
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

  event(event: CoreEvent) {
    const verdict = judge(event);
    if (verdict) {
      this.#pops.push({ ...verdict, age: 0 });
    } else if (event.type === "hit" || event.type === "miss") {
      const { actor } = event;
      if (actor === "archer" || actor === "healer") {
        this.#lamps[actor] = { age: 0, hit: event.type === "hit" };
      }
    }
  }

  get #right() {
    const { x, w } = this.#layout.lane;
    return x + w;
  }

  /** `beat` can differ from view.beat while the score rolls back in after a pause. */
  draw(view: View, beat: number, { dt, coach }: { dt: number; coach: Coach | null }) {
    const paint = this.#painter;
    const { x, y, w, h, hitX, beatW } = this.#layout.lane;
    this.#at = (when) => hitX + (when - beat) * beatW;
    paint.rect(x, y, w, h, INK, 0.88);
    for (const bar of view.bars) {
      this.#ground(bar);
    }
    this.#swells(view);
    this.#line(view, beat, coach);
    if (beat < 0.5) {
      this.#count();
    }
    for (const bar of view.bars) {
      this.#chord(bar, view);
      for (const note of bar.notes) {
        this.#note(note, view);
      }
    }
    if (coach) {
      this.#point(coach, beat);
    }
    this.#burst(dt);
    this.#band(view, dt);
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
        paint.rect(left + 1, top + 1, 19, 19, INK, 0.9);
        for (let i = 2; i < 19; i += 2) {
          paint.rect(left + i, top + i, 2, 2, HAZE);
          paint.rect(left + 19 - i, top + i, 2, 2, HAZE);
        }
        paint.rect(left + 1, top + 18, 19 * Math.min(1, until - beat), 2, HAZE);
        paint.frame(left, top, 21, 21, HAZE);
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

  /** Counts 1 2 3 4 into the first 1. */
  #count() {
    const paint = this.#painter;
    const { y, h, hitX } = this.#layout.lane;
    for (let i = 0; i < 4; i++) {
      const left = this.#at(i - 4);
      if (this.#seen(i - 4)) {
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

  /** Two notes that go together are joined. The offer to do so on a 1 has a bolt over it. */
  #chord(bar: BarView, view: View) {
    const paint = this.#painter;
    const { y, rows, hitX } = this.#layout.lane;
    const at = this.#at(bar.start);
    if (at < hitX - 10 || at > this.#right) {
      return;
    }
    const alpha = this.#fade(at);
    const pair = bar.notes.filter(({ step, state }) => step === 0 && state === "upcoming");
    const { offer, light } = view.phrase;
    const offered = light === "tank" && offer?.beat === bar.start && pair.length > 0;
    if (pair.length === 2 || offered) {
      const blink = offered ? 0.8 + 0.2 * Math.cos(view.beat * Math.PI * 2) : 1;
      const tall = rows.q - rows.w;
      paint.rect(at - 5, rows.w, 11, tall, LIGHT, alpha * blink);
      paint.frame(at - 12, rows.w - 12, 25, tall + 24, LIGHT, alpha * blink);
      paint.frame(at - 13, rows.w - 13, 27, tall + 26, LIGHT, alpha * blink);
    }
    const partner = bar.step4 === 3 && bar.light !== "tank";
    if (offered || partner) {
      const tint = offered ? LIGHT : LIGHT_COLOR[bar.light];
      paint.image(iconTexture("signFill"), at, y + SIGN_Y, { alpha, tint });
    }
  }

  #note({ state, beat, key, keys }: NoteView, view: View) {
    const { rows, x } = this.#layout.lane;
    const left = this.#at(beat);
    if (left > this.#right - 3 || left < x + 6 || state === "hit" || state === "locked") {
      return;
    }
    const pictures = PICTURES[view.kit];
    const missed = state === "miss";
    const lead = keys.length === 2;
    for (const hand of lead ? keys : [key]) {
      const kind = lead ? (hand === "w" ? "guard" : "attack") : hand;
      this.#painter.image(
        plateTexture(kind, pictures[hand]),
        left,
        rows[hand] + (missed ? Math.min(7, (view.beat - beat) * 7) : 0),
        {
          alpha: this.#fade(left) * (missed ? 0.45 : 1),
          tint: missed ? 0xc0_40_58 : WHITE,
        },
      );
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

  #burst(dt: number) {
    const paint = this.#painter;
    const { hitX, beatW, rows } = this.#layout.lane;
    for (const pop of this.#pops) {
      pop.age += dt;
      const { key, verdict, offset } = pop;
      const p = pop.age / POP_MS[verdict];
      if (p >= 1) {
        continue;
      }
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
        for (let i = 0; i < 3; i++) {
          const x = edge + side * (4 + i * 2);
          paint.rect(x - (side < 0 ? 1 : 0), y - 5 + i * 2, 2, 11 - i * 4, color, fade);
        }
      } else if (verdict === "miss") {
        const size = 25 - Math.round(p * 8);
        paint.frame(hitX - (size >> 1), y - (size >> 1), size, size, color, fade);
        paint.frame(hitX - (size >> 1) + 1, y - (size >> 1) + 1, size - 2, size - 2, color, fade);
      } else {
        const shake = Math.floor(pop.age / 30) % 2 ? 1 : -1;
        paint.frame(hitX - 11 + shake, y - 11, 23, 23, color, fade);
      }
    }
    this.#pops = this.#pops.filter(({ age, verdict }) => age < POP_MS[verdict]);
  }

  /** The other two players, beside the line: they light when they play and drop when they miss. */
  #band({ phrase: { light }, hold }: View, dt: number) {
    const paint = this.#painter;
    const { x, h, y, rows } = this.#layout.lane;
    paint.rect(x, y + 1, 11, h - 1, INK, 0.9);
    for (const [i, name] of BAND.entries()) {
      const lamp = this.#lamps[name];
      lamp.age += dt;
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
