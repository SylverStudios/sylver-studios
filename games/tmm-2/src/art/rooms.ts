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
  /** The width of screen from which something else takes its place. */
  to?: number;
  /** What he has to have before it is there, and what takes its place once he has it. */
  needs?: string;
  until?: string;
  /** It is heaped in front of whatever hangs there, and is meant to be. */
  over?: true;
}

/** Something that hangs from the ceiling. */
interface Aloft extends Omit<Piece, "up"> {
  /** From the ceiling, or the top of a screen that does not show it, down to the top of the piece. */
  down: number;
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
  /**
   * What hangs on the wall, around the middle of it. A wider or taller screen shows more. Anything
   * that would run into the ceiling is left out.
   */
  hung: ReadonlyArray<Piece>;
  /** What hangs from the ceiling, in front of the wall. */
  aloft?: ReadonlyArray<Aloft>;
  /** What stands in front of it, from the wall to the player. */
  wide: Standing;
  tall: Standing;
}

interface Standing {
  row: Row;
  pieces: ReadonlyArray<Piece>;
}

/** A part of another room says which: "second-term/cups". */
export const partKey = ({ folder }: Parts, art: string): string =>
  art.includes("/") ? `rooms/${art}` : `rooms/${folder}/${art}`;

/** Whether a piece is in the room, with what he has by now. */
export const isThere = (
  { needs, until }: Pick<Piece, "needs" | "until">,
  has: ReadonlySet<string>,
): boolean => (needs === undefined || has.has(needs)) && (until === undefined || !has.has(until));

export function partKeys(parts: Parts): ReadonlyArray<string> {
  const { wall, floor, skirting, cornice, hung, aloft = [], wide, tall } = parts;
  const set = [wide, tall].flatMap(({ row, pieces }) => [
    row.art,
    ...(row.end ? [row.end] : []),
    ...pieces.map(({ art }) => art),
  ]);
  const high = [...hung, ...aloft].map(({ art }) => art);
  return [...new Set([wall, floor, skirting, cornice, ...high, ...set])].map((art) =>
    partKey(parts, art),
  );
}

/** From the foot of the wall down to the ticker. The table stands on this much floor. */
const FLOOR = 114;
/** Trump's middle is never nearer the edge than this, and his head reaches this far from it. */
const TRUMP = { least: 115, reach: 53 };
/** The table's far edge reaches this far from its middle. */
const TABLE_REACH = 150;

/** A wall taller than this shows its ceiling, which comes down this far. */
export const CEILING = { over: 240, down: 14 };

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
  piece: Piece | Aloft,
  spots: Layout,
  screen: { width: number; height: number },
  size: { width: number; height: number },
): Rect | null {
  const at = spotOf(piece.by, spots, screen.width, screen.height);
  const fits = screen.width >= (piece.from ?? 0) && screen.width < (piece.to ?? Infinity);
  if (at === null || !fits) {
    return null;
  }
  const line = floorLine(spots);
  const ceiling = line > CEILING.over ? CEILING.down : 0;
  return {
    x: at + piece.x - Math.floor(size.width / 2),
    y: "down" in piece ? ceiling + piece.down : line - piece.up - size.height,
    ...size,
  };
}

/** What hangs on the wall of this screen, and where. */
export function hang(
  { hung }: Parts,
  spots: Layout,
  screen: { width: number; height: number },
  sizeOf: (art: string) => { width: number; height: number },
): ReadonlyArray<Piece & { at: Rect }> {
  const top = floorLine(spots) > CEILING.over ? CEILING.down + 3 : 0;
  return hung.flatMap((piece) => {
    const at = settle(piece, spots, screen, sizeOf(piece.art));
    const shows = at && at.y >= top && at.x < screen.width && at.x + at.width > 0;
    return shows ? [{ ...piece, at }] : [];
  });
}

const rug: Piece = { art: "rug", by: "middle", x: 0, up: -113 };

/**
 * Fred's back office at 600 Avenue Z, Brooklyn. Its linoleum, shag carpet and chest-high partitions
 * are in Gwenda Blair's "The Trumps"; the walls covered with plaques and framed certificates and
 * the outer office crammed with desks in Mary Trump's "Too Much and Never Enough"; the plastic
 * plants and carved figures in Yahoo News, 16 July 2016. The photographs are of his own buildings.
 */
export const FREDS_OFFICE: Parts = {
  folder: "trust-fund-kid",
  wall: "wall",
  floor: "floor",
  skirting: "skirting",
  cornice: "cornice",
  hung: [
    { art: "window", by: "middle", x: 0, up: 93 },
    { art: "calendar", by: "middle", x: 68, up: 115 },
    { art: "drawing", by: "middle", x: -76, up: 136 },
    { art: "plaque-1", by: "middle", x: -124, up: 166 },
    { art: "shield-1", by: "middle", x: -124, up: 122 },
    { art: "cert-1", by: "middle", x: 104, up: 122 },
    { art: "shield-2", by: "middle", x: 105, up: 160 },
    { art: "plaque-2", by: "middle", x: 133, up: 126 },
    { art: "cert-4", by: "middle", x: 134, up: 162 },
    { art: "photo-patio-gardens", by: "middle", x: 185, up: 114 },
    { art: "aerial-1", by: "middle", x: 248, up: 114 },
    { art: "shield-3", by: "middle", x: 166, up: 182 },
    { art: "cert-2", by: "middle", x: 196, up: 182 },
    { art: "keys", by: "middle", x: 320, up: 114 },
    { art: "plaque-3", by: "middle", x: 226, up: 182 },
    { art: "photo-sunnyside-towers", by: "middle", x: -174, up: 114 },
    { art: "cert-3", by: "middle", x: -155, up: 182 },
    { art: "shield-4", by: "middle", x: -187, up: 182 },
    { art: "aerial-2", by: "middle", x: -241, up: 114 },
    { art: "photo-nautilus-hall", by: "middle", x: -308, up: 114 },
    { art: "plaque-4", by: "middle", x: -217, up: 182 },
    { art: "site-plan-1", by: "middle", x: -391, up: 114 },
    { art: "clock", by: "middle", x: -250, up: 170 },
    { art: "wall-map", by: "middle", x: -497, up: 114 },
    { art: "photo-trump-village", by: "middle", x: 0, up: 210 },
    { art: "photo-shore-haven", by: "middle", x: 125, up: 218 },
    { art: "wall-map", by: "middle", x: -114, up: 222 },
    { art: "photo-park-briar", by: "middle", x: -115, up: 312 },
    { art: "photo-beach-haven", by: "middle", x: 127, up: 338 },
    { art: "photo-westminster-hall", by: "middle", x: -234, up: 220 },
    { art: "photo-grymes-hill", by: "middle", x: 265, up: 218 },
    { art: "site-plan-2", by: "middle", x: 0, up: 356 },
    { art: "shelf-2", by: "middle", x: -4, up: 438 },
    { art: "photo-tysens-park", by: "middle", x: -206, up: 336 },
    { art: "aerial-4", by: "middle", x: 225, up: 294 },
    { art: "photo-wilshire-hall", by: "middle", x: 230, up: 350 },
    { art: "photo-kendall-hall", by: "middle", x: -206, up: 404 },
    { art: "shelf-1", by: "middle", x: 257, up: 418 },
    { art: "aerial-3", by: "middle", x: 285, up: 294 },
    { art: "shelf-2", by: "middle", x: -615, up: 114 },
    { art: "site-plan-2", by: "middle", x: -726, up: 114 },
  ],
  wide: {
    row: { art: "partition", end: "partition-end", by: "middle", x: 128, up: 0 },
    pieces: [
      rug,
      { art: "coats", by: "left", x: 21, up: -3 },
      { art: "radiator", by: "left", x: 76, up: -4, from: 850 },
      { art: "model", by: "gap", x: -121, up: -10, from: 1200 },
      { art: "cabinet-tall", by: "gap", x: -44, up: -5, from: 850 },
      { art: "statue", by: "gap", x: 0, up: -4 },
      { art: "plant", by: "gap", x: 42, up: -4, from: 850 },
      { art: "flag", by: "gap", x: 78, up: -4, from: 1200 },
      { art: "chair", by: "gap", x: 116, up: -8, from: 1200 },
      { art: "safe", by: "right", x: -166, up: -6, from: 850 },
      { art: "bookcase", by: "right", x: -88, up: -5 },
      { art: "cooler", by: "right", x: -22, up: -3 },
      { art: "cabinet-low", by: "right", x: -136, up: -5, from: 850 },
      { art: "boxes", by: "right", x: -142, up: -40, from: 850 },
      { art: "desk", by: "right", x: -62, up: -66 },
      { art: "tubes", by: "right", x: -134, up: -72, from: 850 },
    ],
  },
  tall: {
    row: { art: "partition", by: "left", x: 0, up: 0 },
    pieces: [
      rug,
      { art: "bookcase", by: "left", x: 29, up: -5 },
      { art: "plant", by: "left", x: 74, up: -4 },
      { art: "boxes", by: "left", x: 110, up: -8 },
      { art: "flag", by: "right", x: -50, up: -6 },
      { art: "statue", by: "right", x: -19, up: -14 },
      { art: "desk", by: "left", x: 60, up: -72 },
    ],
  },
};
