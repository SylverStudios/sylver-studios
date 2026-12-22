import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import mapData from "../content/us-map.json";
import { DEPTH } from "../juice/juice.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

const { width: W, height: H, cities } = mapData;
const CLIFF = 3;
const TRIM = 7;

const channels = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** The country, repainted in gold one state at a time as you buy it up. */
export class UsMap {
  private readonly scene: Phaser.Scene;
  private readonly sea: Phaser.GameObjects.TileSprite;
  private readonly frame: Phaser.GameObjects.NineSlice;
  private readonly image: Phaser.GameObjects.Image;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly states: Uint8Array;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly pins: Array<Phaser.GameObjects.Image> = [];
  private readonly gilded = new Set<number>();
  private origin: Point = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.sea = scene.add.tileSprite(0, 0, 10, 10, "sea").setOrigin(0).setDepth(DEPTH.panel);
    this.frame = scene.add
      .nineslice(0, 0, "panel", 0, 100, 100, 8, 8, 8, 8)
      .setOrigin(0)
      .setDepth(DEPTH.panel - 1);
    const scratch = document.createElement("canvas");
    scratch.width = W;
    scratch.height = H;
    const context = scratch.getContext("2d", { willReadFrequently: true })!;
    const source = scene.textures.get("us-states").getSourceImage();
    if ("nodeName" in source) {
      context.drawImage(source, 0, 0);
    }
    const pixels = context.getImageData(0, 0, W, H).data;
    this.states = Uint8Array.from({ length: W * H }, (_, i) => pixels[i * 4]!);
    this.texture = scene.textures.createCanvas("us-map", W, H + CLIFF)!;
    this.image = scene.add.image(0, 0, "us-map").setOrigin(0).setDepth(DEPTH.map);
    this.title = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5, 0).setDepth(DEPTH.hud);
    this.paint();
  }

  place(rect: Rect): void {
    this.frame.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    this.sea
      .setPosition(rect.x + TRIM, rect.y + TRIM)
      .setSize(rect.width - TRIM * 2, rect.height - TRIM * 2);
    this.origin = {
      x: Math.round(rect.x + (rect.width - W) / 2),
      y: Math.round(rect.y + (rect.height - H) / 2),
    };
    this.image.setPosition(this.origin.x, this.origin.y);
    this.title.setPosition(rect.x + rect.width / 2, rect.y + 8);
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

  private paint(): void {
    const { land, gilded, border, gildedBorder, shore, cliff } = PALETTE.map;
    const plain = land.map(channels);
    const gold = gilded.map(channels);
    const edges = { plain: channels(border), gold: channels(gildedBorder) };
    const beach = channels(shore);
    const rock = channels(cliff);
    const picture = this.texture.context.createImageData(W, H + CLIFF);
    const at = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= W || y >= H ? 0 : this.states[y * W + x]!;
    for (let y = 0; y < H + CLIFF; y++) {
      for (let x = 0; x < W; x++) {
        const state = at(x, y);
        let colour: [number, number, number] | undefined;
        if (state) {
          const isGold = this.gilded.has(state);
          const right = at(x + 1, y);
          const below = at(x, y + 1);
          if (!at(x, y - 1) || !at(x - 1, y)) {
            colour = beach;
          } else if ((right && right !== state) || (below && below !== state)) {
            colour = isGold ? edges.gold : edges.plain;
          } else {
            const shades = isGold ? gold : plain;
            const glint = isGold && (x + y) % 11 < 2;
            colour = glint ? shades[3] : shades[state % 3];
          }
        } else if (at(x, y - 1) || at(x, y - 2) || at(x, y - CLIFF)) {
          colour = rock;
        }
        if (colour) {
          picture.data.set([...colour, 255], (y * W + x) * 4);
        }
      }
    }
    this.texture.context.putImageData(picture, 0, 0);
    this.texture.refresh();
  }
}
