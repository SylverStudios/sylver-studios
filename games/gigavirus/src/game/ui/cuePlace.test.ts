import { describe, expect, it } from "vite-plus/test";
import { STICK_R } from "../input/touchVariant.ts";
import { uiUnit } from "../layout.ts";
import {
  CUE_MARGIN,
  CUE_PX,
  CUE_REACH,
  RAIL_PX,
  cueClear,
  cueMetrics,
  placeCue,
} from "./cuePlace.ts";
import type { CueInput, CueSpot } from "./cuePlace.ts";
import type { Box } from "./fitPlan.ts";
import { fitHud } from "./hudFit.ts";
import type { Disk } from "./threatCard.ts";

const THUMB_CSS = 24;
/** The DASH pad's art radius and its art scale at 1x (touchDash.ts: PAD_ART_R, padArtScale). */
const PAD_R = Math.max(2, Math.round(46 / 30)) * 30;
const MIN_TOUCH_CSS = 44;

/** Bitmap-font metrics measured in the game: 7.4 art px per size-1 glyph, 7.5 per score glyph, 15 px lines. */
function glyphs(t: string, k: number): number {
  return Math.ceil(7.4 * t.length * k);
}

/** The feed HUD at its widest: nine Capsids, a 7-digit score, a Frenzy line, plus the pause button. */
function hudBoxes(w: number, h: number, u: number): Array<Box> {
  const small = Math.max(1, Math.round(u * 0.8));
  const big = Math.max(1, Math.round(u * 1.6));
  const f = fitHud({
    w,
    h,
    safe: { top: 0, right: 0, bottom: 0, left: 0 },
    u,
    uiW: Math.floor(w / u),
    capsid: { count: 9, fw: 16, fh: 16, scale: small },
    boss: false,
    label: { w: glyphs("LV 12", small), h: 15 * small },
    score: { w: Math.ceil(7.5 * 7 * big), h: 15 * big },
    line: 15 * small,
    multW: glyphs("FRENZY 99  x9.9", small),
    countW: glyphs("9/9", small),
    meterW: glyphs("CRITICAL MASS", small),
    meterH: 15 * small,
    youW: glyphs("YOU", small),
  });
  const px = w - 6 * u - 9 * u;
  const py = 6 * u + 9 * u;
  return [
    f.capsid,
    f.label,
    f.score,
    ...f.feed,
    ...(f.mult.feed ? [f.mult.feed] : []),
    { x: px - 9 * u, y: py - 9 * u, w: 18 * u, h: 18 * u },
  ];
}

interface Layout {
  name: string;
  avoid: Array<Box>;
  zones: Array<Disk>;
}

/** Every live control layout PlayScene reports: DASH on either hand, the stick fixed or floating under a thumb. */
function layouts(w: number, h: number, u: number): Array<Layout> {
  const hudRows = hudBoxes(w, h, u);
  const pause: Disk = {
    x: w - 15 * u,
    y: 15 * u,
    r: Math.max(16 * u, Math.max(18 * u, MIN_TOUCH_CSS) / 2 + 2 * u),
  };
  const swimmer: Disk = { x: w / 2, y: h / 2, r: 14 + 12 };
  const padR = PAD_R;
  const margin = 28 + padR;
  const stickR = STICK_R + THUMB_CSS;
  const out: Array<Layout> = [{ name: "no touch", avoid: hudRows, zones: [pause, swimmer] }];
  for (const side of ["right", "left"] as const) {
    const pad = { x: side === "right" ? w - margin : margin, y: h - margin };
    const dashZone: Disk = { x: pad.x, y: pad.y, r: padR + 6 + THUMB_CSS };
    const label: Box = {
      x: pad.x - padR,
      y: pad.y - padR - 12 * u - 15 * u,
      w: 2 * padR,
      h: 2 * padR + 27 * u,
    };
    const thumbs = [
      { name: "fixed stick", x: w - pad.x, y: pad.y },
      { name: "floating stick low", x: side === "right" ? w * 0.22 : w * 0.78, y: h * 0.82 },
      { name: "floating stick mid", x: side === "right" ? w * 0.2 : w * 0.8, y: h * 0.55 },
      { name: "floating stick high", x: side === "right" ? w * 0.25 : w * 0.75, y: h * 0.3 },
    ];
    for (const t of thumbs) {
      out.push({
        name: `DASH ${side}, ${t.name}`,
        avoid: [...hudRows, label],
        zones: [pause, swimmer, dashZone, { x: t.x, y: t.y, r: stickR }],
      });
    }
  }
  return out;
}

const SCREENS = [
  { w: 320, h: 568 },
  { w: 393, h: 681 },
];

const DIRECTIONS = 360;
/** The most the cue may move, in px, for a 1 degree turn of the flower. */
const JUMP_MAX = 60;

function input(w: number, h: number, l: Layout, a: number): CueInput {
  return {
    ...cueMetrics(1, 0),
    view: { x: 0, y: 0, w, h },
    from: { x: w / 2, y: h / 2 },
    dx: Math.cos(a),
    dy: Math.sin(a),
    avoid: l.avoid,
    zones: l.zones,
  };
}

/** The clamp before this fix: the cue's centre kept inside the rail inset and below 96 px; nothing else. */
function centreOnly(i: CueInput): CueSpot {
  const inset = RAIL_PX + CUE_MARGIN + CUE_PX * CUE_REACH;
  const { w, h } = i.view;
  const cx = w / 2;
  const cy = h / 2;
  const k = Math.min(
    (i.dx > 0 ? w - inset - cx : cx - inset) / Math.max(1e-6, Math.abs(i.dx)),
    (i.dy > 0 ? h - inset - cy : cy - Math.max(inset, 96)) / Math.max(1e-6, Math.abs(i.dy)),
  );
  return { x: cx + i.dx * k, y: cy + i.dy * k, turn: 0 };
}

/** Degrees between the cue's bearing from the screen centre and the flower's. */
function turn(i: CueInput, p: CueSpot): number {
  const d = Math.atan2(p.y - i.from.y, p.x - i.from.x) - Math.atan2(i.dy, i.dx);
  return (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180) / Math.PI;
}

describe("the off-screen flower cue", () => {
  for (const s of SCREENS) {
    const u = uiUnit(s.w, s.h);
    for (const l of layouts(s.w, s.h, u)) {
      it(`keeps its whole reach off the HUD and live controls at ${s.w}x${s.h}, ${l.name}, every degree`, () => {
        const bad: Array<number> = [];
        const turned: Array<number> = [];
        for (let d = 0; d < DIRECTIONS; d++) {
          const i = input(s.w, s.h, l, (d / DIRECTIONS) * Math.PI * 2);
          const p = placeCue(i);
          if (!p || !cueClear(i, p.x, p.y) || turn(i, p) > 90) {
            bad.push(d);
          } else if (turn(i, p) > 0.01) {
            turned.push(d);
          }
        }
        expect(bad).toEqual([]);
        if (l.name === "no touch" && s.w === 393) {
          expect(turned).toEqual([]);
        }
      });
    }
  }

  it(
    "never jumps or flips sides while the flower wobbles a degree either way, at any bearing",
    { timeout: 60_000 },
    () => {
      const bad: Array<string> = [];
      for (const s of SCREENS) {
        const u = uiUnit(s.w, s.h);
        for (const l of layouts(s.w, s.h, u)) {
          for (let d = 0; d < DIRECTIONS; d++) {
            let last = placeCue(input(s.w, s.h, l, (d / DIRECTIONS) * Math.PI * 2))!;
            last = placeCue({ ...input(s.w, s.h, l, ((d + 1) / DIRECTIONS) * Math.PI * 2), last })!;
            for (const e of [d, d + 1, d - 1, d, d + 1, d]) {
              const p = placeCue({ ...input(s.w, s.h, l, (e / DIRECTIONS) * Math.PI * 2), last })!;
              const jump = Math.hypot(p.x - last.x, p.y - last.y);
              if (jump > JUMP_MAX) {
                bad.push(`${s.w}x${s.h} ${l.name} ${d}->${e}: ${jump.toFixed(0)} px`);
              }
              last = p;
            }
          }
        }
      }
      expect(bad).toEqual([]);
    },
  );

  it("moves at most JUMP_MAX px a degree through the 165-180 degree turn a held thumb on the left used to flip", () => {
    for (const s of SCREENS) {
      const u = uiUnit(s.w, s.h);
      for (const l of layouts(s.w, s.h, u).filter((x) => x.name.includes("floating"))) {
        let last: CueSpot | undefined;
        const spots: Array<CueSpot> = [];
        for (let d = 165; d <= 180; d++) {
          const p = placeCue({ ...input(s.w, s.h, l, (d / 180) * Math.PI), last })!;
          last = p;
          spots.push(p);
        }
        for (let k = 1; k < spots.length; k++) {
          const jump = Math.hypot(spots[k].x - spots[k - 1].x, spots[k].y - spots[k - 1].y);
          expect(jump, `${s.w}x${s.h} ${l.name} ${164 + k} -> ${165 + k}`).toBeLessThanOrEqual(
            JUMP_MAX,
          );
        }
      }
    }
  });

  it("stays out on the screen edge when nothing is in its way", () => {
    const i = input(393, 681, { name: "bare", avoid: [], zones: [] }, Math.PI / 2);
    const p = placeCue(i);
    expect(p).not.toBeNull();
    expect(p!.y + i.reach).toBeCloseTo(681 - i.inset, 6);
  });

  it("would fail on the old centre-only clamp at both sizes", () => {
    for (const s of SCREENS) {
      const u = uiUnit(s.w, s.h);
      let hit = 0;
      for (const l of layouts(s.w, s.h, u)) {
        for (let d = 0; d < DIRECTIONS; d++) {
          const i = input(s.w, s.h, l, (d / DIRECTIONS) * Math.PI * 2);
          const p = centreOnly(i);
          if (!cueClear(i, p.x, p.y)) {
            hit++;
          }
        }
      }
      expect(hit).toBeGreaterThan(0);
    }
  });
});
