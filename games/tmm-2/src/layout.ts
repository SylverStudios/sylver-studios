export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** With so much more on every side. */
export const grown = ({ x, y, width, height }: Rect, by: number): Rect => ({
  x: x - by,
  y: y - by,
  width: width + by * 2,
  height: height + by * 2,
});

export const centerOf = ({ x, y, width, height }: Rect) => ({
  x: x + width / 2,
  y: y + height / 2,
});

/** Where everything goes. */
export interface Layout {
  cash: Rect;
  trump: Rect;
  /** The nameplate of the current era, above the map. */
  era: Rect;
  /** The Heat meter, above the map on the other side of the eagle. */
  heat: Rect;
  map: Rect;
  /** The two lists of what there is to buy. */
  shop: Rect;
  /** Small round-the-clock buttons, in the order of `DOCK`. */
  dock: Rect;
  cronies: Rect;
  ticker: Rect;
  /** The counter runs under Trump too, so his cronies start where he ends. */
  croniesFrom: number;
}

const TICKER = 24;
const CRONIES = 84;
const CASH = 60;
/** The buttons of the dock from the left: what there is to read about his game, then what he hears, then the rest. */
export const DOCK = [
  "receipts",
  "achievements",
  "statistics",
  "sound",
  "music",
  "settings",
  "changelog",
] as const;
export type DockId = (typeof DOCK)[number];
const DOCK_BUTTON = 18;
/** From one button of the dock to the next. */
const DOCK_STEP = 19;
const DOCK_SIZE = { width: (DOCK.length - 1) * DOCK_STEP + DOCK_BUTTON, height: DOCK_BUTTON };

/** Where one button of the dock is. */
export function dockButton({ x, y, height }: Rect, id: DockId): Rect {
  return { x: x + DOCK.indexOf(id) * DOCK_STEP, y, width: DOCK_BUTTON, height };
}

/** Where a press counts for it: as far as the next one, so that no press falls in between. */
export function dockPress(dock: Rect, id: DockId): Rect {
  const { x, y } = centerOf(dockButton(dock, id));
  return { x: x - DOCK_STEP / 2, y: y - DOCK_STEP / 2, width: DOCK_STEP, height: DOCK_STEP };
}

/** The eagle perches this far above the map frame, and this far to each side of its middle. */
const EAGLE = { height: 21, reach: 33 };
/** The nameplates are thinner on a phone, where there is no eagle to stand beside. */
const PLATE = 18;
/** How much of the table shows on a phone: cut short where the screen is, all of it, and with room around it. */
const LAND = { least: 124, all: 156, most: 210 };
/** What he and the shop want before any more of the table shows. */
const STAGE = 225;
/** On a view this wide or wider a pixel is smaller, so what a finger can hit takes more of them. */
const FINE = { from: 310, more: 15 };
/** As wide as he is with his hands held in front of him. */
const HANDS = 158;

export function layout(width: number, height: number): Layout {
  const body = height - TICKER;
  const ticker = { x: 0, y: body, width, height: TICKER };
  if (width >= height) {
    const right = Math.min(190, Math.max(158, Math.round(width * 0.24)));
    const middle = Math.min(Math.round(width * 0.52), Math.max(286, Math.round(width * 0.44)));
    const left = width - right - middle;
    const plate = Math.floor((middle - 4) / 2) - EAGLE.reach;
    const croniesFrom = Math.max(left, 236);
    const dock = { x: 3, y: body - 20, ...DOCK_SIZE };
    const column = { x: width - right, width: right - 4 };
    return {
      cash: { x: 0, y: 4, width: left, height: CASH },
      trump: { x: 0, y: CASH, width: left, height: body - CASH - 6 },
      era: { x: left, y: 2, width: plate, height: EAGLE.height },
      heat: { x: left + middle - 4 - plate, y: 2, width: plate, height: EAGLE.height },
      map: {
        x: left,
        y: EAGLE.height,
        width: middle - 4,
        height: body - CRONIES - EAGLE.height - 3,
      },
      shop: { ...column, y: 3, height: body - 5 },
      dock,
      cronies: { x: 0, y: body - CRONIES, width: left + middle - 4, height: CRONIES },
      croniesFrom,
      ticker,
    };
  }
  // What he presses most is where his thumbs are: the shop on the left, himself on the right.
  const top = CASH + PLATE;
  const spare = body - top - CRONIES - 3 - STAGE - (width < FINE.from ? 0 : FINE.more);
  const land = Math.min(
    LAND.most,
    Math.max(LAND.least, spare <= LAND.all ? spare : LAND.all + Math.round((spare - LAND.all) / 3)),
  );
  const stage = top + land + CRONIES + 3;
  const left = Math.min(Math.round(width * 0.49), width - HANDS);
  const plate = width - DOCK_SIZE.width - 12;
  const trump = { x: left, y: stage, width: width - left, height: body - stage };
  return {
    cash: { x: 0, y: 2, width, height: CASH - 2 },
    era: { x: 4, y: CASH, width: plate, height: PLATE },
    dock: { x: width - DOCK_SIZE.width - 4, y: CASH, ...DOCK_SIZE },
    map: { x: 4, y: top, width: width - 8, height: land },
    cronies: { x: 4, y: top + land, width: width - 8, height: CRONIES },
    croniesFrom: 4,
    shop: { x: 3, y: stage, width: left - 4, height: body - stage - 2 },
    trump,
    heat: { x: left + 2, y: body - PLATE - 2, width: trump.width - 6, height: PLATE },
    ticker,
  };
}
