import { describe, expect, it } from "vite-plus/test";
import { uiUnit } from "../layout.ts";
import { BANKED_PIPS_MAX, bankedRow, planBankedPips } from "./bankedPips.ts";
import type { Box } from "./fitPlan.ts";

interface Hud {
  name: string;
  W: number;
  H: number;
  safe: [number, number, number, number];
  owed: number;
  compact: boolean;
  bar: { x: number; y: number; w: number };
  label: Box;
  capsid: Box;
  score: Box;
  pause: Box;
  mult?: Box;
}

/**
 * HUD bounds measured in the live game (device px): SLOP-19's four reported cases (LV 9 or 14, four Capsid, a score
 * of 0 or 21,986), five Capsid, five owed and LV 14 at every size the menu-fit test covers, then the 750x600 @2
 * breakpoint where a 21,986 score reaches over the bar's end.
 */
const HUDS: Array<Hud> = [
  {
    name: "681x393@1-lv9-c4-o1",
    W: 681,
    H: 393,
    safe: [0, 0, 0, 0],
    owed: 1,
    compact: false,
    bar: { x: 231, y: 16, w: 220 },
    label: { x: 165, y: 6, w: 58, h: 30 },
    capsid: { x: 12, y: 12, w: 140, h: 32 },
    score: { x: 601, y: 12, w: 24, h: 45 },
    pause: { x: 634, y: 13, w: 34, h: 34 },
  },
  {
    name: "800x600@2-lv9-c4-o2",
    W: 1600,
    H: 1200,
    safe: [0, 0, 0, 0],
    owed: 2,
    compact: false,
    bar: { x: 525, y: 40, w: 550 },
    label: { x: 389, y: 22.5, w: 116, h: 60 },
    capsid: { x: 30, y: 30, w: 286, h: 64 },
    score: { x: 1396, y: 30, w: 64, h: 120 },
    pause: { x: 1482.5, y: 32.5, w: 85, h: 85 },
  },
  {
    name: "681x393@1-lv14-c4-o5",
    W: 681,
    H: 393,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: false,
    bar: { x: 231, y: 16, w: 220 },
    label: { x: 149, y: 6, w: 74, h: 30 },
    capsid: { x: 12, y: 12, w: 140, h: 32 },
    score: { x: 601, y: 12, w: 24, h: 45 },
    pause: { x: 634, y: 13, w: 34, h: 34 },
  },
  {
    name: "800x600@2-lv14-c4-o5",
    W: 1600,
    H: 1200,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: false,
    bar: { x: 525, y: 40, w: 550 },
    label: { x: 357, y: 22.5, w: 148, h: 60 },
    capsid: { x: 30, y: 30, w: 286, h: 64 },
    score: { x: 1396, y: 30, w: 64, h: 120 },
    pause: { x: 1482.5, y: 32.5, w: 85, h: 85 },
  },
  {
    name: "393x681@1-lv14-c4-o5",
    W: 393,
    H: 681,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 41, y: 68, w: 312 },
    label: { x: 41, y: 34, w: 74, h: 30 },
    capsid: { x: 12, y: 12, w: 140, h: 32 },
    score: { x: 202, y: 12, w: 135, h: 45 },
    pause: { x: 346, y: 13, w: 34, h: 34 },
  },
  {
    name: "393x681@2-lv14-c5-o5",
    W: 786,
    H: 1362,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 153, y: 102, w: 480 },
    label: { x: 153, y: 66, w: 74, h: 30 },
    capsid: { x: 18, y: 18, w: 184, h: 32 },
    score: { x: 477, y: 18, w: 225, h: 75 },
    pause: { x: 715.5, y: 19.5, w: 51, h: 51 },
  },
  {
    name: "393x681@3-lv14-c5-o5",
    W: 1179,
    H: 2043,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 190, y: 170, w: 800 },
    label: { x: 190, y: 100, w: 148, h: 60 },
    capsid: { x: 30, y: 30, w: 360, h: 64 },
    score: { x: 679, y: 30, w: 360, h: 120 },
    pause: { x: 1061.5, y: 32.5, w: 85, h: 85 },
  },
  {
    name: "320x480@2-lv14-c5-o5",
    W: 640,
    H: 960,
    safe: [40, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 80, y: 142, w: 480 },
    label: { x: 80, y: 106, w: 74, h: 30 },
    capsid: { x: 18, y: 58, w: 184, h: 32 },
    score: { x: 331, y: 58, w: 225, h: 75 },
    pause: { x: 569.5, y: 59.5, w: 51, h: 51 },
  },
  {
    name: "390x844@3-lv14-c5-o5",
    W: 1170,
    H: 2532,
    safe: [141, 0, 102, 0],
    owed: 5,
    compact: true,
    bar: { x: 185, y: 311, w: 800 },
    label: { x: 185, y: 241, w: 148, h: 60 },
    capsid: { x: 30, y: 171, w: 360, h: 64 },
    score: { x: 670, y: 171, w: 360, h: 120 },
    pause: { x: 1052.5, y: 173.5, w: 85, h: 85 },
  },
  {
    name: "844x390@3-lv14-c5-o5",
    W: 2532,
    H: 1170,
    safe: [0, 141, 63, 141],
    owed: 5,
    compact: false,
    bar: { x: 991, y: 40, w: 550 },
    label: { x: 823, y: 22.5, w: 148, h: 60 },
    capsid: { x: 171, y: 30, w: 360, h: 64 },
    score: { x: 1891, y: 30, w: 360, h: 120 },
    pause: { x: 2273.5, y: 32.5, w: 85, h: 85 },
  },
  {
    name: "1093x964@2-lv14-c5-o5",
    W: 2186,
    H: 1928,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 453, y: 272, w: 1280 },
    label: { x: 453, y: 166, w: 222, h: 90 },
    capsid: { x: 48, y: 48, w: 544, h: 96 },
    score: { x: 1377, y: 48, w: 585, h: 195 },
    pause: { x: 1998, y: 52, w: 136, h: 136 },
  },
  {
    name: "1107x906@1-lv14-c5-o5",
    W: 1107,
    H: 906,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 234, y: 136, w: 640 },
    label: { x: 234, y: 83, w: 111, h: 45 },
    capsid: { x: 24, y: 24, w: 272, h: 48 },
    score: { x: 725, y: 24, w: 270, h: 90 },
    pause: { x: 1013, y: 26, w: 68, h: 68 },
  },
  {
    name: "1093x600@1-lv14-c5-o5",
    W: 1093,
    H: 600,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: false,
    bar: { x: 382, y: 24, w: 330 },
    label: { x: 296, y: 16.5, w: 74, h: 30 },
    capsid: { x: 18, y: 18, w: 184, h: 32 },
    score: { x: 784, y: 18, w: 225, h: 75 },
    pause: { x: 1022.5, y: 19.5, w: 51, h: 51 },
  },
  {
    name: "1920x1080@1-lv14-c5-o5",
    W: 1920,
    H: 1080,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: false,
    bar: { x: 685, y: 40, w: 550 },
    label: { x: 517, y: 22.5, w: 148, h: 60 },
    capsid: { x: 30, y: 30, w: 360, h: 64 },
    score: { x: 1420, y: 30, w: 360, h: 120 },
    pause: { x: 1802.5, y: 32.5, w: 85, h: 85 },
  },
  {
    name: "2560x1300@1-lv14-c5-o5",
    W: 2560,
    H: 1300,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: false,
    bar: { x: 950, y: 48, w: 660 },
    label: { x: 741, y: 25.5, w: 185, h: 75 },
    capsid: { x: 36, y: 36, w: 448, h: 80 },
    score: { x: 1942, y: 36, w: 450, h: 150 },
    pause: { x: 2419, y: 39, w: 102, h: 102 },
  },
  {
    name: "874x771@2.5-lv14-c5-o5",
    W: 2185,
    H: 1928,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 453, y: 272, w: 1280 },
    label: { x: 453, y: 166, w: 222, h: 90 },
    capsid: { x: 48, y: 48, w: 544, h: 96 },
    score: { x: 1376, y: 48, w: 585, h: 195 },
    pause: { x: 1997, y: 52, w: 136, h: 136 },
  },
  {
    name: "729x643@3-lv14-c5-o5",
    W: 2187,
    H: 1929,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 454, y: 272, w: 1280 },
    label: { x: 454, y: 166, w: 222, h: 90 },
    capsid: { x: 48, y: 48, w: 544, h: 96 },
    score: { x: 1378, y: 48, w: 585, h: 195 },
    pause: { x: 1999, y: 52, w: 136, h: 136 },
  },
  {
    name: "729x643@1.5-lv14-c5-o5",
    W: 1094,
    H: 965,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: true,
    bar: { x: 227, y: 136, w: 640 },
    label: { x: 227, y: 83, w: 111, h: 45 },
    capsid: { x: 24, y: 24, w: 272, h: 48 },
    score: { x: 712, y: 24, w: 270, h: 90 },
    pause: { x: 1000, y: 26, w: 68, h: 68 },
  },
  {
    name: "750x600@2-lv14-c5-o1",
    W: 1500,
    H: 1200,
    safe: [0, 0, 0, 0],
    owed: 1,
    compact: false,
    bar: { x: 480, y: 40, w: 540 },
    label: { x: 312, y: 22.5, w: 148, h: 60 },
    capsid: { x: 30, y: 30, w: 360, h: 64 },
    score: { x: 1000, y: 30, w: 360, h: 120 },
    pause: { x: 1382.5, y: 32.5, w: 85, h: 85 },
  },
  {
    name: "750x600@2-lv14-c5-o5",
    W: 1500,
    H: 1200,
    safe: [0, 0, 0, 0],
    owed: 5,
    compact: false,
    bar: { x: 480, y: 40, w: 540 },
    label: { x: 312, y: 22.5, w: 148, h: 60 },
    capsid: { x: 30, y: 30, w: 360, h: 64 },
    score: { x: 1000, y: 30, w: 360, h: 120 },
    pause: { x: 1382.5, y: 32.5, w: 85, h: 85 },
  },
];

interface End {
  name: string;
  box: Box;
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function plan(h: Hud, score = h.score, owed = h.owed) {
  const u = uiUnit(h.W, h.H);
  const [top, right, bottom, left] = h.safe;
  const ends: Array<End> = [
    { name: "capsid", box: h.capsid },
    { name: "score", box: score },
    { name: "pause", box: h.pause },
  ];
  if (h.mult) {
    ends.push({ name: "mult", box: h.mult });
  }
  const p = planBankedPips({
    n: owed,
    u,
    compact: h.compact,
    bar: { ...h.bar, h: 5 * u },
    label: h.label,
    avoid: ends.map((e) => e.box),
    view: { x: left, y: top, w: h.W - left - right, h: h.H - top - bottom },
  });
  return { p, u, row: bankedRow(p, u), ends };
}

/** The score at its widest in these runs, right-aligned where the live one sits. */
function wideScore(h: Hud): Box {
  const w = Math.max(h.score.w, 75 * uiUnit(h.W, h.H));
  return { x: h.score.x + h.score.w - w, y: h.score.y, w, h: h.score.h };
}

describe("banked-pick pips", () => {
  it("keeps the bar fallback inside the stretch the score leaves free at the 750x600 @2 breakpoint", () => {
    for (const name of ["750x600@2-lv14-c5-o1", "750x600@2-lv14-c5-o5"]) {
      const h = HUDS.find((x) => x.name === name)!;
      const { p, row, u } = plan(h);
      expect(p.spot, name).toBe("bar");
      expect(row.x + row.w, name).toBeLessThanOrEqual(h.score.x - 2 * u);
      expect(row.x, name).toBeGreaterThanOrEqual(h.bar.x);
    }
  });

  for (const h of HUDS) {
    for (const [tag, score] of [
      ["", h.score],
      [" with a 21,986-wide score", wideScore(h)],
    ] as const) {
      it(`${h.name}${tag}: 1 to 5 owed pips clear the Capsid strip, score, pause and label`, () => {
        for (let owed = 1; owed <= BANKED_PIPS_MAX; owed++) {
          const { p, row, ends } = plan(h, score, owed);
          expect(p.count).toBe(owed);
          for (const e of [...ends, { name: "label", box: h.label }]) {
            expect(hits(row, e.box), `${owed} owed: ${p.spot} row hits ${e.name}`).toBe(false);
          }
          const [top, right, , left] = h.safe;
          expect(row.x).toBeGreaterThanOrEqual(left);
          expect(row.y).toBeGreaterThanOrEqual(top);
          expect(row.x + row.w).toBeLessThanOrEqual(h.W - right);
        }
      });
    }
  }

  it("keeps the pips beside the level number whenever that spot is clear", () => {
    const portrait = HUDS.find((h) => h.name === "393x681@3-lv14-c5-o5")!;
    expect(plan(portrait).p.spot).toBe("label");
  });

  it("moves off the level number when the wide layout would put them under the Capsid strip", () => {
    for (const name of ["681x393@1-lv9-c4-o1", "800x600@2-lv9-c4-o2", "681x393@1-lv14-c4-o5"]) {
      const h = HUDS.find((x) => x.name === name)!;
      expect(plan(h).p.spot, name).not.toBe("label");
    }
  });

  it("falls back onto the growth bar's own end when both sides are taken", () => {
    const h = HUDS.find((x) => x.name === "393x681@1-lv14-c4-o5")!;
    const { p, u } = plan(h);
    expect(p.spot).toBe("bar");
    expect(p.y + p.s / 2).toBeCloseTo(h.bar.y + 2.5 * u, 0);
  });
});
