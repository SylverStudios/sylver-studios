import type Phaser from "phaser";
import { FRAME, PALETTE } from "../art/art.ts";
import mapData from "../content/us-map.json";
import { DEPTH } from "../juice/juice.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

const { width: W, height: H, cities } = mapData;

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
  private readonly pins: Array<Phaser.GameObjects.Image> = [];
  private readonly gilded = new Set<number>();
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
    this.texture = scene.textures.createCanvas("us-map", W, H)!;
    this.image = scene.add.image(0, 0, "us-map").setOrigin(0).setDepth(DEPTH.map);
    this.title = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5, 0).setDepth(DEPTH.hud);
    this.paint();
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
    this.pins.forEach((pin, i) => {
      const spot = this.spot(i);
      pin.setPosition(spot.x, spot.y);
    });
  }

  /** Puts already owned buildings on the map without any fuss. */
  restore(owned: number): void {
    while (this.pins.length < Math.min(owned, cities.length)) {
      this.addPin();
    }
    this.paint();
    this.label(owned);
  }

  build(owned: number, juice: Juice, onImpact: (at: Point, city: string) => void): void {
    const slot = (owned - 1) % cities.length;
    const city = cities[slot]!;
    const fresh = this.pins.length <= slot;
    const pin = fresh ? this.addPin() : this.pins[slot]!;
    const spot = this.spot(slot);
    this.scene.tweens.killTweensOf(pin);
    pin
      .setPosition(spot.x, spot.y - 70)
      .setScale(1, 1.3)
      .setAlpha(1);
    this.label(owned);
    this.scene.tweens.add({
      targets: pin,
      y: spot.y,
      duration: 190,
      ease: "Quad.easeIn",
      onComplete: () => {
        this.paint();
        juice.ring(spot.x, spot.y - 4, 26);
        this.wobble(pin, 1.5, 0.45);
        onImpact(spot, city.name);
      },
    });
  }

  /** Bounces one building as it pays up, and says where its rent came from. */
  collect(): Point | null {
    const slot = Math.floor(Math.random() * this.pins.length);
    const pin = this.pins[slot];
    if (!pin || this.scene.tweens.isTweening(pin)) {
      return null;
    }
    this.wobble(pin, 0.8, 1.3);
    const spot = this.spot(slot);
    return { x: spot.x, y: spot.y - 18 };
  }

  private spot(slot: number): Point {
    const city = cities[slot]!;
    return { x: this.origin.x + city.x, y: this.origin.y + city.y + 3 };
  }

  private addPin(): Phaser.GameObjects.Image {
    const slot = this.pins.length;
    const spot = this.spot(slot);
    const pin = this.scene.add
      .image(spot.x, spot.y, "tenement")
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.pins + cities[slot]!.y / 1000);
    this.pins.push(pin);
    this.gilded.add(cities[slot]!.state);
    return pin;
  }

  private wobble(pin: Phaser.GameObjects.Image, x: number, y: number): void {
    pin.setScale(x, y);
    this.scene.tweens.add({ targets: pin, scale: 1, duration: 520, ease: "Elastic.easeOut" });
  }

  private label(owned: number): void {
    const states = this.gilded.size;
    this.title.setText(
      owned === 0
        ? "AMERICA (UNDEVELOPED)"
        : `${states} ${states === 1 ? "STATE" : "STATES"} IMPROVED`,
    );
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
