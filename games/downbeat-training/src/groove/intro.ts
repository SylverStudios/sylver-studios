/**
 * How a game begins: one bar that shows a pattern and plays it, then a bar counting down to beat 0.
 * The pattern is an entry of the combo list, so what is shown first is what the list shows later.
 */
import { BONE, lettering, WHITE } from "./brush.ts";
import type { Brush, Rect } from "./brush.ts";
import { drawList, placeList, spot } from "./list.ts";
import type { Entry } from "./list.ts";

/** Beats of showing, then beats of counting down. */
export const INTRO = 4;
export const COUNT = 4;
/** The beat everything begins on. */
export const LEAD = -(INTRO + COUNT);

export interface Cue {
  beat: number;
  sound: string;
}

/** Each note of the patterns that are shown, on the beat it is heard. A short one is played again. */
export const demo = (entries: Array<Entry>): Array<Cue> =>
  entries.flatMap(({ beats, notes }) =>
    Array.from({ length: Math.ceil(INTRO / beats) }, (_, again) => again * beats).flatMap((from) =>
      notes.flatMap(({ at, sound }) =>
        sound && from + at < INTRO ? [{ beat: LEAD + from + at, sound }] : [],
      ),
    ),
  );

/** Is the pattern still up? */
export const showing = (beat: number) => beat < -COUNT;

/** The number being counted, or null outside the count. */
export const countAt = (beat: number) =>
  beat < -COUNT || beat >= 0 ? null : Math.ceil(-Math.floor(beat));

/** The brush drawing twice the size about a point. */
const doubled = (brush: Brush, x: number, y: number): Brush => ({
  rect: (left, top, w, h, colour, alpha) =>
    brush.rect(2 * left - x, 2 * top - y, 2 * w, 2 * h, colour, alpha),
  image: (picture, left, top, scale = 1, alpha) =>
    brush.image(picture, 2 * left - x, 2 * top - y, 2 * scale, alpha),
});

/** While the pattern is up: it sits in the middle of the room with a line running through it. */
export function drawIntro(brush: Brush, room: Rect, entries: Array<Entry>, beat: number) {
  if (!showing(beat)) {
    return;
  }
  const list = placeList(entries, room, "middle");
  // Large, where there is room for it.
  const { x, y, w, h } = list.box;
  const paint = w * 2 <= room.w && h * 2 <= room.h ? doubled(brush, x + w / 2, y + h / 2) : brush;
  drawList(paint, list);
  const into = beat - LEAD;
  for (const cell of list.entries) {
    if (into >= 0) {
      const { x, y } = spot(cell, into % cell.entry.beats);
      paint.rect(x, y - 10, 1, 21, WHITE);
    }
  }
}

/** 4 3 2 1, big, one to a beat. */
export function drawCountdown(brush: Brush, x: number, y: number, beat: number) {
  const count = countAt(beat);
  if (count === null) {
    return;
  }
  const fresh = 1 - (((beat % 1) + 1) % 1);
  const number = lettering(String(count), fresh > 0.6 ? BONE : "#ffe680");
  brush.image(number, x, y, fresh > 0.8 ? 6 : 5);
}
