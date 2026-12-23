import type Phaser from "phaser";
import { PROPERTIES } from "../economy/balance.ts";
import { ERAS } from "../economy/eras.ts";
import { roomKey, shopArt, upgradeArt } from "./art.ts";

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

/** Sound, music, achievements, statistics and settings, each followed by itself switched off. */
const DOCK: ReadonlyArray<Array<Array<number>>> = [
  [
    [3, 6, 3, 4],
    [6, 4, 2, 8],
    [10, 5, 1, 6],
    [12, 4, 1, 8],
  ],
  [
    [5, 3, 7, 2],
    [5, 3, 2, 9],
    [10, 3, 2, 8],
    [3, 10, 4, 3],
    [8, 9, 4, 3],
  ],
  [
    [5, 3, 6, 5],
    [3, 4, 1, 3],
    [12, 4, 1, 3],
    [3, 3, 10, 1],
    [4, 6, 8, 1],
    [6, 8, 4, 1],
    [7, 9, 2, 2],
    [5, 11, 6, 2],
  ],
  [
    [3, 9, 2, 4],
    [6, 6, 2, 7],
    [9, 8, 2, 5],
    [12, 3, 2, 10],
  ],
  [
    [7, 2, 2, 12],
    [2, 7, 12, 2],
    [4, 4, 8, 8],
    [3, 3, 2, 2],
    [11, 3, 2, 2],
    [3, 11, 2, 2],
    [11, 11, 2, 2],
  ],
];
const dock: Draw = (ctx, frame) => {
  const off = frame % 2 === 1;
  const plate = off ? "#6b4a4a" : "#ffd54a";
  const icon = Math.floor(frame / 2);
  box(ctx, INK, [0, 0, 16, 16]);
  box(ctx, plate, [1, 1, 14, 14]);
  box(ctx, INK, ...DOCK[icon]!);
  if (icon === 4) {
    box(ctx, plate, [6, 6, 4, 4]);
  }
  if (off) {
    box(ctx, "#ff5a4a", ...Array.from({ length: 12 }, (_, i) => [2 + i, 2 + i, 2, 2]));
  }
};

/** A gold seal with a star and ribbons, for the purchase that ends an era. */
const seal: Draw = (ctx) => {
  box(ctx, "#7a0d16", [10, 26, 8, 16], [24, 26, 8, 16]);
  box(ctx, "#c4141f", [11, 26, 5, 14], [26, 26, 5, 14]);
  const disc = (radius: number, colour: string): void => {
    ctx.fillStyle = colour;
    for (let y = -radius; y <= radius; y++) {
      const half = Math.round(Math.sqrt(radius ** 2 - y ** 2));
      ctx.fillRect(21 - half, 17 + y, half * 2, 1);
    }
  };
  disc(17, INK);
  disc(16, "#a8690f");
  disc(15, "#ffd54a");
  disc(12, "#c4841a");
  disc(11, "#e8b43a");
  ctx.fillStyle = "#fff3b0";
  for (let y = -9; y <= 9; y++) {
    for (let x = -9; x <= 9; x++) {
      const angle = Math.atan2(x, -y);
      const fifth = Math.PI / 5;
      const point = Math.abs((((angle % (2 * fifth)) + 2 * fifth) % (2 * fifth)) - fifth) / fifth;
      if (Math.hypot(x, y) < 3.6 + 5.6 * point ** 1.6) {
        ctx.fillRect(21 + x, 17 + y, 1, 1);
      }
    }
  }
  box(ctx, "#fff3b0", [12, 6, 4, 1], [9, 9, 2, 3]);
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
  dock: { width: 16, height: 16, frames: 10, draw: dock },
  seal: { width: 42, height: 44, frames: 1, draw: seal },
  lip: { width: 32, height: 7, frames: 1, draw: lip },
};

/** Small interface pieces that have to meet the pixel grid exactly, so they are drawn in code. */
export function drawInterface(scene: Phaser.Scene): void {
  for (const [key, { width, height, frames, draw }] of Object.entries(DRAWN)) {
    if (scene.textures.exists(key)) {
      continue;
    }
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

/** The room as a tile that meets its own reflection, so it covers any screen without a seam. */
export const wallpaper = (room: string): string => `${room}-tile`;

/** A fat green arrow, for whatever is about to get better. */
const ARROW = [
  [6, 0, 4, 2],
  [4, 2, 8, 2],
  [2, 4, 12, 2],
  [0, 6, 16, 2],
  [5, 8, 6, 8],
];

/** Pictures put together from other pictures. */
export function composeArt(scene: Phaser.Scene): void {
  const canvas = (
    key: string,
    from: string,
    paint: (ctx: CanvasRenderingContext2D, source: CanvasImageSource) => void,
    scale = 1,
  ): void => {
    const source = scene.textures.get(from).getSourceImage();
    if (scene.textures.exists(key) || !("nodeName" in source)) {
      return;
    }
    const texture = scene.textures.createCanvas(key, source.width * scale, source.height * scale)!;
    paint(texture.context, source);
    texture.refresh();
  };
  for (const { id } of ERAS) {
    canvas(
      wallpaper(roomKey(id)),
      roomKey(id),
      (ctx, source) => {
        const { width, height } = ctx.canvas;
        for (const [x, y] of [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ] as const) {
          ctx.setTransform(x, 0, 0, y, x < 0 ? width : 0, y < 0 ? height : 0);
          ctx.drawImage(source, 0, 0);
        }
      },
      2,
    );
  }
  for (const { id } of Object.values(PROPERTIES)) {
    canvas(upgradeArt(id), shopArt(id), (ctx, source) => {
      ctx.drawImage(source, 0, 0);
      const left = ctx.canvas.width - 17;
      const top = ctx.canvas.height - 18;
      for (const [grow, colour] of [
        [1, INK],
        [0, "#5adf5a"],
      ] as const) {
        const rects = ARROW.map(([x = 0, y = 0, w = 0, h = 0]) => [
          left + x - grow,
          top + y - grow,
          w + grow * 2,
          h + grow * 2,
        ]);
        box(ctx, colour, ...rects);
      }
      box(
        ctx,
        "#d8ffc8",
        [left + 7, top + 1, 1, 3],
        [left + 5, top + 3, 1, 2],
        [left + 6, top + 8, 1, 7],
      );
    });
  }
}
