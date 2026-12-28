import Phaser from "phaser";
import { DEPTH } from "../juice/juice.ts";

/** Over everything in the game, and under its tips and whatever covers it. */
const OVER = DEPTH.ejected + 1;
/** For so many frames it looks again at what is under the mouse. A frame that the mouse moved in does not count. */
const SETTLES = 4;

interface Stoppable {
  stopPropagation: () => void;
}
type Turned = [across: number, down: number, deep: number, event: Stoppable];

const stop = (_: unknown, __: unknown, ___: unknown, event: Stoppable): void =>
  event.stopPropagation();

/**
 * While he is asleep nothing answers but what is in `awake`. An invisible sheet lies over the game and
 * takes every press, every hover and the wheel, and stops them before anything that listens to the
 * whole screen. What is awake is lifted over it, so it has to be something that is not drawn.
 */
export class Hush {
  private readonly scene: Phaser.Scene;
  private readonly sheet: Phaser.GameObjects.Zone;
  private readonly awake: ReadonlyArray<{ zone: Phaser.GameObjects.Zone; depth: number }>;
  private down = false;
  private settling = 0;
  /** When the mouse had last moved as he woke. */
  private rested = -1;

  /** Of two that overlap, the later one is on top. */
  constructor(scene: Phaser.Scene, awake: ReadonlyArray<Phaser.GameObjects.Zone>) {
    this.scene = scene;
    this.awake = awake.map((zone) => ({ zone, depth: zone.depth }));
    const { POINTER_DOWN, POINTER_MOVE, POINTER_WHEEL } = Phaser.Input.Events;
    this.sheet = scene.add
      .zone(0, 0, 10, 10)
      .setOrigin(0)
      .setDepth(OVER)
      .setInteractive()
      .on(POINTER_DOWN, stop)
      .on(POINTER_MOVE, stop)
      .on(POINTER_WHEEL, (_: unknown, ...[x, y, z, event]: Turned) => stop(x, y, z, event));
    this.sheet.input!.enabled = false;
  }

  /** Still true for the press that wakes him, which is only for him. */
  get asleep(): boolean {
    return this.down;
  }

  /** The mouse, if whatever is under it may count as pointed at. One that was left lying while he slept has to move first. */
  get mouse(): Phaser.Input.Pointer | null {
    const { isOver, mousePointer: mouse } = this.scene.input;
    const points = !this.down && isOver && mouse && !mouse.wasTouch;
    return points && mouse.moveTime !== this.rested ? mouse : null;
  }

  place(width: number, height: number): void {
    this.sheet.setSize(width, height);
  }

  /** Every frame. */
  show(down: boolean): void {
    if (down === this.down) {
      this.settling = Math.max(0, this.settling - 1);
      if (this.settling === 0) {
        this.scene.input.setPollOnMove();
      }
      return;
    }
    this.down = down;
    if (!down) {
      this.rested = this.scene.input.mousePointer?.moveTime ?? -1;
    }
    this.sheet.input!.enabled = down;
    this.awake.forEach(({ zone, depth }, i) =>
      zone.setDepth(down ? OVER + (i + 1) / (this.awake.length + 1) : depth),
    );
    // A mouse that lies still is over something else now, once a frame has drawn what is on top.
    if (this.scene.input.isOver) {
      this.settling = SETTLES;
      this.scene.input.setPollAlways();
    }
  }
}
