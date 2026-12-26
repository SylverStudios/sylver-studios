import type { CoreEvent, Key, Layout, Rect, Seat, View } from "./contract.ts";
import { RULES } from "./data/rules.ts";
import { judge, VERDICT_COLOR } from "./feedback.ts";
import type { Verdict } from "./feedback.ts";
import { closedFor, heldBy, sideOf } from "./lane.ts";
import type { Coach } from "./lane.ts";
import type { Painter } from "./painter.ts";
import { iconTexture } from "./plates.ts";
import {
  HAND_COLOR,
  HAZE,
  INK,
  LETTER_ICON,
  LIGHT,
  MINT,
  NIGHT,
  PICTURES,
  SEAT_COLOR,
  SOLO_KEYS,
  WHITE,
} from "./theme.ts";
import type { Letter } from "./theme.ts";

const KEYS: Array<Key> = ["guard", "light", "heavy"];
const HEALER_COLOR: Record<Key, number> = { guard: 0x3c_c7_b2, light: MINT, heavy: 0xee_f3_fb };
const FLASH_MS = 240;

/** One character's three pads. Each fills as its next moment comes closer and is bright while it can be hit. */
export class Pads {
  #flash = {
    guard: { verdict: "free" as Verdict, age: Infinity },
    light: { verdict: "free" as Verdict, age: Infinity },
    heavy: { verdict: "free" as Verdict, age: Infinity },
  };
  #layout: Layout;
  /** The key on each cap. */
  keys: Record<Key, Letter> = SOLO_KEYS;
  readonly #painter: Painter;
  readonly #seat: Seat;

  constructor(painter: Painter, layout: Layout, seat: Seat) {
    this.#painter = painter;
    this.#layout = layout;
    this.#seat = seat;
  }

  resize(layout: Layout) {
    this.#layout = layout;
  }

  reset() {
    for (const key of KEYS) {
      this.#flash[key] = { verdict: "free", age: Infinity };
    }
  }

  event(event: CoreEvent) {
    const verdict = judge(event, this.#seat);
    if (verdict) {
      this.#flash[verdict.key] = { verdict: verdict.verdict, age: 0 };
    }
  }

  /** Moves the flashes on by some milliseconds. */
  age(dt: number) {
    for (const key of KEYS) {
      this.#flash[key].age += dt;
    }
  }

  /** A touch that cannot count right now still shows. */
  touch(key: Key) {
    this.#flash[key] = { verdict: "free", age: 0 };
  }

  /**
   * Thumb zones are larger than the drawn pads: guard takes the whole left corner, light and heavy split
   * the right one.
   */
  at(x: number, y: number): Key | null {
    const { controls, orientation, pads, width } = this.#layout;
    const { guard, light, heavy } = pads;
    if (controls === "keys") {
      return (
        KEYS.find((key) => {
          const { x: left, y: top, w, h } = pads[key];
          return x >= left && x < left + w && y >= top && y < top + h;
        }) ?? null
      );
    }
    if (orientation === "portrait") {
      if (y < guard.y - 2) {
        return null;
      }
      return x < width / 2 ? "guard" : x < heavy.x - 1 ? "light" : "heavy";
    }
    const column = x < width / 2 ? guard : light;
    const outside = x < column.x - 8 || x > column.x + column.w + 8;
    if (y < heavy.y - 24 || (outside && x > guard.x + guard.w && x < light.x)) {
      return null;
    }
    return x < width / 2 ? "guard" : y < light.y - 1 ? "heavy" : "light";
  }

  draw(view: View, beat: number, coach: Coach | null) {
    const { pause } = this.#layout;
    const paint = this.#painter;
    for (const key of KEYS) {
      this.#pad(view, beat, key, coach);
    }
    paint.rect(pause.x, pause.y, pause.w, pause.h, INK, 0.55);
    paint.image(iconTexture("pause"), pause.x + pause.w / 2, pause.y + pause.h / 2, { alpha: 0.8 });
  }

  /** The beat of the next thing this input does, on the lane or as the opening of an open bar. */
  #next(view: View, key: Key) {
    for (const whole of view.bars) {
      const bar = sideOf(whole, this.#seat);
      if (bar.chosen) {
        const note = bar.notes.find((each) => each.state === "upcoming" && each.key === key);
        if (note) {
          return note.beat;
        }
      } else if (bar.openings.some((opening) => opening.key === key && opening.ready)) {
        return bar.start;
      }
    }
    return null;
  }

  #pad(view: View, beat: number, key: Key, coach: Coach | null) {
    const { pads, controls } = this.#layout;
    const paint = this.#painter;
    const pad = pads[key];
    const flash = this.#flash[key];
    const next = this.#next(view, key);
    const near = next === null ? 0 : Math.max(0, 1 - Math.max(0, next - beat));
    const until = closedFor(view, this.#seat)[key];
    const shut = until === null ? 0 : Math.min(1, until - beat);
    const down = key === "guard" && heldBy(view, this.#seat);
    const hers = this.#seat === "healer";
    const earned = hers ? view.healer!.dome : view.solo;
    const playing = !hers && view.solo.playing;
    const ready = key === "heavy" && earned.ready && !playing;
    const color = (hers ? HEALER_COLOR : HAND_COLOR)[key];
    this.#face(pad, { near, shut, color, down });
    const beating = 1 - (((beat % 1) + 1) % 1);
    if (ready) {
      paint.rect(pad.x, pad.y, pad.w, pad.h, LIGHT, 0.12 + beating * 0.18);
      paint.frame(pad.x - 1, pad.y - 1, pad.w + 2, pad.h + 2, LIGHT);
    }
    if (coach?.keys.includes(key) && Math.abs(coach.beat - beat - 1.75) < 2.25) {
      const glow = 0.5 + 0.5 * Math.cos(beat * Math.PI * 2);
      paint.frame(pad.x - 2, pad.y - 2, pad.w + 4, pad.h + 4, WHITE, glow);
      paint.frame(pad.x - 1, pad.y - 1, pad.w + 2, pad.h + 2, color, 1);
    }
    this.#mark(pad, key);
    const age = Math.min(1, flash.age / FLASH_MS);
    const jolt = flash.verdict === "shut" && age < 1 ? (Math.floor(flash.age / 30) % 2) * 2 - 1 : 0;
    const drop = down ? 3 : Math.round((1 - age) * 3);
    const middle = pad.y + pad.h / 2 + (flash.verdict === "shut" ? 0 : drop);
    const alpha = shut ? 0.55 : 1;
    const picture = iconTexture(PICTURES[view.kit][this.#seat][key]);
    const stacks = key === "guard";
    const narrow = controls === "keys" && pad.w < 30;
    if (controls === "thumbs") {
      const scale = Math.max(1, Math.min(3, Math.floor(Math.min(pad.w, pad.h) / 18)));
      paint.image(picture, pad.x + pad.w / 2 + jolt, middle - (stacks ? 5 : 0), { scale, alpha });
    } else if (narrow) {
      // The key over its picture, and the pips of the earned one down the side.
      paint.image(iconTexture(LETTER_ICON[this.keys[key]]), pad.x + 9 + jolt, middle - 5);
      paint.image(picture, pad.x + 9 + jolt, middle + 7, { alpha, scale: 0.75 });
    } else {
      paint.image(iconTexture(LETTER_ICON[this.keys[key]]), pad.x + 11 + jolt, middle, {
        scale: 2,
      });
      paint.image(picture, pad.x + 31 + jolt, middle, { alpha });
    }
    if (stacks) {
      this.#stacks(view, pad);
    }
    if (key === "heavy" && ready) {
      const sign = iconTexture(hers ? "dome" : "solo");
      const at = narrow ? pad.x + pad.w - 6 : pad.x + pad.w / 2;
      paint.image(sign, at, pad.y + 8, { scale: narrow ? 1 : 2, tint: LIGHT });
    } else if (key === "heavy") {
      // What the earned one still needs.
      const { charge, need } = earned;
      const width = Math.floor((pad.w - 8) / need);
      for (let i = 0; i < need; i++) {
        paint.rect(
          pad.x + 4 + i * width,
          pad.y + 4,
          width - 2,
          3,
          i < charge ? LIGHT : HAZE,
          i < charge ? 1 : 0.4,
        );
      }
    }
  }

  /** Stacks sit on the guard pad as well as on the tank, filled ones first. */
  #stacks(view: View, pad: Rect) {
    const { stacks, phrase } = view;
    const held = heldBy(view, this.#seat);
    const paint = this.#painter;
    const thumbs = this.#layout.controls === "thumbs";
    const size = thumbs ? 2 : 1;
    const want = phrase.crash && !phrase.crash.dome ? phrase.crash.size : 0;
    for (let i = 0; i < stacks.max; i++) {
      const x = thumbs ? pad.x + pad.w / 2 + (i - (stacks.max - 1) / 2) * 16 : pad.x + pad.w - 4;
      const y = thumbs ? pad.y + pad.h - 11 : pad.y + 4 + i * 7;
      const has = i < stacks.now;
      const owner = view.healer && has ? stacks.by[i] : null;
      paint.image(iconTexture(owner ? (owner === "tank" ? "kite" : "seal") : "stack"), x, y, {
        scale: size,
        alpha: has ? 1 : 0.22,
        tint: owner ? SEAT_COLOR[owner] : has && !held ? 0xdd_ff_f4 : 0xff_ff_ff,
      });
      // One bang banked towards the next stack: it shows half full.
      const spare = this.#seat === "tank" ? stacks.spare : view.healer!.spare;
      if (spare && i === Math.min(stacks.now, stacks.max - 1) && !has) {
        paint.rect(x - 3 * size, y, 6 * size, 4 * size, 0x9f_ff_e0, 0.9);
      }
      if (!has && i < want && thumbs) {
        paint.image(iconTexture("pip"), x, y, { scale: 1, alpha: 0.85 });
      }
    }
  }

  #face(
    { x, y, w, h }: Rect,
    { near, shut, color, down }: { near: number; shut: number; color: number; down: boolean },
  ) {
    const paint = this.#painter;
    const open = near >= 1 - RULES.windows.early;
    paint.rect(x, y, w, h, NIGHT, 0.88);
    if (shut) {
      for (let row = 2; row < (h - 2) * shut; row += 4) {
        paint.rect(x + 1, y + row, w - 2, 2, HAZE, 0.35);
      }
      paint.frame(x, y, w, h, HAZE);
      return;
    }
    if (down) {
      paint.rect(x + 1, y + 1, w - 2, h - 2, color, 0.55);
      paint.frame(x, y, w, h, WHITE);
      paint.frame(x + 1, y + 1, w - 2, h - 2, color);
      paint.frame(x + 2, y + 2, w - 4, h - 4, color, 0.6);
      return;
    }
    const rise = (h - 2) * near;
    paint.rect(x + 1, y + h - 1 - rise, w - 2, rise, color, open ? 0.42 : 0.24);
    paint.frame(x, y, w, h, color, open ? 1 : 0.5);
    if (open) {
      paint.frame(x + 1, y + 1, w - 2, h - 2, color);
    }
  }

  /** The answer to a touch, on the pad itself. Early leans right and late leans left, as on the line. */
  #mark({ x, y, w, h }: Rect, key: Key) {
    const paint = this.#painter;
    const { verdict, age } = this.#flash[key];
    const p = age / FLASH_MS;
    if (p >= 1) {
      return;
    }
    const color = VERDICT_COLOR[verdict];
    const fade = 1 - p;
    if (verdict === "perfect") {
      paint.rect(x, y, w, h, WHITE, fade * 0.35);
      paint.rect(x, y, w, h, color, fade * 0.6);
      const grow = Math.round(p * 4);
      paint.frame(x - grow, y - grow, w + grow * 2, h + grow * 2, WHITE, fade);
    } else if (verdict === "early" || verdict === "late") {
      const half = Math.floor(w / 2);
      paint.rect(verdict === "early" ? x + w - half : x, y, half, h, color, fade * 0.7);
      paint.frame(x, y, w, h, color, fade);
    } else if (verdict === "miss") {
      paint.frame(x, y, w, h, color, fade);
      paint.frame(x + 1, y + 1, w - 2, h - 2, color, fade);
      paint.frame(x + 2, y + 2, w - 4, h - 4, color, fade * 0.6);
    } else {
      paint.frame(x, y, w, h, color, fade);
    }
  }
}
