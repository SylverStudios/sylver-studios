/** A shop narrower than this has no room for a price in words. */
export const NARROW = 150;
/** The least of anything that a finger may press, and what the tabs and arrows have, in pixels of the page. */
export const FINGER = { least: 18, good: 24 };
/** The space under a row and how tall it is: for a mouse, and for a finger on a wide or a narrow shop. */
const LOOSE = { gap: 2, least: 36, most: 54 };
const TIGHT = { gap: 1, least: 41, most: 54 };
const NARROWER = { gap: 1, least: 31, most: 38 };
/** The news starts this far under the shop, and rows go on down to it. */
export const NEWS = 2;
/** How much of a row shows at the foot when there is more to see. */
const PEEK = { least: 0.35, most: 0.65 };

export interface Shelves {
  /** How tall a row is, and how far apart they are. */
  tall: number;
  gap: number;
  /** How far the list can have moved up when it comes to rest, from the top to the end: always with a whole row at the top. */
  stops: ReadonlyArray<number>;
}

/**
 * How tall rows are. They fill the shop if all of them fit. If not, they are as short as they can be
 * with the last one in sight cut off about halfway. `zoom` is how big a pixel is on the page for a
 * finger, and null for a mouse.
 */
function share(
  width: number,
  height: number,
  rows: number,
  zoom: number | null,
): Omit<Shelves, "stops"> {
  const { gap, least, most } = zoom === null ? LOOSE : width < NARROW ? NARROWER : TIGHT;
  if (rows * (least + gap) <= height) {
    return { gap, tall: Math.min(most, Math.floor(height / Math.max(1, rows)) - gap) };
  }
  for (let tall = least; tall <= most; tall++) {
    const part = (height / (tall + gap)) % 1;
    if (part >= PEEK.least && part <= PEEK.most) {
      return { gap, tall };
    }
  }
  return { gap, tall: least };
}

/** One list, from the top. */
export function shelve(width: number, height: number, rows: number, zoom: number | null): Shelves {
  const { tall, gap } = share(width, height, rows, zoom);
  const step = tall + gap;
  const over = rows * step - gap - height;
  const last = Math.max(0, Math.ceil(over / step));
  return { tall, gap, stops: Array.from({ length: last + 1 }, (_, i) => i * step) };
}
