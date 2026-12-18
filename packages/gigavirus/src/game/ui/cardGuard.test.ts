import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { guardCard, hitsDisk, planAgainstPath } from "./threatCard.ts";
import type { Disk, ThreatCardInput } from "./threatCard.ts";

/**
 * 393x681 @3, as in the replay: the card is placed against a straight-line guess at the announced body's course
 * (its collision disk), then guarded every frame while the body actually steers. The card may slide within its
 * band (140 ms ease) or leave its spot at once and fade back in the other band; it must never sit over the body's
 * disk, and must stay readable for at least 1.2 s of its 1.85 s.
 */
const FPS = 60;
const LIFE = 111;
const MIN_READ = 72;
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
  edge: 20,
};

type Course = (f: number) => { x: number; y: number };

interface Played {
  over: number;
  read: number;
  gone: boolean;
  moves: number;
  edge: number;
}

/** A recorded course: [frame, x, y] points, joined in straight lines. */
/** A body that holds still below the swimmer. */
const still: Course = () => ({ x: 590, y: 1200 });

function track(points: Array<[number, number, number]>): Course {
  return (f) => {
    const k = points.findIndex(([g]) => g >= f);
    const [g1, x1, y1] = points[Math.max(0, k)] ?? points.at(-1) ?? [0, 0, 0];
    const [g0, x0, y0] = points[Math.max(0, k - 1)] ?? [g1, x1, y1];
    const t = g1 === g0 ? 0 : (f - g0) / (g1 - g0);
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
  };
}

/** Plays one card against a body of radius r on `course` (and an optional hunter mid-tell). */
function play(course: Course, r: number, card = BASE.card, hunter?: Disk): Played {
  const i = { ...BASE, card };
  const diskAt = (f: number): Disk => ({ ...course(f), r });
  const v = { x: (course(1).x - course(0).x) * FPS, y: (course(1).y - course(0).y) * FPS };
  const body = Array.from({ length: 13 }, (_, k) => ({
    x: course(0).x + v.x * k * 0.1,
    y: course(0).y + v.y * k * 0.1,
    r,
  }));
  const plan = planAgainstPath(i, i.keep, {
    body: [...body, ...(hunter ? [hunter] : [])],
    mark: [],
  });
  let at: Box = { x: plan.x, y: plan.y, w: card.w, h: card.h };
  let from = at;
  let slideLeft = 0;
  let over = 0;
  let read = 0;
  let moves = 0;
  let edge = Infinity;
  for (let f = 0; f < LIFE; f++) {
    const hop = Math.abs(at.y - from.y) > at.h;
    const k = slideLeft / SLIDE;
    const drawn: Box =
      slideLeft <= 0 || hop
        ? at
        : { x: at.x + (from.x - at.x) * k, y: at.y + (from.y - at.y) * k, w: at.w, h: at.h };
    edge = Math.min(edge, drawn.x, 1179 - drawn.x - drawn.w);
    const d = diskAt(f);
    if (hitsDisk(drawn, d)) {
      over++;
    } else if (!(hop && slideLeft > 0)) {
      read++;
    }
    const ahead = diskAt(f + AHEAD * FPS);
    const r2 = guardCard(i, slideLeft > 0 ? at : drawn, [d, ahead], hunter ? [hunter] : []);
    if (r2 === "yield") {
      return { over, read, gone: true, moves, edge };
    }
    if (r2.move) {
      moves++;
      from = drawn;
      at = { x: r2.x, y: r2.y, w: at.w, h: at.h };
      slideLeft = SLIDE;
    } else if (slideLeft > 0) {
      slideLeft--;
    }
  }
  return { over, read, gone: false, moves, edge };
}

describe("the class card is never drawn over the body it names, and is always read", () => {
  it("steering bodies: curving, reversing, darting, and a giant crossing", () => {
    const cases: Array<[string, Course, number]> = [];
    for (const rr of [180, 320, 460]) {
      for (const w of [-2, -1, 1, 2]) {
        cases.push([
          `curve r${rr} w${w}`,
          (f) => ({ x: 590 + rr * Math.cos((w * f) / FPS), y: 620 + rr * Math.sin((w * f) / FPS) }),
          70,
        ]);
      }
    }
    for (const y of [300, 460, 620, 800]) {
      cases.push(
        [`reverse at ${y}`, (f) => ({ x: 900 - 14 * (f < 40 ? f : 80 - f), y }), 80],
        [`dart up from ${y}`, (f) => ({ x: 1000 - 9 * f, y: y + 400 - 12 * f }), 60],
      );
    }
    cases.push(
      ["giant crossing down", (f) => ({ x: 520, y: -200 + 18 * f }), 236],
      ["giant crossing across", (f) => ({ x: -300 + 16 * f, y: 480 }), 236],
    );
    let moved = 0;
    for (const [name, course, r] of cases) {
      const p = play(course, r);
      expect([name, p.over, p.gone, p.read >= MIN_READ, p.edge >= 18]).toEqual([
        name,
        0,
        false,
        true,
        true,
      ]);
      moved += p.moves;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("Dish replay: ROTIFER, AMOEBA and PARAMECIUM on their recorded courses, by their collision disks", () => {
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
    for (const [name, course, r, w] of [
      ["ROTIFER", rotifer, 236, 666],
      ["AMOEBA", amoeba, 157, 653],
      ["PARAMECIUM", paramecium, 134, 1050],
    ] as const) {
      const p = play(course, r, { w, h: 165 });
      expect([name, p.over, p.gone, p.read >= MIN_READ]).toEqual([name, 0, false, true]);
    }
  });

  it("only a hunter mid-tell makes the name give way, and only when nothing is clear", () => {
    const wall = { x: 590, y: 900, r: 2000 };
    expect(play(still, 60, BASE.card, wall).gone).toBe(true);
    expect(play(still, 60, BASE.card, { x: 200, y: 460, r: 90 }).gone).toBe(false);
  });
});
