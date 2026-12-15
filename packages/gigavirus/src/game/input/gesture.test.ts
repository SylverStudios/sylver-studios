import { describe, expect, it } from "vite-plus/test";
import { PressGate, RETAP, RetapDetector } from "./gesture.ts";

const at = (id: number, x = 0, y = 0) => ({ id, x, y });

describe("fresh press gate", () => {
  it("ignores a release from a pointer that was down before the target existed", () => {
    const gate = new PressGate(10);
    expect(gate.up(1)).toBe(false);
    expect(gate.up(0)).toBe(false);
  });

  it("fires on a press and release by the same pointer", () => {
    const gate = new PressGate(10);
    expect(gate.down(at(2), true)).toBe(true);
    expect(gate.up(2)).toBe(true);
    expect(gate.up(2)).toBe(false);
  });

  it("never fires for a press that started before the target was armed", () => {
    const gate = new PressGate(10);
    expect(gate.down(at(1), false)).toBe(false);
    expect(gate.up(1)).toBe(false);
  });

  it("cancels on drag past the slop, on exit, and for a different pointer", () => {
    const gate = new PressGate(10);
    gate.down(at(1, 0, 0), true);
    gate.move(at(1, 6, 0));
    expect(gate.pressed).toBe(true);
    gate.move(at(1, 14, 0));
    expect(gate.up(1)).toBe(false);
    gate.down(at(1), true);
    gate.out(1);
    expect(gate.up(1)).toBe(false);
    gate.down(at(1), true);
    expect(gate.up(3)).toBe(false);
  });
});

describe("one-thumb re-tap", () => {
  it("fires for a quick lift and re-touch near the stick", () => {
    const r = new RetapDetector(RETAP);
    r.retouch(0, 100, 100);
    r.lift(400, 120, 100);
    expect(r.retouch(400 + RETAP.windowMs - 10, 130, 110)).toBe(true);
  });

  it("ignores slow re-touches, far re-touches and quick re-grips of a brief touch", () => {
    const r = new RetapDetector(RETAP);
    r.retouch(0, 100, 100);
    r.lift(400, 100, 100);
    expect(r.retouch(400 + RETAP.windowMs + 20, 100, 100)).toBe(false);
    r.lift(1000, 100, 100);
    expect(r.retouch(1050, 100 + RETAP.radius + 5, 100)).toBe(false);
    r.lift(1100, 100, 100);
    expect(r.retouch(1150, 100, 100)).toBe(false);
  });

  it("does not chain off its own lift without a fresh hold", () => {
    const r = new RetapDetector(RETAP);
    r.retouch(0, 0, 0);
    r.lift(500, 0, 0);
    expect(r.retouch(560, 0, 0)).toBe(true);
    expect(r.retouch(600, 0, 0)).toBe(false);
  });
});
