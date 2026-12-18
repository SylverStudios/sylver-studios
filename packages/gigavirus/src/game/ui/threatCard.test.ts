import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { boxDistance, planAgainstPath, planThreatCard } from "./threatCard.ts";
import type { Disk, ThreatCardInput } from "./threatCard.ts";

/**
 * 393x681 @3 touch: u 5, the HUD rows end near 300 device px, the swimmer sits mid-screen with a 110 CSS px clear
 * radius, DASH (pad and label) bottom right and the stick bottom left.
 */
const SWIMMER: Box = { x: 470, y: 900, w: 240, h: 240 };

/** A round body's course: 19 samples from (x0, y0), stepping (dx, dy). */
function course(x0: number, y0: number, dx: number, dy: number, r: number): Array<Box> {
  return Array.from({ length: 19 }, (_, k) => ({
    x: x0 + dx * k - r,
    y: y0 + dy * k - r,
    w: 2 * r,
    h: 2 * r,
  }));
}

const PHONE: ThreatCardInput = {
  u: 5,
  view: { x: 0, y: 0, w: 1179, h: 2043 },
  hudBottom: 300,
  card: { w: 560, h: 165 },
  keep: [SWIMMER],
  controls: [
    { x: 790, y: 1580, w: 300, h: 330 },
    { x: 90, y: 1620, w: 300, h: 300 },
  ],
  swimmer: { x: 590, y: 1020, clear: 330 },
};

/** A round body's course as 13 collision disks from (x, y0), stepping dy. */
function disks(x: number, y0: number, dy: number, r: number): Array<Disk> {
  return Array.from({ length: 13 }, (_, k) => ({ x, y: y0 + dy * k, r }));
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function card(i: ThreatCardInput): Box {
  const p = planThreatCard(i);
  return { x: p.x, y: p.y, w: i.card.w, h: i.card.h };
}

function coversNothing(i: ThreatCardInput): void {
  const b = card(i);
  expect(b.y).toBeGreaterThanOrEqual(i.hudBottom);
  expect(b.x).toBeGreaterThanOrEqual(i.view.x);
  expect(b.x + b.w).toBeLessThanOrEqual(i.view.x + i.view.w);
  for (const k of [...i.keep, ...i.controls]) {
    expect(hits(b, k)).toBe(false);
  }
}

describe("class card placement", () => {
  it("sits centred in the free band under the HUD rows when nothing is there", () => {
    const p = planThreatCard(PHONE);
    expect(p.band).toBe("upper");
    expect(p.y).toBe(320);
    expect(p.x).toBe(Math.round(1179 / 2 - 280));
    coversNothing(PHONE);
  });

  it("slides sideways to the free side, still under the HUD, when the announced body is in that band", () => {
    const body = { x: 200, y: 260, w: 180, h: 240 };
    const i = { ...PHONE, keep: [SWIMMER, body] };
    const p = planThreatCard(i);
    expect(p.band).toBe("shifted");
    expect(p.y).toBe(320);
    expect(p.x).toBe(400);
    coversNothing(i);
    const mirrored = { ...PHONE, keep: [SWIMMER, { ...body, x: 1179 - 380 }] };
    const q = planThreatCard(mirrored);
    expect(q.band).toBe("shifted");
    expect(q.x + 560).toBe(1179 - 400);
    coversNothing(mirrored);
  });

  it("drops flush on top of the controls only when no place in the upper band is free", () => {
    const i = { ...PHONE, keep: [SWIMMER, { x: 300, y: 250, w: 580, h: 300 }] };
    const p = planThreatCard(i);
    expect(p.band).toBe("lower");
    expect(p.y + 165).toBe(1580 - 20);
    coversNothing(i);
  });

  it("slides beside a body whose course crosses the band and drops low only when the body fills the top", () => {
    const diagonal = { ...PHONE, keep: [SWIMMER, ...course(300, 600, 8, -12, 60)] };
    const p = planThreatCard(diagonal);
    expect(p.band).toBe("shifted");
    coversNothing(diagonal);
    const rotifer = { ...PHONE, keep: [SWIMMER, ...course(150, 420, 50, 0, 200)] };
    expect(planThreatCard(rotifer).band).toBe("lower");
    coversNothing(rotifer);
  });

  it("prefers the upper band beside the course, goes low when the course fills the top, least overlap last", () => {
    const { keep: _keep, ...base } = PHONE;
    const passing = planAgainstPath(base, [SWIMMER], { body: disks(300, 700, -40, 90), mark: [] });
    expect(passing.band).toBe("shifted");
    const filling = planAgainstPath(base, [SWIMMER], { body: disks(590, 420, 2, 700), mark: [] });
    expect(filling.band).toBe("lower");
    const everywhere = planAgainstPath(base, [SWIMMER], {
      body: [...disks(590, 420, 0, 700), ...disks(590, 1400, 0, 400).slice(0, 4)],
      mark: [],
    });
    expect(everywhere.band).toBe("forced");
    expect(everywhere.y).toBe(1395);
  });

  it("never comes inside the swimmer's clear radius, wherever she and the body are", () => {
    let forced = 0;
    for (let sy = 150; sy < 1600; sy += 37) {
      for (let sx = 150; sx < 1050; sx += 75) {
        for (const bx of [-1, 60, 300, 520, 800, 1000]) {
          const swimmer = { x: sx, y: sy, w: 0, h: 0 };
          const body = { x: bx, y: 280, w: 200, h: 260 };
          const i = {
            ...PHONE,
            keep: [{ x: sx - 120, y: sy - 120, w: 240, h: 240 }, ...(bx < 0 ? [] : [body])],
            swimmer: { ...PHONE.swimmer, x: swimmer.x, y: swimmer.y },
          };
          const p = planThreatCard(i);
          const b = card(i);
          if (p.band === "forced") {
            forced++;
            continue;
          }
          expect(boxDistance(b, sx, sy)).toBeGreaterThanOrEqual(330);
          coversNothing(i);
        }
      }
    }
    expect(forced).toBeGreaterThan(0);
  });

  it("when no place keeps the radius, covers nothing and takes the farthest free place", () => {
    const i = {
      ...PHONE,
      keep: [
        { x: 470, y: 1200, w: 240, h: 240 },
        { x: 300, y: 250, w: 580, h: 300 },
      ],
      swimmer: { ...PHONE.swimmer, y: 1320 },
    };
    const p = planThreatCard(i);
    expect(p.band).toBe("forced");
    coversNothing(i);
  });
});
