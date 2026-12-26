import type Phaser from "phaser";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import { icon } from "./icons.ts";

const RIM = 10;
const STEPS = 5;
const MOST_LIKES = 60;
/** Over the room and the table, and behind him and everything printed. */
const LAYER = DEPTH.trumpInFront - 0.6;

/** What a frenzy does to the screen: a burning rim, and likes pouring out of the phone. */
export class Glow {
  private readonly scene: Phaser.Scene;
  private readonly rim: Phaser.GameObjects.Graphics;
  private readonly spare: Array<Phaser.GameObjects.Image> = [];
  private readonly calm: () => boolean;
  private made = 0;
  private time = 0;
  private strength = 0;

  constructor(scene: Phaser.Scene, calm: () => boolean) {
    this.scene = scene;
    this.calm = calm;
    this.rim = scene.add.graphics().setDepth(LAYER).setAlpha(0);
  }

  /** Down to the news. */
  paint(colour: number, height: number): void {
    const { width } = this.scene.scale;
    this.rim.clear();
    for (let i = 0; i < STEPS; i++) {
      const inset = (i * RIM) / STEPS;
      const thick = RIM / STEPS;
      this.rim.fillStyle(colour, 0.85 - i * 0.16);
      this.rim.fillRect(inset, inset, width - inset * 2, thick);
      this.rim.fillRect(inset, height - inset - thick, width - inset * 2, thick);
      this.rim.fillRect(inset, inset + thick, thick, height - (inset + thick) * 2);
      this.rim.fillRect(width - inset - thick, inset + thick, thick, height - (inset + thick) * 2);
    }
  }

  update(deltaMs: number, on: boolean): void {
    this.time += deltaMs;
    this.strength += ((on ? 1 : 0) - this.strength) * (1 - Math.exp(-deltaMs / 90));
    const beat = this.calm() ? 0.7 : 0.65 + Math.sin(this.time * 0.014) * 0.35;
    this.rim.setAlpha(this.strength < 0.01 ? 0 : this.strength * beat);
  }

  /** One more person who agrees with him. */
  like(from: Point, colour: number): void {
    if (this.calm()) {
      return;
    }
    let image = this.spare.pop();
    if (!image) {
      if (this.made >= MOST_LIKES) {
        return;
      }
      this.made += 1;
      image = this.scene.add.image(0, 0, icon("heart")).setDepth(LAYER);
    }
    const heart = Math.random() < 0.7;
    const sign = image;
    sign
      .setTexture(icon(heart ? "heart" : "repost"))
      .setTint(heart ? 0xff_3a_5e : colour)
      .setPosition(from.x + (Math.random() - 0.5) * 26, from.y)
      .setScale(Math.random() < 0.3 ? 3 : 2)
      .setAlpha(1)
      .setVisible(true);
    const duration = 900 + Math.random() * 700;
    this.scene.tweens.add({
      targets: sign,
      y: from.y - 70 - Math.random() * 90,
      duration,
      ease: "Quad.easeOut",
    });
    this.scene.tweens.add({
      targets: sign,
      x: sign.x + 10 + Math.random() * 46,
      duration,
      ease: "Sine.easeInOut",
    });
    this.scene.tweens.add({
      targets: sign,
      alpha: 0,
      delay: duration * 0.65,
      duration: duration * 0.35,
      onComplete: () => {
        sign.setVisible(false);
        this.spare.push(sign);
      },
    });
  }
}
