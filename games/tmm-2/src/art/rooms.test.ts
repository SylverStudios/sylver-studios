import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { expect, it } from "vite-plus/test";
import { fitView } from "../display.ts";
import { layout, overlap } from "../layout.ts";
import { ERAS } from "../economy/eras.ts";
import { look } from "./looks.ts";
import { hang, isThere, partKey, settle } from "./rooms.ts";
import type { Parts, Piece } from "./rooms.ts";

/** Each room as he comes into it, and with everything that he can bring into it. */
const rooms = ERAS.flatMap(({ id }) => {
  const { room } = look(id);
  if (!("parts" in room)) {
    return [];
  }
  const { parts } = room;
  const all = [...parts.hung, ...parts.wide.pieces, ...parts.tall.pieces];
  const gains = new Set(all.flatMap(({ needs }) => needs ?? []));
  return [new Set<string>(), gains].map((has): Parts => {
    const there = (pieces: ReadonlyArray<Piece>) => pieces.filter((each) => isThere(each, has));
    return {
      ...parts,
      hung: there(parts.hung),
      wide: { ...parts.wide, pieces: there(parts.wide.pieces) },
      tall: { ...parts.tall, pieces: there(parts.tall.pieces) },
    };
  });
});

const sizeIn = (parts: Parts) => (art: string) => {
  const file = new URL(`../../public/art/${partKey(parts, art)}.png`, import.meta.url);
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
  for (const parts of rooms) {
    const sizeOf = sizeIn(parts);
    const hung = hang(parts, spots, screen, sizeOf);
    const { pieces } = parts[w > h ? "wide" : "tall"];
    const stood = [...(parts.aloft ?? []), ...pieces].filter((piece) =>
      settle(piece, spots, screen, sizeOf(piece.art)),
    );
    const all = [...hung, ...stood].map(({ art }) => art);
    expect(all.filter((art, i) => all.indexOf(art) !== i)).toEqual([]);
    const over = hung.flatMap((a, i) =>
      hung
        .slice(i + 1)
        .flatMap((b) =>
          !a.over && !b.over && overlap(a.at, b.at) ? [`${a.art} and ${b.art}`] : [],
        ),
    );
    expect(over).toEqual([]);
  }
});
