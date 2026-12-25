import type { Layout, Rect } from "../layout.ts";

/**
 * What a piece is measured from. "table" is the middle of the table while it stands on the floor,
 * "gap" the wall between Trump and the table on a wide screen, and "left" and "right" the edges of
 * the screen. "middle" is the middle of the map, wherever that is.
 */
type Spot = "table" | "gap" | "left" | "right" | "middle";

export interface Piece {
  art: string;
  by: Spot;
  /** From there to the middle of the piece. */
  x: number;
  /** From where the wall meets the floor up to the foot of the piece. */
  up: number;
  /** The least width of screen that has a place for it. */
  from?: number;
}

/** A row of something that a real room has a row of, from here to the right edge of the screen. */
interface Row extends Piece {
  /** What the row begins with, when its beginning shows. */
  end?: string;
}

/**
 * A room in parts, each a picture in `public/art/rooms/<folder>`. The wall repeats both ways and the
 * floor, the skirting and the cornice sideways, all without a seam. The pieces are set out once each.
 */
export interface Parts {
  folder: string;
  wall: string;
  floor: string;
  skirting: string;
  cornice: string;
  wide: { rug: Piece; row: Row; pieces: ReadonlyArray<Piece> };
  tall: { rug: Piece; row: Row; pieces: ReadonlyArray<Piece> };
}

export const partKey = ({ folder }: Parts, art: string): string => `rooms/${folder}/${art}`;

export function partKeys(parts: Parts): ReadonlyArray<string> {
  const { wall, floor, skirting, cornice, wide, tall } = parts;
  const set = [wide, tall].flatMap(({ rug, row, pieces }) => [
    rug.art,
    row.art,
    ...(row.end ? [row.end] : []),
    ...pieces.map(({ art }) => art),
  ]);
  return [...new Set([wall, floor, skirting, cornice, ...set])].map((art) => partKey(parts, art));
}

/** From the foot of the wall down to the ticker. The table stands on this much floor. */
const FLOOR = 114;
/** Trump's middle is never nearer the edge than this, and his head reaches this far from it. */
const TRUMP = { least: 115, reach: 53 };
/** The table's far edge reaches this far from its middle. */
const TABLE_REACH = 150;

/** The row of the screen where the wall meets the floor. */
export const floorLine = ({ ticker }: Layout): number => ticker.y - FLOOR;

function spotOf(by: Spot, spots: Layout, width: number, height: number): number | null {
  const { map, trump } = spots;
  const middle = Math.round(map.x + map.width / 2);
  switch (by) {
    case "middle":
      return middle;
    case "table":
      return map.y + map.height > floorLine(spots) ? middle : null;
    case "gap": {
      const him = Math.max(TRUMP.least, trump.x + trump.width / 2) + TRUMP.reach;
      return width < height ? null : Math.round((him + middle - TABLE_REACH) / 2);
    }
    case "left":
      return 0;
    case "right":
      return width;
  }
}

/** Where a piece goes on this screen, or null when it has no place there. */
export function settle(
  piece: Piece,
  spots: Layout,
  screen: { width: number; height: number },
  size: { width: number; height: number },
): Rect | null {
  const at = spotOf(piece.by, spots, screen.width, screen.height);
  if (at === null || screen.width < (piece.from ?? 0)) {
    return null;
  }
  return {
    x: at + piece.x - Math.floor(size.width / 2),
    y: floorLine(spots) - piece.up - size.height,
    ...size,
  };
}

const rug: Piece = { art: "rug", by: "middle", x: 0, up: -113 };

/** Fred's back office on Avenue Z. */
export const FREDS_OFFICE: Parts = {
  folder: "trust-fund-kid",
  wall: "wall",
  floor: "floor",
  skirting: "skirting",
  cornice: "cornice",
  wide: {
    rug,
    row: { art: "partition", end: "partition-end", by: "middle", x: 128, up: 0 },
    pieces: [
      { art: "window", by: "table", x: 0, up: 93 },
      { art: "calendar", by: "table", x: 68, up: 115 },
      { art: "drawing", by: "table", x: -76, up: 142 },
      { art: "statue", by: "gap", x: 0, up: -4 },
      { art: "coats", by: "left", x: 21, up: -3 },
      { art: "cooler", by: "right", x: -24, up: -3 },
      { art: "cabinet-low", by: "right", x: -64, up: -5 },
      { art: "cabinet-tall", by: "gap", x: -44, up: -5, from: 850 },
      { art: "plant", by: "gap", x: 42, up: -4, from: 850 },
      { art: "clock", by: "left", x: 64, up: 118, from: 850 },
    ],
  },
  tall: {
    rug,
    row: { art: "partition", by: "left", x: 0, up: 0 },
    pieces: [
      { art: "window", by: "table", x: 34, up: 93 },
      { art: "calendar", by: "table", x: 91, up: 115 },
      { art: "drawing", by: "table", x: -70, up: 124 },
      { art: "statue", by: "right", x: -19, up: -14 },
      { art: "cabinet-low", by: "left", x: 34, up: -5 },
      { art: "plant", by: "left", x: 80, up: -4 },
    ],
  },
};
