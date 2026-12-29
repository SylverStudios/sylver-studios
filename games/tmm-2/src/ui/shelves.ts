/** A shop narrower than this has no room for a price in words. */
export const NARROW = 150;
/** The least of anything that a finger may press, and what the tabs and arrows have, in pixels of the page. */
export const FINGER = { least: 18, good: 24 };
/** The name of a list, the space under everything, and how tall a row is: for a mouse, and for a finger on a wide or a narrow shop. */
const LOOSE = { head: 13, gap: 2, least: 36, most: 54 };
const TIGHT = { head: 11, gap: 1, least: 41, most: 54 };
const NARROWER = { head: 11, gap: 1, least: 31, most: 38 };
/** The news starts this far under the shop, and rows go on down to it. */
export const NEWS = 2;
/** How much of a row shows at the foot when there is more to see. */
const PEEK = { least: 0.35, most: 0.65 };

export interface Rows {
  /** How tall the name of a list is, and one of its rows, and how far apart they are. */
  head: number;
  tall: number;
  gap: number;
}

export interface Shelves extends Rows {
  /** How far down the first list the second one starts, with its name. */
  moreAt: number;
  /** How far the lists can have moved up when they come to rest, from the top to the end: always with a whole row under the name. */
  stops: ReadonlyArray<number>;
}

/**
 * How tall rows are, with the names of `heads` lists among them. They fill the shop if all of them fit.
 * If not, they are as short as they can be with the last one in sight cut off about halfway. `zoom` is
 * how big a pixel is on the page for a finger, and null for a mouse.
 */
export function share(
  width: number,
  height: number,
  rows: number,
  heads: number,
  zoom: number | null,
): Rows {
  const { head, gap, least, most } = zoom === null ? LOOSE : width < NARROW ? NARROWER : TIGHT;
  const free = height - heads * (head + gap);
  if (rows * (least + gap) <= free) {
    return { head, gap, tall: Math.min(most, Math.floor(free / Math.max(1, rows)) - gap) };
  }
  for (let tall = least; tall <= most; tall++) {
    const part = (free / (tall + gap)) % 1;
    if (part >= PEEK.least && part <= PEEK.most) {
      return { head, gap, tall };
    }
  }
  return { head, gap, tall: least };
}

/** Two lists, one under the other, each under its name if there is anything in it. */
export function shelve(
  width: number,
  height: number,
  { build, more }: { build: number; more: number },
  zoom: number | null,
): Shelves {
  const heads = [build, more].filter((each) => each > 0).length;
  const { head, tall, gap } = share(width, height, build + more, heads, zoom);
  const step = tall + gap;
  const lead = head + gap;
  const moreAt = build > 0 ? lead + build * step : 0;
  const end = more > 0 ? moreAt + lead + more * step : moreAt;
  const over = end - gap - height;
  const tops = [
    ...Array.from({ length: build }, (_, i) => i * step),
    ...Array.from({ length: more }, (_, i) => moreAt + i * step),
  ];
  const last = over > 0 ? tops.findIndex((top) => top >= over) : 0;
  return { head, tall, gap, moreAt, stops: tops.length > 0 ? tops.slice(0, last + 1) : [0] };
}
