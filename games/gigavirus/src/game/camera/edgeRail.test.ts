import { describe, expect, it } from "vite-plus/test";
import { placeRail, railPoint } from "./edgeRail.ts";
import type { RailMark, RailMarkKind } from "./edgeRail.ts";

const RECT = { left: 16, top: 100, right: 374, bottom: 608 };

function mark(kind: RailMarkKind, sx: number, sy: number, key: number): RailMark {
  return { kind, sx, sy, key, edible: kind === "food" };
}

describe("edge rail placement", () => {
  it("never drops a cue: every key lands in exactly one drawn mark", () => {
    const kinds: Array<RailMarkKind> = ["sweep", "volley", "mother", "food"];
    let seed = 7;
    const rnd = (): number => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    for (let round = 0; round < 50; round++) {
      const marks: Array<RailMark> = [];
      for (let k = 0; k < 9; k++) {
        const a = rnd() * Math.PI * 2;
        marks.push(
          mark(kinds[k % 4] ?? "volley", 195 + Math.cos(a) * 400, 354 + Math.sin(a) * 400, k),
        );
      }
      const placed = placeRail(RECT, marks, 1);
      const keys = placed.flatMap((q) => q.keys).sort((a, b) => a - b);
      expect(keys).toEqual(marks.map((m) => m.key));
    }
  });

  it("gives the Lash edge mark its true spot and slides an unlike signal clear instead of dropping it", () => {
    const placed = placeRail(RECT, [mark("volley", 200, 20, 1), mark("sweep", 204, 20, 2)], 2);
    const scar = placed.find((q) => q.kind === "sweep");
    const volley = placed.find((q) => q.kind === "volley");
    const truth = railPoint(RECT, 204, 20);
    expect(scar?.x).toBeCloseTo(truth.x, 6);
    expect(scar?.shift).toBe(0);
    expect(volley).toBeDefined();
    expect(
      Math.hypot((volley?.x ?? 0) - truth.x, (volley?.y ?? 0) - truth.y),
    ).toBeGreaterThanOrEqual(48);
  });

  it("combines like signals and keeps unlike ones apart", () => {
    const placed = placeRail(
      RECT,
      [
        mark("volley", 100, 20, 1),
        mark("volley", 108, 20, 2),
        mark("mother", 104, 20, 3),
        mark("food", 112, 20, 4),
      ],
      1,
    );
    expect(placed.map((q) => q.kind).sort()).toEqual(["food", "mother", "volley"]);
    expect(placed.find((q) => q.kind === "volley")?.keys).toEqual([1, 2]);
    for (const a of placed) {
      for (const b of placed) {
        if (a !== b) {
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(24);
        }
      }
    }
  });
});
