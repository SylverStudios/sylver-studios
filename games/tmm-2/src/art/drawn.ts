import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import { roomKey } from "./art.ts";
import {
  CARD_CORNER,
  cardKey,
  cashKey,
  counterKey,
  dockKey,
  lipKey,
  look,
  stockKey,
} from "./looks.ts";
import type { Look, Metal, Stuff } from "./looks.ts";

type Draw = (ctx: CanvasRenderingContext2D, frame: number) => void;

const INK = "#260e14";

function box(ctx: CanvasRenderingContext2D, color: string, ...rects: Array<Array<number>>): void {
  ctx.fillStyle = color;
  for (const [x = 0, y = 0, w = 0, h = 0] of rects) {
    ctx.fillRect(x, y, w, h);
  }
}

/** Sound, music, achievements, statistics, settings, what's new and RECEIPTS, each followed by itself switched off. */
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
  [
    [2, 3, 10, 1],
    [2, 4, 1, 9],
    [11, 4, 1, 8],
    [13, 6, 1, 6],
    [2, 12, 11, 1],
    [4, 5, 6, 2],
    [4, 8, 2, 3],
    [7, 8, 3, 1],
    [7, 10, 3, 1],
  ],
  [
    [3, 2, 10, 1],
    [3, 3, 1, 11],
    [12, 3, 1, 11],
    [4, 12, 1, 1],
    [5, 11, 1, 1],
    [6, 12, 1, 1],
    [7, 13, 2, 1],
    [9, 12, 1, 1],
    [10, 11, 1, 1],
    [11, 12, 1, 1],
    [5, 4, 6, 1],
    [5, 6, 3, 1],
    [10, 6, 1, 1],
    [5, 8, 3, 1],
    [10, 8, 1, 1],
  ],
];
const dock = (ctx: CanvasRenderingContext2D, frame: number, lit: string): void => {
  const off = frame % 2 === 1;
  const plate = off ? "#6b4a4a" : lit;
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
  const disc = (radius: number, color: string): void => {
    ctx.fillStyle = color;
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

/** A tileable lip and shadow that sits on the counter in front of his cronies. */
const lip = (ctx: CanvasRenderingContext2D, { light, middle, dark }: Metal): void => {
  box(ctx, INK, [0, 0, 32, 1], [0, 6, 32, 1]);
  box(ctx, light, [0, 1, 32, 1]);
  box(ctx, middle, [0, 2, 32, 2]);
  box(ctx, dark, [0, 4, 32, 2], [6, 2, 1, 2], [22, 2, 1, 2]);
};

/** A dollar bill, small enough to stand in a line of print. */
const bill: Draw = (ctx) => {
  box(ctx, INK, [0, 0, 17, 10]);
  box(ctx, "#2f7a3a", [1, 1, 15, 8]);
  box(ctx, "#a8dc92", [2, 2, 13, 6]);
  box(ctx, "#2f7a3a", [2, 2, 1, 1], [14, 2, 1, 1], [2, 7, 1, 1], [14, 7, 1, 1], [6, 3, 5, 5]);
  box(ctx, "#ffd54a", [6, 2, 6, 2], [6, 4, 2, 1]);
  box(ctx, "#dff5cc", [8, 4, 2, 3]);
};

/** What he makes: bills on top of bills, and more of them all the time. */
const income: Draw = (ctx) => {
  for (const [x, y] of [
    [4, 0],
    [2, 3],
    [0, 6],
  ] as const) {
    box(ctx, INK, [x, y, 13, 8]);
    box(ctx, "#2f7a3a", [x + 1, y + 1, 11, 6]);
    box(ctx, "#a8dc92", [x + 2, y + 2, 9, 4]);
    box(ctx, "#2f7a3a", [x + 5, y + 2, 3, 4]);
    box(ctx, "#ffd54a", [x + 5, y + 2, 3, 1]);
  }
};

/** What he sells has a price tag on it. */
const tag: Draw = (ctx) => {
  box(ctx, INK, [5, 0, 12, 14], [3, 2, 2, 10], [1, 4, 2, 6], [0, 5, 1, 4]);
  box(ctx, "#ffd54a", [5, 1, 11, 12], [3, 3, 2, 8], [1, 5, 2, 4]);
  box(ctx, "#a8690f", [5, 12, 11, 1], [15, 1, 1, 12]);
  box(ctx, INK, [3, 6, 2, 2]);
  box(ctx, "#7a0d16", [8, 3, 5, 1], [7, 4, 2, 2], [8, 6, 4, 1], [11, 7, 2, 2], [7, 9, 5, 1]);
  box(ctx, "#7a0d16", [10, 2, 1, 9]);
};

/** How long something lasts. */
const timer: Draw = (ctx) => {
  box(ctx, INK, [3, 0, 5, 11], [1, 1, 9, 9], [0, 3, 11, 5]);
  box(ctx, "#fff6c8", [3, 1, 5, 9], [2, 2, 7, 7], [1, 3, 9, 5]);
  box(ctx, INK, [5, 2, 1, 4], [5, 5, 3, 1]);
};

/** Signed and sealed: this happens in any case. */
const sure: Draw = (ctx) => {
  box(ctx, INK, [0, 0, 15, 14]);
  box(ctx, "#ffd54a", [1, 1, 13, 12]);
  box(ctx, "#a8690f", [1, 12, 13, 1]);
  box(ctx, INK, [3, 6, 2, 3], [5, 8, 2, 3], [7, 6, 2, 3], [9, 4, 2, 3], [11, 2, 1, 3]);
};

/** Press microphones, for somebody who has decided to talk. */
const mics: Draw = (ctx) => {
  for (const [x, y, color] of [
    [3, 5, "#c4141f"],
    [15, 1, "#2a5a9a"],
    [27, 4, "#e8a724"],
  ] as const) {
    box(ctx, INK, [x, y, 9, 11], [x + 2, y + 11, 5, 24 - y]);
    box(ctx, "#8d8d99", [x + 1, y + 1, 7, 5]);
    box(ctx, "#d9d9e2", [x + 2, y + 1, 2, 4], [x + 5, y + 2, 1, 2]);
    box(ctx, color, [x + 1, y + 6, 7, 4]);
    box(ctx, "#5a5a66", [x + 3, y + 11, 3, 24 - y]);
  }
};

/** A bead of sweat. */
const sweat: Draw = (ctx) => {
  box(ctx, "#2a5a9a", [1, 0, 2, 1], [0, 2, 4, 3], [1, 5, 2, 1], [1, 1, 2, 1]);
  box(ctx, "#9fe4ff", [1, 1, 2, 4]);
  box(ctx, "#ffffff", [1, 2, 1, 2]);
};

/** Gilt leaves in the corners of a card. */
const LEAVES = [
  [0, 0, 9, 2],
  [0, 0, 2, 9],
  [3, 3, 5, 1],
  [3, 3, 1, 5],
  [8, 2, 2, 2],
  [2, 8, 2, 2],
  [5, 5, 2, 2],
];

/**
 * The rim of a card, with a colored band along its foot: ready, pointed at, too expensive. The
 * middle stays clear for what it is made of.
 */
function card(ctx: CanvasRenderingContext2D, frame: number, { card: made }: Look): void {
  const { rim, thick, band, scrolls, rubies } = made;
  const size = CARD_CORNER * 2 + 4;
  const { light, middle, dark } =
    frame === 2 ? { light: "#c9b9a0", middle: "#9a8668", dark: "#5a4a40" } : rim;
  const edge = (inset: number, top: string, foot: string): void => {
    const long = size - inset * 2;
    box(ctx, top, [inset, inset, long, 1], [inset, inset, 1, long]);
    const far = size - 1 - inset;
    box(ctx, foot, [inset, far, long, 1], [far, inset, 1, long]);
  };
  box(ctx, frame === 2 ? "#7a6a5c" : band, [thick + 1, size - thick - 4, size - thick * 2 - 2, 3]);
  if (thick === 0) {
    edge(0, middle, dark);
  } else {
    edge(0, INK, INK);
    for (let i = 1; i <= thick; i++) {
      const [first, last] = [i === 1, i === thick];
      edge(i, first ? light : last ? dark : middle, first ? dark : last ? light : middle);
    }
  }
  if (frame === 1) {
    edge(Math.min(1, thick), "#ffffff", "#ffffff");
  }
  if (scrolls) {
    for (const [across, down] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, frame * size, 0);
      ctx.translate(across < 0 ? size : 0, down < 0 ? size : 0);
      ctx.scale(across, down);
      box(ctx, dark, ...LEAVES.map(([x = 0, y = 0, w = 0, h = 0]) => [x + 3, y + 3, w, h]));
      box(ctx, light, ...LEAVES.map(([x = 0, y = 0, w = 0, h = 0]) => [x + 2, y + 2, w, h]));
      ctx.restore();
    }
  }
  if (rubies) {
    const far = size - 7;
    for (const [x, y] of [
      [6, 6],
      [far, 6],
      [6, far],
      [far, far],
    ] as const) {
      ruby(ctx, x, y);
    }
  }
}

/** A cut stone in a gold setting. */
function ruby(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  for (let down = -3; down <= 3; down++) {
    const half = 3 - Math.abs(down);
    box(ctx, "#8a5310", [x - half, y + down, half * 2 + 1, 1]);
    if (half > 0) {
      const red = down < 0 ? "#f0405a" : "#b0101e";
      box(ctx, red, [x - half + 1, y + down, half * 2 - 1, 1]);
    }
  }
  box(ctx, "#ffd0d8", [x - 1, y - 1, 1, 1]);
}

/** The same scatter every time. */
function scatter(count: number, put: (random: () => number) => void): void {
  let dice = 7;
  const random = (): number => {
    dice = (dice * 16_807) % 2_147_483_647;
    return (dice % 65_536) / 65_536;
  };
  for (let i = 0; i < count; i++) {
    put(random);
  }
}

/** Paints a tile of what something is made of. */
function fill(ctx: CanvasRenderingContext2D, stuff: Stuff, marble: CanvasImageSource): void {
  const { width, height } = ctx.canvas;
  const flecks = (colors: ReadonlyArray<string>, share: number, longest: number): void =>
    scatter(width * height * share, (random) => {
      const color = colors[Math.floor(random() * colors.length)]!;
      const long = 1 + Math.floor(random() * longest);
      box(ctx, color, [Math.floor(random() * width), Math.floor(random() * height), long, 1]);
    });
  switch (stuff.kind) {
    case "paper":
      box(ctx, stuff.base, [0, 0, width, height]);
      flecks(stuff.flecks, 0.05, 2);
      break;
    case "stripes":
      box(ctx, stuff.base, [0, 0, width, height]);
      for (let x = 2; x < width; x += 10) {
        box(ctx, stuff.stripe, [x, 0, 4, height]);
      }
      break;
    case "wood":
      box(ctx, stuff.base, [0, 0, width, height]);
      for (let y = 0; y < height; y++) {
        const grain = Math.sin(y * 1.3) + Math.sin(y * 0.37 + 2);
        if (Math.abs(grain) > 1) {
          box(ctx, grain > 0 ? stuff.dark : stuff.light, [0, y, width, 1]);
        }
      }
      flecks([stuff.dark, stuff.light], 0.012, 14);
      break;
    case "gilt":
      box(ctx, stuff.base, [0, 0, width, height]);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x += 2) {
          const wave = Math.sin(((x + y * 2) / 80) * Math.PI * 2);
          if (Math.abs(wave) > 0.55 + ((x / 2 + y) % 2) * 0.25) {
            box(ctx, wave > 0 ? stuff.gleam : stuff.shade, [x, y, 2, 1]);
          }
        }
      }
      break;
    case "marble":
      ctx.drawImage(marble, 0, 0);
      ctx.globalAlpha = stuff.share;
      box(ctx, stuff.veil, [0, 0, width, height]);
      ctx.globalAlpha = 1;
  }
}

/** The big number in another ink. The font keeps its shape. */
function reprint(scene: Phaser.Scene, key: string, ramp: ReadonlyArray<string>): void {
  const source = scene.textures.get("cash").getSourceImage();
  const fonts = scene.cache.bitmapFont;
  if (!("nodeName" in source) || fonts.exists(key)) {
    return;
  }
  const texture = scene.textures.createCanvas(key, source.width, source.height)!;
  const { context } = texture;
  context.drawImage(source, 0, 0);
  const print = context.getImageData(0, 0, source.width, source.height);
  const inks = ramp.map((ink) => [1, 3, 5].map((at) => Number.parseInt(ink.slice(at, at + 2), 16)));
  for (let i = 0; i < print.data.length; i += 4) {
    const [red = 0, green = 0, blue = 0] = print.data.subarray(i, i + 3);
    const light = (red * 0.3 + green * 0.59 + blue * 0.11) / 256;
    print.data.set(inks[Math.floor(light * inks.length)]!, i);
  }
  context.putImageData(print, 0, 0);
  texture.refresh();
  fonts.add(key, { ...fonts.get("cash"), texture: key });
}

/** The panels of each era, plain at first and gaudier every time. */
export function drawLooks(scene: Phaser.Scene, eras: ReadonlyArray<EraId>): void {
  const marble = scene.textures.get("marble").getSourceImage();
  if (!("nodeName" in marble)) {
    return;
  }
  const sheet = (key: string, width: number, height: number, frames: number, draw: Draw): void => {
    if (scene.textures.exists(key)) {
      return;
    }
    const texture = scene.textures.createCanvas(key, width * frames, height)!;
    for (let frame = 0; frame < frames; frame++) {
      texture.context.save();
      texture.context.translate(frame * width, 0);
      draw(texture.context, frame);
      texture.context.restore();
      if (frames > 1) {
        texture.add(frame, 0, frame * width, 0, width, height);
      }
    }
    texture.refresh();
  };
  const side = CARD_CORNER * 2 + 4;
  for (const id of eras) {
    const made = look(id);
    const tile = (stuff: Stuff): [number, number] =>
      stuff.kind === "marble" ? [marble.width, marble.height] : [160, 120];
    sheet(stockKey(id), ...tile(made.card.stock), 1, (ctx) => fill(ctx, made.card.stock, marble));
    sheet(counterKey(id), ...tile(made.counter.stuff), 1, (ctx) =>
      fill(ctx, made.counter.stuff, marble),
    );
    sheet(cardKey(id), side, side, 3, (ctx, frame) => card(ctx, frame, made));
    sheet(lipKey(id), 32, 7, 1, (ctx) => lip(ctx, made.counter.lip));
    sheet(dockKey(id), 16, 16, DOCK.length * 2, (ctx, frame) => dock(ctx, frame, made.dock));
    if (made.cash) {
      reprint(scene, cashKey(id), made.cash);
    }
  }
}

const DRAWN = {
  bill: { width: 17, height: 10, frames: 1, draw: bill },
  income: { width: 17, height: 14, frames: 1, draw: income },
  tag: { width: 17, height: 14, frames: 1, draw: tag },
  timer: { width: 11, height: 11, frames: 1, draw: timer },
  sure: { width: 15, height: 14, frames: 1, draw: sure },
  mics: { width: 39, height: 28, frames: 1, draw: mics },
  sweat: { width: 4, height: 6, frames: 1, draw: sweat },
  seal: { width: 42, height: 44, frames: 1, draw: seal },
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

/** Pictures put together from other pictures. */
export function composeArt(scene: Phaser.Scene, eras: ReadonlyArray<EraId>): void {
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
  for (const id of eras.filter((era) => !("parts" in look(era).room))) {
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
}
