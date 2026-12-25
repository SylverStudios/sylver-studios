import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { expect, it } from "vite-plus/test";
import { fitView } from "../display.ts";
import { layout, overlap } from "../layout.ts";
import { FREDS_OFFICE, hang, partKey, settle } from "./rooms.ts";

const sizeOf = (art: string) => {
  const file = new URL(`../../public/art/${partKey(FREDS_OFFICE, art)}.png`, import.meta.url);
  const { width, height } = PNG.sync.read(readFileSync(file));
  return { width, height };
};

it.each([
  [1280, 720, 1],
  [3440, 1440, 1],
  [5120, 1440, 1],
  [1024, 768, 1],
  [390, 844, 3],
  [820, 1180, 2],
])("shows nothing in a room twice, and hangs nothing over another, at %i by %i", (w, h, dpr) => {
  const screen = fitView(w, h, dpr);
  const spots = layout(screen.width, screen.height);
  const hung = hang(FREDS_OFFICE, spots, screen, sizeOf);
  const stood = FREDS_OFFICE[w > h ? "wide" : "tall"].pieces.filter((piece) =>
    settle(piece, spots, screen, sizeOf(piece.art)),
  );
  const all = [...hung, ...stood].map(({ art }) => art);
  expect(all.filter((art, i) => all.indexOf(art) !== i)).toEqual([]);
  const over = hung.flatMap((a, i) =>
    hung.slice(i + 1).flatMap((b) => (overlap(a.at, b.at) ? [`${a.art} and ${b.art}`] : [])),
  );
  expect(over).toEqual([]);
});
