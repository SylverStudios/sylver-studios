import type Phaser from "phaser";
import { FRAME, PALETTE } from "../art/art.ts";
import { PINS } from "../content/sites.ts";
import type { Site } from "../content/sites.ts";
import mapData from "../content/us-map.json";
import { PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import { visited } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { gildedShare } from "../economy/territory.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";

const { width: W, height: H, states: STATE_NAMES } = mapData;

/** One property on the map: its picture, how many there are, and marks on every place it has been. */
interface Pin {
  id: PropertyId;
  image: Phaser.GameObjects.Image;
  count: Phaser.GameObjects.BitmapText;
}

/** A pin further than this from the place it stands for gets a line to it. */
const NEAR = 12;

const channels = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** The country, repainted in gold one state at a time as you buy it up. */
export class UsMap {
  private readonly scene: Phaser.Scene;
  private readonly sea: Phaser.GameObjects.Rectangle;
  private readonly frame: Phaser.GameObjects.NineSlice;
  private readonly eagle: Phaser.GameObjects.Image;
  private readonly image: Phaser.GameObjects.Image;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly states: Uint8ClampedArray;
  private readonly land: Uint8ClampedArray;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly pins = new Map<PropertyId, Pin>();
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly stamps = new Map<string, { image: Phaser.GameObjects.Image; at: Point }>();
  private marked: ReadonlyArray<{ id: PropertyId; site: Site }> = [];
  private gilded = new Set<number>();
  private known: ReadonlyArray<string> = [];
  private readonly glints: Array<Phaser.GameObjects.Rectangle> = [];
  private origin: Point = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.sea = scene.add.rectangle(0, 0, 10, 10, PALETTE.sea).setOrigin(0).setDepth(DEPTH.panel);
    this.frame = scene.add
      .nineslice(0, 0, "frame", 0, 100, 100, FRAME.corner, FRAME.corner, FRAME.corner, FRAME.corner)
      .setOrigin(0)
      .setDepth(DEPTH.frame);
    this.eagle = scene.add.image(0, 0, "eagle").setOrigin(0.5, 1).setDepth(DEPTH.frame);
    this.states = this.pixels("us-states");
    this.land = this.pixels("us-land");
    scene.textures.remove("us-map");
    this.texture = scene.textures.createCanvas("us-map", W, H)!;
    this.image = scene.add.image(0, 0, "us-map").setOrigin(0).setDepth(DEPTH.map);
    this.marks = scene.add.graphics().setDepth(DEPTH.map + 0.5);
    this.title = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5, 0).setDepth(DEPTH.hud);
    this.paint();
  }

  get titleBounds(): Rect | null {
    return boundsOf(this.title);
  }

  place(rect: Rect): void {
    this.frame.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    const { width, height } = this.scene.scale;
    this.eagle
      .setVisible(width >= height)
      .setPosition(Math.round(rect.x + rect.width / 2), rect.y + FRAME.border + 3);
    this.sea.setPosition(rect.x + 6, rect.y + 6).setSize(rect.width - 12, rect.height - 12);
    this.origin = {
      x: Math.round(rect.x + (rect.width - W) / 2),
      y: Math.round(rect.y + (rect.height - H) / 2),
    };
    this.image.setPosition(this.origin.x, this.origin.y);
    this.title.setPosition(rect.x + rect.width * 0.55, rect.y + rect.height - FRAME.border - 11);
    for (const pin of this.pins.values()) {
      this.scene.tweens.killTweensOf(pin.image);
      this.settle(pin);
    }
    for (const { image, at } of this.stamps.values()) {
      image.setPosition(this.origin.x + at.x, this.origin.y + at.y);
    }
    this.mark();
  }

  /** Shows whatever the state says is there. Anything newly gilded, by anyone, lights up. */
  show(state: GameState): void {
    if (state.gilded !== this.known) {
      const fresh = state.gilded.filter((name) => !this.known.includes(name));
      const restoring = this.known.length === 0 && fresh.length > 1;
      this.known = state.gilded;
      this.gilded = new Set(state.gilded.map((name) => STATE_NAMES.indexOf(name) + 1));
      this.title.setText(`AMERICA: ${Math.floor(gildedShare(state.gilded) * 100)}% GILDED`);
      this.paint();
      if (!restoring) {
        fresh.forEach((name) => this.glint(name));
      }
    }
  }

  /** Puts already owned buildings on the map without any fuss. */
  restore(state: GameState): void {
    for (const { id } of Object.values(PROPERTIES)) {
      if (state.properties[id].owned > 0) {
        this.tally(id, state.properties[id].owned);
      }
    }
    this.marked = visited(state);
    this.mark();
    this.show(state);
  }

  /** Drops one more of a property on its spot, where it joins the ones that already stand there. */
  build(state: GameState, id: PropertyId, juice: Juice, onImpact: (at: Point) => void): void {
    const spot = this.spot(id);
    const falling = this.scene.add
      .image(spot.x, spot.y - 70, id)
      .setOrigin(0.5, 1)
      .setScale(1, 1.3)
      .setDepth(DEPTH.pins + 1);
    this.scene.tweens.add({
      targets: falling,
      y: spot.y,
      duration: 190,
      ease: "Quad.easeIn",
      onComplete: () => {
        falling.destroy();
        const { image, count } = this.tally(id, state.properties[id].owned);
        this.marked = visited(state);
        this.mark();
        juice.ring(spot.x, spot.y - 4, 26);
        this.wobble(image, 1.5, 0.45);
        count.setScale(1.8);
        this.scene.tweens.add({ targets: count, scale: 1, duration: 300, ease: "Back.easeOut" });
        onImpact(spot);
      },
    });
  }

  /** A property shows off, because it just got better. */
  boast(id: PropertyId, juice: Juice): void {
    const pin = this.pins.get(id);
    if (pin) {
      const { x, y } = this.spot(id);
      this.wobble(pin.image, 1.7, 1.7);
      juice.ring(x, y - 12, 44);
      juice.words(x, y - 24, "UPGRADED!", {
        font: "label",
        tint: PALETTE.green,
        ms: 1200,
        rise: 22,
      });
    }
  }

  /**
   * Leaves a landmark on the map for good, bottom middle at a point in map pixels, or in the middle
   * of a state. Stamping the same id again does nothing. Returns where it landed on screen.
   */
  stamp(id: string, texture: string, at: Point | string): Point {
    const known = this.stamps.get(id);
    const point = known?.at ?? (typeof at === "string" ? this.middle(at) : at);
    const image =
      known?.image ??
      this.scene.add
        .image(0, 0, texture)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.pins + point.y / 1000);
    this.stamps.set(id, { image, at: point });
    image.setPosition(this.origin.x + point.x, this.origin.y + point.y);
    return { x: image.x, y: image.y };
  }

  /** Where a point in map pixels, or the middle of a state, is on screen. */
  locate(at: Point | string): Point {
    const { x, y } = typeof at === "string" ? this.middle(at) : at;
    return { x: this.origin.x + x, y: this.origin.y + y };
  }

  /** The middle of a state, in map pixels. */
  middle(name: string): Point {
    const wanted = STATE_NAMES.indexOf(name) + 1;
    const found: Array<Point> = [];
    for (let i = 0; i < W * H; i++) {
      if (this.states[i * 4] === wanted) {
        found.push({ x: i % W, y: Math.floor(i / W) });
      }
    }
    const mean = (pick: (point: Point) => number): number =>
      Math.round(found.reduce((sum, point) => sum + pick(point), 0) / Math.max(1, found.length));
    return found.length > 0 ? { x: mean(({ x }) => x), y: mean(({ y }) => y) } : { x: 222, y: 67 };
  }

  /** Bounces one building as it pays up, and says where its money came from. */
  collect(): { id: PropertyId; at: Point } | null {
    const pins = [...this.pins.values()];
    const pin = pins[Math.floor(Math.random() * pins.length)];
    if (!pin || this.scene.tweens.isTweening(pin.image)) {
      return null;
    }
    this.wobble(pin.image, 0.8, 1.3);
    const spot = this.spot(pin.id);
    return { id: pin.id, at: { x: spot.x, y: spot.y - 18 } };
  }

  private spot(id: PropertyId): Point {
    return { x: this.origin.x + PINS[id].x, y: this.origin.y + PINS[id].y };
  }

  private tally(id: PropertyId, owned: number): Pin {
    const pin = this.pins.get(id) ?? this.breakGround(id);
    pin.count
      .setText(owned > 999 ? `${Math.floor(owned / 1000)}K` : `${owned}`)
      .setVisible(owned > 1);
    return pin;
  }

  private breakGround(id: PropertyId): Pin {
    const pin = {
      id,
      image: this.scene.add
        .image(0, 0, id)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.pins + PINS[id].y / 1000),
      count: this.scene.add
        .bitmapText(0, 0, "label", "")
        .setOrigin(0.5)
        .setTint(PALETTE.gold)
        .setDepth(DEPTH.pins + 0.5),
    };
    this.pins.set(id, pin);
    this.settle(pin);
    return pin;
  }

  private settle({ id, image, count }: Pin): void {
    const spot = this.spot(id);
    image.setPosition(spot.x, spot.y).setScale(1);
    count.setPosition(spot.x, spot.y + 1);
  }

  /** A red dot wherever he has been, and a line to the picture if that had to stand somewhere else. */
  private mark(): void {
    this.marks.clear();
    const lined = new Set<PropertyId>();
    for (const { id, site } of this.marked) {
      const x = this.origin.x + site.x;
      const y = this.origin.y + site.y;
      const far = Math.hypot(PINS[id].x - site.x, PINS[id].y - 6 - site.y) > NEAR;
      if (far && !lined.has(id) && id !== "rally") {
        const to = this.spot(id);
        this.marks.lineStyle(1, PALETTE.gold, 0.7).lineBetween(x, y, to.x, to.y - 8);
      }
      lined.add(id);
      this.marks.fillStyle(PALETTE.ink).fillRect(x - 2, y - 2, 4, 4);
      this.marks.fillStyle(PALETTE.red).fillRect(x - 1, y - 1, 2, 2);
    }
  }

  /** Sparks over a state as it turns. */
  private glint(name: string): void {
    const { x, y } = this.middle(name);
    for (let i = 0; i < 10; i++) {
      const spark =
        this.glints.pop() ??
        this.scene.add.rectangle(0, 0, 2, 2, 0xff_f6_c8).setDepth(DEPTH.pins + 0.8);
      const angle = (i / 10) * Math.PI * 2;
      spark
        .setPosition(this.origin.x + x, this.origin.y + y)
        .setAlpha(1)
        .setVisible(true);
      this.scene.tweens.add({
        targets: spark,
        x: spark.x + Math.cos(angle) * 22,
        y: spark.y + Math.sin(angle) * 16,
        alpha: 0,
        duration: 620,
        ease: "Quad.easeOut",
        onComplete: () => this.glints.push(spark.setVisible(false)),
      });
    }
  }

  private wobble(pin: Phaser.GameObjects.Image, x: number, y: number): void {
    pin.setScale(x, y);
    this.scene.tweens.add({ targets: pin, scale: 1, duration: 520, ease: "Elastic.easeOut" });
  }

  private pixels(key: string): Uint8ClampedArray {
    const scratch = document.createElement("canvas");
    scratch.width = W;
    scratch.height = H;
    const context = scratch.getContext("2d")!;
    const source = this.scene.textures.get(key).getSourceImage();
    if ("nodeName" in source) {
      context.drawImage(source, 0, 0);
    }
    return context.getImageData(0, 0, W, H).data;
  }

  /** Keeps the painted terrain, and turns its light and shade into gold where states are owned. */
  private paint(): void {
    const gold = PALETTE.gilding.map(channels);
    const border = channels(PALETTE.gildedBorder);
    const picture = this.texture.context.createImageData(W, H);
    picture.data.set(this.land);
    const at = (x: number, y: number): number => this.states[(y * W + x) * 4] ?? 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const state = at(x, y);
        if (!this.gilded.has(state)) {
          continue;
        }
        const i = (y * W + x) * 4;
        if (at(x - 1, y) !== state || at(x, y - 1) !== state) {
          picture.data.set(border, i);
          continue;
        }
        const [red, green, blue] = this.land.subarray(i, i + 3);
        const light = (red! * 0.3 + green! * 0.59 + blue! * 0.11) / 255;
        const step = Math.min(gold.length - 1.001, (0.3 + light * 0.95) * (gold.length - 1));
        const low = gold[Math.floor(step)]!;
        const high = gold[Math.floor(step) + 1]!;
        picture.data.set(
          low.map((channel, c) => channel + (high[c]! - channel) * (step % 1)),
          i,
        );
      }
    }
    this.texture.context.putImageData(picture, 0, 0);
    this.texture.refresh();
  }
}
