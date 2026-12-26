/**
 * The rolling lane: one row for both buttons. A note's icon, shape and colour say which button it is.
 * It draws what it is handed and knows nothing about combos, so another game can use it.
 */
import type { Button } from "./combos.ts";
import {
  BONE,
  COLOUR,
  DUSK,
  frame,
  HAZE,
  INK,
  lettering,
  LIGHT,
  NIGHT,
  rect,
  RED,
} from "./draw.ts";
import { stamp } from "./draw.ts";
import type { Rect } from "./draw.ts";
import { BAR, HALF } from "./engine.ts";

/** A note is this wide and tall. */
export const HEAD = 15;

export interface LaneBox extends Rect {
  /** Where a note is played. */
  hitX: number;
  /** Pixels per beat. Half of this is more than `HEAD`, so neighbours never touch. */
  beatW: number;
  /** The height the notes run along. */
  row: number;
}
export interface Played {
  button: Button;
  beat: number;
  /** When the button came up, for a hold. */
  until: number | null;
  ok: boolean;
  perfect: boolean;
}
/** Somewhere a press would mean something. */
export interface Ghost {
  button: Button;
  tick: number;
  /** The last tick the button stays down for. */
  until: number;
  alpha: number;
}
/** A finished combo, from its first tick. */
export interface Band {
  start: number;
  length: number;
  beat: number;
  crash: boolean;
}
export interface Track {
  beat: number;
  icons: Record<Button, HTMLCanvasElement> & { crash: HTMLCanvasElement };
  /** Buttons that draw a bar for as long as they are down. */
  holds: Array<Button>;
  played: Array<Played>;
  ghosts: Array<Ghost>;
  bands: Array<Band>;
  /** The lane takes no presses before this beat. */
  shutUntil: number;
}

/** F is angular and teal, J is round and gold, as the main game's guard and attack are. */
export function head(
  ctx: CanvasRenderingContext2D,
  button: Button,
  x: number,
  y: number,
  alpha: number,
  ghost = false,
) {
  const left = Math.round(x) - 7;
  const top = Math.round(y) - 7;
  const cut = button === "J" ? [5, 3, 2, 1, 1] : [2, 1];
  for (let row = 0; row < HEAD; row++) {
    const edge = cut[Math.min(row, HEAD - 1 - row)] ?? 0;
    const w = HEAD - edge * 2;
    const end = row === 0 || row === HEAD - 1;
    if (ghost) {
      // Dark inside, so it reads on top of a hold's bar.
      if (!end) {
        rect(ctx, left + edge + 1, top + row, w - 2, 1, INK, 0.75);
      }
      if (end) {
        rect(ctx, left + edge, top + row, w, 1, COLOUR[button], alpha);
      } else if (row % 3 !== 2) {
        rect(ctx, left + edge, top + row, 1, 1, COLOUR[button], alpha);
        rect(ctx, left + edge + w - 1, top + row, 1, 1, COLOUR[button], alpha);
      }
    } else {
      rect(ctx, left + edge, top + row, w, 1, INK, alpha);
      if (!end) {
        rect(ctx, left + edge + 1, top + row, w - 2, 1, COLOUR[button], alpha);
      }
      if (row > 2 && row < 12) {
        rect(ctx, left + 3, top + row, 9, 1, NIGHT, alpha);
      }
    }
  }
}

/** Ghosts that share a half beat: the stronger one shows, and equals take half each. */
function ghostHeads(
  ctx: CanvasRenderingContext2D,
  lane: LaneBox,
  icons: Track["icons"],
  left: number,
  ghosts: Array<Ghost>,
) {
  const strongest = Math.max(...ghosts.map(({ alpha }) => alpha));
  const shown = ghosts.filter(({ alpha }) => alpha === strongest);
  for (const { button, alpha } of shown) {
    ctx.save();
    if (shown.length > 1) {
      ctx.beginPath();
      ctx.rect(Math.round(left) - (button === "F" ? 8 : 0), lane.y, 8, lane.h);
      ctx.clip();
    }
    head(ctx, button, left, lane.row, alpha, true);
    stamp(ctx, icons[button], left, lane.row, 1, alpha >= 1 ? 0.6 : alpha * 0.8);
    ctx.restore();
  }
}

export function drawLane(ctx: CanvasRenderingContext2D, lane: LaneBox, track: Track) {
  const { x, y, w, h, hitX, beatW, row } = lane;
  const { beat, icons } = track;
  const at = (when: number) => hitX + (when - beat) * beatW;
  const seen = (left: number) => left > x - 8 && left < x + w + 8;
  rect(ctx, x, y, w, h, INK, 0.92);

  for (const band of track.bands) {
    const from = Math.max(x, at(band.start / 2) - 8);
    const to = Math.min(x + w, at((band.start + band.length) / 2) - 9);
    const fresh = Math.max(0, 1 - (beat - band.beat) / 2);
    const colour = band.crash ? "#ff8561" : LIGHT;
    rect(ctx, from, y + 1, to - from, h - 2, colour, 0.07 + fresh * 0.25);
    rect(ctx, from, y + h - 3, to - from, 2, colour, 0.9);
    if (band.crash && seen(to)) {
      stamp(ctx, icons.crash, to - 8, y + 7, 1, 0.9);
    }
  }

  // Beats, their "and"s, half bars and bars, counted along the top.
  const first = Math.floor((beat - (hitX - x) / beatW) * 2);
  for (let tick = first; at(tick / 2) < x + w; tick++) {
    const left = at(tick / 2);
    if (left < x) {
      continue;
    }
    const inBar = ((tick % BAR) + BAR) % BAR;
    if (inBar === 0) {
      rect(ctx, left - 1, y, 2, h, BONE, 0.75);
    } else if (inBar === HALF) {
      rect(ctx, left, y + 12, 1, h - 13, HAZE, 0.9);
    } else if (inBar % 2 === 0) {
      rect(ctx, left, y + 14, 1, h - 17, DUSK);
    } else {
      rect(ctx, left, row - 2, 1, 4, DUSK);
    }
    if (tick % 2 === 0) {
      const count = lettering(String(((inBar / 2) % 4) + 1), BONE);
      const now = Math.abs(left - hitX) < beatW / 4;
      stamp(ctx, count, left, y + 6, now ? 2 : 1, left < hitX - 9 ? 0.3 : 1);
    }
  }

  const pulse = 1 - (((beat % 1) + 1) % 1);
  rect(ctx, hitX - 3, y + 1, 7, h - 2, BONE, 0.08 + pulse * 0.18);
  rect(ctx, hitX, y + 12, 1, h - 12, "#ffffff");
  frame(ctx, hitX - 9, row - 9, 19, 19, BONE, 0.8);

  // Bars first, so that whatever is hit during a hold sits on top of it.
  const bar = (from: number, to: number, colour: string, alpha: number) => {
    const left = Math.max(x, from);
    rect(ctx, left, row - 3, Math.min(x + w, to) - left, 7, colour, alpha);
  };
  for (const note of track.played) {
    if (note.ok && track.holds.includes(note.button)) {
      const alpha = note.until === null ? 0.95 : 0.55;
      bar(at(note.beat), at(note.until ?? beat), COLOUR[note.button], alpha);
    }
  }
  const coming = new Map<number, Array<Ghost>>();
  for (const ghost of track.ghosts) {
    if (ghost.tick / 2 < beat - 0.25 || at(ghost.tick / 2) > x + w + 8) {
      continue;
    }
    if (ghost.until > ghost.tick) {
      bar(at(ghost.tick / 2) + 7, at(ghost.until / 2), COLOUR[ghost.button], ghost.alpha * 0.35);
    }
    coming.set(ghost.tick, [...(coming.get(ghost.tick) ?? []), ghost]);
  }
  for (const [tick, ghosts] of coming) {
    ghostHeads(ctx, lane, icons, at(tick / 2), ghosts);
  }

  for (const note of track.played) {
    const left = at(note.beat);
    if (!seen(left)) {
      continue;
    }
    if (note.ok) {
      head(ctx, note.button, left, row, 1);
      stamp(ctx, icons[note.button], left, row);
      if (note.perfect && beat - note.beat < 0.6) {
        const grow = Math.round((beat - note.beat) * 7);
        frame(ctx, left - 8 - grow, row - 8 - grow, 17 + grow * 2, 17 + grow * 2, "#ffffff", 0.8);
      }
    } else {
      // Crossed out in red, over the icon of the button that missed.
      stamp(ctx, icons[note.button], left, row, 1, 0.5);
      for (let i = -3; i <= 3; i++) {
        rect(ctx, left + i, row + i, 2, 2, RED);
        rect(ctx, left + i, row - i, 2, 2, RED);
      }
    }
  }
  rect(ctx, x, y, w, 1, HAZE);
  rect(ctx, x, y + h - 1, w, 1, HAZE);
  if (track.shutUntil > beat) {
    const to = Math.min(x + w, at(track.shutUntil) - 8);
    for (let left = hitX; left < to; left += 4) {
      rect(ctx, left, y + 1, 2, h - 2, RED, 0.3);
    }
  }
}
