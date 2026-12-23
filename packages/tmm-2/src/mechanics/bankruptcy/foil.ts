import type Phaser from "phaser";
import mapData from "../../content/us-map.json";
import type { Point } from "../../juice/juice.ts";

const { width: W, height: H, states: NAMES } = mapData;

/** The gold leaf of one state, lifted off the map. Offsets are from the map's top left, in map pixels. */
export interface Leaf {
  name: string;
  image: Phaser.GameObjects.Image;
  /** Where its middle belongs on the map. */
  home: Point;
}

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
