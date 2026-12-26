/** The training yard: the main game's foundry and a straw dummy. */
import { canvas, frameAt, sprite } from "../art.ts";
import type { PageName } from "../art.ts";
import { rect } from "../draw.ts";
import type { Environment } from "../environment.ts";
import { YARD } from "./songs.ts";

type Test = (x: number, y: number) => boolean;
const box =
  (left: number, top: number, w: number, h: number): Test =>
  (x, y) =>
    x >= left && x < left + w && y >= top && y < top + h;
const oval =
  (cx: number, cy: number, rx: number, ry: number): Test =>
  (x, y) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/**
 * A straw training dummy: sack, target, button eyes and a dented bucket. 36 x 56, feet at the
 * bottom middle.
 */
function makeDummy() {
  const { node, ctx } = canvas(36, 56);
  /** A shape with a one pixel outline, lit from the left. */
  const shape = (test: Test, light: string, face: string, shade: string) => {
    for (let y = 0; y < 56; y++) {
      for (let x = 0; x < 36; x++) {
        if (test(x, y)) {
          const edge = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => !test(x + dx, y + dy));
          ctx.fillStyle = edge
            ? "#120d1f"
            : !test(x - 3, y)
              ? light
              : !test(x + 4, y + 1)
                ? shade
                : face;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  };
  const wood = ["#a8683a", "#7a4416", "#4a2c1c"] as const;
  const sack = ["#e8c48a", "#c9985c", "#8c5a38"] as const;
  shape(box(15, 34, 6, 22), ...wood);
  shape(box(8, 51, 20, 5), ...wood);
  shape(box(1, 24, 34, 4), ...wood);
  const straw = (cx: number, cy: number, side: number) => {
    ctx.fillStyle = "#f5b835";
    for (const [dx, dy] of [
      [0, -3],
      [1, -2],
      [2, 0],
      [1, 2],
      [0, 3],
      [2, -4],
      [2, 4],
    ]) {
      ctx.fillRect(cx + dx * side, cy + dy, 2, 1);
    }
  };
  straw(2, 25, -1);
  straw(33, 25, 1);
  shape(oval(17.5, 31, 10.5, 12), ...sack);
  shape(box(9, 40, 18, 3), "#8c5a38", "#7a4416", "#4a2c1c");
  for (const [radius, colour] of [
    [6, "#f7efd8"],
    [4, "#d9414d"],
    [2, "#f7efd8"],
  ] as const) {
    ctx.fillStyle = colour;
    for (let y = -radius; y <= radius; y++) {
      const half = Math.floor(Math.sqrt(radius * radius - y * y));
      ctx.fillRect(17 - half, 30 + y, half * 2 + 1, 1);
    }
  }
  shape(oval(17.5, 13, 8.5, 8), ...sack);
  ctx.fillStyle = "#120d1f";
  for (const cx of [14, 21]) {
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(cx + i, 13 + i, 1, 1);
      ctx.fillRect(cx - i, 13 + i, 1, 1);
    }
  }
  ctx.fillRect(14, 17, 8, 1);
  for (const x of [15, 18, 21]) {
    ctx.fillRect(x, 16, 1, 3);
  }
  shape(box(10, 1, 16, 8), "#c9d4ee", "#8776b8", "#414a74");
  shape(box(8, 8, 20, 3), "#c9d4ee", "#8776b8", "#414a74");
  return node;
}

let dummy: HTMLCanvasElement | null = null;

export const DUMMY: Environment = {
  id: "dummy",
  song: YARD,
  tempos: [80, 96, 116],
  backdrop(ctx, layout, { zoom, ground, width }) {
    const kind: PageName = layout.portrait ? "foundry.tall" : "foundry.wide";
    const cx = Math.round(layout.stage.x + layout.stage.w / 2);
    const horizon = ground - (layout.portrait ? 30 : 34) * zoom;
    rect(ctx, -8, 0, width + 16, layout.height, "#1a1330");
    for (const layer of ["wall", "rail", "floor"]) {
      sprite(ctx, kind, frameAt(kind, layer, 0), cx, horizon, { scale: zoom });
    }
  },
  target: {
    picture: () => (dummy ??= makeDummy()),
    middle: 28,
    bits: ["#f5b835", "#e8c48a"],
    give: 1,
  },
  lights: {
    dark: "#0b0820",
    floor: "#ff9a3c",
    beams: ["#ffb85c", "#7fd4ff", "#ff8fb8", "#9ff5da"],
    motes: "#ffe680",
  },
};
