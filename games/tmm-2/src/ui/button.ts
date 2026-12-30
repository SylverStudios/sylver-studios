import Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { CARD_CORNER, cardKey, look, FIRST_LOOK, stockKey } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import type { AudioDirector } from "../audio/director.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { FINGER, NARROW } from "./shelves.ts";
import { boundsOf } from "./tips.ts";
import type { Tips, TipSpot } from "./tips.ts";
import type { Tip } from "../content/tips.ts";

export interface ButtonFace {
  /** What it sells. A finger that holds the button down buys no more once this has changed. */
  id?: string;
  title: string;
  price: string;
  detail: string;
  /** The price and the detail where there is room for only one line of both. */
  brief?: { price: string; exact?: string; detail: string };
  /** How many you have, shown big. */
  owned?: number;
  /** How far it is to its golden upgrade: so many of so many. */
  steps?: { done: number; of: number };
  /** The golden upgrade itself, in place of the thing until he has it. */
  golden?: boolean;
  /** He has its golden upgrade. */
  starred?: boolean;
  /** He does not have it yet. */
  fresh?: boolean;
  /** Somebody turns up with it. */
  brings?: boolean;
  /** Not for sale yet: its picture is only a shape, and pressing it says what has to come first. */
  mystery?: boolean;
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
  tips: {
    detail: () => Tip;
    owned?: () => Tip;
    key?: () => Tip;
    /** What it says is a story about the whole button. This runs when a finger has been held on it. */
    story?: () => void;
  };
}

const ICON = 27;
const TEXT_LEFT = 53;
/** Below this height everything is in small capitals, or the price would run into the line under it. */
const SHORT = 45;
/** Below this one, or where it is narrow, there are two lines: the name, and the price with what it does. */
const SLIM = { below: 32, words: 24, icon: 17, text: 34 };
/** A star, in rectangles: across, down, how wide and how tall. */
const STAR = [
  [3, 0, 1, 2],
  [0, 2, 7, 1],
  [1, 3, 5, 1],
  [2, 4, 3, 1],
  [1, 5, 2, 2],
  [4, 5, 2, 2],
] as const;
/** A row this tall under a finger has the big picture. */
const BIG = 47;
const UNLIT = 0x9a_8c_80;
/** What is printed on a golden row, and the same while he cannot pay for it. */
const GILT = { title: PALETTE.gold, price: 0xff_ff_ff, good: 0x8c_f0_8c };
const DULL = { title: 0xc8_b0_78, price: 0xb8_a8_90, good: 0xb8_a8_90 };
/** Somebody, down to the shoulders, in rectangles. */
const HEAD = [
  [3, 0, 3, 1],
  [2, 1, 5, 3],
  [3, 4, 3, 1],
  [1, 5, 7, 1],
  [0, 6, 9, 3],
] as const;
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
  /** The frame of a golden row, the steps up to it, the star that stays, and who comes along. */
  private readonly trim: Phaser.GameObjects.Graphics;
  /** Gold leaf under the picture of what has had its golden upgrade. */
  private readonly leaf: Phaser.GameObjects.Graphics;
  private readonly tag: Phaser.GameObjects.BitmapText;
  /** Over the shape of what is hidden. */
  private readonly mark: Phaser.GameObjects.BitmapText;
  /** Two halves of a curtain, which part when it is no longer hidden. */
  private readonly drapes: ReadonlyArray<Phaser.GameObjects.Rectangle>;
  private readonly key: Phaser.GameObjects.BitmapText;
  private readonly scale = new Spring(1, 520, 17);
  private readonly shiver = new Spring(0, 900, 13);
  /** How many he has jumps when there is one more. */
  private readonly pop = new Spring(1, 380, 12);
  private readonly iconHop = new Spring(1, 480, 11);
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly buy: () => boolean;
  private readonly single: boolean;
  private readonly explain: () => void;
  private icons: { icon: string; smallIcon: string };
  private era: EraId = FIRST_LOOK;
  private rect: Rect = { x: 0, y: 0, width: 100, height: 40 };
  private affordable: boolean | null = null;
  private hovered = false;
  private heldMs = -1;
  private failed = 0;
  private named = "";
  private sells = "";
  private golden = false;
  private hidden = false;
  private trimmed = "";
  private brings = false;
  /** Whether he could pay for it when it was last drawn. */
  private lit = false;
  private had = 0;
  private touch = false;
  /** The part of it that can be pressed, from its own corner. */
  private readonly reach = new Phaser.Geom.Rectangle();
  /** What is above or below this is behind something. */
  private sight = { from: -Infinity, to: Infinity };

  /** `place` says where its story goes, and `moves` whether it is on its way somewhere, when a press may have been meant for another. */
  constructor(
    scene: Phaser.Scene,
    audio: AudioDirector,
    tips: Tips,
    options: ButtonOptions,
    { moves, ...place }: Pick<TipSpot, "put" | "across"> & { moves: () => boolean },
  ) {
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
    this.title = scene.add.bitmapText(0, 0, "label-plain", "");
    this.price = scene.add.bitmapText(0, 0, "title-plain", "");
    this.word = scene.add.bitmapText(0, 0, "label-plain", "");
    this.detail = scene.add.bitmapText(0, 0, "label-plain", "");
    this.owned = scene.add.bitmapText(0, 0, "label", "").setOrigin(1, 1).setTint(PALETTE.gold);
    this.trim = scene.add.graphics();
    this.leaf = scene.add.graphics();
    this.tag = scene.add.bitmapText(0, 0, "label", "NEW").setOrigin(0, 1).setVisible(false);
    this.mark = scene.add.bitmapText(0, 0, "title", "?").setOrigin(0.5).setVisible(false);
    this.drapes = [0, 1].map((side) =>
      scene.add.rectangle(0, 0, 10, 10).setOrigin(side, 0.5).setVisible(false),
    );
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
        this.leaf,
        this.fill,
        this.icon,
        this.mark,
        this.title,
        this.price,
        this.word,
        this.detail,
        this.owned,
        this.trim,
        this.tag,
        this.key,
        ...this.drapes,
      ])
      .setDepth(DEPTH.shop);
    // What is above the list is not drawn. Its tabs are shorter than a row, so they cannot hide all of one.
    this.root.addRenderStep((renderer, object, context, matrix, step = 0, all, at) => {
      const { from } = this.sight;
      if (from <= this.rect.y - 6) {
        this.root.renderWebGLStep(renderer, object, context, matrix, step + 1, all, at);
        return;
      }
      const cut = context.getClone();
      cut.setScissorBox(0, from, scene.scale.width, scene.scale.height - from);
      cut.setScissorEnable(true);
      cut.use();
      this.root.renderWebGLStep(renderer, object, cut, matrix, step + 1, all, at);
      cut.release();
    }, 0);
    this.plate.setInteractive({
      hitArea: this.reach,
      hitAreaCallback: (area: Phaser.Geom.Rectangle, x: number, y: number) => area.contains(x, y),
      useHandCursor: true,
    });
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
    const shown = (label: Phaser.GameObjects.BitmapText) => () => {
      const at = this.root.visible ? boundsOf(label) : null;
      const { from, to } = this.sight;
      return at && at.y >= from && at.y + at.height <= to ? at : null;
    };
    const { detail: tip, story } = options.tips;
    const detail: TipSpot = story
      ? {
          bounds: () => (this.root.visible ? this.inSight : null),
          tip,
          press: true,
          ...place,
          onAsk: story,
        }
      : { bounds: shown(this.detail), tip };
    this.explain = () => tips.tell(detail);
    this.plate.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (moves()) {
        tips.take(pointer);
        return;
      }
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
    this.era = id;
    this.ink();
  }

  /** Whether it has two lines: the name, and the price with what it does. */
  private get slim(): boolean {
    return this.narrow || this.rect.height < SLIM.below || (this.touch && this.rect.height < SHORT);
  }

  private get narrow(): boolean {
    return this.rect.width < NARROW;
  }

  /** How far down small capitals start, so that they sit in the middle of their row. */
  private get lower(): number {
    const { height } = this.rect;
    if (this.slim) {
      return Math.floor((height - SLIM.words) / 2);
    }
    return height >= SHORT ? 0 : Math.floor((height - SLIM.below) / 2);
  }

  /** Where the words begin, from the left edge. */
  private get textLeft(): number {
    return this.narrow ? SLIM.text : TEXT_LEFT;
  }

  /** What it sells now. */
  get name(): string {
    return this.sells || this.named;
  }

  get ready(): boolean {
    return this.affordable === true;
  }

  get mystery(): boolean {
    return this.hidden;
  }

  get visible(): boolean {
    return this.root.visible;
  }

  setVisible(visible: boolean): void {
    if (visible !== this.root.visible) {
      this.root.setVisible(visible);
      this.heldMs = -1;
    }
  }

  /** Only what is between these two lines can be seen, and pressed if there is enough of it for a finger. `zoom` is how big a pixel is on the page. */
  cutOff(from: number, to: number, depth: number, zoom: number): void {
    this.sight = { from, to };
    const { y, width, height } = this.inSight;
    this.reach.setTo(0, y - this.rect.y, width, height * zoom < FINGER.least ? 0 : height);
    this.root.setDepth(depth);
  }

  /** The part of it that is not behind something. */
  private get inSight(): Rect {
    const { x, y, width, height } = this.rect;
    const top = Math.max(y, this.sight.from);
    return { x, y: top, width, height: Math.max(0, Math.min(y + height, this.sight.to) - top) };
  }

  /** Whether all of it can be seen. */
  get whole(): boolean {
    return this.root.visible && this.inSight.height === this.rect.height;
  }

  /** Buys no more, whatever is still held down on it. */
  letGo(): void {
    this.heldMs = -1;
  }

  get area(): Rect {
    return this.rect;
  }

  get center(): Point {
    return { x: this.rect.x + this.rect.width / 2, y: this.rect.y + this.rect.height / 2 };
  }

  get iconPoint(): Point {
    return { x: this.rect.x + ICON, y: this.rect.y + this.rect.height / 2 };
  }

  place(rect: Rect, touch: boolean): void {
    const { width, height } = this.rect;
    this.rect = rect;
    if (touch !== this.touch || rect.width !== width || rect.height !== height) {
      this.touch = touch;
      this.build();
    }
  }

  /** Sets out what is on it for its size. */
  private build(): void {
    const { rect } = this;
    const left = -rect.width / 2;
    const top = -rect.height / 2;
    this.plate.setSize(rect.width, rect.height);
    this.shadow.setSize(rect.width, rect.height).setOrigin(0.5);
    this.stone.setSize(rect.width - 2, rect.height - 2);
    const roomy = rect.height > 53;
    const { narrow } = this;
    this.icon.setTexture(
      rect.height > (this.touch && !narrow ? BIG : 53) ? this.icons.icon : this.icons.smallIcon,
    );
    const short = rect.height < SHORT;
    const { slim, textLeft, lower } = this;
    const across = narrow ? SLIM.icon : ICON;
    const priceFont = short ? "label-plain" : "title-plain";
    this.price.setFont(priceFont, FONT_SIZE[priceFont]);
    // As much of a tall picture as there was room for before the rows were shorter.
    const room = !this.touch
      ? rect.height - 10
      : narrow
        ? Math.max(28, rect.height - 5)
        : rect.height < BIG
          ? 36
          : 44;
    const tall = Math.min(this.icon.height, room);
    const cut = this.icon.height - tall;
    const side = Math.max(0, this.icon.width / 2 - across + 3);
    // In the middle, or as far down from the top of the frame as its foot allows.
    const middle = Math.round((rect.height - tall) / 2) - 1;
    const least = this.touch ? Math.min(2, rect.height - 3 - tall) : 4;
    const from =
      cut > 0 || tall > rect.height - 10
        ? Math.max(1, least, Math.min(middle, rect.height - 3 - tall))
        : middle;
    this.icon
      .setPosition(left + across, top + from + this.icon.height / 2)
      .setCrop(side, 0, this.icon.width - side * (narrow ? 2 : 1), tall);
    this.mark.setPosition(left + across, 0);
    const first = top + lower + (roomy ? 1 : -1);
    this.title.setX(left + textLeft);
    this.price.setPosition(left + textLeft, first + (roomy ? 14 : slim ? 10 : short ? 9 : 12));
    this.owned.setPosition(left + textLeft - 3, -top - (narrow ? 3 : 5));
    this.tag.setPosition(left + 5, -top - (narrow ? 3 : 5));
    this.trimmed = "";
    this.entitle(this.named);
    this.detail.setPosition(
      left + textLeft,
      slim ? top + lower + 9 : short ? top + lower + 16 : top + rect.height - (roomy ? 19 : 18),
    );
    this.key.setPosition(-left - 5, top + 4);
    this.fill.setPosition(left + 4, -top - (narrow ? 3 : 6));
  }

  /** Draws whatever says how golden it is, or that it is new. */
  private adorn(face: ButtonFace): void {
    const { steps, golden = false, starred = false, brings = false, fresh = false, ready } = face;
    const key = [steps?.done, steps?.of, golden, starred, brings, fresh, ready, this.era].join();
    if (key === this.trimmed) {
      return;
    }
    this.trimmed = key;
    if (brings !== this.brings) {
      this.brings = brings;
      this.entitle(this.named);
    }
    this.lit = ready;
    this.tag.setVisible(fresh).setAlpha(ready ? 1 : 0.75);
    const { trim, leaf } = this;
    trim.clear();
    leaf.clear();
    const { width, height } = this.rect;
    const [left, top] = [-width / 2, -height / 2];
    if (golden) {
      this.frame();
    }
    if (starred) {
      this.gild();
    } else if (steps) {
      for (let i = 0; i < steps.of; i++) {
        const [x, y] = [-left - 9 - (steps.of - 1 - i) * 7, -top - 6];
        const lit = i < steps.done;
        trim.fillStyle(PALETTE.ink).fillRect(x - 1, y - 1, 6, 6);
        trim.fillStyle(lit ? PALETTE.gold : UNLIT).fillRect(x, y, 4, 4);
        if (lit) {
          trim.fillStyle(0xff_f7_c8).fillRect(x, y, 2, 2);
        }
      }
    }
    if (brings) {
      const [x, y] = [-left - (this.key.visible ? 25 : 12), top + 4];
      for (const [color, rim] of [
        [PALETTE.ink, 1],
        [ready ? PALETTE.gold : 0xe0_c8_90, 0],
      ] as const) {
        for (const [dx, dy, wide, tall] of HEAD) {
          trim
            .fillStyle(color)
            .fillRect(x + dx - rim, y + dy - rim, wide + rim * 2, tall + rim * 2);
        }
      }
    }
  }

  /** The frame of a golden row, with a stone in each corner. */
  private frame(): void {
    const { trim } = this;
    const { width, height } = this.rect;
    const [left, top] = [-width / 2, -height / 2];
    const { rim, stone } = look(this.era).golden;
    const dim = !this.lit;
    const metal = (color: string): number =>
      Phaser.Display.Color.HexStringToColor(color).darken(dim ? 35 : 0).color;
    const round = (out: number, thick: number, color: number): void => {
      const [x, y, w, h] = [left - out, top - out, width + out * 2, height + out * 2];
      trim
        .fillStyle(color)
        .fillRect(x, y, w, thick)
        .fillRect(x, y + h - thick, w, thick)
        .fillRect(x, y + thick, thick, h - thick * 2)
        .fillRect(x + w - thick, y + thick, thick, h - thick * 2);
    };
    round(1, 1, PALETTE.ink);
    round(0, 3, metal(rim.middle));
    round(0, 1, metal(rim.light));
    round(-3, 1, metal(rim.dark));
    for (const x of [left + 2, -left - 3]) {
      for (const y of [top + 2, -top - 3]) {
        trim.fillStyle(PALETTE.ink).fillRect(x - 3, y - 3, 7, 7);
        trim.fillStyle(metal(rim.middle)).fillRect(x - 2, y - 2, 5, 5);
        trim.fillStyle(dim ? metal(rim.light) : stone).fillRect(x - 1, y - 1, 3, 3);
      }
    }
  }

  /** What has had its golden upgrade stands on gold leaf for good, under a star. */
  private gild(): void {
    const { width, height } = this.rect;
    const [left, top] = [-width / 2, -height / 2];
    const wide = this.textLeft - 5;
    const edge = 3;
    const tall = height - edge * 2 - (this.narrow ? 1 : 3);
    const { leaf, trim } = this;
    leaf.fillStyle(0x9a_5c_08).fillRect(left + edge, top + edge, wide, tall);
    leaf.fillStyle(PALETTE.gold).fillRect(left + edge, top + edge, wide - 1, tall);
    leaf.fillStyle(0xff_ee_a0);
    for (let row = 0; row < tall; row++) {
      const at = Math.floor(wide * 0.75) - row;
      const [from, to] = [Math.max(0, at), Math.min(wide - 1, at + 7)];
      if (to > from) {
        leaf.fillRect(left + edge + from, top + edge + row, to - from, 1);
      }
    }
    for (const [color, rim] of [
      [PALETTE.ink, 1],
      [0xff_f7_c8, 0],
    ] as const) {
      for (const [x, y, w, h] of STAR) {
        trim
          .fillStyle(color)
          .fillRect(left + 3 + x - rim, top + 3 + y - rim, w + rim * 2, h + rim * 2);
      }
    }
  }

  show(face: ButtonFace): void {
    const { id = "", golden = false, mystery = false } = face;
    if (id !== this.sells) {
      this.sells = id;
      this.heldMs = -1;
      this.affordable = null;
      this.had = face.owned ?? 0;
    }
    this.adorn(face);
    if (golden !== this.golden || mystery !== this.hidden) {
      this.golden = golden;
      this.hidden = mystery;
      this.mark.setVisible(mystery);
      this.ink();
    }
    if (this.named !== face.title) {
      this.entitle(face.title);
    }
    if (face.picture && face.picture.icon !== this.icons.icon) {
      this.icons = face.picture;
      this.build();
    }
    const { slim, textLeft } = this;
    const [figure = "", word = ""] =
      slim && face.brief ? [face.brief.exact ?? face.brief.price] : face.price.split(" ");
    this.price.setLetterSpacing(0).setText(figure);
    const short = this.rect.height < SHORT;
    this.word
      .setLetterSpacing(0)
      .setText(word.toUpperCase())
      .setPosition(
        this.price.x + this.price.width + (short ? 5 : 2),
        this.price.y + (short ? 0 : 6),
      );
    if (
      this.word.x + this.word.width >
      this.rect.width / 2 - (short && this.key.visible ? 13 : 5)
    ) {
      this.word.setLetterSpacing(-1);
    }
    if (slim) {
      this.detail.setX(this.price.x + this.price.width + 5);
    }
    const room = slim ? this.rect.width / 2 - 3 - this.detail.x : this.rect.width - textLeft - 4;
    const detail =
      slim && face.brief && !face.detail.includes("/SEC") ? face.brief.detail : face.detail;
    this.detail.setLetterSpacing(0).setText(detail);
    if (this.detail.width > room) {
      this.detail.setText(detail.replace("/SEC", ""));
    }
    if (this.detail.width > room && face.brief) {
      this.detail.setText(face.brief.detail);
    }
    if (slim && this.detail.width > room && face.brief) {
      this.price.setText(face.brief.price);
      this.detail.setX(this.price.x + this.price.width + 5);
    }
    if (this.detail.width > room) {
      this.detail.setLetterSpacing(-1);
      if (slim) {
        this.price.setLetterSpacing(-1);
        this.detail.setX(this.price.x + this.price.width + 3);
      }
    }
    this.owned.setText(face.owned ? `x${face.owned}` : "");
    if ((face.owned ?? 0) > this.had) {
      this.had = face.owned ?? 0;
      this.pop.kick(16);
    }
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

  /** Prints it in this era's colors, or faded while it costs too much. */
  private ink(): void {
    const { ready } = this;
    const { golden, inks, plate } = look(this.era);
    if (this.hidden) {
      this.stone.setTint(plate.fill);
      this.icon.setTint(PALETTE.ink).setTintMode(Phaser.TintModes.FILL);
      this.mark.setTint(plate.text);
      this.title.setTint(plate.text);
      this.price.setTint(plate.text);
      this.word.setTint(plate.text);
      this.detail.setTint(plate.dim);
      this.key.setTint(plate.dim);
      return;
    }
    this.icon.setTintMode(Phaser.TintModes.MULTIPLY);
    this.key.setTint(PALETTE.faded);
    if (this.golden) {
      const { title, price, good } = ready ? GILT : DULL;
      this.stone.setTint(golden.field);
      this.price.setTint(price);
      this.word.setTint(price);
      this.title.setTint(title);
      this.detail.setTint(good);
      this.key.setTint(DULL.title);
      this.icon.setTint(ready ? 0xff_ff_ff : 0xc4_b8_b4);
      return;
    }
    const { title, price, good } = inks;
    this.stone.setTint(ready ? 0xff_ff_ff : 0xb4_a8_a4);
    this.price.setTint(ready ? price : PALETTE.faded);
    this.word.setTint(ready ? price : PALETTE.faded);
    this.title.setTint(ready ? title : PALETTE.faded);
    this.detail.setTint(ready ? good : PALETTE.faded);
    this.icon.setTint(ready ? 0xff_ff_ff : 0xc4_b8_b4);
  }

  /** Every name is in small capitals, closer together if it must be. */
  private entitle(title: string): void {
    this.named = title;
    const { width, height } = this.rect;
    const room = width - this.textLeft - (this.key.visible ? 14 : 2) - (this.brings ? 11 : 0);
    const top = -height / 2 + (this.slim || height < SHORT ? this.lower : height > 53 ? 4 : 3);
    this.title.setLetterSpacing(0).setText(title.toUpperCase()).setY(top);
    if (this.title.width > room) {
      this.title.setLetterSpacing(-1);
    }
  }

  /** A held key asks again and again, so a repeat that cannot pay stays quiet. */
  press(repeat = false): void {
    if (repeat && (this.single || !this.affordable)) {
      return;
    }
    this.scale.kick(-3.4);
    if (this.hidden) {
      this.iconHop.kick(9);
      this.audio.play("ui-press", 0.4);
      this.explain();
      return;
    }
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
      .setPosition(this.center.x + this.shiver.update(deltaMs), this.center.y + pressed);
    const hop = this.iconHop.update(deltaMs);
    this.icon.setScale(hop);
    this.mark.setScale(hop);
    const popped = this.pop.update(deltaMs);
    this.owned.setScale(popped);
    this.failed = Math.max(0, this.failed - deltaMs);
    this.plate.setTint(this.failed > 0 ? PALETTE.red : 0xff_ff_ff);
    this.stone.setAlpha(this.failed > 0 ? 0.6 : 1);
  }

  private anyPointerDown(): boolean {
    return this.scene.input.manager.pointers.some((pointer) => pointer.isDown);
  }

  /** What was hidden is for sale: the curtain parts, or only fades with less motion. */
  reveal(calm: boolean): void {
    const { width, height } = this.rect;
    const { fill, trim } = look(this.era).plate;
    this.scene.tweens.killTweensOf(this.drapes);
    this.drapes.forEach((drape, side) =>
      drape
        .setPosition((side - 0.5) * width, 0)
        .setSize(width / 2, height)
        .setFillStyle(fill)
        .setStrokeStyle(1, trim)
        .setScale(1)
        .setAlpha(1)
        .setVisible(true),
    );
    this.scene.tweens.add({
      targets: this.drapes,
      ...(calm ? { alpha: 0 } : { scaleX: 0 }),
      delay: calm ? 0 : 120,
      duration: 420,
      ease: calm ? "Linear" : "Cubic.easeIn",
      onComplete: () => {
        this.drapes.forEach((drape) => drape.setVisible(false));
        if (!calm) {
          this.scale.kick(4);
          this.iconHop.kick(12);
        }
        this.sweep();
      },
    });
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
