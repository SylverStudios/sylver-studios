import { describe, expect, it } from "vite-plus/test";
import { uiUnit } from "../layout.ts";
import type { Box } from "./fitPlan.ts";
import { BANKED_PIPS_MAX, bankedRow, planBankedPips } from "./bankedPips.ts";
import { clearOfPlayer, fitHud, playerReach, rowsClear } from "./hudFit.ts";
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
  { name: "320x480 phone @1", w: 320, h: 480, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "393x681 phone @2", w: 393, h: 681, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "393x681 phone @3", w: 393, h: 681, dpr: 3, safe: [0, 0, 0, 0] },
  { name: "681x393 landscape @1", w: 681, h: 393, dpr: 1, safe: [0, 0, 0, 0] },
  { name: "750x600 @2", w: 750, h: 600, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "800x600 @2", w: 800, h: 600, dpr: 2, safe: [0, 0, 0, 0] },
  { name: "900x640 @2", w: 900, h: 640, dpr: 2, safe: [0, 0, 0, 0] },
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

/** Bitmap-font metrics measured in the game: 7.4 art px per size-1 glyph, 7.5 per score glyph, 15 px lines. */
function glyphs(t: string, k: number): number {
  return Math.ceil(7.4 * t.length * k);
}

interface Meter {
  meterW: number;
  meterH: number;
}

/** The label under the bar wraps onto a second line when it is wider than the screen. */
function meter(text: string, room: number, k: number): Meter {
  const out: Meter = { meterW: glyphs(text, k), meterH: 15 * k };
  if (out.meterW > room) {
    out.meterW = Math.max(...text.split("  -  ").map((t) => glyphs(t, k)));
    out.meterH = 30 * k;
  }
  return out;
}

interface Load {
  capsid: number;
  level: number;
  score: string;
  frenzy?: string;
  boss?: boolean;
}

function input(s: Size, load: Load): HudFitInput {
  const w = Math.round(s.w * s.dpr);
  const h = Math.round(s.h * s.dpr);
  const u = uiUnit(w, h);
  const [top, right, bottom, left] = s.safe.map((v) => Math.round(v * s.dpr));
  const small = Math.max(1, Math.round(u * 0.8));
  const big = Math.max(1, Math.round(u * 1.6));
  return {
    w,
    h,
    safe: { top, right, bottom, left },
    u,
    uiW: Math.floor(w / u),
    capsid: { count: load.capsid, fw: 16, fh: 16, scale: small },
    boss: load.boss === true,
    label: { w: glyphs(`LV ${load.level}`, small), h: 15 * small },
    score: { w: Math.ceil(7.5 * load.score.length * big), h: 15 * big },
    line: 15 * small,
    multW: load.frenzy ? glyphs(load.frenzy, small) : 0,
    countW: glyphs(`${load.capsid}/${load.capsid}`, small),
    ...meter(
      load.boss ? "THE COLONY  -  CATCH SEEDS" : "THE APEX APPROACHES",
      w - left - right - 12 * u,
      small,
    ),
    youW: glyphs("YOU", small),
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

const FRENZY = "FRENZY 21  x3.1";

const LOADS: Array<Load> = [
  { capsid: 5, level: 14, score: "21,986" },
  { capsid: 7, level: 14, score: "21,986", frenzy: FRENZY },
  { capsid: 7, level: 14, score: "21,986", frenzy: FRENZY, boss: true },
  { capsid: 10, level: 99, score: "123,456", frenzy: FRENZY },
  { capsid: 10, level: 99, score: "123,456", frenzy: FRENZY, boss: true },
];

function size(name: string): Size {
  return SIZES.find((x) => x.name === name)!;
}

/** Every HUD box the player's body or heading cue would touch at rest zoom, in the phase the input is in. */
function reachesPlayer(f: HudFit, i: HudFitInput): Array<string> {
  const reach = playerReach(i);
  const m = f.multHidden ? null : i.boss ? f.mult.boss : f.mult.feed;
  const rows = [...(i.boss ? f.boss : f.feed), ...(m ? [m] : [])];
  const all = [...boxes(f, i.u), ...rows.map((b, n) => [`row ${n}`, b] as const)];
  const out: Array<string> = [];
  for (const [name, b] of all) {
    if (b.x < reach.x + reach.w && reach.x < b.x + b.w && b.y + b.h > reach.y - i.u) {
      out.push(name);
    }
  }
  return out;
}

describe("top HUD fit", () => {
  for (const s of SIZES) {
    for (const load of LOADS) {
      const tag = `${load.capsid} Capsid, LV ${load.level}, ${load.score}${load.frenzy ? ", frenzy" : ""}${load.boss ? ", boss" : ""}`;
      it(`${s.name}, ${tag}: nothing overlaps and nothing reaches the player`, () => {
        const i = input(s, load);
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
        expect(reachesPlayer(f, i)).toEqual([]);
        expect(clearOfPlayer(f, i)).toBe(true);
        expect(rowsClear(f, i)).toBe(true);
      });
    }
  }

  for (const s of SIZES) {
    it(`${s.name}: 1 to 5 owed pips keep off the fitted Capsid strip or count, the score and the label`, () => {
      const loads: Array<Load> = [
        ...LOADS.filter((l) => !l.boss),
        { capsid: 8, level: 14, score: "123,456" },
        { capsid: 10, level: 14, score: "123,456" },
        { capsid: 10, level: 14, score: "21,986" },
      ];
      for (const load of loads) {
        const i = input(s, load);
        const f = fitHud(i);
        const view = {
          x: i.safe.left,
          y: i.safe.top,
          w: i.w - i.safe.left - i.safe.right,
          h: i.h - i.safe.top - i.safe.bottom,
        };
        for (let owed = 1; owed <= BANKED_PIPS_MAX; owed++) {
          const p = planBankedPips({
            n: owed,
            u: i.u,
            compact: f.compact,
            bar: { x: f.x, y: f.y, w: f.w, h: 5 * i.u },
            label: f.label,
            avoid: [f.capsid, f.score],
            view,
          });
          const row = bankedRow(p, i.u);
          const tag = `${load.capsid} Capsid (${f.capsidMode}), ${load.score}, ${owed} owed, ${p.spot}`;
          expect(hits(row, f.capsid), `${tag} hits Capsid`).toBe(false);
          expect(hits(row, f.score), `${tag} hits score`).toBe(false);
          expect(hits(row, f.label), `${tag} hits label`).toBe(false);
        }
      }
    });
  }

  it("leaves RJ's 393x681 portrait row pixel-unchanged at DPR 2 and 3", () => {
    for (const dpr of [2, 3]) {
      for (const boss of [false, true]) {
        const i = input(size(`393x681 phone @${dpr}`), {
          capsid: 5,
          level: 14,
          score: "21,986",
          frenzy: FRENZY,
          boss,
        });
        const w = Math.min(160, i.uiW - 40) * i.u;
        const x = Math.round(i.w / 2 - w / 2);
        const f = fitHud(i);
        expect(f).toMatchObject({
          compact: true,
          x,
          y: 34 * i.u,
          w,
          capsidMode: "strip",
          capsidScale: i.capsid.scale,
          capsidPerRow: 5,
          meterX: { feed: i.w / 2, boss: i.w / 2 },
        });
        expect(f.multHidden).toBeFalsy();
        if (!boss) {
          expect(f.label).toMatchObject({ x, y: 32 * i.u - i.label.h });
          expect(f.mult.feed?.y).toBe(i.safe.top + 60 * i.u);
        }
      }
    }
  });

  it("681x393 @1 with 7 Capsid and frenzy keeps the frenzy line off the player by shrinking the Capsid art, not stacking", () => {
    const i = input(size("681x393 landscape @1"), {
      capsid: 7,
      level: 14,
      score: "21,986",
      frenzy: FRENZY,
    });
    const f = fitHud(i);
    expect(f.compact).toBe(false);
    expect(f.capsidMode).toBe("small");
    expect(reachesPlayer(f, i)).toEqual([]);
  });

  it("320x480 @1 keeps the frenzy line and feed meter off the player with 7 and 10 Capsid, in feed and boss", () => {
    for (const capsid of [7, 10]) {
      for (const boss of [false, true]) {
        const i = input(size("320x480 phone @1"), {
          capsid,
          level: 14,
          score: "21,986",
          frenzy: FRENZY,
          boss,
        });
        const f = fitHud(i);
        expect(reachesPlayer(f, i), `${capsid} ${boss}`).toEqual([]);
        expect(f.capsid.h, `${capsid} ${boss}`).toBeLessThanOrEqual(
          2 * 16 * i.capsid.scale + 2 * i.u,
        );
      }
    }
  });

  it("prefers the Capsid art one scale smaller, then a count, to a strip wrapped past two rows", () => {
    const i = input(size("320x480 phone @1"), {
      capsid: 10,
      level: 99,
      score: "123,456",
      frenzy: FRENZY,
    });
    const f = fitHud(i);
    expect(f.capsidMode).not.toBe("strip");
    if (f.capsidMode === "small") {
      expect(Math.ceil(10 / f.capsidPerRow)).toBeLessThanOrEqual(2);
    }
  });

  it("reserves no room for the LV label while it is hidden for the boss", () => {
    const s = size("681x393 landscape @1");
    const feed = fitHud(input(s, { capsid: 5, level: 14, score: "21,986" }));
    const boss = fitHud(input(s, { capsid: 5, level: 14, score: "21,986", boss: true }));
    expect([feed.compact, boss.compact, feed.capsidMode, boss.capsidMode]).toEqual([
      false,
      false,
      "strip",
      "strip",
    ]);
    expect(boss.label.w).toBe(0);
    expect(boss.x).toBeLessThan(feed.x);
  });

  it("fits a score that just gained a digit (99,999 to 100,000 at 320x480 @2) without touching the Capsid strip", () => {
    for (const score of ["99,999", "100,000"]) {
      const i = input(size("320x480 phone"), { capsid: 5, level: 14, score });
      const f = fitHud(i);
      expect(hits(f.capsid, f.score), score).toBe(false);
    }
  });

  it("gives the 750x600 @2 stress case (10 Capsid, 123,456) a Capsid count instead of crowding the bar", () => {
    const s = size("750x600 @2");
    expect(fitHud(input(s, { capsid: 5, level: 14, score: "21,986" })).capsidMode).toBe("strip");
    expect(fitHud(input(s, { capsid: 10, level: 14, score: "123,456" })).capsidMode).toBe("count");
  });
});
