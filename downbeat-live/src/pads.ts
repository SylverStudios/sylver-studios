import type { Key, Layout, Rect, View } from "./contract.ts";
import { CHARTS } from "./data/charts.ts";
import { RULES } from "./data/rules.ts";
import { advice } from "./lane.ts";
import type { Painter } from "./painter.ts";
import { iconTexture, keyTexture, plateTexture } from "./plates.ts";
import { BONE, DUSK, GOLD, HAZE, INK, LIGHT, MINT, NIGHT, PICTURES, RED, VIOLET } from "./theme.ts";

const COLOR: Record<Key, number> = { q: GOLD, w: VIOLET, e: MINT, r: LIGHT };
const PRESS_MS = 150;

/** The four pads. Each one fills as its next moment comes closer and lights while it is open. */
export class Pads {
  #pressed: Record<Key, number> = { q: Infinity, w: Infinity, e: Infinity, r: Infinity };
  #layout: Layout;
  readonly #painter: Painter;

  constructor(painter: Painter, layout: Layout) {
    this.#painter = painter;
    this.#layout = layout;
  }

  resize(layout: Layout) {
    this.#layout = layout;
  }

  press(key: Key) {
    this.#pressed[key] = 0;
  }

  /** Thumb zones are larger than the drawn pads: everything below the lane belongs to one. */
  at(x: number, y: number): Key | null {
    const { controls, pads, width } = this.#layout;
    const keys: Array<Key> = ["q", "w", "e", "r"];
    if (controls === "keys") {
      return (
        keys.find((key) => {
          const pad = pads[key];
          return x >= pad.x && x < pad.x + pad.w && y >= pad.y && y < pad.y + pad.h;
        }) ?? null
      );
    }
    const left = x < width / 2;
    const [option, stroke]: [Key, Key] = left ? ["e", "q"] : ["r", "w"];
    const { [stroke]: big, [option]: small } = pads;
    const outside = left ? x > big.x + big.w + 4 : x < big.x - 4;
    if (outside || y < small.y - 1) {
      return null;
    }
    return y < big.y - 1 ? option : stroke;
  }

  draw(view: View, beat: number, dt: number) {
    const { pads, pause, controls } = this.#layout;
    const paint = this.#painter;
    const pictures = PICTURES[view.kit];
    for (const key of ["q", "w", "e", "r"] as const) {
      this.#pressed[key] += dt;
    }
    const upcoming = view.bars
      .flatMap(({ notes }) => notes)
      .filter(({ state }) => state === "upcoming");
    for (const key of ["q", "w"] as const) {
      const next = upcoming.find((note) => note.key === key);
      const near = next ? Math.max(0, 1 - Math.max(0, next.beat - beat)) : 0;
      const pad = pads[key];
      this.#face(key, pad, near);
      const middle = pad.y + pad.h / 2;
      if (controls === "thumbs") {
        paint.image(iconTexture(pictures[key]), pad.x + pad.w / 2, middle, { scale: 3 });
      } else {
        paint.image(keyTexture(key), pad.x + pad.w / 2, middle);
      }
    }
    this.#options(view, beat);
    paint.rect(pause.x, pause.y, pause.w, pause.h, INK, 0.55);
    paint.image(iconTexture("pause"), pause.x + pause.w / 2, pause.y + pause.h / 2, { alpha: 0.8 });
  }

  #face(key: Key, { x, y, w, h }: Rect, near: number, live = 1) {
    const paint = this.#painter;
    const color = COLOR[key];
    const press = Math.max(0, 1 - this.#pressed[key] / PRESS_MS);
    const open = near >= 1 - RULES.windows.early;
    paint.rect(x + 1, y + 1, w - 2, h - 2, NIGHT, 0.82);
    paint.rect(x + 1, y + h - 1 - (h - 2) * near, w - 2, (h - 2) * near, color, 0.2 * live);
    paint.rect(x + 1, y + 1, w - 2, h - 2, color, press * 0.6);
    paint.frame(x, y, w, h, open || press ? color : HAZE, live * (open || press ? 1 : 0.55));
    if (open || press) {
      paint.frame(x + 1, y + 1, w - 2, h - 2, color, live);
    }
  }

  /** E and R only ever answer the next 1, so both count down to it. */
  #options(view: View, beat: number) {
    const paint = this.#painter;
    const { pads, controls } = this.#layout;
    const pictures = PICTURES[view.kit];
    const bar = view.bars.find(
      ({ notes }) => notes[0]?.state === "upcoming" && notes[0].beat + RULES.windows.late > beat,
    );
    const near = bar ? Math.max(0, 1 - Math.max(0, bar.start - beat) / 4) : 0;
    const share = near < 1 ? near * (1 - RULES.windows.early) : 1;
    const hint = bar ? advice(bar) : null;
    const beatGlow = 0.5 + 0.5 * Math.cos(beat * Math.PI * 2);
    const thumbs = controls === "thumbs";

    const to = (bar?.mode ?? view.stance) === "brace" ? pictures.attack : "brace";
    this.#face("e", pads.e, bar && bar.start - beat < RULES.windows.early ? 1 : share * 0.6);
    const e = { x: pads.e.x + pads.e.w / 2, y: pads.e.y + pads.e.h / 2 };
    if (hint === "e") {
      const danger = to === "brace";
      paint.frame(
        pads.e.x - 1,
        pads.e.y - 1,
        pads.e.w + 2,
        pads.e.h + 2,
        danger ? RED : MINT,
        beatGlow,
      );
    }
    if (thumbs) {
      paint.image(plateTexture("e", to), e.x, e.y);
    } else {
      paint.image(keyTexture("e"), e.x, e.y);
    }

    const ready = Boolean(bar?.notes[0]?.options.some(({ move }) => move === "fill"));
    const wait = Math.max(0, view.fill.readyBar - (bar?.index ?? view.bar));
    this.#face(
      "r",
      pads.r,
      ready ? (bar && bar.start - beat < RULES.windows.early ? 1 : share * 0.6) : 0,
      ready ? 1 : 0.4,
    );
    if (hint === "r") {
      paint.frame(pads.r.x - 1, pads.r.y - 1, pads.r.w + 2, pads.r.h + 2, LIGHT, beatGlow);
    }
    if (!thumbs) {
      const middle = pads.r.y + pads.r.h / 2;
      paint.image(keyTexture("r"), pads.r.x + pads.r.w / 2, middle, { alpha: ready ? 1 : 0.35 });
      return;
    }
    const middle = pads.r.y + pads.r.h / 2;
    paint.image(plateTexture("r", "fill"), pads.r.x + 14, middle, { alpha: ready ? 1 : 0.35 });
    this.#preview(view, { x: pads.r.x + 28, y: middle, w: pads.r.w - 34 }, ready, wait);
  }

  /** The fill as dots on two rows, or the bars left before it is ready again. */
  #preview(view: View, box: { x: number; y: number; w: number }, ready: boolean, wait: number) {
    const paint = this.#painter;
    if (!ready) {
      for (let i = 0; i < 2; i++) {
        const done = i >= wait;
        paint.rect(box.x + i * 9, box.y - 3, 6, 6, done ? LIGHT : DUSK);
      }
      return;
    }
    paint.rect(box.x, box.y, box.w, 1, DUSK);
    for (const { step, key } of CHARTS[view.kit].fill[view.density].notes) {
      const x = box.x + (step / 4) * box.w;
      const tint = step === 0 ? BONE : COLOR[key];
      paint.rect(Math.round(x), key === "q" ? box.y + 2 : box.y - 5, 4, 4, tint);
    }
  }
}
