import type Phaser from "phaser";
import mapData from "../content/us-map.json";
import type { Point } from "../juice/juice.ts";

const { width: W, height: H, states: NAMES } = mapData;

/** The gold leaf of one state, lifted off the map. Offsets are from the map's top left, in map pixels. */
export interface Leaf {
  name: string;
  image: Phaser.GameObjects.Image;
  /** Where its middle belongs on the map. */
  home: Point;
}

interface Loose {
  object: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  age: number;
  vx: number;
  vy: number;
  spin: number;
}

const GRAVITY = 260;
const FLAKES = 5;

const leafKey = (name: string): string => `leaf-${name}`;

function pixels(scene: Phaser.Scene, key: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext("2d")!;
  const source = scene.textures.get(key).getSourceImage();
  if ("nodeName" in source) {
    context.drawImage(source, 0, 0);
  }
  return context.getImageData(0, 0, W, H);
}

/** Cuts the gold off the map, one piece for each state, so that each can move by itself. */
export function cutLeaves(scene: Phaser.Scene, gilded: ReadonlyArray<string>): Array<Leaf> {
  const states = pixels(scene, "us-states").data;
  const gold = pixels(scene, "us-map").data;
  return gilded.flatMap((name) => {
    const wanted = NAMES.indexOf(name) + 1;
    let [left, top, right, bottom] = [W, H, -1, -1];
    for (let i = 0; i < W * H; i++) {
      if (states[i * 4] === wanted) {
        const [x, y] = [i % W, Math.floor(i / W)];
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < 0) {
      return [];
    }
    const [width, height] = [right - left + 1, bottom - top + 1];
    const key = leafKey(name);
    scene.textures.remove(key);
    const texture = scene.textures.createCanvas(key, width, height)!;
    const piece = texture.context.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from = ((y + top) * W + x + left) * 4;
        if (states[from] === wanted) {
          piece.data.set(gold.subarray(from, from + 4), (y * width + x) * 4);
        }
      }
    }
    texture.context.putImageData(piece, 0, 0);
    texture.refresh();
    return [
      {
        name,
        image: scene.add.image(0, 0, key),
        home: { x: left + width / 2, y: top + height / 2 },
      },
    ];
  });
}

/** Gold that has let go of a map, on its way down. `bankruptcy/peel` is what it sounds like. */
export class Falling {
  private readonly map: Phaser.GameObjects.Container;
  private readonly loose: Array<Loose> = [];

  /** The leaves have to be in this container, in map pixels. */
  constructor(map: Phaser.GameObjects.Container) {
    this.map = map;
  }

  /** One state's gold lets go: it curls up, turns over and drops, with a few flakes after it. */
  tear({ image, home }: Leaf): void {
    this.map.bringToTop(image);
    const away = home.x < W / 2 ? -1 : 1;
    this.loose.push({
      object: image,
      age: 0,
      vx: away * (6 + Math.random() * 16),
      vy: -26 - Math.random() * 18,
      spin: away * (0.4 + Math.random()),
    });
    for (let i = 0; i < FLAKES; i++) {
      const flake = this.map.scene.add.rectangle(
        home.x + (Math.random() - 0.5) * image.width * 0.7,
        home.y + (Math.random() - 0.5) * image.height * 0.7,
        1 + Math.random(),
        1 + Math.random(),
        i % 2 ? 0xff_d7_66 : 0xe8_a7_24,
      );
      this.map.add(flake);
      this.loose.push({
        object: flake,
        age: Math.random() * 2,
        vx: (Math.random() - 0.5) * 46,
        vy: -20 - Math.random() * 40,
        spin: (Math.random() - 0.5) * 12,
      });
    }
  }

  update(seconds: number): void {
    const floor = H * 2;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const piece = this.loose[i]!;
      const { object } = piece;
      piece.age += seconds;
      piece.vy += GRAVITY * seconds * Math.min(1, piece.age * 1.6);
      object.x += piece.vx * seconds;
      object.y += piece.vy * seconds;
      object.rotation += piece.spin * seconds;
      const turn = Math.cos(piece.age * 5.2);
      object.scaleY = turn;
      if ("setTint" in object) {
        object.setTint(turn > 0 ? 0xff_ff_ff : 0x9a_6a_3a);
      }
      if (object.y > floor) {
        object.destroy();
        this.loose.splice(i, 1);
      }
    }
  }
}
