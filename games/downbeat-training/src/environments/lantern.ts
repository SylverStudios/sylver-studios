/**
 * The night yard: a paper lantern that hops from foot to foot on the beat, under a moon. It is here to
 * show that a place is only its configuration and art, and is not in the menu.
 */
import { canvas } from "../art.ts";
import { rect } from "../draw.ts";
import type { Environment, Scene } from "../environment.ts";
import { NIGHT_YARD } from "./songs.ts";

const SKY = ["#070920", "#0b0f2c", "#111638", "#181e45", "#212852"];

/** A filled circle in whole pixels. */
function disc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  colour: string,
  alpha = 1,
) {
  for (let row = -radius; row <= radius; row++) {
    const half = Math.floor(Math.sqrt(radius * radius - row * row));
    rect(ctx, x - half, y + row, half * 2 + 1, 1, colour, alpha);
  }
}

const moon = ({ ground, top, width, zoom }: Scene) => ({
  x: Math.round(width * 0.76),
  y: Math.round(Math.max(top + 14 * zoom, ground - 92 * zoom)),
});

/** 36 x 56, feet at the bottom middle. */
function makeLantern() {
  const { node, ctx } = canvas(36, 56);
  const fill = (x: number, y: number, w: number, h: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  };
  // Two short legs.
  for (const x of [12, 20]) {
    fill(x, 45, 4, 10, "#120d1f");
    fill(x + 1, 45, 2, 9, "#7a4416");
    fill(x - 1, 54, 6, 2, "#120d1f");
  }
  // The paper, lit from inside.
  const widths = [6, 8, 10, 11, 12, 12, 12, 12, 12, 11, 10, 8, 6];
  widths.forEach((half, i) => {
    const y = 9 + i * 3;
    fill(18 - half - 1, y, half * 2 + 2, 3, "#120d1f");
    fill(18 - half, y, half * 2, 3, "#d9414d");
    fill(18 - Math.floor(half * 0.6), y, Math.floor(half * 1.2), 3, "#ff8561");
    fill(18 - Math.floor(half * 0.25), y, Math.floor(half * 0.5), 3, "#ffc27a");
    fill(18 - half, y + 2, half * 2, 1, "#8f2f42");
  });
  for (const y of [6, 48]) {
    fill(9, y, 18, 4, "#120d1f");
    fill(10, y + 1, 16, 2, "#f5b835");
  }
  fill(16, 0, 4, 6, "#120d1f");
  fill(17, 1, 2, 5, "#f5b835");
  // A face, pleased to be hit.
  for (const x of [11, 22]) {
    fill(x, 23, 3, 1, "#120d1f");
    fill(x - 1, 24, 1, 1, "#120d1f");
    fill(x + 3, 24, 1, 1, "#120d1f");
  }
  fill(15, 30, 6, 1, "#120d1f");
  fill(16, 31, 4, 1, "#120d1f");
  return node;
}

let lantern: HTMLCanvasElement | null = null;

export const LANTERN: Environment = {
  id: "lantern",
  song: NIGHT_YARD,
  tempos: [72, 92, 108],
  backdrop(ctx, layout, scene) {
    const { ground, width, zoom } = scene;
    const horizon = ground - 26 * zoom;
    const band = Math.ceil(horizon / SKY.length);
    SKY.forEach((colour, i) => rect(ctx, -8, i * band, width + 16, band, colour));
    for (let i = 0; i < 40; i++) {
      const x = (i * 97 + 13) % width;
      const y = (i * 53 + 7) % Math.max(1, horizon - 20 * zoom);
      rect(ctx, x, y, 1, 1, "#c9d4ee", i % 3 ? 0.35 : 0.8);
    }
    const { x, y } = moon(scene);
    disc(ctx, x, y, 14 * zoom, "#f7efd8", 0.08);
    disc(ctx, x, y, 10 * zoom, "#f7efd8");
    disc(ctx, x + 4 * zoom, y - 3 * zoom, 8 * zoom, "#dcd3c0", 0.6);
    // Far roofs.
    for (let i = 0; i * 34 * zoom < width + 34 * zoom; i++) {
      const left = i * 34 * zoom - 6;
      const high = (10 + ((i * 7) % 11)) * zoom;
      for (let row = 0; row < 8; row++) {
        rect(
          ctx,
          left + (8 - row) * zoom,
          horizon - high - (8 - row),
          (18 + row * 2) * zoom,
          1,
          "#0a0b1e",
        );
      }
      rect(ctx, left + 6 * zoom, horizon - high, 22 * zoom, high, "#0a0b1e");
      rect(ctx, left + 14 * zoom, horizon - high + 4 * zoom, 3 * zoom, 3 * zoom, "#f5b835", 0.5);
    }
    // Boards.
    rect(ctx, -8, horizon, width + 16, layout.height - horizon, "#2a2440");
    for (let row = horizon + 5 * zoom, i = 0; row < layout.height; row += 9 * zoom, i++) {
      rect(ctx, -8, row, width + 16, 1, "#181430");
      for (let left = (i % 2) * 24 * zoom; left < width; left += 48 * zoom) {
        rect(ctx, left, row - 8 * zoom, 1, 8 * zoom, "#181430");
      }
    }
  },
  target: {
    picture: () => (lantern ??= makeLantern()),
    middle: 30,
    bits: ["#ff8561", "#ffe680"],
    give: 0.6,
    path: [
      [0, 0],
      [5, -7],
      [-5, 0],
      [-11, -7],
    ],
    hop: 7,
  },
  events: [
    {
      every: 4,
      on: 0,
      // The moon rings at the top of each bar.
      draw(ctx, p, scene) {
        const { x, y } = moon(scene);
        const radius = Math.round((11 + p * 14) * scene.zoom);
        for (let i = 0; i < 32; i++) {
          const angle = (i / 32) * Math.PI * 2;
          const px = x + Math.cos(angle) * radius;
          const py = y + Math.sin(angle) * radius;
          rect(ctx, px, py, scene.zoom, scene.zoom, "#f7efd8", 0.6 * (1 - p));
        }
      },
    },
  ],
  lights: {
    dark: "#03040f",
    floor: "#3cc7b2",
    beams: ["#5aa9ff", "#c58cff", "#3cc7b2", "#8776b8"],
    motes: "#b8ff9a",
  },
};
