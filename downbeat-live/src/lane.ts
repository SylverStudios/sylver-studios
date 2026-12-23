import type { BarView, CallView, CoreEvent, Layout, NoteView, View } from "./contract.ts";
import type { Painter } from "./painter.ts";
import { iconTexture, plateTexture, textTexture } from "./plates.ts";
import {
  BONE,
  DUSK,
  FLOW_COLOR,
  GOLD,
  HAZE,
  INK,
  LEAF,
  LIGHT,
  MODE_COLOR,
  PICTURES,
  RED,
  TEAL,
  VIOLET,
} from "./theme.ts";

const POP_MS = 260;

interface Pop {
  x: number;
  y: number;
  age: number;
  kind: "perfect" | "good" | "stray";
  tint: number;
}

const danger = ({ answer }: CallView) => (answer === "interrupt" ? "charge" : "slam");

/** What the player could do on the 1 of a bar to answer its call, if they are not already. */
export function advice(bar: BarView): "e" | "r" | null {
  const one = bar.notes[0];
  if (!one || one.state !== "upcoming" || !bar.call) {
    return null;
  }
  const breakable = bar.notes.some(({ options }) => options.some(({ move }) => move === "break"));
  const exposed = bar.call.actor === "boss" && !breakable;
  if (exposed !== (bar.mode === "brace")) {
    return "e";
  }
  const canFill = one.options.some(({ move }) => move === "fill");
  return !exposed && canFill && bar.call.answer === "attack" ? "r" : null;
}

/** The rolling score. Notes travel right to left and are played on the hit line. */
export class Lane {
  #pops: Array<Pop> = [];
  #struck = { q: Infinity, w: Infinity };
  #layout: Layout;
  readonly #painter: Painter;

  constructor(painter: Painter, layout: Layout) {
    this.#painter = painter;
    this.#layout = layout;
  }

  resize(layout: Layout) {
    this.#layout = layout;
    this.#pops = [];
  }

  reset() {
    this.#pops = [];
    this.#struck = { q: Infinity, w: Infinity };
  }

  event(event: CoreEvent) {
    const { lane } = this.#layout;
    if (event.type === "armed") {
      const side = event.key === "w" ? "w" : "q";
      this.#struck[side] = 0;
      this.#pops.push({
        x: lane.hitX - event.offset * lane.beatW,
        y: lane.rows[side],
        age: 0,
        kind: event.grade,
        tint: side === "w" ? VIOLET : GOLD,
      });
    } else if (event.type === "stray" && (event.key === "q" || event.key === "w")) {
      this.#struck[event.key] = 0;
      this.#pops.push({ x: lane.hitX, y: lane.rows[event.key], age: 0, kind: "stray", tint: HAZE });
    }
  }

  /** `beat` can differ from view.beat while the score rolls back in after a pause. */
  draw(view: View, beat: number, dt: number) {
    const paint = this.#painter;
    const { x, y, w, h, hitX, beatW } = this.#layout.lane;
    const right = x + w;
    const at = (when: number) => hitX + (when - beat) * beatW;
    this.#struck.q += dt;
    this.#struck.w += dt;

    paint.rect(x, y, w, h, INK, 0.84);
    for (const bar of view.bars) {
      this.#ground(bar, at, x, right);
    }
    for (const bar of view.bars) {
      if (bar.call) {
        this.#call(bar, bar.call, at, x, right);
      }
    }
    this.#line(view, beat);
    if (beat < 0.5) {
      for (let count = 4; count > 0; count--) {
        const left = at(-count);
        if (left > x + 4 && left < right - 6) {
          paint.image(textTexture(String(count), "#f7efd8"), left, y + h / 2, {
            scale: 2,
            alpha: left < hitX - 2 ? 0.25 : 0.95,
          });
        }
      }
    }
    for (const bar of view.bars) {
      this.#offers(bar, view, at, right);
      for (const note of bar.notes) {
        this.#note(note, view, at(note.beat), x, right);
      }
    }
    this.#burst(dt);
    paint.rect(x, y, w, 1, MODE_COLOR[view.mode], 0.9);
    paint.rect(x, y + h - 1, w, 1, DUSK);
  }

  #ground({ start, mode }: BarView, at: (beat: number) => number, x: number, right: number) {
    const paint = this.#painter;
    const { y, h, beatW } = this.#layout.lane;
    const left = Math.max(x, at(start));
    const end = Math.min(right, at(start + 4));
    if (end <= left) {
      return;
    }
    const color = MODE_COLOR[mode];
    paint.rect(left, y, end - left, h, color, mode === "attack" ? 0.05 : 0.13);
    paint.rect(left, y + 1, end - left, 2, color, 0.85);
    for (let step = 0; step < 4; step++) {
      const line = at(start + step);
      if (line >= x && line < right) {
        paint.rect(line, y + 3, 1, h - 4, step ? DUSK : HAZE, step ? 0.8 : 1);
      }
      const half = line + beatW / 2;
      if (half >= x && half < right) {
        paint.rect(half, y + h / 2 - 1, 1, 2, DUSK, 0.9);
      }
    }
  }

  /** Swells from its windup to its landing beat, like a crescendo mark. */
  #call(bar: BarView, call: CallView, at: (beat: number) => number, x: number, right: number) {
    const paint = this.#painter;
    const { y, h, rows } = this.#layout.lane;
    const enemy = call.actor === "boss";
    const safe = enemy && bar.mode === "brace";
    const broken = call.state === "broken";
    const color = broken ? HAZE : enemy ? (safe ? TEAL : RED) : call.id === "rally" ? LEAF : LIGHT;
    const from = at(call.from);
    const to = at(call.beat);
    if (to < x - 8 || from > right) {
      return;
    }
    const middle = y + h / 2 + 1;
    const steps = 12;
    const faded = call.state === "landed" || broken ? 0.12 : 0.34;
    for (let i = 0; i < steps; i++) {
      const left = Math.max(x, from + ((to - from) * i) / steps);
      const end = Math.min(right, from + ((to - from) * (i + 1)) / steps);
      const half = ((h - 8) / 2) * ((i + 1) / steps) * (enemy ? 1 : 0.5);
      paint.rect(left, middle - half, end - left, half * 2, color, faded);
    }
    if (to < x + 2 || to > right - 4) {
      return;
    }
    paint.rect(to - 1, y + 3, 2, h - 4, color, broken ? 0.4 : 1);
    const used = bar.notes.find(({ beat }) => beat === call.beat);
    const row = used?.hand === "right" ? rows.q : rows.w;
    const offered = used?.options.some(({ move }) => move === "break");
    if (!offered && !broken) {
      const name = enemy
        ? safe
          ? "brace"
          : danger(call)
        : call.id === "rally"
          ? "rally"
          : "opening";
      paint.image(iconTexture(name), to, row, { alpha: call.state === "landed" ? 0.35 : 1 });
    }
  }

  #line(view: View, beat: number) {
    const paint = this.#painter;
    const { y, h, hitX, rows } = this.#layout.lane;
    const color = FLOW_COLOR[view.flow.tier];
    const pulse = 1 - (((beat % 1) + 1) % 1);
    paint.rect(hitX - 3, y + 3, 7, h - 4, color, 0.1 + pulse * 0.16);
    paint.rect(hitX, y + 1, 1, h - 2, color);
    for (const key of ["q", "w"] as const) {
      const lit = Math.max(0, 1 - this.#struck[key] / 140);
      const size = 21 + Math.round(lit * 2) * 2;
      const tint = key === "q" ? GOLD : VIOLET;
      const left = hitX - (size - 1) / 2;
      const top = rows[key] - (size - 1) / 2;
      paint.rect(left + 1, top + 1, size - 2, size - 2, tint, 0.12 + lit * 0.5);
      paint.frame(left, top, size, size, tint, 0.65 + lit * 0.35);
    }
  }

  #fade(left: number, x: number, right: number) {
    return Math.max(0, Math.min(1, (right - left) / 14, (left - x) / 8 + 0.2));
  }

  #offers(bar: BarView, view: View, at: (beat: number) => number, right: number) {
    const paint = this.#painter;
    const { rows, x, hitX } = this.#layout.lane;
    const pictures = PICTURES[view.kit];
    const blink = 0.72 + 0.28 * Math.cos(view.beat * Math.PI * 2);
    for (const note of bar.notes) {
      const left = at(note.beat);
      if (left > right - 4 || left < hitX - 12) {
        continue;
      }
      const alpha = this.#fade(left, x, right) * blink;
      if (note.step === 0) {
        const hint = advice(bar);
        if (hint === "e") {
          const to = bar.mode === "brace" ? pictures.attack : "brace";
          paint.image(plateTexture("e", to, true), left, rows.w, { alpha });
        } else if (hint === "r") {
          paint.image(plateTexture("r", "fill", true), left, rows.w, { alpha });
        }
      }
      for (const { key, move } of note.options) {
        if (move === "break" && (key === "q" || key === "w")) {
          paint.image(plateTexture("break", pictures[key], true), left, rows[key], { alpha });
        }
      }
    }
  }

  #note(note: NoteView, view: View, left: number, x: number, right: number) {
    const { rows } = this.#layout.lane;
    if (left > right - 3 || left < x + 2 || note.state === "hit") {
      return;
    }
    const pictures = PICTURES[view.kit];
    const side = note.hand === "right" && note.key === "w" ? "w" : "q";
    const missed = note.state === "miss";
    let texture = plateTexture(side, pictures[side]);
    if (note.key === "e") {
      texture = plateTexture("e", view.stance === "brace" ? pictures.attack : "brace");
    } else if (note.key === "r") {
      texture = plateTexture("r", "fill");
    } else if (note.move === "break") {
      texture = plateTexture("break", pictures[side]);
    }
    const drop = missed ? Math.min(6, (view.beat - note.beat) * 6) : 0;
    this.#painter.image(texture, left, rows[side] + drop, {
      alpha: this.#fade(left, x, right) * (missed ? 0.35 : 1),
      tint: missed ? HAZE : 0xff_ff_ff,
    });
  }

  #burst(dt: number) {
    const paint = this.#painter;
    for (const pop of this.#pops) {
      pop.age += dt;
      const p = pop.age / POP_MS;
      if (p >= 1) {
        continue;
      }
      if (pop.kind === "stray") {
        paint.frame(pop.x - 7, pop.y - 7, 15, 15, HAZE, 1 - p);
        continue;
      }
      const reach = 6 + p * (pop.kind === "perfect" ? 13 : 8);
      const color = pop.kind === "perfect" ? LIGHT : BONE;
      paint.rect(pop.x - 8, pop.y - 8, 17, 17, pop.tint, (1 - p) * 0.75);
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const size = pop.kind === "perfect" ? 3 : 2;
        paint.rect(
          Math.round(pop.x + Math.cos(angle) * reach),
          Math.round(pop.y + Math.sin(angle) * reach),
          size,
          size,
          i % 2 ? color : pop.tint,
          1 - p,
        );
      }
    }
    this.#pops = this.#pops.filter(({ age }) => age < POP_MS);
  }
}
