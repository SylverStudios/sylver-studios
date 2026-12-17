import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { planThreatCard } from "./threatCard.ts";
import type { ThreatCardInput } from "./threatCard.ts";

/** 393x681 @3 touch: u 5, the HUD rows end near 300 device px, DASH and the stick sit in the bottom fifth. */
const PHONE: ThreatCardInput = {
  u: 5,
  view: { x: 0, y: 0, w: 1179, h: 2043 },
  hudBottom: 300,
  card: { w: 560, h: 190 },
  keep: [],
  controls: [
    { x: 760, y: 1560, w: 330, h: 330 },
    { x: 90, y: 1540, w: 360, h: 360 },
  ],
};

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function card(i: ThreatCardInput): Box {
  const p = planThreatCard(i);
  return { x: p.x, y: p.y, w: i.card.w, h: i.card.h };
}

const SWIMMER: Box = { x: 470, y: 900, w: 240, h: 240 };

describe("class card placement", () => {
  it("sits in the free band under the HUD rows, centred, when the swimmer is mid-screen", () => {
    const i = { ...PHONE, keep: [SWIMMER] };
    const p = planThreatCard(i);
    expect(p.band).toBe("upper");
    expect(p.y).toBe(320);
    expect(p.x).toBe(Math.round(1179 / 2 - 280));
    expect(hits(card(i), SWIMMER)).toBe(false);
  });

  it("takes the band above the controls when the swimmer or the announced body is under the HUD", () => {
    for (const keep of [
      { x: 470, y: 330, w: 240, h: 240 },
      { x: 300, y: 280, w: 120, h: 160 },
    ]) {
      const i = { ...PHONE, keep: [SWIMMER, keep] };
      const p = planThreatCard(i);
      expect(p.band).toBe("lower");
      const b = card(i);
      for (const k of i.keep) {
        expect(hits(b, k)).toBe(false);
      }
      for (const c of i.controls) {
        expect(hits(b, c)).toBe(false);
      }
      expect(b.y).toBeGreaterThan(i.hudBottom);
    }
  });

  it("never covers the HUD rows or the controls in either band", () => {
    for (let sy = 0; sy < 2043; sy += 50) {
      const i = { ...PHONE, keep: [{ x: 470, y: sy, w: 240, h: 240 }] };
      const b = card(i);
      expect(b.y).toBeGreaterThanOrEqual(i.hudBottom);
      for (const c of i.controls) {
        expect(hits(b, c)).toBe(false);
      }
    }
  });
});
