/** The rolling lane, the combo cards and the two pads. Everything shown here is pictures. */
import { icon } from "../../downbeat-live/src/art.ts";
import { COLOUR, lettering, ownIcon, picture } from "./art.ts";
import type { Button, Hero } from "./combos.ts";
import { BAR, HALF } from "./engine.ts";
import type { Engine, Pattern } from "./engine.ts";
import type { Card, Layout } from "./layout.ts";
import type { Step } from "./lesson.ts";

const INK = "#120d1f";
const NIGHT = "#1a1330";
const DUSK = "#3d2f6b";
const HAZE = "#8776b8";
const BONE = "#f7efd8";
const LIGHT = "#ffe680";
const RED = "#d9414d";
const BUTTONS: Array<Button> = ["F", "J"];

export interface Played {
  button: Button;
  beat: number;
  /** When the button came up, for a hold. */
  until: number | null;
  ok: boolean;
  perfect: boolean;
}
export interface Finished {
  id: string;
  start: number;
  length: number;
  beat: number;
  crash: boolean;
}
export interface Picture {
  hero: Hero;
  beat: number;
  engine: Engine;
  played: Array<Played>;
  finished: Array<Finished>;
  /** The tutorial's bar, drawn as ghosts from this tick on. */
  coach: { step: Step; from: number } | null;
}

export function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  alpha = 1,
) {
  if (w <= 0 || h <= 0 || alpha <= 0) {
    return;
  }
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = colour;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

export function frame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  alpha = 1,
) {
  rect(ctx, x + 1, y, w - 2, 1, colour, alpha);
  rect(ctx, x + 1, y + h - 1, w - 2, 1, colour, alpha);
  rect(ctx, x, y + 1, 1, h - 2, colour, alpha);
  rect(ctx, x + w - 1, y + 1, 1, h - 2, colour, alpha);
}

/** Centred on x, y. */
export function stamp(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement,
  x: number,
  y: number,
  scale = 1,
  alpha = 1,
) {
  if (alpha <= 0) {
    return;
  }
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(
    image,
    Math.round(x - (image.width * scale) / 2),
    Math.round(y - (image.height * scale) / 2),
    image.width * scale,
    image.height * scale,
  );
  ctx.globalAlpha = 1;
}

/** F is angular and teal, J is round and gold, as the main game's guard and attack are. */
function head(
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
  for (let row = 0; row < 15; row++) {
    const edge = cut[Math.min(row, 14 - row)] ?? 0;
    const w = 15 - edge * 2;
    if (ghost) {
      const dashed = row % 3 !== 2;
      if (row === 0 || row === 14) {
        rect(ctx, left + edge, top + row, w, 1, COLOUR[button], alpha);
      } else if (dashed) {
        rect(ctx, left + edge, top + row, 1, 1, COLOUR[button], alpha);
        rect(ctx, left + edge + w - 1, top + row, 1, 1, COLOUR[button], alpha);
      }
    } else {
      rect(ctx, left + edge, top + row, w, 1, INK, alpha);
      if (row > 0 && row < 14) {
        rect(ctx, left + edge + 1, top + row, w - 2, 1, COLOUR[button], alpha);
      }
      if (row > 2 && row < 12) {
        rect(ctx, left + 3, top + row, 9, 1, NIGHT, alpha);
      }
    }
  }
}

function place(layout: Layout) {
  const { x, y, w, h } = layout.lane;
  const hitX = x + Math.round(Math.max(34, w * 0.28));
  return {
    hitX,
    beatW: Math.max(30, Math.floor((x + w - hitX) / 4.4)),
    rows: { F: y + Math.round(h * 0.26), J: y + Math.round(h * 0.68) },
  };
}

export function drawLane(ctx: CanvasRenderingContext2D, layout: Layout, view: Picture) {
  const { x, y, w, h } = layout.lane;
  const { hitX, beatW, rows } = place(layout);
  const { beat, engine, hero } = view;
  const at = (when: number) => hitX + (when - beat) * beatW;
  const seen = (left: number) => left > x - 8 && left < x + w + 8;
  rect(ctx, x, y, w, h, INK, 0.92);

  for (const done of view.finished) {
    const from = Math.max(x, at(done.start / 2) - 8);
    const to = Math.min(x + w, at((done.start + done.length) / 2) - 9);
    const fresh = Math.max(0, 1 - (beat - done.beat) / 2);
    const colour = done.crash ? "#ff8561" : LIGHT;
    rect(ctx, from, y + 1, to - from, h - 2, colour, 0.07 + fresh * 0.25);
    rect(ctx, from, y + h - 3, to - from, 2, colour, 0.9);
    if (done.crash && seen(to)) {
      stamp(ctx, ownIcon("cymbal"), to - 8, y + h / 2, 1, 0.9);
    }
  }

  // Beats, their "and"s, half bars and bars.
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
      rect(ctx, left, y + 2, 1, h - 4, HAZE, 0.9);
    } else if (inBar % 2 === 0) {
      rect(ctx, left, y + 4, 1, h - 8, DUSK);
    } else {
      rect(ctx, left, y + h / 2 - 2, 1, 4, DUSK);
    }
    if (tick % 2 === 0) {
      const count = lettering(String(((inBar / 2) % 4) + 1), BONE);
      const now = Math.abs(left - hitX) < beatW / 4;
      stamp(ctx, count, left, y + h * 0.47, now ? 2 : 1, left < hitX - 9 ? 0.3 : 1);
    }
  }

  const pulse = 1 - (((beat % 1) + 1) % 1);
  rect(ctx, hitX - 3, y + 1, 7, h - 2, BONE, 0.08 + pulse * 0.18);
  rect(ctx, hitX, y, 1, h, "#ffffff");
  for (const button of BUTTONS) {
    frame(ctx, hitX - 9, rows[button] - 9, 19, 19, COLOUR[button], 0.8);
  }

  if (beat > -4) {
    ghosts(ctx, layout, view);
  }

  for (const note of view.played) {
    const left = at(note.beat);
    const top = rows[note.button];
    if (note.button === "F" && hero === "tank") {
      const from = Math.max(x, left);
      const to = Math.min(x + w, at(note.until ?? beat));
      rect(ctx, from, top - 3, to - from, 7, COLOUR.F, note.until === null ? 0.95 : 0.5);
    }
    if (!seen(left)) {
      continue;
    }
    if (note.ok) {
      head(ctx, note.button, left, top, 1);
      stamp(ctx, picture(hero, note.button), left, top, 1);
      if (note.perfect && beat - note.beat < 0.6) {
        const grow = Math.round((beat - note.beat) * 14);
        frame(ctx, left - 8 - grow, top - 8 - grow, 17 + grow * 2, 17 + grow * 2, "#ffffff", 0.8);
      }
    } else {
      for (let i = -3; i <= 3; i++) {
        rect(ctx, left + i, top + i, 2, 2, RED);
        rect(ctx, left + i, top - i, 2, 2, RED);
      }
    }
  }
  rect(ctx, x, y, w, 1, HAZE);
  rect(ctx, x, y + h - 1, w, 1, HAZE);
  if (engine.lockedUntil / 2 > beat) {
    // Picking up arrows: the lane is shut until the next half bar.
    const to = Math.min(x + w, at(engine.lockedUntil / 2) - 8);
    for (let left = hitX; left < to; left += 4) {
      rect(ctx, left, y + 1, 2, h - 2, RED, 0.3);
    }
  }
}

/** What could be played next: faint outlines where a press would mean something. */
function ghosts(ctx: CanvasRenderingContext2D, layout: Layout, view: Picture) {
  const { x, w } = layout.lane;
  const { hitX, beatW, rows } = place(layout);
  const { beat, engine, coach, hero } = view;
  const marks = new Map<string, { button: Button; tick: number; until: number; alpha: number }>();
  const add = (button: Button, tick: number, until = tick, alpha = coach ? 1 : 0.35) => {
    const id = `${button} ${tick}`;
    const old = marks.get(id);
    marks.set(id, {
      button,
      tick,
      until: Math.max(until, old?.until ?? 0),
      alpha: Math.max(alpha, old?.alpha ?? 0),
    });
  };
  if (coach) {
    const from = Math.max(coach.from, Math.floor((beat * 2 - 2) / BAR) * BAR);
    for (let bar = from; bar < beat * 2 + 12; bar += BAR) {
      for (const button of BUTTONS) {
        const row = (coach.step[button] ?? "").replaceAll(" ", "");
        for (let i = 0; i < row.length; i++) {
          if (row[i] === "x") {
            let until = i;
            while (row[until + 1] === "=") {
              until++;
            }
            add(button, bar + i, bar + until);
          }
        }
      }
    }
  } else {
    const now = Math.max(0, Math.floor((beat + 0.25) * 2));
    for (const { pattern, start, done } of engine.live(now, beat)) {
      // What carries on a combo already under way stands out.
      const begun = done.some(Boolean);
      for (const [i, note] of pattern.notes.entries()) {
        if (!done[i]) {
          add(note.button, start + note.at, start + note.until, begun ? 0.9 : 0.35);
        }
      }
    }
    const next = (Math.floor(now / HALF) + 1) * HALF;
    for (const pattern of engine.patterns) {
      if (next % pattern.length === 0 && engine.mayStart(pattern, next)) {
        for (const note of pattern.notes) {
          if (note.at < HALF) {
            add(note.button, next + note.at, next + Math.min(note.until, HALF - 1));
          }
        }
      }
    }
  }
  for (const { button, tick, until, alpha } of marks.values()) {
    const left = hitX + (tick / 2 - beat) * beatW;
    const taken = engine.presses.some((press) => press.button === button && press.tick === tick);
    if (taken || tick / 2 < beat - 0.25 || left > x + w + 8) {
      continue;
    }
    const top = rows[button];
    if (until > tick) {
      const to = Math.min(x + w, hitX + (until / 2 - beat) * beatW);
      rect(ctx, left + 7, top - 2, to - left - 7, 5, COLOUR[button], alpha * 0.3);
    }
    head(ctx, button, left, top, alpha, true);
    stamp(ctx, picture(hero, button), left, top, 1, alpha * (coach ? 0.5 : 0.7));
  }
}

/* -------------------------------- the cards ------------------------------- */

const cardWidth = ({ length }: Pattern, { tick }: Card) => length * tick + 5;

/** Which row each card lands in, filling each in turn. */
function arrange(patterns: Array<Pattern>, width: number, card: Card) {
  const rows: Array<Array<Pattern>> = [[]];
  let used = -3;
  for (const pattern of patterns) {
    const w = cardWidth(pattern, card) + 3;
    if (used + w > width && rows.at(-1)!.length > 0) {
      rows.push([]);
      used = -3;
    }
    rows.at(-1)!.push(pattern);
    used += w;
  }
  return rows;
}

export const cardRows = (patterns: Array<Pattern>, width: number, card: Card) =>
  arrange(patterns, width, card).length;

/** Every combo as a little rhythm, lit while it can still come off. */
export function drawCards(ctx: CanvasRenderingContext2D, layout: Layout, view: Picture) {
  const { beat, engine, coach } = view;
  const { cards: area, card } = layout;
  const { tick: size, h } = card;
  // A note's square, and where the two rows sit.
  const dot = size > 5 ? 6 : 4;
  const rows = { F: 3, J: h - dot - 3 };
  const now = Math.max(0, Math.floor((beat + 0.25) * 2));
  const live = engine.live(now, beat);
  for (const [r, row] of arrange(engine.patterns, area.w, card).entries()) {
    const total = row.reduce((sum, pattern) => sum + cardWidth(pattern, card) + 3, -3);
    let x = area.x + Math.floor((area.w - total) / 2);
    const y = area.y + r * (h + 2);
    for (const pattern of row) {
      const w = cardWidth(pattern, card);
      const { combo } = pattern;
      const played = live.find((each) => each.pattern === pattern && each.done.some(Boolean));
      const done = view.finished.findLast((each) => each.id === combo.id && beat - each.beat < 2);
      const taught = coach?.step.goal === combo.id;
      // A follow-on card only wakes once what it follows has been played.
      const asleep =
        combo.after !== undefined &&
        !engine.mayStart(pattern, Math.floor(now / HALF) * HALF) &&
        !engine.mayStart(pattern, (Math.floor(now / HALF) + 1) * HALF);
      const fade = asleep && !done ? 0.45 : 1;
      rect(ctx, x, y, w, h, done ? "#6b4a1c" : NIGHT, 0.95 * fade);
      for (let tick = 0; tick < pattern.length; tick += 2) {
        const beatLine = x + 3 + tick * size + dot / 2 - 1;
        rect(ctx, beatLine, y + 2, 1, h - 4, tick % HALF ? DUSK : HAZE, 0.7 * fade);
      }
      for (const [i, note] of pattern.notes.entries()) {
        const left = x + 3 + note.at * size;
        const top = y + rows[note.button];
        const lit = done || played?.done[i];
        const colour = lit ? "#ffffff" : COLOUR[note.button];
        if (note.until > note.at) {
          const to = (note.until - note.at) * size + dot;
          rect(ctx, left, top + dot / 2 - 1, to, 2, colour, fade);
        }
        if (note.button === "F") {
          rect(ctx, left, top, dot, dot, colour, fade);
        } else {
          rect(ctx, left + 1, top, dot - 2, dot, colour, fade);
          rect(ctx, left, top + 1, dot, dot - 2, colour, fade);
        }
        if (note.damage.length > 1) {
          rect(ctx, left, top - 2, dot, 1, colour, fade);
        }
      }
      if (combo.crash) {
        stamp(ctx, ownIcon("star"), x + w - 3, y + 2, 1, fade);
      }
      if (combo.after) {
        rect(ctx, x - 2, y + h / 2 - 1, 2, 3, LIGHT, fade);
      }
      const glow = done ? LIGHT : taught ? "#ffffff" : played ? BONE : DUSK;
      frame(ctx, x, y, w, h, glow, fade);
      if (done || taught) {
        frame(ctx, x - 1, y - 1, w + 2, h + 2, glow, done ? 1 : 0.5 + 0.5 * (1 - (beat % 1)));
      }
      x += w + 3;
    }
  }
}

/* -------------------------------- the pads -------------------------------- */

export function drawPads(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  hero: Hero,
  down: Record<Button, boolean>,
  pressed: Record<Button, number>,
  beat: number,
  coach: Picture["coach"],
) {
  for (const button of BUTTONS) {
    const { x, y, w, h } = layout.pads[button];
    const flash = Math.max(0, 1 - (beat - pressed[button]) * 3);
    const held = down[button];
    rect(ctx, x, y, w, h, NIGHT, 0.95);
    rect(ctx, x + 1, y + 1, w - 2, h - 2, COLOUR[button], held ? 0.55 : flash * 0.6 + 0.1);
    frame(ctx, x, y, w, h, held ? "#ffffff" : COLOUR[button]);
    if (coach && beat >= 0) {
      const row = (coach.step[button] ?? "").replaceAll(" ", "");
      // Lights up as the taught press comes to the line.
      const tick = Math.ceil(beat * 2 - 0.5);
      if (row[((tick % BAR) + BAR) % BAR] === "x" && tick >= coach.from) {
        frame(ctx, x - 2, y - 2, w + 4, h + 4, "#ffffff");
        frame(ctx, x - 1, y - 1, w + 2, h + 2, COLOUR[button]);
      }
    }
    const art = picture(hero, button);
    const drop = held || flash > 0.5 ? 2 : 0;
    if (layout.keys) {
      stamp(ctx, icon(button === "F" ? "keyF" : "keyJ"), x + w / 2, y + h / 2 + drop);
    } else {
      stamp(ctx, art, x + w / 2, y + h / 2 + drop, Math.min(3, Math.floor(Math.min(w, h) / 20)));
    }
  }
}
