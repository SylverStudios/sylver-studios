/** A small window on the game, drawn by the game's own stage, lane and buttons. */
import { frameAt, sprite } from "../../src/art.ts";
import { COMBOS } from "../../src/combos.ts";
import type { Button } from "../../src/combos.ts";
import { canvasBrush, rect } from "../../src/draw.ts";
import { DUMMY } from "../../src/environments/dummy.ts";
import { across, drawLane } from "../../src/groove/lane.ts";
import { computeLayout } from "../../src/layout.ts";
import type { Layout } from "../../src/layout.ts";
import { drawPads } from "../../src/pads.ts";
import { MISSED } from "../../src/score.ts";
import { COLOUR, signsFor } from "../../src/signs.ts";
import { createStage } from "../../src/stage.ts";
import type { Played } from "./performer.ts";

export interface Look {
  beat: number;
  bpm: number;
  log: Array<Played>;
  /** Layers over the drums. */
  level: number;
  /** The bar line the last one arrived on. */
  rose: number;
  /** Presses not yet made, shown coming along the lane. */
  coming: Array<{ button: Button; beat: number; to: number }>;
}

interface Note {
  button: Button;
  beat: number;
  until: number | null;
  ok: boolean;
}

/** The fighter alone, for the top of the page. */
export function drawMascot(target: HTMLCanvasElement, beat: number) {
  const paint = target.getContext("2d")!;
  paint.imageSmoothingEnabled = false;
  paint.clearRect(0, 0, target.width, target.height);
  const frame = frameAt("shield", "attack", beat / 2, true);
  sprite(paint, "shield", frame, target.width / 2 - 6, target.height - 2);
}

export function createScene(canvas: HTMLCanvasElement, calm: boolean) {
  const ctx = canvas.getContext("2d")!;
  const brush = canvasBrush(ctx);
  const signs = signsFor("tank");
  let stage = createStage("tank", DUMMY, calm);
  let layout: Layout | null = null;
  let size = "";
  const seen = new WeakSet<Played>();
  let notes: Array<Note> = [];
  let bands: Array<{ start: number; length: number; beat: number; colour: string }> = [];
  let mixed = { mix: 0, colours: [] as Array<string>, beat: 0 };
  const down = { F: false, J: false };
  const pressed = { F: -Infinity, J: -Infinity };
  let last = 0;
  /** The run being shown: a new one starts afresh. */
  let source: Array<Played> | null = null;

  /** Two screen pixels to each of the game's. */
  function resize() {
    const touch = matchMedia("(pointer: coarse)").matches;
    const width = Math.floor(canvas.parentElement!.clientWidth / 2);
    const height = width < 260 ? 230 : 190;
    const next = `${width} ${height} ${touch}`;
    if (next !== size && width > 0) {
      size = next;
      const safe = { top: 0, right: 0, bottom: 0, left: 0 };
      layout = computeLayout({ width, height, dpr: 1, touch, safe });
      canvas.width = layout.width;
      canvas.height = layout.height;
      canvas.style.width = `${layout.width * 2}px`;
      canvas.style.height = `${layout.height * 2}px`;
      ctx.imageSmoothingEnabled = false;
    }
  }

  function reset() {
    stage = createStage("tank", DUMMY, calm);
    notes = [];
    bands = [];
    mixed = { mix: 0, colours: [], beat: 0 };
    down.F = false;
    down.J = false;
    pressed.F = -Infinity;
    pressed.J = -Infinity;
  }

  function take(played: Played) {
    const { event, beat, reward } = played;
    stage.event(event);
    if (event.type === "press") {
      down[event.button] = true;
      pressed[event.button] = beat;
      notes.push({
        button: event.button,
        beat,
        until: event.button === "F" ? null : beat,
        ok: !MISSED.has(event.kind),
      });
    } else if (event.type === "release") {
      down[event.button] = false;
      const held = notes.findLast((n) => n.button === event.button && n.until === null);
      if (held) {
        held.until = beat;
      }
    } else if (event.type === "combo" && reward) {
      stage.combo(event, reward);
      mixed = { mix: reward.mix, colours: reward.colours, beat };
      const { colour } = COMBOS.find(({ id }) => id === event.id)!;
      bands.push({ start: event.start, length: event.length, beat, colour });
    }
  }

  function draw({ beat, bpm, log, level, rose, coming }: Look) {
    resize();
    if (!layout) {
      return;
    }
    if (log !== source || beat < last - 1) {
      source = log;
      reset();
    }
    last = beat;
    for (const played of log) {
      if (played.beat <= beat && !seen.has(played)) {
        seen.add(played);
        // Old news, after a while off screen, is not acted out all at once.
        if (beat - played.beat < 1) {
          take(played);
        }
      }
    }
    notes = notes.filter((note) => note.until === null || note.until > beat - 6);
    bands = bands.filter((band) => band.beat > beat - 10);
    const still = beat - mixed.beat > 8;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    rect(ctx, 0, 0, layout.width, layout.height, "#120d1f");
    stage.draw(ctx, layout, {
      beat,
      beatMs: 60_000 / bpm,
      held: down.F,
      arrows: 0,
      level,
      rose,
      mix: still ? 0 : mixed.mix,
      colours: still ? [] : mixed.colours,
    });
    const { lane } = layout;
    drawLane(brush, lane, {
      beat,
      under: () => {
        for (const band of bands) {
          const from = Math.max(lane.x, across(lane, beat, band.start / 2) - 8);
          const end = across(lane, beat, (band.start + band.length) / 2) - 9;
          const wide = Math.min(lane.x + lane.w, end) - from;
          brush.rect(from, lane.y + 1, wide, lane.h - 2, band.colour, 0.12);
          brush.rect(from, lane.y + lane.h - 3, wide, 2, band.colour, 0.9);
        }
      },
      holds: notes
        .filter((note) => note.ok && note.button === "F")
        .map((note) => ({
          from: note.beat,
          to: note.until ?? beat,
          colour: COLOUR.F,
          alpha: note.until === null ? 0.95 : 0.55,
        })),
      ghosts: coming.map(({ button, beat: when, to }) => ({
        ...signs[button],
        beat: when,
        until: to,
        alpha: 0.7,
      })),
      countFrom: Infinity,
      notes: notes.map((note) => ({ ...signs[note.button], beat: note.beat, ok: note.ok })),
    });
    drawPads(ctx, layout, signs, down, pressed, beat, null);
  }

  return { draw };
}
export type SceneView = ReturnType<typeof createScene>;
