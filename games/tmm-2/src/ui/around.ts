import type Phaser from "phaser";
import type { Point } from "../juice/juice.ts";
import type { Trump } from "./trump.ts";

/** Where something stands, from the middle of his feet. Up is up, and right is towards the open side of him. */
export interface Spot {
  x: number;
  up: number;
  depth: number;
  /** It looks or reaches in from one side, so on the other it is turned round. Anything with words on it is not. */
  turns?: boolean;
}

/** Where something is on the screen now, and whether it has been turned round. */
export interface Standing extends Point {
  flipped: boolean;
}

/** How far down something waits before it is needed, and how fast it comes up. */
const DOWN = 120;
const RISE = { stiff: 90, damping: 12 };
/** People cannot hold still. */
const SWAY = { x: 1.4, up: 1.6, speed: 0.0016 };
/** They push forward while he talks. */
const PUSH = 4;

interface Piece {
  image: Phaser.GameObjects.Image;
  up: number;
  speed: number;
  phase: number;
}

/**
 * Things that come up around him one by one and stay, each in a place of its own. Nothing here can
 * be pressed. A set is a sheet and its places, so another set needs only its own.
 */
export class Around {
  private readonly pieces: ReadonlyArray<Piece>;
  private time = 0;
  private settled = false;

  constructor(scene: Phaser.Scene, sheet: string, count: number) {
    this.pieces = Array.from({ length: count }, (_, i) => ({
      image: scene.add.image(0, 0, sheet).setOrigin(0.5, 1).setVisible(false),
      up: 0,
      speed: 0,
      phase: i * 2.4,
    }));
  }

  /** What each of them is, from the first to come to the last. */
  dress(frames: ReadonlyArray<number>): void {
    this.pieces.forEach(({ image }, i) => image.setFrame(frames[i]!));
  }

  /** The first `shown` of them are up. The first time they are simply there. */
  update(
    deltaMs: number,
    {
      shown,
      spots,
      him,
      calm,
    }: { shown: number; spots: ReadonlyArray<Spot>; him: Trump; calm: boolean },
  ): void {
    this.time += deltaMs;
    const seconds = Math.min(deltaMs, 50) / 1000;
    this.pieces.forEach((piece, i) => {
      const { image, phase } = piece;
      const goal = i < shown ? 1 : 0;
      if (calm || !this.settled) {
        piece.up = goal;
        piece.speed = 0;
      } else {
        piece.speed += ((goal - piece.up) * RISE.stiff - piece.speed * RISE.damping) * seconds;
        piece.up += piece.speed * seconds;
      }
      image.setVisible(goal === 1 || piece.up > 0.02);
      if (!image.visible) {
        return;
      }
      const { x, up, depth, turns = false } = spots[i]!;
      const turn = calm ? 0 : this.time * SWAY.speed + phase;
      const push =
        him.talking && !calm ? PUSH * (0.5 + 0.5 * Math.sin(this.time * 0.011 + phase)) : 0;
      image
        .setPosition(
          Math.round(him.feet.x + him.open * x + Math.sin(turn) * SWAY.x),
          Math.round(
            him.feet.y - up + (1 - piece.up) * DOWN - Math.sin(turn * 1.7) * SWAY.up - push,
          ),
        )
        .setFlipX(turns && him.open < 0)
        .setDepth(depth);
    });
    this.settled = true;
  }

  /** Where one of them is now. */
  at(i: number): Standing {
    const { x, y, flipX } = this.pieces[i]!.image;
    return { x, y, flipped: flipX };
  }
}
