import { describe, expect, it } from "vite-plus/test";
import { CardBand } from "./cardBand.ts";
import type { Box } from "./fitPlan.ts";
import { hitsDisk } from "./threatCard.ts";
import type { Disk } from "./threatCard.ts";
import { placeToast, toastCovers, toastRect } from "./toastPlace.ts";

/**
 * 393x681 @3, the co-designer's Cortex case: a NEW MUTATION / SECOND WIND toast in its usual place, a class card up
 * under the HUD, and the announced fish swimming low across the screen past the toast's usual place.
 */
const U = 5;
const SIZE = { w: 560, h: 26 * U, travel: 20 * U };
const X = 1179 / 2;
const USUAL = 2043 - 100 * U;
const CARD: Box = { x: 260, y: 380, w: 660, h: 165 };
const SWIMMER: Box = { x: 495, y: 927, w: 188, h: 188 };
const BOXES = [SWIMMER, CARD];

/** Rest places bottom up from the usual one to just under the card, 8u apart. */
function places(): Array<number> {
  const out: Array<number> = [];
  for (let y = USUAL; y >= CARD.y + CARD.h + 4 * U + SIZE.h / 2; y -= 8 * U) {
    out.push(y);
  }
  return out;
}

/** The fish's collision disk along a course, sampled every 0.1 s until the card ends. */
function fish(x0: number, y0: number, vx: number, vy: number, r: number, t: number): Array<Disk> {
  return Array.from({ length: Math.round(t * 10) + 1 }, (_, k) => ({
    x: x0 + vx * k * 0.1,
    y: y0 + vy * k * 0.1,
    r,
  }));
}

function clear(y: number, disks: Array<Disk>, marks: Array<Box>): boolean {
  const rect = toastRect({ size: SIZE, x: X }, y);
  return (
    !disks.some((d) => hitsDisk(rect, d)) && ![...marks, ...BOXES].some((b) => hitsBoxes(rect, b))
  );
}

function hitsBoxes(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe("unlock toasts while a class card is up", () => {
  it("toast first, then the card: a toast over the announced fish moves to a clear place for the card's life", () => {
    const course = fish(200, 1440, 260, 0, 110, 1.85);
    const mark = [{ x: 180, y: 1260, w: 40, h: 90 }];
    expect(toastCovers(toastRect({ size: SIZE, x: X }, USUAL), course, [...mark, ...BOXES])).toBe(
      true,
    );
    const y = placeToast({
      size: SIZE,
      x: X,
      ys: places(),
      disks: course,
      boxes: [...mark, ...BOXES],
    });
    expect(y).not.toBeNull();
    expect(y).toBeLessThan(USUAL);
    expect(clear(y ?? 0, course, mark)).toBe(true);
  });

  it("card first, then the toast: it shows where the fish is not, or waits for the card to end, never covering", () => {
    const band = new CardBand<string, string, string>();
    band.open(CARD, 4 * U);
    const passing = fish(1100, 1300, -300, 0, 110, 1.4);
    const y = placeToast({ size: SIZE, x: X, ys: places(), disks: passing, boxes: BOXES });
    expect(y).not.toBeNull();
    expect(clear(y ?? 0, passing, [])).toBe(true);
    const everywhere = [...fish(590, 700, 0, 160, 420, 1.4), ...fish(590, 1300, 0, 0, 300, 0)];
    const none = placeToast({ size: SIZE, x: X, ys: places(), disks: everywhere, boxes: BOXES });
    expect(none).toBeNull();
    expect(band.toast(null, "SECOND WIND")).toBe(false);
    expect(band.close().toasts).toEqual(["SECOND WIND"]);
  });

  it("keeps its usual place when the fish is nowhere near", () => {
    const away = fish(900, 600, 0, -100, 90, 1.85);
    expect(placeToast({ size: SIZE, x: X, ys: places(), disks: away, boxes: BOXES })).toBe(USUAL);
  });
});
