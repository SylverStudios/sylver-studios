import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look, FIRST_LOOK } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { Rundown } from "./rundown.ts";

const SPEED = 52;
const GAP = 46;
const FLAG = 92;

/** Real quotes only, each with who said it and where. */
export class Ticker {
  private readonly scene: Phaser.Scene;
  private readonly bar: Phaser.GameObjects.Rectangle;
  private readonly trim: Phaser.GameObjects.Rectangle;
  private readonly flag: Phaser.GameObjects.Rectangle;
  private readonly flagText: Phaser.GameObjects.BitmapText;
  private readonly rundown = new Rundown();
  private lines: Array<Phaser.GameObjects.BitmapText> = [];
  private rect: Rect = { x: 0, y: 0, width: 100, height: 24 };
  private time = 0;
  private flash = look(FIRST_LOOK).ticker.flag;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.bar = scene.add.rectangle(0, 0, 10, 10, 0x14_09_0d).setOrigin(0).setDepth(DEPTH.hud);
    this.trim = scene.add
      .rectangle(0, 0, 10, 2, PALETTE.gold)
      .setOrigin(0)
      .setDepth(DEPTH.hud + 2);
    this.flag = scene.add
      .rectangle(0, 0, FLAG, 10, 0xc4_14_1f)
      .setOrigin(0)
      .setDepth(DEPTH.hud + 2);
    this.flagText = scene.add
      .bitmapText(0, 0, "label", "BREAKING NEWS")
      .setDepth(DEPTH.hud + 3)
      .setOrigin(0.5);
  }

  /** Runs these from now on, and takes anything else off the screen. */
  run(news: ReadonlyArray<string>): void {
    this.rundown.change(news);
    this.lines = this.lines.filter((line) => {
      const stays = news.includes(line.text);
      if (!stays) {
        line.destroy();
      }
      return stays;
    });
  }

  dress(id: EraId): void {
    const { bar, trim, flag } = look(id).ticker;
    this.bar.setFillStyle(bar);
    this.trim.setFillStyle(trim);
    this.flash = flag;
  }

  place(rect: Rect): void {
    this.rect = rect;
    this.bar.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    this.trim.setPosition(rect.x, rect.y).setSize(rect.width, 2);
    this.flag.setPosition(rect.x, rect.y + 2).setSize(FLAG, rect.height - 2);
    this.flagText.setPosition(rect.x + FLAG / 2, rect.y + rect.height / 2 + 1);
    for (const line of this.lines) {
      line.setY(rect.y);
    }
  }

  update(deltaMs: number): void {
    this.time += deltaMs;
    this.flag.setFillStyle(this.flash[this.time % 1200 < 600 ? 0 : 1]);
    for (const line of this.lines) {
      line.x -= (SPEED * deltaMs) / 1000;
    }
    const first = this.lines[0];
    if (first && first.x + first.width < 0) {
      this.lines.shift()!.destroy();
    }
    const last = this.lines.at(-1);
    const end = last ? last.x + last.width + GAP : this.rect.x + FLAG + 14;
    if (end < this.rect.width) {
      this.add(Math.round(end));
    }
  }

  private add(x: number): void {
    const line = this.rundown.next();
    if (line !== undefined) {
      this.lines.push(
        this.scene.add.bitmapText(x, this.rect.y, "title", line).setDepth(DEPTH.hud + 1),
      );
    }
  }
}
