/**
 * The rolling lane: one row for one player's buttons. Notes come from the right and are played on the
 * line. A hold is a bar along the row and a hit during it sits on top. It is handed what to draw and
 * knows nothing about combos or rules; what is special to a game goes underneath and on top.
 */
import { BONE, DUSK, frame, HAZE, INK, lettering, LIGHT, RED, WHITE } from "./brush.ts";
import type { Brush, Rect } from "./brush.ts";
import { head } from "./head.ts";
import type { Sign } from "./head.ts";

/** A note half a beat from the next keeps clear of it. */
const MIN_BEAT = 34;
/** Between the choices offered on one beat. */
const APART = 17;

export interface LaneBox extends Rect {
  /** Where a note is played. */
  hitX: number;
  /** Pixels per beat. */
  beatW: number;
  /** The height the notes run along. */
  row: number;
}
/** `row` is measured down from the top of the box; `hit` from its left. */
export const laneBox = (box: Rect, { row, hit }: { row: number; hit: number }): LaneBox => ({
  ...box,
  hitX: box.x + hit,
  beatW: Math.max(MIN_BEAT, Math.floor((box.w - hit) / 4.2)),
  row: box.y + row,
});

export interface LaneNote extends Sign {
  beat: number;
  /** False for a press that missed: it is crossed out. */
  ok?: boolean;
  alpha?: number;
  /** How far it has fallen below the row. */
  drop?: number;
  /** A box round one that matters. */
  ring?: string;
}
export interface LaneHold {
  from: number;
  to: number;
  colour: string;
  alpha: number;
}
/** Somewhere a press would mean something. Two on one beat take half a note each. */
export interface LaneGhost extends Sign {
  beat: number;
  until: number;
  alpha: number;
  /** 0 to 1: a gold halo, for one that has been set up. */
  glow?: number;
}
/** Several ways to start on one beat, shown side by side over the row. */
export interface LaneChoices {
  beat: number;
  options: Array<Sign & { ready: boolean; alpha?: number; lit?: boolean }>;
}
export interface LaneView {
  beat: number;
  notes?: Array<LaneNote>;
  holds?: Array<LaneHold>;
  ghosts?: Array<LaneGhost>;
  choices?: Array<LaneChoices>;
  /** Beats are numbered from this one on. */
  countFrom?: number;
  /** The mark on the line. */
  ring?: { colour: string; alpha: number; fill: number };
  /** The line's glow. */
  glow?: string;
  /** The lane takes no presses before this beat. */
  shutUntil?: number;
  /** Behind the beat lines. */
  under?: () => void;
  /** In front of everything. */
  over?: () => void;
}

/** Where a beat is on the lane now. */
export const across = ({ hitX, beatW }: LaneBox, beat: number, when: number) =>
  hitX + (when - beat) * beatW;

function grid(brush: Brush, lane: LaneBox, beat: number, countFrom: number) {
  const { x, y, w, h, hitX, beatW, row } = lane;
  const first = Math.floor((beat - (hitX - x) / beatW) * 2);
  for (let tick = first; across(lane, beat, tick / 2) < x + w; tick++) {
    const left = across(lane, beat, tick / 2);
    if (left < x) {
      continue;
    }
    const inBar = ((tick % 8) + 8) % 8;
    if (inBar === 0) {
      brush.rect(left - 1, y, 2, h, BONE, 0.75);
    } else if (inBar === 4) {
      brush.rect(left, y + 12, 1, h - 13, HAZE, 0.9);
    } else if (inBar % 2 === 0) {
      brush.rect(left, y + 14, 1, h - 17, DUSK);
    } else {
      brush.rect(left, row - 2, 1, 4, DUSK);
    }
    if (tick % 2 === 0 && tick / 2 >= countFrom) {
      const count = lettering(String(((inBar / 2) % 4) + 1), BONE);
      const now = Math.abs(left - hitX) < beatW / 4;
      brush.image(count, left, y + 6, now ? 2 : 1, left < hitX - 9 ? 0.3 : 1);
    }
  }
}

/** The stronger of the ghosts on a beat shows; equals share the note between them. */
function ghostHeads(brush: Brush, lane: LaneBox, left: number, ghosts: Array<LaneGhost>) {
  const strongest = Math.max(...ghosts.map(({ alpha }) => alpha));
  const shown = ghosts.filter(({ alpha }) => alpha === strongest);
  const glow = Math.max(...shown.map((ghost) => ghost.glow ?? 0));
  if (glow) {
    const size = Math.max(...shown.map(({ look }) => look.size));
    for (const [out, strength] of [
      [1, 0.45 + glow * 0.55],
      [2, 0.2 + glow * 0.4],
      [3 + Math.round(glow * 2), 0.3 * (1 - glow)],
    ]) {
      const half = Math.floor(size / 2) + out;
      frame(brush, left - half, lane.row - half, half * 2 + 1, half * 2 + 1, LIGHT, strength);
    }
    brush.rect(left - 7, lane.row - 7, 15, 15, LIGHT, 0.2 + glow * 0.25);
  }
  for (const [i, { look, icon, alpha }] of shown.entries()) {
    const wide = Math.ceil(look.size / shown.length);
    const from = -Math.floor(look.size / 2) + i * wide;
    const only: [number, number] | undefined = shown.length > 1 ? [from, from + wide] : undefined;
    head(brush, look, left, lane.row, { alpha, ghost: true, only });
    if (!only) {
      brush.image(icon, left, lane.row, 1, alpha >= 1 ? 0.6 : alpha * 0.8);
    }
  }
}

function choices(brush: Brush, lane: LaneBox, beat: number, { options, ...at }: LaneChoices) {
  const { x, y, w, row } = lane;
  const left = across(lane, beat, at.beat);
  const half = ((options.length - 1) * APART) / 2;
  if (left < x - 4 || left - half - 9 > x + w) {
    return;
  }
  // Kept whole at the left edge, where the line is.
  const middle = Math.max(left, x + half + 10);
  frame(brush, left - 9, row - 9, 19, 19, WHITE, 0.55);
  for (const [i, { look, icon, ready, alpha = 1, lit }] of options.entries()) {
    const at = middle - half + i * APART;
    head(brush, look, at, y + 10, { alpha: ready ? alpha : alpha * 0.4, ghost: !ready });
    brush.image(icon, at, y + 10, 1, ready ? alpha : alpha * 0.35);
    if (lit) {
      frame(brush, at - 9, y + 1, 19, 19, WHITE, alpha);
    }
  }
}

export function drawLane(brush: Brush, lane: LaneBox, view: LaneView) {
  const { x, y, w, h, hitX, row } = lane;
  const { beat, notes = [], holds = [], ghosts = [], countFrom = -Infinity } = view;
  const at = (when: number) => across(lane, beat, when);
  brush.rect(x, y, w, h, INK, 0.92);
  view.under?.();
  grid(brush, lane, beat, countFrom);

  const pulse = 1 - (((beat % 1) + 1) % 1);
  brush.rect(hitX - 3, y + 1, 7, h - 2, view.glow ?? BONE, 0.08 + pulse * 0.18);
  brush.rect(hitX, y + 12, 1, h - 12, WHITE);
  const ring = view.ring ?? { colour: BONE, alpha: 0.8, fill: 0 };
  brush.rect(hitX - 8, row - 8, 17, 17, ring.colour, ring.fill);
  frame(brush, hitX - 9, row - 9, 19, 19, ring.colour, ring.alpha);

  // Bars first, so that whatever is hit during a hold sits on top of it.
  const bar = (from: number, to: number, colour: string, alpha: number) => {
    const left = Math.max(x, from);
    brush.rect(left, row - 3, Math.min(x + w, to) - left, 7, colour, alpha);
  };
  for (const hold of holds) {
    bar(at(hold.from), at(hold.to), hold.colour, hold.alpha);
  }
  const coming = new Map<number, Array<LaneGhost>>();
  for (const ghost of ghosts) {
    if (ghost.beat < beat - 0.25 || at(ghost.beat) > x + w + 8) {
      continue;
    }
    if (ghost.until > ghost.beat) {
      bar(at(ghost.beat) + 7, at(ghost.until), ghost.look.colour, ghost.alpha * 0.35);
    }
    coming.set(ghost.beat, [...(coming.get(ghost.beat) ?? []), ghost]);
  }
  for (const [when, shared] of coming) {
    ghostHeads(brush, lane, at(when), shared);
  }
  for (const each of view.choices ?? []) {
    choices(brush, lane, beat, each);
  }

  for (const { look, icon, beat: when, ok = true, alpha = 1, drop = 0, ring: round } of notes) {
    const left = at(when);
    if (left < x + 6 || left > x + w - 3) {
      continue;
    }
    if (ok) {
      const half = Math.floor(look.size / 2);
      if (round) {
        frame(brush, left - half - 2, row - half - 2, look.size + 4, look.size + 4, round, 0.8);
      }
      head(brush, look, left, row + drop, { alpha });
      brush.image(icon, left, row + drop, 1, alpha);
    } else {
      // Crossed out in red, over the picture of the button that missed.
      brush.image(icon, left, row + drop, 1, alpha * 0.5);
      for (let i = -3; i <= 3; i++) {
        brush.rect(left + i, row + drop + i, 2, 2, RED, alpha);
        brush.rect(left + i, row + drop - i, 2, 2, RED, alpha);
      }
    }
  }
  view.over?.();
  brush.rect(x, y, w, 1, HAZE);
  brush.rect(x, y + h - 1, w, 1, HAZE);
  if (view.shutUntil !== undefined && view.shutUntil > beat) {
    const to = Math.min(x + w, at(view.shutUntil) - 8);
    for (let left = hitX; left < to; left += 4) {
      brush.rect(left, y + 1, 2, h - 2, RED, 0.3);
    }
  }
}
