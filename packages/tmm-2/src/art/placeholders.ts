import type Phaser from "phaser";
import { FINAL_ART, SHEET_KEYS, SHEETS } from "./art.ts";
import type { SheetKey } from "./art.ts";

type Draw = (ctx: CanvasRenderingContext2D, frame: number) => void;

const INK = "#260e14";

function box(ctx: CanvasRenderingContext2D, colour: string, ...rects: Array<Array<number>>): void {
  ctx.fillStyle = colour;
  for (const [x = 0, y = 0, w = 0, h = 0] of rects) {
    ctx.fillRect(x, y, w, h);
  }
}

function disc(ctx: CanvasRenderingContext2D, colour: string, cx: number, cy: number, r: number) {
  ctx.fillStyle = colour;
  for (let y = -r; y < r; y++) {
    const half = Math.round(Math.sqrt(r * r - (y + 0.5) ** 2));
    ctx.fillRect(cx - half, cy + y, half * 2, 1);
  }
}

const COINS = [
  ["#7a3d1d", "#c8743a", "#f0a868"],
  ["#5d6470", "#a9b2bd", "#e6edf2"],
  ["#5d6470", "#bcc5cf", "#ffffff"],
  ["#5d6470", "#c6ced6", "#ffffff"],
];
const COIN_RADIUS = [8, 9, 7, 10];
const BILLS = ["#6fae62", "#7cb56a", "#8abf6e", "#5fa67a", "#6d9fb0", "#7ccf74"];

const money: Draw = (ctx, frame) => {
  if (frame < COINS.length) {
    const [rim, face, shine] = COINS[frame]!;
    const r = COIN_RADIUS[frame]!;
    disc(ctx, INK, 12, 12, r + 1);
    disc(ctx, rim!, 12, 12, r);
    disc(ctx, face!, 12, 12, r - 2);
    box(ctx, rim!, [11, 8, 3, 9], [9, 9, 6, 2], [9, 14, 6, 2]);
    box(ctx, shine!, [7, 7, 3, 2], [6, 9, 2, 3]);
    return;
  }
  const face = BILLS[frame - COINS.length]!;
  box(ctx, INK, [0, 5, 24, 14]);
  box(ctx, "#e4f2cf", [1, 6, 22, 12]);
  box(ctx, face, [2, 7, 20, 10]);
  disc(ctx, "#e4f2cf", 12, 12, 4);
  box(ctx, "#2f5f38", [11, 9, 2, 6], [10, 10, 4, 1], [10, 13, 4, 1], [3, 8, 3, 2], [18, 14, 3, 2]);
};

const trump: Draw = (ctx, frame) => {
  const mood = frame < 4 ? "idle" : frame < 6 ? "grab" : "cheer";
  const step = mood === "idle" ? frame : mood === "grab" ? frame - 4 : frame - 6;
  const bob = [0, 1, 2, 1][step] ?? 0;
  const head = mood === "cheer" ? -bob * 2 : bob;
  const skin = "#e8914a";
  const suit = "#1f2c52";
  box(ctx, INK, [38, 128, 22, 32], [68, 128, 22, 32]);
  box(ctx, "#18213f", [40, 128, 18, 28], [70, 128, 18, 28]);
  box(ctx, INK, [24, 68 + bob, 80, 66 - bob]);
  box(ctx, suit, [26, 70 + bob, 76, 62 - bob]);
  box(ctx, "#2c3d6e", [26, 70 + bob, 10, 62 - bob]);
  box(ctx, "#ffffff", [54, 68 + bob, 20, 30]);
  box(ctx, "#d3202a", [60, 72 + bob, 9, 66 - bob], [58, 72 + bob, 13, 8]);
  box(ctx, "#8f1019", [67, 80 + bob, 2, 56 - bob]);
  const arm = (side: number, up: number): void => {
    const x = side < 0 ? 10 : 100;
    if (up > 0) {
      box(ctx, INK, [x, 74 - up, 18, up + 20]);
      box(ctx, suit, [x + 2, 78 - up, 14, up + 14]);
      box(ctx, INK, [x, 62 - up, 18, 16]);
      box(ctx, skin, [x + 2, 64 - up, 14, 12], [x + (side < 0 ? 12 : 1), 54 - up, 4, 12]);
    } else {
      box(ctx, INK, [x, 72 + bob, 18, 48]);
      box(ctx, suit, [x + 2, 74 + bob, 14, 36]);
      box(ctx, skin, [x + 2, 110 + bob, 14, 9]);
    }
  };
  arm(-1, mood === "cheer" ? 30 + bob * 5 : 0);
  arm(1, mood === "cheer" ? 40 - bob * 5 : mood === "grab" ? 26 - step * 12 : 0);
  box(ctx, INK, [34, 14 + head, 60, 58]);
  box(ctx, skin, [36, 16 + head, 56, 54]);
  box(ctx, "#f7b878", [42, 34 + head, 16, 10], [70, 34 + head, 16, 10]);
  box(ctx, "#c26f30", [36, 62 + head, 56, 8], [60, 42 + head, 8, 10]);
  const squint = mood === "idle" && step === 3;
  box(
    ctx,
    INK,
    [46, squint ? 39 : 36 + head, 9, squint ? 2 : 5],
    [73, squint ? 39 : 36 + head, 9, squint ? 2 : 5],
  );
  box(ctx, "#e6b93c", [44, 30 + head, 13, 3], [71, 30 + head, 13, 3]);
  if (mood === "idle") {
    box(ctx, "#8c3b22", [54, 57 + head, 20, 3], [58, 60 + head, 12, 2]);
  } else {
    box(ctx, INK, [50, 53 + head, 28, 13]);
    box(ctx, "#ffffff", [52, 54 + head, 24, 5]);
    box(ctx, "#b8323a", [54, 61 + head, 20, 4]);
  }
  box(ctx, INK, [28, 2 + head, 72, 22], [26, 12 + head, 12, 26]);
  box(ctx, "#f2c53d", [30, 4 + head, 68, 16], [28, 14 + head, 8, 22], [88, 14 + head, 8, 12]);
  box(ctx, "#ffe58a", [38, 6 + head, 52, 4], [44, 12 + head, 44, 3]);
  box(ctx, "#c9902a", [30, 18 + head, 58, 3]);
};

const teller: Draw = (ctx, frame) => {
  const down = frame * 3;
  box(ctx, INK, [7, 3 + frame, 14, 16], [4, 16, 20, 18]);
  box(ctx, "#ffd9b0", [9, 6 + frame, 10, 11]);
  box(ctx, "#5b3420", [8, 4 + frame, 12, 4]);
  box(ctx, "#2f7d4a", [7, 8 + frame, 14, 3]);
  box(ctx, "#ffffff", [6, 18, 16, 16]);
  box(ctx, "#8d1c2a", [6, 18, 4, 16], [18, 18, 4, 16], [13, 19, 2, 8]);
  box(ctx, INK, [20, 14 + down, 7, 11]);
  box(ctx, "#c98b2c", [22, 15 + down, 3, 5]);
  box(ctx, "#ffd54a", [21, 21 + down, 5, 3]);
};

const tenement: Draw = (ctx) => {
  box(ctx, INK, [1, 3, 18, 21], [3, 0, 5, 4]);
  box(ctx, "#a5503a", [2, 5, 16, 19]);
  box(ctx, "#7f3527", [14, 5, 4, 19]);
  box(ctx, "#d98a5b", [2, 4, 16, 2]);
  box(ctx, "#8a8f96", [4, 1, 3, 3]);
  box(ctx, "#ffe27a", [4, 8, 3, 3], [12, 14, 3, 3]);
  box(ctx, "#3b2530", [9, 8, 3, 3], [4, 14, 3, 3], [8, 19, 4, 5]);
};

const marble: Draw = (ctx) => {
  box(ctx, "#5a1f2b", [0, 0, 64, 64]);
  box(ctx, "#662633", [0, 0, 32, 32], [32, 32, 32, 32]);
  box(ctx, "#7a3440", [0, 0, 32, 1], [0, 0, 1, 32], [32, 32, 32, 1], [32, 32, 1, 32]);
  box(ctx, "#b5812a", [30, 30, 4, 4], [62, 62, 2, 2], [0, 0, 2, 2], [62, 0, 2, 2], [0, 62, 2, 2]);
};

const sea: Draw = (ctx) => {
  box(ctx, "#1f4f7a", [0, 0, 32, 32]);
  box(ctx, "#2a6291", [4, 6, 8, 1], [20, 14, 9, 1], [8, 24, 7, 1]);
  box(ctx, "#3c7cab", [6, 5, 4, 1], [22, 13, 5, 1]);
};

const counter: Draw = (ctx) => {
  box(ctx, INK, [0, 0, 32, 16]);
  box(ctx, "#ffd54a", [0, 1, 32, 2]);
  box(ctx, "#a8690f", [0, 3, 32, 1]);
  box(ctx, "#e9e1d3", [0, 4, 32, 12]);
  box(ctx, "#c8bba8", [5, 6, 9, 1], [18, 10, 11, 1], [31, 4, 1, 12]);
};

const panel: Draw = (ctx) => {
  box(ctx, INK, [0, 0, 24, 24]);
  box(ctx, "#a8690f", [1, 1, 22, 22]);
  box(ctx, "#ffd54a", [1, 1, 21, 21]);
  box(ctx, "#fff3b0", [2, 2, 19, 1], [2, 2, 1, 19]);
  box(ctx, "#a8690f", [4, 4, 16, 16]);
  box(ctx, "#3a1420", [5, 5, 14, 14]);
};

const BUTTONS = [
  ["#8a5a10", "#f0b52e", "#fff0a0", "#c4861c"],
  ["#a8690f", "#ffd054", "#ffffff", "#dc9e2a"],
  ["#4a3a3c", "#7d6a68", "#978380", "#62504f"],
];
const button: Draw = (ctx, frame) => {
  const [edge, face, shine, shade] = BUTTONS[frame]!;
  box(ctx, INK, [0, 1, 24, 22], [1, 0, 22, 24]);
  box(ctx, edge!, [1, 2, 22, 21]);
  box(ctx, face!, [1, 1, 22, 18]);
  box(ctx, shade!, [2, 16, 20, 3]);
  box(ctx, shine!, [2, 2, 20, 1], [2, 2, 1, 14]);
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

const DRAW: Record<SheetKey, Draw> = {
  money,
  trump,
  teller,
  tenement,
  marble,
  sea,
  counter,
  panel,
  button,
  toggles,
};

export function drawPlaceholders(scene: Phaser.Scene): void {
  for (const key of SHEET_KEYS) {
    if (FINAL_ART.includes(key)) {
      continue;
    }
    const { width, height, frames } = SHEETS[key];
    const texture = scene.textures.createCanvas(key, width * frames, height)!;
    for (let frame = 0; frame < frames; frame++) {
      texture.context.save();
      texture.context.translate(frame * width, 0);
      DRAW[key](texture.context, frame);
      texture.context.restore();
      texture.add(frame, 0, frame * width, 0, width, height);
    }
    texture.refresh();
  }
}
