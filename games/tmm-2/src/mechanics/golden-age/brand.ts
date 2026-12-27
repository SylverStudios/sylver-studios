import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Layout, Rect } from "../../layout.ts";
import { stockKey } from "../../art/looks.ts";
import type { Stage } from "../../stage/stage.ts";
import { middleOf, TABLE } from "../../ui/tilt.ts";
import { boundsOf } from "../../ui/tips.ts";
import { badgeTip } from "./words.ts";

/** What his name goes on, and how much of America has to be gold first. */
export const BRANDED = {
  news: 0.72,
  frame: 0.72,
  wall: 0.76,
  buttons: 0.8,
  cursor: 0.86,
  tab: 0.9,
};

const PLATE = { width: 27, height: 9, every: 31 };
/** The sign on the far edge of the table, and the one of his cronies at the near edge. */
const SIGN = 72;
/** Down to a pixel a finger is not on. */
const COIN = 32;
const CURSOR_ID = "golden-age-cursor";

interface Plate {
  image: Phaser.GameObjects.Image;
  /** The share of America at which it goes up. */
  at: number;
}

/** The game itself gets his name on it, more of it with every state. */
export class Brand {
  private readonly stage: Stage;
  private readonly badge: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly wall: Phaser.GameObjects.TileSprite;
  private plates: Array<Plate> = [];
  private share = 0;

  constructor(stage: Stage) {
    this.stage = stage;
    const { scene, tips } = stage;
    this.paint();
    this.wall = scene.add
      .tileSprite(0, 0, 10, 10, "golden-age-wall")
      .setOrigin(0)
      .setDepth(DEPTH.backdrop + 0.5)
      .setAlpha(0);
    this.badge = scene.add
      .rectangle(0, 0, 92, 10, PALETTE.gold)
      .setOrigin(0)
      .setDepth(DEPTH.hud + 4)
      .setVisible(false);
    this.label = scene.add
      .bitmapText(0, 0, "label-plain", "TRUMP NEWS")
      .setOrigin(0.5)
      .setTint(PALETTE.crimson)
      .setDepth(DEPTH.hud + 5)
      .setVisible(false);
    tips.add({ bounds: () => boundsOf(this.label), tip: () => badgeTip(stage.state) });
    scene.events.once("shutdown", () => document.querySelector(`#${CURSOR_ID}`)?.remove());
  }

  place({ ticker, map, cronies }: Layout): void {
    const { width, height } = this.stage.scene.scale;
    this.wall.setSize(width, height);
    this.badge.setPosition(ticker.x, ticker.y + 2).setSize(92, ticker.height - 2);
    this.label.setPosition(ticker.x + 46, ticker.y + ticker.height / 2 + 1);
    this.plates.forEach(({ image }) => image.destroy());
    const edge = this.round(map);
    const spots = [
      ...edge,
      // Across his chest, where there is room beside the map.
      ...(width >= height ? along(20, map.x - 20, cronies.y + 1) : []),
    ];
    this.plates = scattered(spots).map((spot, i) => ({
      image: this.stage.scene.add
        .image(spot.x, spot.y, "golden-age/nameplate")
        .setAngle(spot.angle)
        // Those on the table are behind whoever and whatever stands in front of it.
        .setDepth(edge.includes(spot) ? DEPTH.map - 0.5 : DEPTH.hud - 0.5)
        .setVisible(false),
      at: BRANDED.frame + ((i + 1) / spots.length) * (1 - BRANDED.frame) - 1e-6,
    }));
    this.show(this.share, false);
  }

  /** Puts up everything this much gold has earned. Anything new arrives with a bang if `loud`. */
  show(share: number, loud: boolean): void {
    const { stage } = this;
    const { scene, shop, settings, audio } = stage;
    const before = this.share;
    this.share = share;
    const now = (at: number): boolean => share >= at;
    const first = (at: number): boolean => loud && now(at) && before < at;
    this.badge.setVisible(now(BRANDED.news));
    this.label.setVisible(now(BRANDED.news));
    this.wall.setAlpha(
      now(BRANDED.wall) ? 0.18 + (0.5 * (share - BRANDED.wall)) / (1 - BRANDED.wall) : 0,
    );
    if (now(BRANDED.buttons)) {
      shop.dress(stage.look, "golden-age-marble");
    }
    if (now(BRANDED.cursor)) {
      this.point();
    }
    document.title = now(BRANDED.tab) ? "TRUMP TRUMP TRUMP" : this.title;
    let delay = 0;
    for (const { image, at } of this.plates) {
      const fresh = first(at);
      image.setVisible(now(at));
      if (fresh && !settings.reducedMotion) {
        image.setScale(4).setAlpha(0);
        scene.tweens.add({
          targets: image,
          scale: 1,
          alpha: 1,
          delay: 500 + delay,
          duration: 130,
          ease: "Cubic.easeIn",
          onComplete: () => audio.play("golden-age/brand", 0.35),
        });
        delay += 90;
      }
    }
    if (first(BRANDED.news) && !settings.reducedMotion) {
      this.label.setScale(2.4);
      scene.tweens.add({ targets: this.label, scale: 1, duration: 420, ease: "Back.easeOut" });
    }
  }

  private readonly title = document.title;

  /** All the way round the edge of the table, except behind a sign. */
  private round(map: Rect): Array<Spot> {
    const { x, y } = middleOf(map);
    const { tall, back, front } = TABLE.land;
    const { width } = this.stage.scene.scale;
    const clear = (spot: Spot): boolean => Math.abs(spot.x - x) > SIGN + PLATE.width / 2;
    const room = width / 2 - PLATE.width / 2 - 1;
    const [far, near] = [Math.min(room, back / 2 + 4), Math.min(room, front / 2 - 4)];
    return [
      ...along(x - far, x + far, y - 11).filter(clear),
      ...along(x - near, x + near, y + tall + 11).filter(clear),
      ...along(18, tall - 14, 0).flatMap(({ x: down }) => {
        const half = (back + ((front - back) * down) / tall) / 2 + 13;
        const lean = (Math.atan2(tall, (front - back) / 2) * 180) / Math.PI;
        return [-1, 1].map((side) => {
          const across = Math.round(x + side * half);
          return {
            x: Math.min(width - 6, Math.max(6, across)),
            y: y + down,
            angle: side * lean,
          };
        });
      }),
    ];
  }

  /** Gold with his name in it, and paper with nothing else on it. */
  private paint(): void {
    const { textures } = this.stage.scene;
    if (textures.exists("golden-age-wall")) {
      return;
    }
    const name = textures.get("golden-age/nameplate").getSourceImage();
    const stone = textures.get(stockKey("golden-age")).getSourceImage();
    if (!("nodeName" in name) || !("nodeName" in stone)) {
      return;
    }
    const letters = lettersOf(name);
    const wall = textures.createCanvas("golden-age-wall", 60, 24)!;
    wall.context.drawImage(letters, 2, 2);
    wall.context.drawImage(letters, 32, 14);
    wall.refresh();
    const marble = textures.createCanvas("golden-age-marble", stone.width, stone.height)!;
    marble.context.drawImage(stone, 0, 0);
    marble.context.globalAlpha = 0.32;
    for (let y = 0; y < stone.height; y += 12) {
      for (let x = (y / 12) % 2 ? 0 : -15; x < stone.width; x += 30) {
        marble.context.drawImage(letters, x, y);
      }
    }
    marble.refresh();
  }

  /** His coin, instead of a pointer. */
  private point(): void {
    if (document.querySelector(`#${CURSOR_ID}`)) {
      return;
    }
    const coin = this.stage.scene.textures.getFrame("money", 10);
    const canvas = document.createElement("canvas");
    canvas.width = COIN;
    canvas.height = COIN;
    const context = canvas.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    const source = coin.source.image;
    if (!source || !("nodeName" in source)) {
      return;
    }
    context.drawImage(source, coin.cutX + 20, coin.cutY, 40, 40, 0, 0, COIN, COIN);
    const style = document.createElement("style");
    style.id = CURSOR_ID;
    style.textContent = `canvas { cursor: url(${canvas.toDataURL()}) ${COIN / 2} ${COIN / 2}, pointer !important; }`;
    document.head.append(style);
  }
}

interface Spot {
  x: number;
  y: number;
  angle: number;
}

/** Evenly spaced nameplates from one end to the other. */
function along(from: number, to: number, y: number): Array<Spot> {
  const count = Math.max(1, Math.floor((to - from) / PLATE.every) + 1);
  const gap = count > 1 ? (to - from) / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => ({ x: Math.round(from + gap * i), y, angle: 0 }));
}

/** The same jumble every time, so that they go up here and there and not in a row. */
const scattered = (spots: ReadonlyArray<Spot>): ReadonlyArray<Spot> =>
  spots
    .map((spot, i) => ({ spot, order: (i * 0.618) % 1 }))
    .toSorted((a, b) => a.order - b.order)
    .map(({ spot }) => spot);

/** Only the letters of the nameplate, in gold. */
function lettersOf(plate: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = PLATE.width;
  canvas.height = PLATE.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(plate, 0, 0);
  const picture = context.getImageData(0, 0, PLATE.width, PLATE.height);
  for (let i = 0; i < picture.data.length; i += 4) {
    const letter = picture.data[i + 1]! > 180;
    picture.data.set(letter ? [0xc8, 0x8a, 0x1e, 255] : [0, 0, 0, 0], i);
  }
  context.putImageData(picture, 0, 0);
  return canvas;
}
