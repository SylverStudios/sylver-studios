import { describe, expect, it } from "vite-plus/test";
import type { AlphaMask, BodyPose } from "./foldSeat.ts";
import { budCell, LOBE, lobeFrame, lobeRadii, lobeSeat } from "./lobeSeat.ts";

const N = 256;
const OX = 122.9;
const OY = 130.7;

function mask(solid: (x: number, y: number) => boolean): AlphaMask {
  const a = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      a[y * N + x] = solid(x + 0.5 - OX, y + 0.5 - OY) ? 255 : 0;
    }
  }
  return { w: N, h: N, a };
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

const ray = (deg: number) => Math.round((deg / 360) * LOBE.rays) % LOBE.rays;

/** A round body of radius 96 with a jaw notch to 58 across +-20 degrees and a loose tooth tip at 90. */
function jawed(x: number, y: number): boolean {
  const d = Math.hypot(x, y);
  const a = (Math.atan2(y, x) * 180) / Math.PI;
  if (Math.abs(a - 90) < 3 && d >= 100 && d <= 103) {
    return true;
  }
  return d <= (Math.abs(a) < 20 ? 58 : 96);
}

describe("the recruit lobe seat", () => {
  const radii = lobeRadii(mask(jawed), OX, OY);

  it("roots on the tissue inside the jaw notch, not on the round skin", () => {
    expect(radii[ray(0)]).toBeGreaterThan(52);
    expect(radii[ray(0)]).toBeLessThan(58);
    expect(radii[ray(180)]).toBeGreaterThan(90);
    expect(radii[ray(180)]).toBeLessThan(96);
  });

  it("never perches on a loose tooth tip past the skin", () => {
    expect(radii[ray(90)]).toBeLessThan(96);
  });

  it("puts the root on the world bearing through her drawn rotation and squash", () => {
    const pose: BodyPose = {
      x: 400,
      y: -250,
      rotation: 0.7,
      scaleX: 2.3,
      scaleY: 1.8,
      originX: OX,
      originY: OY,
    };
    const out = { x: 0, y: 0 };
    for (const bearing of [0.7, 1.3, -2.4, 3]) {
      lobeSeat(radii, pose, bearing, out);
      expect(wrap(Math.atan2(out.y - pose.y, out.x - pose.x) - bearing)).toBeCloseTo(0, 6);
    }
    lobeSeat(radii, { ...pose, scaleY: pose.scaleX }, pose.rotation, out);
    expect(Math.hypot(out.x - pose.x, out.y - pose.y)).toBeCloseTo(radii[0] * pose.scaleX, 6);
    lobeSeat(radii, { ...pose, scaleY: pose.scaleX }, pose.rotation + Math.PI, out);
    expect(Math.hypot(out.x - pose.x, out.y - pose.y)).toBeCloseTo(
      radii[ray(180)] * pose.scaleX,
      6,
    );
  });

  it("steps the strip by elapsed tell time, seam to pinch, without looping", () => {
    expect([0, 0.099, 0.1, 0.239, 0.24, 0.399, 0.4, 0.639, 0.64, 0.8, 2].map(lobeFrame)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4,
    ]);
  });

  it("hands off to the bud on the released recruit for one short beat", () => {
    expect([0, 0.019, 0.02, 0.05, 0.099, 0.1, 1].map((t) => budCell(t, 5))).toEqual([
      0, 0, 1, 2, 4, -1, -1,
    ]);
  });
});
