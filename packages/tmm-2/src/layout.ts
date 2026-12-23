export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout {
  cash: Rect;
  trump: Rect;
  shop: Rect;
  map: Rect;
  cabinet: Rect;
  ticker: Rect;
  /** The counter runs under Trump too, so the Cabinet starts where he ends. */
  cabinetFrom: number;
  toggles: { x: number; y: number };
}

const TICKER = 24;
const CABINET = 84;
const CASH = 60;
/** The eagle perches this far above the map frame. */
const EAGLE = 21;

export function layout(width: number, height: number): Layout {
  const body = height - TICKER;
  const ticker = { x: 0, y: body, width, height: TICKER };
  if (width >= height) {
    const right = Math.min(190, Math.max(158, Math.round(width * 0.24)));
    const middle = Math.min(Math.round(width * 0.52), Math.max(286, Math.round(width * 0.44)));
    const left = width - right - middle;
    return {
      cash: { x: 0, y: 4, width: left, height: CASH },
      trump: { x: 0, y: CASH, width: left, height: body - CASH - 6 },
      map: { x: left, y: EAGLE, width: middle - 4, height: body - CABINET - EAGLE - 3 },
      cabinet: { x: 0, y: body - CABINET, width: left + middle - 4, height: CABINET },
      cabinetFrom: Math.max(left, 236),
      shop: { x: width - right, y: 4, width: right - 4, height: body - 7 },
      ticker,
      toggles: { x: 12, y: body - 9 },
    };
  }
  const map = Math.min(210, Math.max(150, Math.round(body * 0.38)));
  const stage = body - CASH - CABINET - map - 6;
  const left = Math.round(width * 0.48);
  return {
    cash: { x: 0, y: 2, width, height: CASH },
    trump: { x: 0, y: CASH, width: left, height: stage },
    shop: { x: left, y: CASH, width: width - left - 4, height: stage },
    map: { x: 4, y: CASH + stage + 2, width: width - 8, height: map },
    cabinet: { x: 4, y: body - CABINET, width: width - 8, height: CABINET },
    cabinetFrom: 4,
    ticker,
    toggles: { x: 12, y: CASH + stage - 9 },
  };
}
