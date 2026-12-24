import type { CoreEvent, Key, Layout, Rect, View } from "./contract.ts";
import { RULES } from "./data/rules.ts";
import { judge, VERDICT_COLOR } from "./feedback.ts";
import type { Verdict } from "./feedback.ts";
import { cover, openCrash } from "./lane.ts";
import type { Coach } from "./lane.ts";
import type { Painter } from "./painter.ts";
import { guardSize } from "./art.ts";
import { guardTexture, iconTexture } from "./plates.ts";
import { HAND_COLOR, HAZE, INK, LIGHT, MODE_COLOR, NIGHT, PICTURES, WHITE } from "./theme.ts";

const KEYS: Array<Key> = ["q", "w"];
const FLASH_MS = 240;

/** The two pads. Each fills as its next moment comes closer and is bright while it can be hit. */
export class Pads {
  #flash: Record<Key, { verdict: Verdict; age: number }> = {
    q: { verdict: "free", age: Infinity },
    w: { verdict: "free", age: Infinity },
  };
  #layout: Layout;
  readonly #painter: Painter;

  constructor(painter: Painter, layout: Layout) {
    this.#painter = painter;
    this.#layout = layout;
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
    if (event.type === "choice") {
      // Neither hand was the answer, so neither pad keeps the look of a hit.
      this.touch("q");
      this.touch("w");
      return;
    }
    const verdict = judge(event);
    if (verdict) {
      this.#flash[verdict.key] = { verdict: verdict.verdict, age: 0 };
    }
  }

  /** Moves the flashes on by some milliseconds. */
  age(dt: number) {
    this.#flash.q.age += dt;
    this.#flash.w.age += dt;
  }

  /** A touch that cannot count right now still shows. */
  touch(key: Key) {
    this.#flash[key] = { verdict: "free", age: 0 };
  }

  /** Thumb zones are larger than the drawn pads: each takes the whole corner around it. */
  at(x: number, y: number): Key | null {
    const { controls, orientation, pads, width } = this.#layout;
    if (controls === "keys") {
      return (
        KEYS.find((key) => {
          const { x: left, y: top, w, h } = pads[key];
          return x >= left && x < left + w && y >= top && y < top + h;
        }) ?? null
      );
    }
    const key = x < width / 2 ? "q" : "w";
    const { x: left, y: top, w } = pads[key];
    const outside = orientation === "landscape" && (x < left - 8 || x > left + w + 8);
    return y < top - 2 && (orientation === "portrait" || y < top - 24)
      ? null
      : outside && x > w && x < width - w
        ? null
        : key;
  }

  draw(view: View, beat: number, coach: Coach | null) {
    const { pads, pause, controls } = this.#layout;
    const paint = this.#painter;
    const pictures = PICTURES[view.kit];
    const upcoming = view.bars
      .flatMap(({ notes }) => notes)
      .filter(({ state }) => state === "upcoming");
    for (const key of KEYS) {
      const flash = this.#flash[key];
      const next = upcoming.find(({ keys }) => keys.includes(key));
      const near = next ? Math.max(0, 1 - Math.max(0, next.beat - beat)) : 0;
      const until = view.closed[key];
      const shut = until === null ? 0 : Math.min(1, until - beat);
      const lead = next?.keys.length === 2;
      const color = lead ? MODE_COLOR[key === "w" ? "guard" : "attack"] : HAND_COLOR[key];
      const pad = pads[key];
      const wanted =
        !coach?.together && coach?.keys.includes(key) && Math.abs(coach.beat - beat - 1.75) < 2.25;
      this.#face(pad, { key, near, shut, color });
      if (wanted) {
        const glow = 0.5 + 0.5 * Math.cos(beat * Math.PI * 2);
        paint.frame(pad.x - 2, pad.y - 2, pad.w + 4, pad.h + 4, WHITE, glow);
        paint.frame(pad.x - 1, pad.y - 1, pad.w + 2, pad.h + 2, color, 1);
      }
      this.#mark(pad, key);
      const age = Math.min(1, flash.age / FLASH_MS);
      const jolt =
        flash.verdict === "shut" && age < 1 ? (Math.floor(flash.age / 30) % 2) * 2 - 1 : 0;
      const middle = pad.y + pad.h / 2 + (flash.verdict === "shut" ? 0 : Math.round((1 - age) * 3));
      const danger = openCrash(view);
      const guard =
        key === "w" && danger !== null && next?.beat === danger.beat && danger.beat - beat < 4;
      const alpha = shut ? 0.55 : 1;
      if (controls === "thumbs") {
        const shield = guardSize(1);
        const fits = Math.min(pad.w / shield.width, pad.h / shield.height);
        const size = Math.max(1, Math.min(3, Math.floor(fits * 2) / 2));
        const x = pad.x + pad.w / 2 + jolt;
        if (guard) {
          paint.image(guardTexture(size), x, middle);
        }
        paint.image(iconTexture(pictures[key]), x, middle - (guard ? size * 2 : 0), {
          scale: guard ? Math.floor(size) : 3,
          alpha,
        });
      } else {
        const letter = key === "q" ? "keyQ" : "keyW";
        paint.image(iconTexture(letter), pad.x + 12 + jolt, middle, { scale: 2 });
        paint.image(iconTexture(pictures[key]), pad.x + 31 + jolt, middle, { alpha });
      }
    }
    this.#together(view, beat, coach);
    paint.rect(pause.x, pause.y, pause.w, pause.h, INK, 0.55);
    paint.image(iconTexture("pause"), pause.x + pause.w / 2, pause.y + pause.h / 2, { alpha: 0.8 });
  }

  /** Both pads at once: one frame around the two and a bolt between them, for the bar before. */
  #together(view: View, beat: number, coach: Coach | null) {
    const { offer, light } = view.phrase;
    const taken = view.bars.some(
      ({ start, notes }) => start === offer?.beat && notes[0]?.state !== "upcoming",
    );
    if (!offer || light !== "tank" || taken || beat < offer.beat - 4) {
      return;
    }
    const paint = this.#painter;
    const { pads, controls } = this.#layout;
    const { q, w } = pads;
    const alpha = 0.65 + 0.35 * Math.cos(beat * Math.PI * 2);
    const guard = cover(view);
    if (coach?.together) {
      this.#press(beat);
    }
    for (const pad of [q, w]) {
      paint.frame(pad.x - 1, pad.y - 1, pad.w + 2, pad.h + 2, LIGHT, alpha);
      paint.frame(pad.x + 1, pad.y + 1, pad.w - 2, pad.h - 2, LIGHT, alpha);
    }
    if (controls === "keys") {
      paint.image(iconTexture("signFill"), q.x + q.w - 1, q.y - 1, { tint: LIGHT });
      return;
    }
    // Side by side the bolt sits in the gap. In wide view each pad carries its own.
    const near = w.x - q.x - q.w < 12;
    for (const x of near ? [(q.x + q.w + w.x) / 2] : [q.x + q.w / 2, w.x + w.w / 2]) {
      const y = near ? q.y + q.h / 2 : q.y + 12;
      const scale = near ? 2 : 1;
      paint.image(iconTexture(guard ?? "fill"), x, y, { scale, alpha: 0.5 + alpha / 2 });
    }
  }

  /** The first fill: both pads swell and light on the beat as one thing to press. */
  #press(beat: number) {
    const paint = this.#painter;
    const { q, w } = this.#layout.pads;
    const beating = 1 - (((beat % 1) + 1) % 1);
    const x = Math.min(q.x, w.x);
    const y = Math.min(q.y, w.y);
    const joined = {
      x,
      y,
      w: Math.max(q.x + q.w, w.x + w.w) - x,
      h: Math.max(q.y + q.h, w.y + w.h) - y,
    };
    const apart = joined.w > q.w + w.w + 12;
    for (const box of apart ? [q, w] : [joined]) {
      paint.rect(box.x, box.y, box.w, box.h, LIGHT, 0.08 + beating * 0.3);
      for (let i = 0; i < 3; i++) {
        const grow = i + 1 - Math.round(beating * 3);
        const tint = i === 1 ? LIGHT : WHITE;
        paint.frame(box.x - grow, box.y - grow, box.w + grow * 2, box.h + grow * 2, tint);
      }
    }
  }

  #face(
    { x, y, w, h }: Rect,
    { near, shut, color }: { key: Key; near: number; shut: number; color: number },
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
