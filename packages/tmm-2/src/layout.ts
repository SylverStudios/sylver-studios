export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Where everything goes. `?regions` in the address draws these over the running game. */
export interface Layout {
  cash: Rect;
  trump: Rect;
  /** Beside Trump's head: his phone and the posting meter. */
  phone: Rect;
  /** The nameplate of the current era, above the map. */
  era: Rect;
  /** The Heat meter, above the map on the other side of the eagle. */
  heat: Rect;
  map: Rect;
  /** The shop's tabs, with the open one's contents under them. */
  tabs: Rect;
  shop: Rect;
  /** Small round-the-clock buttons: sound, music, achievements, statistics, settings, what's new. */
  dock: Rect;
  /** DECLARE BANKRUPTCY. */
  bankruptcy: Rect;
  cabinet: Rect;
  ticker: Rect;
  /** The counter runs under Trump too, so the Cabinet starts where he ends. */
  cabinetFrom: number;
}

const TICKER = 24;
const CABINET = 84;
const CASH = 60;
const TABS = 17;
/** A phone has to fit the word BANKRUPTCY, or its abbreviation, beside the dock. */
const DOCK = { wide: { width: 113, height: 18 }, upright: { width: 103, height: 18 } };
const DOCK_BUTTONS = 6;
const DOCK_BUTTON = 18;

/** Where one button of the dock is, counting from the left. */
export function dockButton({ x, y, width, height }: Rect, i: number): Rect {
  const step = (width - DOCK_BUTTON) / (DOCK_BUTTONS - 1);
  return { x: x + i * step, y, width: DOCK_BUTTON, height };
}

/** The eagle perches this far above the map frame, and this far to each side of its middle. */
const EAGLE = { height: 21, reach: 33 };
/** The nameplates are thinner on a phone, where there is no eagle to stand beside. */
const PLATE = 18;

export function layout(width: number, height: number): Layout {
  const body = height - TICKER;
  const ticker = { x: 0, y: body, width, height: TICKER };
  if (width >= height) {
    const right = Math.min(190, Math.max(158, Math.round(width * 0.24)));
    const middle = Math.min(Math.round(width * 0.52), Math.max(286, Math.round(width * 0.44)));
    const left = width - right - middle;
    const plate = Math.floor((middle - 4) / 2) - EAGLE.reach;
    const cabinetFrom = Math.max(left, 236);
    const dock = { x: 3, y: body - 20, ...DOCK.wide };
    const column = { x: width - right, width: right - 4 };
    return {
      cash: { x: 0, y: 4, width: left, height: CASH },
      trump: { x: 0, y: CASH, width: left, height: body - CASH - 6 },
      phone: { x: 3, y: CASH + 8, width: 46, height: Math.min(112, body - CABINET - CASH - 40) },
      era: { x: left, y: 2, width: plate, height: EAGLE.height },
      heat: { x: left + middle - 4 - plate, y: 2, width: plate, height: EAGLE.height },
      map: {
        x: left,
        y: EAGLE.height,
        width: middle - 4,
        height: body - CABINET - EAGLE.height - 3,
      },
      tabs: { ...column, y: 3, height: TABS },
      shop: { ...column, y: 3 + TABS + 2, height: body - 8 - TABS },
      dock,
      bankruptcy: {
        x: dock.x + dock.width + 4,
        y: dock.y,
        width: cabinetFrom - dock.x - dock.width - 8,
        height: dock.height,
      },
      cabinet: { x: 0, y: body - CABINET, width: left + middle - 4, height: CABINET },
      cabinetFrom,
      ticker,
    };
  }
  const land = Math.min(228, Math.max(180, Math.round(body * 0.38)));
  const stage = body - CASH - CABINET - land - 6;
  const left = Math.round(width * 0.48);
  const mapTop = CASH + stage + 2;
  const plate = Math.floor((width - 10) / 2);
  const column = { x: left, width: width - left - 4 };
  const dock = { x: 0, y: CASH + stage - 19, ...DOCK.upright };
  return {
    cash: { x: 0, y: 2, width, height: CASH - 2 },
    trump: { x: 0, y: CASH, width: left, height: stage },
    phone: { x: 2, y: CASH + 4, width: 32, height: Math.min(76, stage - 40) },
    era: { x: 4, y: mapTop, width: plate, height: PLATE },
    heat: { x: 6 + plate, y: mapTop, width: plate, height: PLATE },
    map: { x: 4, y: mapTop + PLATE, width: width - 8, height: land - PLATE },
    tabs: { ...column, y: CASH, height: TABS },
    shop: { ...column, y: CASH + TABS + 1, height: stage - TABS - 1 },
    dock,
    bankruptcy: {
      x: dock.width,
      y: dock.y,
      width: left - dock.width - 1,
      height: dock.height,
    },
    cabinet: { x: 4, y: body - CABINET, width: width - 8, height: CABINET },
    cabinetFrom: 4,
    ticker,
  };
}
