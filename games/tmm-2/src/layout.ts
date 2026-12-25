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
  /** The two lists of what there is to buy. */
  shop: Rect;
  /** Small round-the-clock buttons: sound, music, achievements, statistics, settings, what's new. */
  dock: Rect;
  cabinet: Rect;
  ticker: Rect;
  /** On a phone, what puts away the card on top of the pile: under the shop, by the thumb that is not on him. */
  thumb?: Rect;
  /** The counter runs under Trump too, so the Cabinet starts where he ends. */
  cabinetFrom: number;
}

const TICKER = 24;
const CABINET = 84;
const CASH = 60;
const DOCK = { width: 113, height: 18 };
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
/** How much of the table shows on a phone: cut short where the screen is, all of it, and with room around it. */
const LAND = { least: 124, all: 156, most: 210 };
/** What he and the shop want before any more of the table shows. */
const STAGE = 225;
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
    const cabinetFrom = Math.max(left, 236);
    const dock = { x: 3, y: body - 20, ...DOCK };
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
      shop: { ...column, y: 3, height: body - 5 },
      dock,
      cabinet: { x: 0, y: body - CABINET, width: left + middle - 4, height: CABINET },
      cabinetFrom,
      ticker,
    };
  }
  // What he presses most is where his thumbs are: the shop on the left, himself on the right.
  const top = CASH + PLATE;
  const spare = body - top - CABINET - 3 - STAGE;
  const land = Math.min(
    LAND.most,
    Math.max(LAND.least, spare <= LAND.all ? spare : LAND.all + Math.round((spare - LAND.all) / 3)),
  );
  const stage = top + land + CABINET + 3;
  const left = Math.min(Math.round(width * 0.49), width - HANDS);
  const plate = width - DOCK.width - 12;
  const trump = { x: left, y: stage, width: width - left, height: body - stage };
  return {
    cash: { x: 0, y: 2, width, height: CASH - 2 },
    era: { x: 4, y: CASH, width: plate, height: PLATE },
    dock: { x: width - DOCK.width - 4, y: CASH, ...DOCK },
    map: { x: 4, y: top, width: width - 8, height: land },
    cabinet: { x: 4, y: top + land, width: width - 8, height: CABINET },
    cabinetFrom: 4,
    shop: { x: 3, y: stage, width: left - 4, height: body - stage - 2 },
    trump,
    phone: { x: width - 34, y: stage + 4, width: 32, height: Math.min(76, trump.height - 40) },
    heat: { x: left + 2, y: body - PLATE - 2, width: trump.width - 6, height: PLATE },
    ticker,
    thumb: { ...ticker, width: left - 1 },
  };
}
