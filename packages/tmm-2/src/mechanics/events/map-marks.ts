import type Phaser from "phaser";
import mapData from "../../content/us-map.json";
import type { GameState } from "../../economy/economy.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Juice, Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { UsMap } from "../../ui/us-map.ts";

/** The middles of two states, in the map's own pixels. */
const ALABAMA = { x: 183, y: 108 };
const FLORIDA = { x: 210, y: 130 };
const DRAW_MS = 1000;
const POINTS = 40;

/** What he does to the map with a marker, and with a statue. */
export class MapMarks {
  private readonly scene: Phaser.Scene;
  private readonly map: UsMap;
  private readonly calm: () => boolean;
  private readonly ink: Phaser.GameObjects.Graphics;
  private readonly pen: Phaser.GameObjects.Image;
  private origin: Point = { x: 0, y: 0 };
  /** How much of the loop has been drawn, from 0 to 1. */
  private drawn = { share: 1 };
  private gilded: GameState["gilded"] | null = null;

  constructor(scene: Phaser.Scene, map: UsMap, calm: () => boolean) {
    this.scene = scene;
    this.map = map;
    this.calm = calm;
    this.ink = scene.add.graphics().setDepth(DEPTH.pins + 1);
    this.pen = scene.add
      .image(0, 0, "events/sharpie-map")
      .setOrigin(0.02, 0.98)
      .setDepth(DEPTH.pins + 1.5)
      .setVisible(false);
  }

  place({ x, y, width, height }: Rect): void {
    this.origin = {
      x: Math.round(x + (width - mapData.width) / 2),
      y: Math.round(y + (height - mapData.height) / 2),
    };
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
    const { x, y } = { x: this.origin.x + FLORIDA.x, y: this.origin.y + FLORIDA.y };
    juice.ring(x, y, 60);
    juice.burst(x, y, { frame, count: 16, power: 0.8, spread: 2.4 });
  }

  /** The loop lasts as long as the forecast does, and Alabama is gold inside it. */
  update({ effects, gilded }: GameState): void {
    const fixed = effects.some(({ id }) => id === "events-sharpie-map");
    if (fixed ? gilded !== this.gilded : this.gilded) {
      this.map.restore(0, fixed ? [...gilded, "Alabama"] : gilded);
      this.gilded = fixed ? gilded : null;
    }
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
    return {
      x: this.origin.x + ALABAMA.x + Math.cos(angle) * 21 * wobble,
      y: this.origin.y + ALABAMA.y + Math.sin(angle) * 19 * wobble,
    };
  }
}
