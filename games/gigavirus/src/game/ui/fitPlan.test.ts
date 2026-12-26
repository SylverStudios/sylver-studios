import { describe, expect, it } from "vite-plus/test";
import { uiUnit } from "../layout.ts";
import { IDENTITY, minUnit, planFit, wholeScale } from "./fitPlan.ts";
import type { Box, FitPlan } from "./fitPlan.ts";

interface Size {
  name: string;
  w: number;
  h: number;
  dpr: number;
  coarse: boolean;
  safe: [number, number, number, number];
}

const SIZES: Array<Size> = [
  { name: "320x480 phone", w: 320, h: 480, dpr: 2, coarse: true, safe: [20, 0, 0, 0] },
  { name: "390x844 phone", w: 390, h: 844, dpr: 3, coarse: true, safe: [47, 0, 34, 0] },
  { name: "844x390 landscape phone", w: 844, h: 390, dpr: 3, coarse: true, safe: [0, 47, 21, 47] },
  { name: "1093x964 Mac", w: 1093, h: 964, dpr: 2, coarse: false, safe: [0, 0, 0, 0] },
  { name: "1107x906 Windows", w: 1107, h: 906, dpr: 1, coarse: false, safe: [0, 0, 0, 0] },
  { name: "1093x600", w: 1093, h: 600, dpr: 1, coarse: false, safe: [0, 0, 0, 0] },
  { name: "1920x1080", w: 1920, h: 1080, dpr: 1, coarse: false, safe: [0, 0, 0, 0] },
  { name: "2560x1300", w: 2560, h: 1300, dpr: 1, coarse: false, safe: [0, 0, 0, 0] },
  { name: "1093x964 at 125%", w: 874, h: 771, dpr: 2.5, coarse: false, safe: [0, 0, 0, 0] },
  { name: "1093x964 at 150%", w: 729, h: 643, dpr: 3, coarse: false, safe: [0, 0, 0, 0] },
  {
    name: "1093x964 at 150% (Windows)",
    w: 729,
    h: 643,
    dpr: 1.5,
    coarse: false,
    safe: [0, 0, 0, 0],
  },
];

const MENUS: Array<{ name: string; w: number; h: number; top: number }> = [
  { name: "short panel", w: 150, h: 160, top: 40 },
  { name: "full-height title", w: 200, h: 236, top: 2 },
  { name: "tall summary", w: 216, h: 300, top: 3 },
  { name: "very tall list", w: 236, h: 620, top: 6 },
  { name: "wide two-column panel", w: 420, h: 200, top: 20 },
];

function screen(plan: FitPlan, b: Box, scrollY: number, view: { w: number; h: number }): Box {
  const z = plan.zoom;
  const x = (b.x - plan.scrollX - view.w / 2) * z + view.w / 2;
  const y = (b.y - scrollY - view.h / 2) * z + view.h / 2;
  return { x, y, w: b.w * z, h: b.h * z };
}

function within(b: Box, a: Box): boolean {
  return (
    b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1
  );
}

describe("menu fit rule", () => {
  for (const size of SIZES) {
    for (const menu of MENUS) {
      it(`${menu.name} at ${size.name}`, () => {
        const W = Math.round(size.w * size.dpr);
        const H = Math.round(size.h * size.dpr);
        const ui = uiUnit(W, H);
        const [st, sr, sb, sl] = size.safe.map((v) => Math.round(v * size.dpr));
        const avail = { x: sl, y: st, w: W - sl - sr, h: H - st - sb };
        const cw = Math.min(menu.w, Math.floor(W / ui) - 8) * ui;
        const content = {
          x: Math.round(W / 2 - cw / 2),
          y: st + menu.top * ui,
          w: cw,
          h: menu.h * ui,
        };
        const floor = minUnit(ui, size.dpr, size.coarse);
        const plan = planFit({
          content,
          avail,
          view: { w: W, h: H },
          ui,
          minUnit: floor,
          pad: 2 * ui,
        });
        const k = plan.zoom * ui;
        expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
        expect(plan.scrollMax).toBeGreaterThanOrEqual(plan.scrollMin);
        const top = screen(plan, content, plan.scrollMin, { w: W, h: H });
        const end = screen(plan, content, plan.scrollMax, { w: W, h: H });
        expect(top.x).toBeGreaterThanOrEqual(avail.x - 1);
        expect(top.x + top.w).toBeLessThanOrEqual(avail.x + avail.w + 1);
        if (plan.scrollMax - plan.scrollMin < 0.5) {
          expect(within(top, avail)).toBe(true);
        } else {
          expect(Math.round(k)).toBe(Math.max(1, floor));
          expect(top.y).toBeGreaterThanOrEqual(avail.y - 1);
          expect(top.y).toBeLessThanOrEqual(avail.y + 2 * ui + 1);
          expect(end.y + end.h).toBeLessThanOrEqual(avail.y + avail.h + 1);
          expect(end.y + end.h).toBeGreaterThanOrEqual(avail.y + avail.h - 2 * ui - 1);
        }
        if (size.coarse) {
          expect(Math.round(k)).toBe(ui);
        }
      });
    }
  }

  it("leaves a menu that already fits untouched", () => {
    const plan = planFit({
      content: { x: 100, y: 100, w: 400, h: 300 },
      avail: { x: 0, y: 0, w: 1000, h: 800 },
      view: { w: 1000, h: 800 },
      ui: 4,
      minUnit: 2,
      pad: 8,
    });
    expect(plan).toEqual(IDENTITY);
  });

  it("shrinks one whole UI-pixel step before it scrolls", () => {
    const view = { w: 1093, h: 600 };
    const plan = planFit({
      content: { x: 246, y: 0, w: 600, h: 750 },
      avail: { x: 0, y: 0, ...view },
      view,
      ui: 3,
      minUnit: minUnit(3, 1, false),
      pad: 6,
    });
    expect(plan.zoom).toBeCloseTo(2 / 3);
    expect(plan.scrollMin).toBe(plan.scrollMax);
  });

  it("never shrinks more than one step on a desktop; the rest scrolls", () => {
    const view = { w: 1107, h: 906 };
    const plan = planFit({
      content: { x: 200, y: 0, w: 700, h: 1300 },
      avail: { x: 0, y: 0, ...view },
      view,
      ui: 4,
      minUnit: minUnit(4, 1, false),
      pad: 8,
    });
    expect(plan.zoom).toBeCloseTo(3 / 4);
    expect(plan.scrollMax).toBeGreaterThan(plan.scrollMin);
  });

  it("allows one shrink step on a desktop, none on touch", () => {
    expect(minUnit(8, 2, false)).toBe(7);
    expect(minUnit(4, 1, false)).toBe(3);
    expect(minUnit(3, 1, false)).toBe(2);
    expect(minUnit(2, 1, false)).toBe(2);
    expect(minUnit(5, 3, true)).toBe(5);
  });

  it("keeps a smaller zoom when asked, so a tab switch never zooms back in", () => {
    const view = { w: 1107, h: 906 };
    const plan = planFit({
      content: { x: 300, y: 100, w: 500, h: 500 },
      avail: { x: 0, y: 0, ...view },
      view,
      ui: 4,
      minUnit: minUnit(4, 1, false),
      pad: 8,
      maxUnit: 3,
    });
    expect(plan.zoom).toBeCloseTo(3 / 4);
    expect(plan.scrollMin).toBe(plan.scrollMax);
  });

  it("keeps an anchored menu's top where it was laid out, fitting or scrolling", () => {
    const view = { w: 1107, h: 906 };
    const fit = (h: number): FitPlan =>
      planFit({
        content: { x: 300, y: 40, w: 500, h },
        avail: { x: 0, y: 0, ...view },
        view,
        ui: 4,
        minUnit: minUnit(4, 1, false),
        pad: 8,
        maxUnit: 3,
        anchor: true,
      });
    for (const h of [300, 900, 1400]) {
      const plan = fit(h);
      const top = screen(plan, { x: 300, y: 40, w: 500, h }, plan.scrollMin, view);
      expect(top.y).toBeCloseTo(40, 0);
    }
  });

  it("recenters after a resize even when the content fits", () => {
    const plan = planFit({
      content: { x: 0, y: 0, w: 200, h: 200 },
      avail: { x: 0, y: 0, w: 1000, h: 800 },
      view: { w: 1000, h: 800 },
      ui: 4,
      minUnit: 2,
      pad: 8,
      recenter: true,
    });
    expect(plan.zoom).toBe(1);
    expect(plan.scrollX).toBe(-400);
    expect(plan.scrollMin).toBe(-300);
  });
});

describe("whole effective scale through the zoom step", () => {
  it("lands every text scale on whole device pixels, never larger than laid out", () => {
    for (let ui = 3; ui <= 8; ui++) {
      for (let k = minUnit(ui, 1, false); k < ui; k++) {
        const zoom = k / ui;
        for (let base = 1; base <= 12; base++) {
          const effective = wholeScale(base, zoom) * zoom;
          expect(Math.abs(effective - Math.round(effective))).toBeLessThan(1e-9);
          expect(effective).toBeLessThanOrEqual(Math.max(1, base * zoom) + 1e-9);
          expect(effective).toBeGreaterThan(base * zoom - 1);
        }
      }
    }
  });

  it("snaps SLOP-19's 1107x906 cases: body 2.25 to 2, heading 4.5 to 4, badge 1.5 to 1", () => {
    expect(wholeScale(3, 0.75) * 0.75).toBeCloseTo(2);
    expect(wholeScale(6, 0.75) * 0.75).toBeCloseTo(4);
    expect(wholeScale(2, 0.75) * 0.75).toBeCloseTo(1);
  });

  it("keeps scales that are already whole, and every scale at zoom 1", () => {
    expect(wholeScale(4, 0.75)).toBe(4);
    expect(wholeScale(3, 1)).toBe(3);
  });
});
