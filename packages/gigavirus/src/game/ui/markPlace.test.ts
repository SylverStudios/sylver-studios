import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { markShown, placeMark } from "./markPlace.ts";
import type { MarkInput, MarkSide } from "./markPlace.ts";

/** 393x681 @3: the card centred under the HUD, a "!" of 30x75 device px. */
const VIEW: Box = { x: 0, y: 0, w: 1179, h: 2043 };
const CARD: Box = { x: 282, y: 380, w: 616, h: 165 };
const MARK = { w: 30, h: 75 };

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function markBox(p: { x: number; y: number }): Box {
  return { x: p.x - MARK.w / 2, y: p.y - MARK.h / 2, w: MARK.w, h: MARK.h };
}

function input(x: number, y: number, r: number, last?: MarkSide): MarkInput {
  return { body: { x, y, r }, mark: MARK, lift: r * 1.3, gap: 10, card: CARD, view: VIEW, last };
}

/** Every frame of a body's course: the mark sits clear of the card, touching its body, or the card must yield. */
function follow(course: Array<[number, number]>, r: number): Array<MarkSide | "yield"> {
  let last: MarkSide | undefined;
  return course.map(([x, y]) => {
    const p = placeMark(input(x, y, r, last));
    if (!p) {
      return "yield";
    }
    expect(hits(markBox(p), CARD)).toBe(false);
    expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(r * 1.3 + MARK.h);
    last = p.side;
    return p.side;
  });
}

describe("alert marks and the class card", () => {
  it("keeps the mark over the head when the card is not in the way", () => {
    expect(placeMark(input(590, 1000, 60))?.side).toBe("top");
    expect(placeMark({ ...input(590, 600, 60), card: null })?.side).toBe("top");
  });

  it("Vein: the Neutrophil's first '!' just under the name shows at once, on a shoulder, never under the card", () => {
    const p = placeMark(input(560, 640, 110));
    expect(p).not.toBeNull();
    expect(p?.side).toBe("right");
    expect(hits(markBox(p ?? { x: 0, y: 0 }), CARD)).toBe(false);
  });

  it("the announced body's mark stays clear and its own on every frame as the body crosses the card", () => {
    const course: Array<[number, number]> = [];
    for (let t = 0; t <= 1; t += 0.02) {
      course.push([300 + 600 * t, 900 - 500 * t]);
    }
    const sides = follow(course, 70);
    expect(sides).toContain("top");
    expect(sides.some((s) => s !== "top")).toBe(true);
  });

  it("Cortex: a second creature's attack mark at the card's right end moves off the name, never hidden", () => {
    const course: Array<[number, number]> = [];
    for (let t = 0; t <= 1; t += 0.02) {
      course.push([980 - 200 * t, 560 - 60 * t]);
    }
    expect(follow(course, 80).every((s) => s !== "yield")).toBe(true);
  });

  it("holds the side it took instead of hopping back while that side stays clear", () => {
    expect(placeMark(input(560, 640, 110))?.side).toBe("right");
    expect(placeMark(input(560, 640, 110, "left"))?.side).toBe("left");
    expect(placeMark(input(590, 1000, 60, "right"))?.side).toBe("right");
    expect(placeMark({ ...input(590, 1000, 60, "right"), card: null })?.side).toBe("top");
  });

  it("asks the card to yield only when no side is clear", () => {
    const big: MarkInput = { ...input(590, 470, 30), card: { x: 0, y: 300, w: 1179, h: 400 } };
    expect(placeMark(big)).toBeNull();
  });
});

describe("alert marks and the HUD rows", () => {
  /** Compact top HUD at 393x681 @3: score row, bars, CRITICAL MASS, Frenzy line. */
  const ROWS: Array<Box> = [
    { x: 640, y: 30, w: 400, h: 110 },
    { x: 180, y: 160, w: 820, h: 70 },
    { x: 435, y: 240, w: 310, h: 60 },
    { x: 370, y: 310, w: 440, h: 60 },
  ];
  const free = (x: number, y: number, r: number, last?: MarkSide): MarkInput => ({
    body: { x, y, r },
    mark: MARK,
    lift: r * 1.3,
    gap: 10,
    card: null,
    avoid: ROWS,
    view: VIEW,
    last,
  });

  it("a body swimming up under the Frenzy line takes a clear shoulder; the mark is never on a row", () => {
    let last: MarkSide | undefined;
    for (let y = 900; y >= 420; y -= 20) {
      const p = placeMark(free(590, y, 60, last));
      expect(p).not.toBeNull();
      for (const row of ROWS) {
        expect(hits(markBox(p ?? { x: 0, y: 0 }), row)).toBe(false);
      }
      last = p?.side;
    }
    expect(last).not.toBe("top");
  });

  it("keeps the mark over the head when no row is near", () => {
    expect(placeMark(free(590, 1200, 60))?.side).toBe("top");
  });
});

describe("markShown", () => {
  it("holds the named body's mark steady through the first read and blinks every other mark", () => {
    const ages = Array.from({ length: 19 }, (_, k) => k * 0.05);
    expect(ages.every((a) => markShown(a, true))).toBe(true);
    expect(ages.some((a) => !markShown(a, false))).toBe(true);
  });
});
