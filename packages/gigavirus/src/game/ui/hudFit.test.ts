import { describe, expect, it } from "vite-plus/test";
import { uiUnit } from "../layout.ts";
import type { Box } from "./fitPlan.ts";
import { fitHud } from "./hudFit.ts";
import type { HudFit, HudFitInput } from "./hudFit.ts";

interface Size {
  name: string;
  w: number;
  h: number;
  dpr: number;
  safe: [number, number, number, number];
}

const SIZES: Array<Size> = [
  { name: "393x681 phone @1", w: 393, h: 681, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "393x681 phone @2", w: 393, h: 681, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "393x681 phone @3", w: 393, h: 681, dpr: 3, safe: [0, 0, 0, 0] },
  { name: "681x393 landscape @1", w: 681, h: 393, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "750x600 @2", w: 750, h: 600, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "800x600 @2", w: 800, h: 600, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "320x480 phone", w: 320, h: 480, dpr: 2, safe: [20, 0, 0, 0] },
  { name: "390x844 phone", w: 390, h: 844, dpr: 3, safe: [47, 0, 34, 0] },
  { name: "844x390 landscape phone", w: 844, h: 390, dpr: 3, safe: [0, 47, 21, 47] },
  { name: "1093x964 Mac", w: 1093, h: 964, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "1107x906 Windows", w: 1107, h: 906, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "1093x600", w: 1093, h: 600, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "1920x1080", w: 1920, h: 1080, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "2560x1300", w: 2560, h: 1300, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "1093x964 at 125%", w: 874, h: 771, dpr: 2.5, safe: [0, 0, 0, 0] },
  { name: "1093x964 at 150%", w: 729, h: 643, dpr: 3, safe: [0, 0, 0, 0] },
  { name: "1093x964 at 150% (Windows)", w: 729, h: 643, dpr: 1.5, safe: [0, 0, 0, 0] },
];

/** Bitmap-font metrics measured in the game: 7.4 art px per label glyph, 7.5 per score glyph, 15 px lines. */
function input(s: Size, capsid: number, level: number, score: string): HudFitInput {
  const w = Math.round(s.w * s.dpr);
  const h = Math.round(s.h * s.dpr);
  const u = uiUnit(w, h);
  const [top, right, bottom, left] = s.safe.map((v) => Math.round(v * s.dpr));
  const small = Math.max(1, Math.round(u * 0.8));
  const big = Math.max(1, Math.round(u * 1.6));
  const lv = `LV ${level}`;
  return {
    w,
    h,
    safe: { top, right, bottom, left },
    u,
    uiW: Math.floor(w / u),
    capsid: { count: capsid, fw: 16, fh: 16, scale: small },
    label: { w: Math.ceil(7.4 * lv.length * small), h: 15 * small },
    score: { w: Math.ceil(7.5 * score.length * big), h: 15 * big },
  };
}

function hits(a: Box, b: Box): boolean {
  return (
    a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

function boxes(f: HudFit, u: number): Array<[string, Box]> {
  return [
    ["capsid", f.capsid],
    ["label", f.label],
    ["score", f.score],
    ["bar", { x: f.x - u, y: f.y - u, w: f.w + 2 * u, h: 7 * u }],
  ];
}

const LOADS = [
  { capsid: 5, level: 14, score: "21,986" },
  { capsid: 10, level: 99, score: "123,456" },
];

describe("top HUD fit", () => {
  for (const s of SIZES) {
    for (const load of LOADS) {
      it(`${s.name}, ${load.capsid} Capsid, LV ${load.level}, score ${load.score}: nothing overlaps`, () => {
        const i = input(s, load.capsid, load.level, load.score);
        const f = fitHud(i);
        const all = boxes(f, i.u);
        for (let a = 0; a < all.length; a++) {
          for (let b = a + 1; b < all.length; b++) {
            expect(hits(all[a][1], all[b][1]), `${all[a][0]} x ${all[b][0]}`).toBe(false);
          }
        }
        for (const [name, b] of all) {
          expect(b.x, name).toBeGreaterThanOrEqual(i.safe.left);
          expect(b.x + b.w, name).toBeLessThanOrEqual(i.w - i.safe.right);
        }
        expect(f.w).toBeGreaterThan(40 * i.u);
      });
    }
  }

  it("leaves RJ's 393x681 portrait row where it was at DPR 2 and 3", () => {
    for (const dpr of [2, 3]) {
      const s = SIZES.find((x) => x.name === `393x681 phone @${dpr}`)!;
      const i = input(s, 5, 14, "21,986");
      const f = fitHud(i);
      const w = Math.min(160, i.uiW - 40) * i.u;
      expect(f).toMatchObject({
        compact: true,
        x: Math.round(i.w / 2 - w / 2),
        y: 34 * i.u,
        w,
        capsidPerRow: 5,
      });
    }
  });

  it("stacks the wide row when a narrowed bar would have no room", () => {
    const s = SIZES.find((x) => x.name === "750x600 @2")!;
    expect(fitHud(input(s, 5, 14, "21,986")).compact).toBe(false);
    expect(fitHud(input(s, 10, 14, "123,456")).compact).toBe(true);
  });
});
