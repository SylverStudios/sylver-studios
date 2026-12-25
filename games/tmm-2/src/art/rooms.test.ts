import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { expect, it } from "vite-plus/test";
import { fitView } from "../display.ts";
import { layout, overlap } from "../layout.ts";
import { FREDS_OFFICE, partKey, settle } from "./rooms.ts";

const sizeOf = (art: string) =>
  PNG.sync.read(
    readFileSync(new URL(`../../public/art/${partKey(FREDS_OFFICE, art)}.png`, import.meta.url)),
  );

it.each([
  [1280, 720, 1],
  [3440, 1440, 1],
  [5120, 1440, 1],
  [1024, 768, 1],
  [390, 844, 3],
  [820, 1180, 2],
])("sets no piece of a room over another at %i by %i", (across, down, dpr) => {
  const screen = fitView(across, down, dpr);
  const { pieces } = FREDS_OFFICE[across > down ? "wide" : "tall"];
  const set = pieces.flatMap((piece) => {
    const { width, height } = sizeOf(piece.art);
    const at = settle(piece, layout(screen.width, screen.height), screen, { width, height });
    return at ? [{ art: piece.art, at }] : [];
  });
  const over = set.flatMap((a, i) =>
    set.slice(i + 1).flatMap((b) => (overlap(a.at, b.at) ? [`${a.art} and ${b.art}`] : [])),
  );
  expect(over).toEqual([]);
});
