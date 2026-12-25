import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Stage } from "../../stage/stage.ts";

export interface Notice {
  flag: string;
  /** Frame of the "achievements/icons" sheet. */
  icon: number;
  name: string;
  count: string;
}

const FLAG = 92;
const ICON = 32;
const TURN_MS = 180;
const SHINE_MS = 520;
const SPARKS = 14;
/** Below this there is no room for the flag, so the name goes under it. */
const ROOMY = 400;

/** Turns the news strip over for a few seconds. Nothing in the game is ever under it. */
export class Toast {
  private readonly stage: Stage;
  private readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly flag: Phaser.GameObjects.Rectangle;
  private readonly flagText: Phaser.GameObjects.BitmapText;
  private readonly tile: Phaser.GameObjects.Rectangle;
  private readonly icon: Phaser.GameObjects.Image;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly count: Phaser.GameObjects.BitmapText;
  private readonly shine: Phaser.GameObjects.Rectangle;
  private readonly sparks: ReadonlyArray<Phaser.GameObjects.Rectangle>;
  private rect: Rect = { x: 0, y: 0, width: 100, height: 24 };
  private notice: Notice | null = null;
  private age = 0;
  private stay = 0;

  constructor(stage: Stage, press: () => void) {
    this.stage = stage;
    const { scene } = stage;
    this.plate = scene.add
      .rectangle(0, 0, 10, 10, PALETTE.gold)
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", press);
    this.flag = scene.add.rectangle(0, 0, FLAG, 10, PALETTE.crimson).setOrigin(0, 0.5);
    this.flagText = scene.add.bitmapText(FLAG / 2, 1, "label", "").setOrigin(0.5);
    this.tile = scene.add.rectangle(0, 0, ICON, 10, PALETTE.velvet).setOrigin(0, 0.5);
    this.icon = scene.add.image(0, 0, "achievements/icons", 0);
    this.name = scene.add.bitmapText(0, 0, "title-plain", "").setTint(PALETTE.brown);
    this.count = scene.add.bitmapText(0, 0, "label-plain", "").setTint(PALETTE.crimson);
    this.shine = scene.add.rectangle(0, 0, 14, 10, 0xff_ff_ff, 0.6);
    this.root = scene.add
      .container(0, 0, [
        this.plate,
        this.shine,
        this.name,
        this.count,
        this.flag,
        this.flagText,
        this.tile,
        this.icon,
      ])
      .setDepth(DEPTH.hud + 4)
      .setVisible(false);
    this.sparks = Array.from({ length: SPARKS }, (_, i) =>
      scene.add
        .rectangle(0, 0, 2, 2, i % 3 === 0 ? 0xff_ff_ff : PALETTE.gold)
        .setDepth(DEPTH.words)
        .setVisible(false),
    );
  }

  get open(): boolean {
    return this.notice !== null;
  }

  show(notice: Notice, stay: number): void {
    this.notice = notice;
    this.age = 0;
    this.stay = stay;
    this.arrange();
    this.root.setVisible(true);
  }

  place(rect: Rect): void {
    this.rect = rect;
    this.arrange();
  }

  private arrange(): void {
    const { notice } = this;
    const { x, y, width, height } = this.rect;
    this.root.setPosition(x, y + height / 2);
    this.plate.setSize(width, height);
    this.flag.setSize(FLAG, height);
    this.tile.setSize(ICON, height);
    this.shine.setSize(14, height);
    if (!notice) {
      return;
    }
    const roomy = width >= ROOMY;
    const from = roomy ? FLAG : 0;
    this.flag.setVisible(roomy);
    this.flagText.setVisible(roomy).setText(notice.flag);
    this.tile.setX(from);
    this.icon.setX(from + ICON / 2).setFrame(notice.icon);
    const left = from + ICON + 7;
    if (roomy) {
      this.count
        .setText(notice.count)
        .setOrigin(1, 0.5)
        .setPosition(width - 8, 1);
      this.name.setFont("title-plain", FONT_SIZE["title-plain"]).setText(notice.name);
      this.name.setOrigin(0, 0.5).setPosition(left, 0);
      return;
    }
    this.count.setText(`${notice.flag} ${notice.count}`).setOrigin(0, 0).setPosition(left, -10);
    this.name.setFont("label-plain", FONT_SIZE["label-plain"]).setText(notice.name.toUpperCase());
    this.name.setOrigin(0, 0).setPosition(left, 0);
  }

  update(deltaMs: number): void {
    if (!this.notice) {
      return;
    }
    this.age += deltaMs;
    const { age, stay } = this;
    if (age >= stay) {
      this.notice = null;
      this.root.setVisible(false);
      this.sparks.forEach((spark) => spark.setVisible(false));
      return;
    }
    const calm = this.stage.settings.reducedMotion;
    const shown = Math.min(1, age / TURN_MS, (stay - age) / TURN_MS);
    this.root.setScale(1, calm ? 1 : shown).setAlpha(calm ? shown : 1);
    const swept = (age - TURN_MS) / SHINE_MS;
    this.shine
      .setVisible(!calm && swept > 0 && swept < 1)
      .setX(this.tile.x + swept * (this.rect.width - this.tile.x));
    const hop = calm ? 0 : Math.max(0, 1 - Math.abs(age - TURN_MS - 130) / 130);
    this.icon.setY(-Math.round(hop * 4));
    this.fly(calm ? 1 : (age - TURN_MS) / 700);
  }

  /** Gold dust off the top of the strip. */
  private fly(done: number): void {
    const { x, y } = this.rect;
    const middle = x + this.icon.x;
    this.sparks.forEach((spark, i) => {
      const angle = Math.PI * (0.12 + (0.76 * i) / (SPARKS - 1));
      const far = done * (20 + (i % 4) * 8);
      spark
        .setVisible(done > 0 && done < 1)
        .setPosition(
          Math.round(middle + Math.cos(angle) * far * 1.6),
          Math.round(y - Math.sin(angle) * far + done * done * 14),
        )
        .setAlpha(1 - done * done);
    });
  }
}
