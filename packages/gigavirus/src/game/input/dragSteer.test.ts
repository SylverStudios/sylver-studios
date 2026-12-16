import { describe, expect, test } from "vite-plus/test";
import { DRAG_FULL, DRAG_LEASH, DragSteer } from "./dragSteer.ts";
import type { DragFrame, DragMove } from "./dragSteer.ts";

function frame(over: Partial<DragFrame> = {}): DragFrame {
  return {
    active: true,
    fingerX: 100,
    fingerY: 100,
    dpr: 2,
    cssPerWorld: 2,
    playerX: 0,
    playerY: 0,
    toWorld: (dx, dy) => ({ x: dx, y: dy }),
    ...over,
  };
}

function rot(dx: number, dy: number): DragMove {
  return { x: dy, y: -dx };
}

describe("drag to point", () => {
  test("the cursor starts on the virus and moves by the finger's displacement times gain", () => {
    const d = new DragSteer(1);
    expect(d.update(1 / 60, frame())).toEqual({ x: 0, y: 0 });
    const m = d.update(1 / 60, frame({ fingerX: 140 }));
    expect(d.ox).toBeCloseTo(10);
    expect(m.x).toBeCloseTo(20 / DRAG_FULL);
    expect(m.y).toBeCloseTo(0);
    const g = new DragSteer(2);
    g.update(1 / 60, frame());
    g.update(1 / 60, frame({ fingerX: 140 }));
    expect(g.ox).toBeCloseTo(20);
  });

  test("full speed at 40 px, and the cursor is leashed to 48 px however fast the finger runs", () => {
    const d = new DragSteer(1);
    d.update(1 / 60, frame());
    const m = d.update(1 / 60, frame({ fingerX: 100 + 400 * 2 }));
    expect(Math.hypot(d.ox, d.oy) * 2).toBeCloseTo(DRAG_LEASH);
    expect(Math.hypot(m.x, m.y)).toBeCloseTo(1);
    expect(d.log.leashT).toBeGreaterThan(0);
  });

  test("the cursor stays put in the world while the virus moves onto it, and a lift zeroes input", () => {
    const d = new DragSteer(1);
    d.update(1 / 60, frame());
    d.update(1 / 60, frame({ fingerX: 140 }));
    const m = d.update(1 / 60, frame({ fingerX: 140, playerX: 10 }));
    expect(d.ox).toBeCloseTo(0);
    expect(m).toEqual({ x: 0, y: 0 });
    d.update(1 / 60, frame({ fingerX: 180, playerX: 10 }));
    expect(d.update(1 / 60, frame({ active: false }))).toEqual({ x: 0, y: 0 });
    expect(d.active).toBe(false);
    d.update(1 / 60, frame({ fingerX: 500, playerX: 50 }));
    expect(d.ox).toBe(0);
    expect(d.log.grabs).toBe(2);
  });

  test("a Lunge carries the cursor with the virus instead of leaving it behind", () => {
    const d = new DragSteer(1);
    d.update(1 / 60, frame());
    d.update(1 / 60, frame({ fingerX: 140 }));
    for (let x = 50; x <= 300; x += 50) {
      d.update(1 / 60, frame({ fingerX: 140, playerX: x, carry: true }));
    }
    expect(d.ox).toBeCloseTo(10);
    const m = d.update(1 / 60, frame({ fingerX: 140, playerX: 300 }));
    expect(m.x).toBeGreaterThan(0);
    const still = new DragSteer(1);
    still.update(1 / 60, frame());
    const back = still.update(1 / 60, frame({ playerX: 280 }));
    expect(back.x).toBeLessThan(0);
  });

  test("screen drags map through the view rotation in landscape", () => {
    const d = new DragSteer(1);
    d.update(1 / 60, frame({ toWorld: rot }));
    d.update(1 / 60, frame({ fingerX: 140, toWorld: rot }));
    expect(d.ox).toBeCloseTo(0);
    expect(d.oy).toBeCloseTo(-10);
  });
});
