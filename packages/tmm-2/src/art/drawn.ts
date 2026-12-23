import type Phaser from "phaser";

type Draw = (ctx: CanvasRenderingContext2D, frame: number) => void;

const INK = "#260e14";

function box(ctx: CanvasRenderingContext2D, colour: string, ...rects: Array<Array<number>>): void {
  ctx.fillStyle = colour;
  for (const [x = 0, y = 0, w = 0, h = 0] of rects) {
    ctx.fillRect(x, y, w, h);
  }
}

/** Thin gold rims for marble buttons: ready, hovered, too expensive. The middle stays clear. */
const RIMS = [
  ["#fff3b0", "#e8b43a", "#8a5310"],
  ["#ffffff", "#ffd75e", "#a8690f"],
  ["#c9b9a0", "#9a8668", "#5a4a40"],
];
const button: Draw = (ctx, frame) => {
  const [light, gold, dark] = RIMS[frame]!;
  box(ctx, INK, [0, 0, 24, 24]);
  box(ctx, gold!, [1, 1, 22, 21]);
  box(ctx, light!, [1, 1, 22, 1], [1, 1, 1, 20]);
  box(ctx, dark!, [1, 20, 22, 3], [22, 2, 1, 20]);
  box(ctx, dark!, [3, 3, 18, 17]);
  ctx.clearRect(4, 4, 16, 15);
  box(ctx, light!, [4, 18, 16, 1]);
};

const toggles: Draw = (ctx, frame) => {
  box(ctx, INK, [0, 0, 16, 16]);
  box(ctx, frame % 2 ? "#6b4a4a" : "#ffd54a", [1, 1, 14, 14]);
  if (frame < 2) {
    box(ctx, INK, [3, 6, 3, 4], [6, 4, 2, 8], [10, 5, 1, 6], [12, 4, 1, 8]);
  } else {
    box(ctx, INK, [5, 3, 7, 2], [5, 3, 2, 9], [10, 3, 2, 8], [3, 10, 4, 3], [8, 9, 4, 3]);
  }
  if (frame % 2) {
    box(ctx, "#ff5a4a", ...Array.from({ length: 12 }, (_, i) => [2 + i, 2 + i, 2, 2]));
  }
};

/** A tileable gold lip and shadow that sits on the marble of the Cabinet counter. */
const lip: Draw = (ctx) => {
  box(ctx, INK, [0, 0, 32, 1], [0, 6, 32, 1]);
  box(ctx, "#fff3b0", [0, 1, 32, 1]);
  box(ctx, "#e8b43a", [0, 2, 32, 2]);
  box(ctx, "#8a5310", [0, 4, 32, 2], [6, 2, 1, 2], [22, 2, 1, 2]);
};

/** A bead of sweat. */
const sweat: Draw = (ctx) => {
  box(ctx, "#2a5a9a", [1, 0, 2, 1], [0, 2, 4, 3], [1, 5, 2, 1], [1, 1, 2, 1]);
  box(ctx, "#9fe4ff", [1, 1, 2, 4]);
  box(ctx, "#ffffff", [1, 2, 1, 2]);
};

/** Press microphones, for someone who has decided to talk. */
const mics: Draw = (ctx) => {
  for (const [x, y, colour] of [
    [3, 5, "#c4141f"],
    [15, 1, "#2a5a9a"],
    [27, 4, "#e8a724"],
  ] as const) {
    box(ctx, INK, [x, y, 9, 11], [x + 2, y + 11, 5, 24 - y]);
    box(ctx, "#8d8d99", [x + 1, y + 1, 7, 5]);
    box(ctx, "#d9d9e2", [x + 2, y + 1, 2, 4], [x + 5, y + 2, 1, 2]);
    box(ctx, colour, [x + 1, y + 6, 7, 4]);
    box(ctx, "#5a5a66", [x + 3, y + 11, 3, 24 - y]);
  }
};

const DRAWN = {
  sweat: { width: 4, height: 6, frames: 1, draw: sweat },
  mics: { width: 39, height: 28, frames: 1, draw: mics },
  button: { width: 24, height: 24, frames: 3, draw: button },
  toggles: { width: 16, height: 16, frames: 4, draw: toggles },
  lip: { width: 32, height: 7, frames: 1, draw: lip },
};

/** Small interface pieces that have to meet the pixel grid exactly, so they are drawn in code. */
export function drawInterface(scene: Phaser.Scene): void {
  for (const [key, { width, height, frames, draw }] of Object.entries(DRAWN)) {
    const texture = scene.textures.createCanvas(key, width * frames, height)!;
    for (let frame = 0; frame < frames; frame++) {
      texture.context.save();
      texture.context.translate(frame * width, 0);
      draw(texture.context, frame);
      texture.context.restore();
      texture.add(frame, 0, frame * width, 0, width, height);
    }
    texture.refresh();
  }
}
