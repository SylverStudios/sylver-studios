import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SimEvent } from "../../sim/events.ts";
import { Sim } from "../../sim/sim.ts";
import { clearLunge, queueLunge, resetInput, run, takeLunge } from "../run.ts";
import { Controls } from "./controls.ts";
import type { ControlsPointer, ControlsScene, FingerDash } from "./controls.ts";
import {
  FIXED_CATCH,
  FIXED_RETAP_OUTER,
  STICK_CURVE,
  STICK_DEAD,
  STICK_R,
  TOUCH_RETAP,
  TOUCH_RETAP_FIXED,
} from "./touchVariant.ts";

vi.mock("phaser", () => ({ default: {} }));
vi.mock("../services.ts", () => ({ services: { layout: { dpr: 3, touch: false } } }));

const DPR = 3;
const Y = 603;
const LEFT_SPOT = 78;
const RIGHT_SPOT = 315;

type Handler = (p: ControlsPointer) => void;

function pointer(id: number, xCss: number, yCss: number): ControlsPointer {
  return {
    id,
    x: xCss * DPR,
    y: yCss * DPR,
    wasTouch: true,
    event: { type: "touchstart" },
    leftButtonDown: () => false,
    rightButtonDown: () => false,
  };
}

class Phone {
  readonly sim = new Sim({ seed: 5, stageId: "dish" });
  readonly controls: Controls;
  readonly base: number;
  readonly pad: number;
  readonly flip: number;
  readonly frameMs: number;
  private readonly on = new Map<string, Handler>();
  private readonly clock = { now: 1000 };
  lunges: Array<{ x: number; y: number }> = [];

  constructor(hz: number, side: "left" | "right", finger: FingerDash = "off", fixed = true) {
    this.frameMs = 1000 / hz;
    this.base = side === "left" ? LEFT_SPOT : RIGHT_SPOT;
    this.pad = side === "left" ? RIGHT_SPOT : LEFT_SPOT;
    this.flip = side === "left" ? 1 : -1;
    const scene: ControlsScene = {
      input: {
        keyboard: null,
        manager: { pointers: [] },
        on: (ev: string, fn: Handler) => this.on.set(ev, fn),
      },
      time: this.clock,
    };
    this.controls = new Controls(scene, {
      retap: fixed ? TOUCH_RETAP_FIXED : TOUCH_RETAP,
      stickRadius: STICK_R,
      stickDead: STICK_DEAD,
      stickCurve: STICK_CURVE,
      stickFollow: fixed ? 0 : 1,
      finger,
      fixed: fixed
        ? {
            base: () => ({ x: this.base * DPR, y: Y * DPR }),
            catchCss: FIXED_CATCH,
            retapOuterCss: FIXED_RETAP_OUTER,
          }
        : null,
    });
    this.controls.lungeZone = { x: this.pad * DPR, y: Y * DPR, r: 56 * DPR };
  }

  down(id: number, dx: number, dy = 0, x = this.base): void {
    this.on.get("pointerdown")?.(pointer(id, x + dx, Y + dy));
  }

  move(id: number, dx: number, dy = 0): void {
    this.on.get("pointermove")?.(pointer(id, this.base + dx, Y + dy));
  }

  up(id: number): void {
    this.on.get("pointerup")?.(pointer(id, 0, 0));
  }

  frames(ms: number): void {
    const n = Math.max(1, Math.round(ms / this.frameMs));
    for (let k = 0; k < n; k++) {
      this.controls.update();
      const i = run.input;
      const take = takeLunge(i);
      this.sim.step(this.frameMs / 1000, {
        moveX: i.moveX,
        moveY: i.moveY,
        lunge: take.lunge,
        aimX: take.aim?.x,
        aimY: take.aim?.y,
      });
      const events: Array<SimEvent> = this.sim.drainEvents();
      for (const e of events) {
        if (e.type === "lunge") {
          this.lunges.push({ x: e.dirX, y: e.dirY });
        }
      }
      this.clock.now += this.frameMs;
    }
  }

  holdThenLift(): void {
    this.down(1, STICK_R * this.flip);
    this.frames(242);
    this.up(1);
    this.frames(91);
    this.lunges = [];
  }
}

beforeEach(() => {
  resetInput();
});

describe.each([33, 60])("FIXED lift + tap landing between two frames at %i Hz", (hz) => {
  describe.each(["left", "right"] as const)("stick on the %s", (side) => {
    it("a 25 ms tap on the far side spends one charge toward the tap, not the old heading", () => {
      const ph = new Phone(hz, side);
      ph.holdThenLift();
      const charges = ph.sim.player.lungeCharges;
      ph.down(2, -40 * ph.flip);
      ph.up(2);
      ph.frames(ph.frameMs * 4);
      expect(ph.lunges).toHaveLength(1);
      expect(ph.lunges[0].x).toBeCloseTo(-ph.flip, 3);
      expect(ph.lunges[0].y).toBeCloseTo(0, 3);
      expect(ph.sim.player.lungeCharges).toBe(charges - 1);
    });

    it("a tap that slides to the top before the next frame dashes where it landed, then steers up", () => {
      const ph = new Phone(hz, side);
      ph.holdThenLift();
      ph.down(2, -40 * ph.flip);
      ph.move(2, 0, -STICK_R);
      ph.frames(1);
      expect(ph.lunges).toHaveLength(1);
      expect(ph.lunges[0].x).toBeCloseTo(-ph.flip, 3);
      expect(ph.lunges[0].y).toBeCloseTo(0, 3);
      ph.frames(100);
      expect(ph.sim.player.moveY).toBeLessThan(-0.99);
      expect(ph.lunges).toHaveLength(1);
    });

    it("a tap inside half throw only resumes steering", () => {
      const ph = new Phone(hz, side);
      ph.holdThenLift();
      ph.down(2, -10 * ph.flip);
      ph.up(2);
      ph.frames(100);
      expect(ph.lunges).toHaveLength(0);
    });

    it("a DASH pad tap between two frames fires once along the held heading", () => {
      const ph = new Phone(hz, side);
      ph.down(1, 0, -STICK_R);
      ph.frames(242);
      ph.down(2, 0, 0, ph.pad);
      ph.up(2);
      ph.frames(ph.frameMs * 4);
      expect(ph.lunges).toHaveLength(1);
      expect(ph.lunges[0].y).toBeLessThan(-0.99);
    });

    it("a DASH pad tap in the same gap as the stick lifting still fires along the last heading", () => {
      const ph = new Phone(hz, side);
      ph.down(1, STICK_R * ph.flip);
      ph.frames(242);
      ph.up(1);
      ph.down(2, 0, 0, ph.pad);
      ph.up(2);
      ph.frames(ph.frameMs * 4);
      expect(ph.lunges).toHaveLength(1);
      expect(ph.lunges[0].x).toBeCloseTo(ph.flip, 3);
    });

    it.each(["down", "release"] as const)(
      "a second-finger (%s) tap between two frames fires once along the held heading",
      (finger) => {
        const ph = new Phone(hz, side, finger);
        ph.down(1, 0, -STICK_R);
        ph.frames(242);
        ph.down(2, 0, -200, 196);
        ph.up(2);
        ph.frames(ph.frameMs * 4);
        expect(ph.lunges).toHaveLength(1);
        expect(ph.lunges[0].y).toBeLessThan(-0.99);
      },
    );
  });
});

describe("floating STICK lift + tap is unchanged", () => {
  it.each([33, 60])("a same-spot tap between two frames at %i Hz dashes the old heading", (hz) => {
    const ph = new Phone(hz, "left", "off", false);
    ph.down(1, 0);
    ph.move(1, STICK_R);
    ph.frames(242);
    ph.up(1);
    ph.frames(91);
    ph.lunges = [];
    ph.down(2, STICK_R - 6);
    ph.up(2);
    ph.frames(ph.frameMs * 4);
    expect(ph.lunges).toHaveLength(1);
    expect(ph.lunges[0].x).toBeCloseTo(1, 3);
    expect(run.input.lungeAimX).toBe(0);
  });
});

describe("queued dash aim", () => {
  it("is spent once and never rides along on a later pad dash", () => {
    const i = run.input;
    queueLunge(i, "retap", -120, 0);
    expect(takeLunge(i)).toMatchObject({ lunge: true, from: "retap", aim: { x: -120, y: 0 } });
    expect(takeLunge(i)).toMatchObject({ lunge: false, from: "", aim: null });
    queueLunge(i, "pad");
    expect(takeLunge(i)).toMatchObject({ lunge: true, from: "pad", aim: null });
  });

  it("is dropped with the dash by a freeze or a reset", () => {
    const i = run.input;
    queueLunge(i, "retap", -120, 0);
    clearLunge(i);
    expect(takeLunge(i)).toMatchObject({ lunge: false, aim: null });
    queueLunge(i, "retap", -120, 0);
    resetInput();
    expect([i.lungeQueued, i.lungeAimX, i.lungeAimY]).toEqual([false, 0, 0]);
  });
});
