/**
 * A list of combos, each with its name over a short strip of the lane. The music carries on behind it.
 * It is handed the combos as notes on beats, so any game's can go in.
 */
import { BONE, DUSK, frame, HAZE, INK, lettering, LIGHT, NIGHT, WHITE } from "./brush.ts";
import type { Brush, Rect } from "./brush.ts";
import { head } from "./head.ts";
import type { Sign } from "./head.ts";

/** Pixels per half beat, the height of a name and of a line of notes. */
const STEP = 16;
const NAME = 9;
const LINE = 17;
const PAD = 4;
const GAP = 2;
/** Beats on one line. */
const BAR = 4;

export interface EntryNote extends Sign {
  /** Beats from the start, and the beat the button stays down to. */
  at: number;
  until: number;
  /** Two hits at once. */
  twice?: boolean;
  /** For the intro, which plays it. */
  sound?: string;
}
export interface Entry {
  id: string;
  name: string;
  beats: number;
  notes: Array<EntryNote>;
  /** A picture for how it ends. */
  mark?: HTMLCanvasElement;
  /** Only straight after the one before it. */
  after?: boolean;
  /** Its own colour, shown beside the name. */
  gem?: string;
  /** The colour of the one that sets it up. */
  from?: string;
}
export interface Cell extends Rect {
  entry: Entry;
}
export interface List {
  box: Rect;
  entries: Array<Cell>;
}
export interface Lit {
  /** Just finished, or being played. */
  done?: Array<string>;
  /** The one being taught. */
  taught?: string | null;
  /** Not to be had yet. */
  dim?: Array<string>;
  /** Which notes of a combo under way have been played. */
  played?: Map<string, Array<boolean>>;
}

/** The room the gems before a name take. */
const gems = ({ gem, from }: Entry) => (gem ? 7 : 0) + (from ? 11 : 0);

function sizeOf(entry: Entry) {
  const { beats, name, mark } = entry;
  const notes = Math.min(BAR, beats) * 2 * STEP + PAD * 2;
  const words = lettering(name.toUpperCase(), BONE).width + gems(entry);
  const title = words + (mark ? mark.width : 0) + PAD * 2;
  return { w: Math.max(notes, title), h: NAME + Math.ceil(beats / BAR) * LINE + 1 };
}

/**
 * Fills each row in turn inside the room and centres the rows. The list sits against the top of the
 * room, its middle or its foot.
 */
export function placeList(
  entries: Array<Entry>,
  room: Rect,
  against: "top" | "middle" | "foot" = "top",
): List {
  const rows: Array<Array<Entry>> = [[]];
  let used = -GAP;
  for (const entry of entries) {
    const w = sizeOf(entry).w + GAP;
    if (used + w > room.w - PAD * 2 && rows.at(-1)!.length > 0) {
      rows.push([]);
      used = -GAP;
    }
    rows.at(-1)!.push(entry);
    used += w;
  }
  const widths = rows.map((row) => row.reduce((sum, each) => sum + sizeOf(each).w + GAP, -GAP));
  const heights = rows.map((row) => Math.max(...row.map((each) => sizeOf(each).h)));
  const w = Math.max(...widths) + PAD * 2;
  const h = heights.reduce((sum, each) => sum + each + GAP, -GAP) + PAD * 2;
  const spare = room.h - h;
  const down = against === "top" ? 2 : against === "foot" ? spare - 2 : Math.floor(spare / 2);
  const box = { x: room.x + Math.floor((room.w - w) / 2), y: room.y + down, w, h };
  let y = box.y + PAD;
  const cells = rows.flatMap((row, r) => {
    let x = box.x + Math.floor((box.w - widths[r]) / 2);
    const top = y;
    y += heights[r] + GAP;
    return row.map((entry) => {
      const cell = { entry, x, y: top, w: sizeOf(entry).w, h: heights[r] };
      x += cell.w + GAP;
      return cell;
    });
  });
  return { box, entries: cells };
}

/** The picture for the button that opens the list. */
export function listIcon() {
  const node = document.createElement("canvas");
  node.width = 12;
  node.height = 8;
  const paint = node.getContext("2d")!;
  for (const [y, colour, long] of [
    [0, "#3cc7b2", 8],
    [3, "#f5b835", 6],
    [6, "#3cc7b2", 8],
  ] as const) {
    paint.fillStyle = colour;
    paint.fillRect(0, y, 2, 2);
    paint.fillStyle = BONE;
    paint.fillRect(4, y, long, 2);
  }
  return node;
}

/** Where a beat of an entry is drawn. */
export function spot({ x, y }: Cell, at: number) {
  const line = Math.floor(at / BAR);
  return {
    x: x + PAD + 7 + (at - line * BAR) * 2 * STEP,
    y: y + NAME + line * LINE + Math.floor(LINE / 2),
  };
}

function drawCell(brush: Brush, cell: Cell, lit: Lit) {
  const { entry, x, y, w, h } = cell;
  const { id, beats, notes } = entry;
  const done = lit.done?.includes(id) ?? false;
  const alpha = lit.dim?.includes(id) ? 0.45 : 1;
  const played = lit.played?.get(id);
  brush.rect(x, y, w, h, done ? "#6b4a1c" : NIGHT);
  const edge = done ? LIGHT : lit.taught === id ? WHITE : DUSK;
  frame(brush, x, y, w, h, edge);
  const name = lettering(entry.name.toUpperCase(), done ? "#ffe680" : BONE);
  let left = x + PAD;
  if (entry.from) {
    // Its setter's gem and an arrow from it.
    brush.rect(left, y + 4, 4, 4, entry.from, alpha);
    brush.rect(left + 6, y + 4, 1, 5, LIGHT, alpha);
    brush.rect(left + 7, y + 5, 1, 3, LIGHT, alpha);
    brush.rect(left + 8, y + 6, 1, 1, LIGHT, alpha);
    left += 11;
  }
  if (entry.gem) {
    brush.rect(left, y + 3, 5, 6, entry.gem, alpha);
    left += 7;
  }
  brush.image(name, left + name.width / 2, y + 6, 1, alpha);
  if (entry.mark) {
    brush.image(entry.mark, x + w - entry.mark.width / 2 - 2, y + 6, 1, alpha);
  }
  for (let beat = 0; beat < beats; beat++) {
    const { x: left, y: middle } = spot(cell, beat);
    brush.rect(left, middle - 8, 1, 17, beat % 2 ? DUSK : HAZE, 0.8 * alpha);
  }
  for (const note of notes) {
    if (note.until > note.at) {
      const from = spot(cell, note.at);
      const long = (note.until - note.at) * 2 * STEP;
      brush.rect(from.x, from.y - 3, long, 7, note.look.colour, 0.55 * alpha);
    }
  }
  for (const [i, note] of notes.entries()) {
    const at = spot(cell, note.at);
    head(brush, note.look, at.x, at.y, { alpha });
    brush.image(note.icon, at.x, at.y, 1, alpha);
    if (done || played?.[i]) {
      frame(brush, at.x - 8, at.y - 8, 17, 17, WHITE);
    }
    if (note.twice) {
      brush.rect(at.x - 4, at.y - 9, 3, 2, BONE, alpha);
      brush.rect(at.x + 2, at.y - 9, 3, 2, BONE, alpha);
    }
  }
  if (entry.after) {
    brush.rect(x - 2, y + h / 2 - 1, 3, 3, LIGHT);
  }
}

export function drawList(brush: Brush, { box, entries }: List, lit: Lit = {}) {
  brush.rect(box.x, box.y, box.w, box.h, INK, 0.94);
  frame(brush, box.x, box.y, box.w, box.h, HAZE);
  for (const cell of entries) {
    drawCell(brush, cell, lit);
  }
}
