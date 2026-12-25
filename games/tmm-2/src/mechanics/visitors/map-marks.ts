import type Phaser from "phaser";
import type { GameState } from "../../economy/economy.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Juice, Point } from "../../juice/juice.ts";
import type { TableMap } from "../../stage/stage.ts";

/** The middles of two states, in the map's own pixels. */
const ALABAMA = { x: 183, y: 108 };
const FLORIDA = { x: 210, y: 130 };
const DRAW_MS = 1000;
const POINTS = 40;

/** What he does to the map with a marker, and with a statue. */
export class MapMarks {
  private readonly scene: Phaser.Scene;
  private readonly map: TableMap;
  private readonly calm: () => boolean;
  private readonly ink: Phaser.GameObjects.Graphics;
  private readonly pen: Phaser.GameObjects.Image;
  /** How much of the loop has been drawn, from 0 to 1. */
  private drawn = { share: 1 };

  constructor(scene: Phaser.Scene, map: TableMap, calm: () => boolean) {
    this.scene = scene;
    this.map = map;
    this.calm = calm;
    this.ink = scene.add.graphics().setDepth(DEPTH.pins + 1);
    this.pen = scene.add
      .image(0, 0, "visitors/sharpie-map")
      .setOrigin(0.02, 0.98)
      .setDepth(DEPTH.pins + 1.5)
      .setVisible(false);
  }

  draw(from: Point): void {
    if (this.calm()) {
      this.drawn.share = 1;
      return;
    }
    this.drawn.share = 0;
    const start = this.loop(0);
    this.pen.setPosition(from.x, from.y).setVisible(true).setAlpha(1);
    this.scene.tweens.add({ targets: this.pen, ...start, duration: 260, ease: "Cubic.easeOut" });
    this.scene.tweens.add({
      targets: this.drawn,
      share: 1,
      delay: 260,
      duration: DRAW_MS,
      onUpdate: () => {
        const { x, y } = this.loop(this.drawn.share);
        this.pen.setPosition(x, y);
      },
      onComplete: () => this.pen.setVisible(false),
    });
  }

  /** Light off a new statue. */
  shine(juice: Juice, frame: number): void {
    const { x, y } = this.map.locate(FLORIDA);
    juice.ring(x, y, 60);
    juice.burst(x, y, { frame, count: 16, power: 0.8, spread: 2.4 });
  }

  /** The loop lasts as long as the forecast does. */
  update({ effects }: GameState): void {
    const fixed = effects.some(({ id }) => id === "visitors-sharpie-map");
    this.ink.clear();
    if (!fixed) {
      return;
    }
    this.ink.lineStyle(4, 0x0c_08_0c, 1).beginPath();
    for (let i = 0; i <= POINTS * this.drawn.share; i++) {
      const { x, y } = this.loop(i / POINTS);
      if (i === 0) {
        this.ink.moveTo(x, y);
      } else {
        this.ink.lineTo(x, y);
      }
    }
    this.ink.strokePath();
  }

  /** Not a circle. He did it in a hurry. */
  private loop(share: number): Point {
    const angle = 0.5 + share * Math.PI * 2.12;
    const wobble = 1 + Math.sin(share * 9) * 0.07 + share * 0.05;
    return this.map.locate({
      x: ALABAMA.x + Math.cos(angle) * 21 * wobble,
      y: ALABAMA.y + Math.sin(angle) * 19 * wobble,
    });
  }
}
