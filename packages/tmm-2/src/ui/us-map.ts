import type Phaser from "phaser";
import { FRAME, PALETTE } from "../art/art.ts";
import mapData from "../content/us-map.json";
import { gildedShare } from "../economy/territory.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";

const { width: W, height: H, cities, states: STATE_NAMES } = mapData;

/** Room a building needs before a neighbour gets its own spot, in art pixels. */
const PLOT = { width: 20, height: 24 };

interface Block {
  city: (typeof cities)[number];
  pin: Phaser.GameObjects.Image;
  count: Phaser.GameObjects.BitmapText;
  owned: number;
}

const apart = (a: Point, b: Point): boolean =>
  Math.abs(a.x - b.x) >= PLOT.width || Math.abs(a.y - b.y) >= PLOT.height;

/** Cities with a spot of their own, earliest first. The rest build in the nearest of these. */
const hubs: typeof cities = [];
for (const city of cities) {
  if (hubs.every((hub) => apart(hub, city))) {
    hubs.push(city);
  }
}
const hubOf = cities.map((city) =>
  hubs.reduce((best, hub) =>
    Math.hypot(hub.x - city.x, hub.y - city.y) < Math.hypot(best.x - city.x, best.y - city.y)
      ? hub
      : best,
  ),
);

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
  private readonly blocks = new Map<(typeof cities)[number], Block>();
  private gilded = new Set<number>();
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
    for (const block of this.blocks.values()) {
      this.scene.tweens.killTweensOf(block.pin);
      this.settle(block);
    }
  }

  /** Puts already owned buildings on the map without any fuss. */
  restore(owned: number, gilded: ReadonlyArray<string>): void {
    for (let i = 0; i < owned; i++) {
      this.add(i % cities.length);
    }
    this.gild(gilded);
  }

  /** Drops a building on its city, where it joins any that already stand there. */
  build(
    owned: number,
    gilded: ReadonlyArray<string>,
    juice: Juice,
    onImpact: (at: Point, city: string) => void,
  ): void {
    const slot = (owned - 1) % cities.length;
    const spot = this.spot(hubOf[slot]!);
    const falling = this.scene.add
      .image(spot.x, spot.y - 70, "tenement")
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
        const block = this.add(slot);
        this.gild(gilded);
        juice.ring(spot.x, spot.y - 4, 26);
        this.wobble(block.pin, 1.5, 0.45);
        block.count.setScale(1.8);
        this.scene.tweens.add({
          targets: block.count,
          scale: 1,
          duration: 300,
          ease: "Back.easeOut",
        });
        onImpact(this.spot(block.city), cities[slot]!.name);
      },
    });
  }

  /** Bounces one building as it pays up, and says where its rent came from. */
  collect(): Point | null {
    const blocks = [...this.blocks.values()];
    const block = blocks[Math.floor(Math.random() * blocks.length)];
    if (!block || this.scene.tweens.isTweening(block.pin)) {
      return null;
    }
    this.wobble(block.pin, 0.8, 1.3);
    const spot = this.spot(block.city);
    return { x: spot.x, y: spot.y - 18 };
  }

  private spot(city: Point): Point {
    return { x: this.origin.x + city.x, y: this.origin.y + city.y + 3 };
  }

  private add(slot: number): Block {
    const city = hubOf[slot]!;
    const block = this.blocks.get(city) ?? this.breakGround(city);
    block.owned += 1;
    const { owned } = block;
    block.count
      .setText(owned > 999 ? `${Math.floor(owned / 1000)}K` : `${owned}`)
      .setVisible(owned > 1);
    return block;
  }

  private breakGround(city: (typeof cities)[number]): Block {
    const depth = DEPTH.pins + city.y / 1000;
    const block = {
      city,
      pin: this.scene.add.image(0, 0, "tenement").setOrigin(0.5, 1).setDepth(depth),
      count: this.scene.add
        .bitmapText(0, 0, "label", "")
        .setOrigin(0.5)
        .setTint(PALETTE.gold)
        .setDepth(DEPTH.pins + 0.5),
      owned: 0,
    };
    this.blocks.set(city, block);
    this.settle(block);
    return block;
  }

  private settle({ city, pin, count }: Block): void {
    const spot = this.spot(city);
    pin.setPosition(spot.x, spot.y).setScale(1);
    count.setPosition(spot.x, spot.y + 1);
  }

  private wobble(pin: Phaser.GameObjects.Image, x: number, y: number): void {
    pin.setScale(x, y);
    this.scene.tweens.add({ targets: pin, scale: 1, duration: 520, ease: "Elastic.easeOut" });
  }

  private gild(names: ReadonlyArray<string>): void {
    this.gilded = new Set(names.map((name) => STATE_NAMES.indexOf(name) + 1));
    this.title.setText(`AMERICA: ${Math.floor(gildedShare(names) * 100)}% GILDED`);
    this.paint();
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
