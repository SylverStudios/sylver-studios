import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { CARD_CORNER, cardKey, look, FIRST_LOOK, stockKey } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import type { AudioDirector } from "../audio/director.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { clock } from "../economy/format.ts";
import { boundsOf } from "./tips.ts";
import type { Tips } from "./tips.ts";
import type { Tip } from "../content/tips.ts";

export interface ButtonFace {
  /** What it sells. A finger that holds the button down buys no more once this has changed. */
  id?: string;
  title: string;
  price: string;
  detail: string;
  /** The price and the detail where there is room for only one line of both. */
  brief?: { price: string; detail: string };
  /** How many you have, shown big. */
  owned?: number;
  /** In how many seconds it earns its price back, if that can be said. */
  back?: number;
  /** How far it is to something better: so many of so many. */
  steps?: { done: number; of: number };
  /** Made of gold, because there is only one like it. */
  golden?: boolean;
  progress: number;
  ready: boolean;
  frame: number;
  /** For a button that does not always sell the same thing. */
  picture?: { icon: string; smallIcon: string };
}

export interface ButtonOptions {
  icon: string;
  /** For short buttons. */
  smallIcon: string;
  /** The key that presses it, if it has one. */
  key?: string;
  buy: () => boolean;
  /** There is only one of it, so holding the button down buys no more. */
  single?: boolean;
  tips: { detail: () => Tip; owned?: () => Tip; key?: () => Tip };
}

const ICON = 27;
const TEXT_LEFT = 53;
/** Below this height the name is always in small capitals. */
const SHORT = 45;
/** Below this one the price is small too, or it would run into the line under it. */
const TINY = 38;
/** Below this one there are two lines: the name, and the price with what it does. */
const SLIM = { below: 32, icon: 17, text: 34 };
/** How it compares with the soonest that anything earns its price back: green up to this many times as long, then gold, then red. */
const SHADES = [
  { upTo: 1.15, fill: PALETTE.forest, print: 0xff_ff_ff },
  { upTo: 2.5, fill: 0xe8_a7_24, print: PALETTE.ink },
  { upTo: Infinity, fill: PALETTE.crimson, print: 0xff_ff_ff },
];
const TAG_HEIGHT = 11;
const STEP = 5;
const GOLDEN = 0xff_e0_80;
const HOLD_DELAY_MS = 380;
const HOLD_REPEAT_MS = 95;

/** A card in the shop, made of whatever the era can afford: fills up as you save, pops when you can afford it, repeats while held. */
export class ShopButton {
  private readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.NineSlice;
  private readonly shadow: Phaser.GameObjects.Rectangle;
  private readonly stone: Phaser.GameObjects.TileSprite;
  private readonly fill: Phaser.GameObjects.Rectangle;
  private readonly shine: Phaser.GameObjects.Rectangle;
  private readonly icon: Phaser.GameObjects.Image;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly price: Phaser.GameObjects.BitmapText;
  /** "Million" and up, small beside the figure so that it always fits. */
  private readonly word: Phaser.GameObjects.BitmapText;
  private readonly detail: Phaser.GameObjects.BitmapText;
  private readonly owned: Phaser.GameObjects.BitmapText;
  /** In how long it earns its price back, on a tag at the right. */
  private readonly tag: Phaser.GameObjects.Rectangle;
  private readonly time: Phaser.GameObjects.BitmapText;
  private readonly steps: Phaser.GameObjects.Graphics;
  private readonly key: Phaser.GameObjects.BitmapText;
  private readonly scale = new Spring(1, 520, 17);
  private readonly shiver = new Spring(0, 900, 13);
  private readonly iconHop = new Spring(1, 480, 11);
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly buy: () => boolean;
  private readonly single: boolean;
  private icons: { icon: string; smallIcon: string };
  private inks = look(FIRST_LOOK).inks;
  private rect: Rect = { x: 0, y: 0, width: 100, height: 40 };
  private affordable: boolean | null = null;
  private hovered = false;
  private heldMs = -1;
  private failed = 0;
  private named = "";
  private sells = "";
  private golden = false;
  private stepped = "";
  /** In how many seconds it earns its price back. */
  back = Infinity;

  constructor(scene: Phaser.Scene, audio: AudioDirector, tips: Tips, options: ButtonOptions) {
    this.scene = scene;
    this.audio = audio;
    this.buy = options.buy;
    this.single = options.single ?? false;
    this.icons = options;
    const first = FIRST_LOOK;
    this.shadow = scene.add.rectangle(2, 3, 100, 40, 0, 0.35);
    this.stone = scene.add
      .tileSprite(0, 0, 100, 40, stockKey(first))
      .setTilePosition(Math.random() * 300, Math.random() * 300);
    const corner = CARD_CORNER;
    this.plate = scene.add.nineslice(
      0,
      0,
      cardKey(first),
      0,
      100,
      40,
      corner,
      corner,
      corner,
      corner,
    );
    this.fill = scene.add.rectangle(0, 0, 10, 3, PALETTE.forest).setOrigin(0, 0.5);
    this.shine = scene.add.rectangle(0, 0, 12, 30, 0xff_ff_ff, 0.55).setAngle(18).setVisible(false);
    this.icon = scene.add.image(0, 0, options.icon);
    this.title = scene.add.bitmapText(0, 0, "title-plain", "");
    this.price = scene.add.bitmapText(0, 0, "title-plain", "");
    this.word = scene.add.bitmapText(0, 0, "label-plain", "");
    this.detail = scene.add.bitmapText(0, 0, "label-plain", "");
    this.owned = scene.add.bitmapText(0, 0, "label", "").setOrigin(1, 1).setTint(PALETTE.gold);
    this.tag = scene.add.rectangle(0, 0, 10, TAG_HEIGHT).setOrigin(1, 0.5).setVisible(false);
    this.time = scene.add.bitmapText(0, 0, "label-plain", "").setOrigin(1, 0.5).setVisible(false);
    this.steps = scene.add.graphics();
    this.key = scene.add
      .bitmapText(0, 0, "label-plain", options.key ?? "")
      .setOrigin(1, 0)
      .setTint(PALETTE.faded)
      .setVisible(!matchMedia("(hover: none)").matches);
    this.root = scene.add
      .container(0, 0, [
        this.shadow,
        this.stone,
        this.shine,
        this.plate,
        this.fill,
        this.icon,
        this.title,
        this.price,
        this.word,
        this.detail,
        this.owned,
        this.steps,
        this.tag,
        this.time,
        this.key,
      ])
      .setDepth(DEPTH.shop);
    this.plate.setInteractive({ useHandCursor: true });
    this.plate.on("pointerover", () => {
      this.hovered = true;
      this.scale.target = 1.03;
      this.audio.play("ui-hover", 0.35);
    });
    this.plate.on("pointerout", () => {
      this.hovered = false;
      this.scale.target = 1;
      this.heldMs = -1;
    });
    const shown = (label: Phaser.GameObjects.BitmapText) => () =>
      this.root.visible ? boundsOf(label) : null;
    const detail = { bounds: shown(this.detail), tip: options.tips.detail };
    this.plate.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.scale.target = pointer.wasTouch ? 0.96 : this.scale.target;
      tips.tap(
        pointer,
        (down) => {
          this.heldMs = down && !this.single ? 0 : -1;
          this.press();
        },
        detail,
      );
    });
    this.plate.on("pointerup", () => (this.heldMs = -1));
    tips.add(detail, {
      bounds: shown(this.owned),
      tip: options.tips.owned ?? options.tips.detail,
    });
    if (options.tips.key) {
      tips.add({ bounds: shown(this.key), tip: options.tips.key, mouseOnly: true });
    }
  }

  /** Changes what it is made of, and optionally puts something else in the middle. */
  dress(id: EraId, stone = stockKey(id)): void {
    this.stone.setTexture(stone);
    this.plate.setTexture(cardKey(id), this.plate.frame.name);
    this.inks = look(id).inks;
    this.ink();
  }

  private get slim(): boolean {
    return this.rect.height < SLIM.below;
  }

  /** Where the words begin, from the left edge. */
  private get textLeft(): number {
    return this.slim ? SLIM.text : TEXT_LEFT;
  }

  get ready(): boolean {
    return this.affordable === true;
  }

  get visible(): boolean {
    return this.root.visible;
  }

  setVisible(visible: boolean): void {
    this.root.setVisible(visible);
    this.heldMs = -1;
  }

  get area(): Rect {
    return this.rect;
  }

  get centre(): Point {
    return { x: this.rect.x + this.rect.width / 2, y: this.rect.y + this.rect.height / 2 };
  }

  get iconPoint(): Point {
    return { x: this.rect.x + ICON, y: this.rect.y + this.rect.height / 2 };
  }

  place(rect: Rect): void {
    this.rect = rect;
    const left = -rect.width / 2;
    const top = -rect.height / 2;
    this.plate.setSize(rect.width, rect.height);
    this.shadow.setSize(rect.width, rect.height).setOrigin(0.5);
    this.stone.setSize(rect.width - 2, rect.height - 2);
    const roomy = rect.height > 53;
    this.icon.setTexture(roomy ? this.icons.icon : this.icons.smallIcon);
    const short = rect.height < SHORT;
    const tiny = rect.height < TINY;
    const { slim, textLeft } = this;
    const across = slim ? SLIM.icon : ICON;
    const priceFont = tiny ? "label-plain" : "title-plain";
    this.price.setFont(priceFont, FONT_SIZE[priceFont]);
    const room = rect.height - (slim ? 5 : 10);
    const cut = Math.max(0, this.icon.height - room);
    const side = Math.max(0, this.icon.width / 2 - across + 3);
    this.icon
      .setPosition(left + across, cut > 0 ? top + (slim ? 2 : 4) + this.icon.height / 2 : -1)
      .setCrop(side, 0, this.icon.width - side * (slim ? 2 : 1), this.icon.height - cut);
    const first = top + (roomy ? 1 : -1);
    this.title.setPosition(left + textLeft, first);
    this.price.setPosition(
      left + textLeft,
      first + (roomy ? 18 : slim ? 10 : tiny ? 9 : short ? 7 : 14),
    );
    this.owned.setPosition(left + textLeft - 3, -top - (slim ? 3 : 5));
    this.steps.setPosition(left + 5, top + 5);
    this.name(this.named);
    this.detail.setPosition(
      left + textLeft,
      slim ? top + 9 : tiny ? top + 16 : top + rect.height - (roomy ? 19 : 18),
    );
    this.key.setPosition(-left - 5, top + 4);
    this.fill.setPosition(left + 4, -top - (slim ? 3 : 6));
    const line = Math.round(this.detail.y + 6);
    this.tag.setPosition(-left - (slim ? 3 : 4), line);
    this.time.setPosition(-left - (slim ? 5 : 7), line);
  }

  /** Colours the tag by how it compares with the best there is in the shop now. */
  compare(soonest: number): void {
    const shade = SHADES.find(({ upTo }) => this.back <= soonest * upTo);
    if (shade) {
      this.tag.setFillStyle(shade.fill);
      this.time.setTint(shade.print);
    }
  }

  /** Little squares, one for each time he has put money in, until there is an upgrade. */
  private count(steps: ButtonFace["steps"]): void {
    const key = steps ? `${steps.done}/${steps.of}` : "";
    if (key === this.stepped) {
      return;
    }
    this.stepped = key;
    this.steps.clear();
    for (let i = 0; steps && i < steps.of; i++) {
      this.steps.fillStyle(PALETTE.ink).fillRect(0, i * STEP, 5, 5);
      this.steps
        .fillStyle(i < steps.done ? PALETTE.gold : 0x8a_7a_70)
        .fillRect(1, i * STEP + 1, 3, 3);
    }
  }

  show(face: ButtonFace): void {
    const { id = "", back = Infinity, golden = false } = face;
    if (id !== this.sells) {
      this.sells = id;
      this.heldMs = -1;
      this.affordable = null;
    }
    this.back = back;
    const timed = back < Infinity;
    this.tag.setVisible(timed);
    this.time.setVisible(timed).setText(timed ? (back < 3600 ? clock(back) : "1 HR+") : "");
    this.tag.setSize(this.time.width + (this.slim ? 3 : 5), TAG_HEIGHT).setOrigin(1, 0.5);
    this.count(face.steps);
    if (golden !== this.golden) {
      this.golden = golden;
      this.ink();
    }
    if (this.named !== face.title) {
      this.name(face.title);
    }
    if (face.picture && face.picture.icon !== this.icons.icon) {
      this.icons = face.picture;
      this.place(this.rect);
    }
    const { slim, textLeft } = this;
    const [figure = "", word = ""] =
      slim && face.brief ? [face.brief.price] : face.price.split(" ");
    this.price.setLetterSpacing(0).setText(figure);
    const tiny = this.rect.height < TINY;
    this.word
      .setLetterSpacing(0)
      .setText(word.toUpperCase())
      .setPosition(this.price.x + this.price.width + (tiny ? 5 : 2), this.price.y + (tiny ? 0 : 6));
    if (this.word.x + this.word.width > this.rect.width / 2 - 5) {
      this.word.setLetterSpacing(-1);
    }
    if (slim) {
      this.detail.setX(this.price.x + this.price.width + 5);
    }
    const tag = timed ? this.tag.width + 3 : 0;
    const room =
      (slim ? this.rect.width / 2 - 3 - this.detail.x : this.rect.width - textLeft - 4) - tag;
    const detail = slim && face.brief ? face.brief.detail : face.detail;
    this.detail.setLetterSpacing(0).setText(detail);
    if (this.detail.width > room) {
      this.detail.setText(detail.replace("/SEC", ""));
    }
    if (this.detail.width > room && face.brief) {
      this.detail.setText(face.brief.detail);
    }
    if (this.detail.width > room) {
      this.detail.setLetterSpacing(-1);
      if (slim) {
        this.price.setLetterSpacing(-1);
        this.detail.setX(this.price.x + this.price.width + 3);
      }
    }
    this.owned.setText(face.owned ? `x${face.owned}` : "");
    if (this.icon.texture.frameTotal > 2) {
      this.icon.setFrame(face.frame);
    }
    this.fill.width = (this.rect.width - 8) * Math.min(1, face.progress);
    this.fill.setVisible(!face.ready && face.progress > 0);
    this.plate.setFrame(face.ready ? (this.hovered ? 1 : 0) : 2);
    if (face.ready === this.affordable) {
      return;
    }
    if (face.ready && this.affordable === false) {
      this.iconHop.kick(7);
      this.sweep();
    }
    this.affordable = face.ready;
    this.ink();
  }

  /** Prints it in this era's colours, or faded while it costs too much. */
  private ink(): void {
    const { ready } = this;
    const { title, price, good } = this.inks;
    this.stone.setTint(
      this.golden ? (ready ? GOLDEN : 0xc0_a4_60) : ready ? 0xff_ff_ff : 0xb4_a8_a4,
    );
    this.price.setTint(ready ? price : PALETTE.faded);
    this.word.setTint(ready ? price : PALETTE.faded);
    this.title.setTint(ready ? title : PALETTE.faded);
    this.detail.setTint(ready ? good : PALETTE.faded);
    this.icon.setTint(ready ? 0xff_ff_ff : 0xc4_b8_b4);
  }

  /** Long names go in small capitals, closer together and then on two lines if they must. */
  private name(title: string): void {
    this.named = title;
    const room = this.rect.width - this.textLeft - 14;
    const top = -this.rect.height / 2 + (this.rect.height > 53 ? 1 : -1);
    this.title
      .setFont("title-plain", FONT_SIZE["title-plain"])
      .setLetterSpacing(0)
      .setMaxWidth(0)
      .setText(title);
    this.title.setY(top);
    const short = this.rect.height < SHORT;
    if (short || this.title.width > room) {
      this.title.setFont("label-plain", FONT_SIZE["label-plain"]);
      this.title
        .setText(title.toUpperCase())
        .setY(top + (this.slim ? 0 : this.rect.height < TINY ? 1 : short ? 2 : 4));
      const fits = short && !this.key.visible ? room + 12 : room;
      if (this.title.width > fits) {
        this.title.setLetterSpacing(-1);
      }
      if (!short && this.title.width > fits) {
        this.title.setMaxWidth(room + 6);
      }
    }
  }

  /** A held key asks again and again, so a repeat that cannot pay stays quiet. */
  press(repeat = false): void {
    if (repeat && (this.single || !this.affordable)) {
      return;
    }
    this.scale.kick(-3.4);
    if (this.buy()) {
      this.failed = 0;
      this.iconHop.kick(9);
      this.audio.play("ui-press", 0.5);
      this.sweep();
    } else {
      this.failed = 260;
      this.heldMs = -1;
      this.shiver.kick(260);
      this.audio.deny();
    }
  }

  update(deltaMs: number): void {
    if (this.heldMs >= 0) {
      this.heldMs += deltaMs;
      if (!this.scene.input.activePointer.isDown && !this.anyPointerDown()) {
        this.heldMs = -1;
      } else if (this.heldMs > HOLD_DELAY_MS + HOLD_REPEAT_MS) {
        this.heldMs -= HOLD_REPEAT_MS;
        this.press(true);
      }
    }
    const pressed = this.heldMs >= 0 ? 2 : 0;
    this.root
      .setScale(this.scale.update(deltaMs))
      .setPosition(this.centre.x + this.shiver.update(deltaMs), this.centre.y + pressed);
    this.icon.setScale(this.iconHop.update(deltaMs));
    this.failed = Math.max(0, this.failed - deltaMs);
    this.plate.setTint(this.failed > 0 ? PALETTE.red : 0xff_ff_ff);
    this.stone.setAlpha(this.failed > 0 ? 0.6 : 1);
  }

  private anyPointerDown(): boolean {
    return this.scene.input.manager.pointers.some((pointer) => pointer.isDown);
  }

  private sweep(): void {
    const reach = this.rect.width / 2 - 14;
    this.scene.tweens.killTweensOf(this.shine);
    this.shine
      .setVisible(true)
      .setSize(10, this.rect.height - 10)
      .setX(-reach);
    this.scene.tweens.add({
      targets: this.shine,
      x: reach,
      duration: 260,
      ease: "Sine.easeIn",
      onComplete: () => this.shine.setVisible(false),
    });
  }
}
