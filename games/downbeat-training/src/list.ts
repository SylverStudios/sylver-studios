/** The combos the fighter knows, opened by a button: each a short strip of the lane. */
import type { Button } from "./combos.ts";
import { BONE, COLOUR, DUSK, frame, HAZE, INK, LIGHT, NIGHT, rect, stamp } from "./draw.ts";
import type { Rect } from "./draw.ts";
import { HALF } from "./engine.ts";
import type { Candidate, Pattern } from "./engine.ts";
import { head } from "./lane.ts";
import type { Track } from "./lane.ts";

/** Pixels per half beat, and a strip's height. */
const STEP = 16;
const ROW = 19;
const PAD = 4;
const GAP = 3;

export interface Entry extends Rect {
  pattern: Pattern;
}
export interface List {
  box: Rect;
  entries: Array<Entry>;
}

const widthOf = ({ length }: Pattern) => length * STEP + PAD * 2;

/** Fills each row in turn, inside the room, and centres the rows. */
export function placeList(patterns: Array<Pattern>, room: Rect): List {
  const rows: Array<Array<Pattern>> = [[]];
  let used = -GAP;
  for (const pattern of patterns) {
    const w = widthOf(pattern) + GAP;
    if (used + w > room.w - PAD * 2 && rows.at(-1)!.length > 0) {
      rows.push([]);
      used = -GAP;
    }
    rows.at(-1)!.push(pattern);
    used += w;
  }
  const totals = rows.map((row) =>
    row.reduce((sum, pattern) => sum + widthOf(pattern) + GAP, -GAP),
  );
  const w = Math.max(...totals) + PAD * 2;
  const box = {
    x: room.x + Math.floor((room.w - w) / 2),
    y: room.y + 2,
    w,
    h: rows.length * (ROW + GAP) - GAP + PAD * 2,
  };
  const entries = rows.flatMap((row, r) => {
    let x = box.x + Math.floor((box.w - totals[r]) / 2);
    return row.map((pattern) => {
      const entry = { pattern, x, y: box.y + PAD + r * (ROW + GAP), w: widthOf(pattern), h: ROW };
      x += entry.w + GAP;
      return entry;
    });
  });
  return { box, entries };
}

export interface Lit {
  icons: Track["icons"];
  /** Combos under way, to light what has been played of them. */
  live: Array<Candidate>;
  /** Just finished. */
  done: Array<string>;
  /** The one the tutorial is teaching. */
  taught: string | null;
}

export function drawList(ctx: CanvasRenderingContext2D, { box, entries }: List, lit: Lit) {
  rect(ctx, box.x, box.y, box.w, box.h, INK, 0.94);
  frame(ctx, box.x, box.y, box.w, box.h, HAZE);
  for (const { pattern, x, y, w, h } of entries) {
    const { combo, length, notes } = pattern;
    const done = lit.done.includes(combo.id);
    const under = lit.live.find((each) => each.pattern === pattern && each.done.some(Boolean));
    const middle = y + Math.floor(h / 2);
    const across = (tick: number) => x + PAD + 7 + tick * STEP;
    rect(ctx, x, y, w, h, done ? "#6b4a1c" : NIGHT);
    for (let tick = 0; tick < length; tick += 2) {
      rect(ctx, across(tick), y + 1, 1, h - 2, tick % HALF ? DUSK : HAZE, 0.8);
    }
    frame(ctx, x, y, w, h, done ? LIGHT : lit.taught === combo.id ? "#ffffff" : DUSK);
    const press = (button: Button, at: number, until: number) => {
      if (until > at) {
        rect(ctx, across(at), middle - 3, (until - at) * STEP, 7, COLOUR[button], 0.55);
      }
    };
    for (const note of notes) {
      press(note.button, note.at, note.until);
    }
    for (const [i, note] of notes.entries()) {
      head(ctx, note.button, across(note.at), middle, 1);
      stamp(ctx, lit.icons[note.button], across(note.at), middle);
      if (done || under?.done[i]) {
        frame(ctx, across(note.at) - 8, middle - 8, 17, 17, "#ffffff");
      }
      // Two hits at once: two arrows.
      if (note.damage.length > 1) {
        rect(ctx, across(note.at) - 4, y, 3, 2, BONE);
        rect(ctx, across(note.at) + 2, y, 3, 2, BONE);
      }
    }
    if (combo.crash) {
      stamp(ctx, lit.icons.crash, x + w - 7, y + 4);
    }
    // Only straight after the one before it.
    if (combo.after) {
      rect(ctx, x - 2, middle - 1, 3, 3, LIGHT);
    }
  }
}
