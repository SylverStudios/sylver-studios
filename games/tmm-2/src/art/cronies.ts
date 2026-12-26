import type Phaser from "phaser";
import { personSheet } from "./art.ts";

/** Everybody is drawn this big. */
const PERSON = 72;
/** A photograph with its frame. */
export const PHOTO = { width: 30, height: 32, edge: 3 };
/** The head and shoulders fill the photograph at this size. */
const SHRUNK = 0.62;
/** A dark shape, and a thin light round it. */
const SHAPE = { fill: [30, 18, 26], edge: [150, 116, 84] };

/** Draws a picture once, and gives its name. */
function once(
  scene: Phaser.Scene,
  key: string,
  { width, height }: { width: number; height: number },
  draw: (context: CanvasRenderingContext2D) => void,
): string {
  const canvas = scene.textures.exists(key)
    ? null
    : scene.textures.createCanvas(key, width, height);
  if (canvas) {
    draw(canvas.getContext());
    canvas.refresh();
  }
  return key;
}

/** Copies part of somebody standing still. */
function copy(
  scene: Phaser.Scene,
  id: string,
  context: CanvasRenderingContext2D,
  from: readonly [x: number, y: number, width: number, height: number],
  to: readonly [x: number, y: number, width: number, height: number],
): void {
  const source = scene.textures.get(personSheet(id)).getSourceImage();
  if ("nodeName" in source) {
    context.drawImage(source, ...from, ...to);
  }
}

/** Seen from the front, with room for a head and shoulders in it. */
const CHAIR = { width: 44, height: 56 };

/** A boardroom chair in red leather and gold. */
export const chair = (scene: Phaser.Scene): string =>
  once(scene, "crony-chair", CHAIR, (context) => {
    const { width, height } = CHAIR;
    const box = (color: string, x: number, y: number, wide: number, tall: number): void => {
      context.fillStyle = color;
      context.fillRect(x, y, wide, tall);
    };
    // The outline, the gold, and the leather, each with its corners off.
    for (const [color, edge] of [
      ["#26100a", 0],
      ["#c98f24", 1],
      ["#4a0c16", 4],
      ["#8e1626", 5],
    ] as const) {
      box(color, edge + 3, edge, width - edge * 2 - 6, height);
      box(color, edge + 1, edge + 1, width - edge * 2 - 2, height);
      box(color, edge, edge + 3, width - edge * 2, height);
    }
    box("#ffd54a", 4, 1, width - 9, 1);
    box("#ffd54a", 1, 4, 1, height);
    box("#b42a38", 8, 6, width - 18, 2);
    for (let y = 13; y < height; y += 11) {
      for (let x = 11; x < width - 6; x += 11) {
        box("#5c0e1a", x - 1, y - 1, 3, 3);
        box("#ffd54a", x, y, 1, 1);
      }
    }
  });

/** Somebody who has yet to turn up. */
export const silhouette = (scene: Phaser.Scene, id: string): string =>
  once(scene, `silhouette-${id}`, { width: PERSON, height: PERSON }, (context) => {
    copy(scene, id, context, [0, 0, PERSON, PERSON], [0, 0, PERSON, PERSON]);
    const image = context.getImageData(0, 0, PERSON, PERSON);
    const { data } = image;
    const solid = Array.from({ length: PERSON * PERSON }, (_, i) => data[i * 4 + 3]! > 100);
    solid.forEach((full, i) => {
      const [x, y] = [i % PERSON, Math.floor(i / PERSON)];
      const outside =
        !(x > 0 && solid[i - 1]) ||
        !(x < PERSON - 1 && solid[i + 1]) ||
        !(y > 0 && solid[i - PERSON]);
      data.set([...(full && outside ? SHAPE.edge : SHAPE.fill), full ? 255 : 0], i * 4);
    });
    context.putImageData(image, 0, 0);
  });

/** Somebody who has gone: a black and white photograph in a gold frame. */
export const photograph = (scene: Phaser.Scene, id: string): string =>
  once(scene, `photograph-${id}`, PHOTO, (context) => {
    const { width, height, edge } = PHOTO;
    const box = (colour: string, x: number, y: number, wide: number, tall: number): void => {
      context.fillStyle = colour;
      context.fillRect(x, y, wide, tall);
    };
    box("#26100a", 0, 0, width, height);
    box("#c98f24", 1, 1, width - 2, height - 2);
    box("#ffd54a", 1, 1, width - 3, 1);
    box("#ffd54a", 1, 1, 1, height - 3);
    box("#4a2a08", edge - 1, edge - 1, width - edge * 2 + 2, height - edge * 2 + 2);
    const [wide, tall] = [width - edge * 2, height - edge * 2];
    box("#8d8d8d", edge, edge, wide, tall);
    const [across, down] = [wide / SHRUNK, tall / SHRUNK];
    copy(scene, id, context, [PERSON / 2 - across / 2, -3, across, down], [edge, edge, wide, tall]);
    const image = context.getImageData(edge, edge, wide, tall);
    for (let i = 0; i < image.data.length; i += 4) {
      const [red = 0, green = 0, blue = 0] = image.data.subarray(i, i + 3);
      image.data.fill((red * 0.3 + green * 0.59 + blue * 0.11) * 0.85 + 20, i, i + 3);
    }
    context.putImageData(image, edge, edge);
  });
