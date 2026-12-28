import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";

/** The red dot on whatever is new. */
export const markAt = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Rectangle =>
  scene.add.rectangle(x, y, 5, 5, PALETTE.red).setStrokeStyle(1, PALETTE.ink);
