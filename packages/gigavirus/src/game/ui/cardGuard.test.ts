import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { guardCard, planAgainstPath } from "./threatCard.ts";
import type { ThreatCardInput } from "./threatCard.ts";

/**
 * 393x681 @3, as in the replay: the card is placed against a straight-line guess at the announced body's course,
 * then guarded every frame while the body actually steers. The card may slide within its band (140 ms ease), dip
 * out and back in the other band, or give way; it must never be drawn over the body.
 */
const FPS = 60;
const LIFE = 111;
const SLIDE = Math.round(0.14 * FPS);
const AHEAD = 0.2;
const BASE: ThreatCardInput = {
  u: 5,
  view: { x: 0, y: 0, w: 1179, h: 2043 },
  hudBottom: 360,
  card: { w: 653, h: 165 },
  keep: [{ x: 495, y: 927, w: 188, h: 188 }],
  controls: [
    { x: 785, y: 1519, w: 320, h: 450 },
    { x: 102, y: 1677, w: 264, h: 264 },
  ],
  swimmer: { x: 589, y: 1021, clear: 330 },
};

type Course = (f: number) => { x: number; y: number };

interface Played {
  over: number;
  gone: boolean;
  moves: number;
}

/** A recorded course: [frame, x, y] points, joined in straight lines. */
function track(points: Array<[number, number, number]>): Course {
  return (f) => {
    const k = points.findIndex(([g]) => g >= f);
    const [g1, x1, y1] = points[Math.max(0, k)] ?? points.at(-1) ?? [0, 0, 0];
    const [g0, x0, y0] = points[Math.max(0, k - 1)] ?? [g1, x1, y1];
    const t = g1 === g0 ? 0 : (f - g0) / (g1 - g0);
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
  };
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Plays one card against a body of half-size (hw, hh) on `course`; returns frames the card sat over the body. */
function play(course: Course, hw: number, hh: number, card = BASE.card): Played {
  const i = { ...BASE, card };
  const boxAt = (f: number): Box => {
    const p = course(f);
    return { x: p.x - hw, y: p.y - hh, w: 2 * hw, h: 2 * hh };
  };
  const v = { x: (course(1).x - course(0).x) * FPS, y: (course(1).y - course(0).y) * FPS };
  const body = Array.from({ length: 11 }, (_, k) => {
    const b = boxAt(0);
    const grow = k <= 2 ? 0.3 : 0;
    return {
      x: b.x + v.x * k * 0.1 - card.w * grow,
      y: b.y + v.y * k * 0.1 - card.h * grow,
      w: b.w + 2 * card.w * grow,
      h: b.h + 2 * card.h * grow,
    };
  });
  const plan = planAgainstPath(i, i.keep, { body, mark: [] });
  let at: Box = { x: plan.x, y: plan.y, w: card.w, h: card.h };
  let from = at;
  let slideLeft = 0;
  let over = 0;
  let moves = 0;
  for (let f = 0; f < LIFE; f++) {
    const hop = Math.abs(at.y - from.y) > at.h;
    const k = slideLeft / SLIDE;
    const drawn: Box =
      slideLeft <= 0
        ? at
        : hop
          ? k > 0.5
            ? from
            : at
          : { x: at.x + (from.x - at.x) * k, y: at.y + (from.y - at.y) * k, w: at.w, h: at.h };
    const b = boxAt(f);
    if (hits(drawn, b)) {
      over++;
    }
    const now = boxAt(f);
    const ahead = boxAt(f + AHEAD * FPS);
    const x0 = Math.min(now.x, ahead.x) - 10;
    const y0 = Math.min(now.y, ahead.y) - 10;
    const live = {
      x: x0,
      y: y0,
      w: Math.max(now.x + now.w, ahead.x + ahead.w) + 10 - x0,
      h: Math.max(now.y + now.h, ahead.y + ahead.h) + 10 - y0,
    };
    const r = guardCard(i, slideLeft > 0 ? at : drawn, [live]);
    if (r === "yield") {
      return { over, gone: true, moves };
    }
    if (r.move) {
      moves++;
      from = drawn;
      at = { x: r.x, y: r.y, w: at.w, h: at.h };
      slideLeft = SLIDE;
    } else if (slideLeft > 0) {
      slideLeft--;
    }
  }
  return { over, gone: false, moves };
}

describe("the class card is never drawn over the body it names", () => {
  it("survives steering bodies: curving, reversing, and a giant crossing the whole screen", () => {
    const cases: Array<[string, Course, number, number]> = [];
    for (const r of [180, 320, 460]) {
      for (const w of [-2, -1, 1, 2]) {
        cases.push([
          `curve r${r} w${w}`,
          (f) => ({ x: 590 + r * Math.cos((w * f) / FPS), y: 620 + r * Math.sin((w * f) / FPS) }),
          70,
          70,
        ]);
      }
    }
    for (const y of [300, 460, 620, 800]) {
      cases.push(
        [`reverse at ${y}`, (f) => ({ x: 900 - 14 * (f < 40 ? f : 80 - f), y }), 80, 80],
        [`dart up from ${y}`, (f) => ({ x: 1000 - 9 * f, y: y + 400 - 12 * f }), 60, 60],
      );
    }
    cases.push(
      ["giant crossing down", (f) => ({ x: 520, y: -200 + 18 * f }), 236, 236],
      ["giant crossing across", (f) => ({ x: -300 + 16 * f, y: 480 }), 236, 236],
    );
    let moved = 0;
    let gone = 0;
    for (const [name, course, hw, hh] of cases) {
      const r = play(course, hw, hh);
      expect([name, r.over]).toEqual([name, 0]);
      moved += r.moves;
      gone += r.gone ? 1 : 0;
    }
    expect(moved).toBeGreaterThan(0);
    expect(gone).toBeLessThan(cases.length);
  });

  it("Dish replay: ROTIFER, AMOEBA and PARAMECIUM on their recorded courses", () => {
    const rotifer = track([
      [0, 557, 35],
      [10, 502, 359],
      [20, 479, 546],
      [31, 544, 576],
      [41, 604, 533],
      [51, 701, 501],
      [61, 815, 509],
      [71, 936, 480],
      [81, 1058, 411],
      [91, 1178, 341],
      [101, 1307, 260],
    ]);
    const amoeba = track([
      [0, 359, 26],
      [10, 412, 135],
      [20, 471, 241],
      [31, 538, 319],
      [41, 632, 349],
      [51, 725, 379],
      [61, 938, 326],
      [71, 1150, 245],
      [81, 1210, 162],
      [91, 1254, 48],
      [101, 1322, -28],
    ]);
    const paramecium = track([
      [0, 1116, 645],
      [10, 966, 585],
      [20, 887, 467],
      [31, 748, 374],
      [41, 622, 269],
      [51, 510, 130],
      [61, 397, 13],
      [71, 304, -125],
    ]);
    expect(play(rotifer, 236, 236, { w: 666, h: 165 }).over).toBe(0);
    expect(play(amoeba, 130, 130, { w: 653, h: 165 }).over).toBe(0);
    expect(play(paramecium, 104, 104, { w: 1050, h: 165 }).over).toBe(0);
  });
});
