/** Where everything goes, in art pixels: one sprite pixel is one unit. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  width: number;
  height: number;
  /** Device pixels per art pixel, a whole number. */
  scale: number;
  portrait: boolean;
  /** Keycaps beside the lane instead of thumb pads. */
  keys: boolean;
  stage: Rect;
  /** How much larger than its pixels the fighter and the dummy are drawn. */
  zoom: number;
  cards: Rect;
  card: Card;
  lane: Rect;
  pads: { F: Rect; J: Rect };
}

export interface Screen {
  width: number;
  height: number;
  dpr: number;
  touch: boolean;
  safe: { top: number; right: number; bottom: number; left: number };
}

/** Room for the home and mute buttons. */
const TOP = 22;
const GAP = 3;
/** A combo card: pixels per half beat, and its height. A phone shows the art small, so they grow. */
export interface Card {
  tick: number;
  h: number;
}
const CARDS = { portrait: { tick: 7, h: 21 }, landscape: { tick: 5, h: 17 } };
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** `cardRows` says how many rows of combo cards a width takes. */
export function computeLayout(
  { width, height, dpr, touch, safe }: Screen,
  cardRows: (width: number, card: Card) => number,
): Layout {
  const portrait = height >= width;
  const card = portrait ? CARDS.portrait : CARDS.landscape;
  const [minW, minH] = portrait ? [180, 320] : [320, 180];
  const deviceW = width * dpr;
  const deviceH = height * dpr;
  const scale = Math.max(1, Math.floor(Math.min(deviceW / minW, deviceH / minH)));
  const W = Math.ceil(deviceW / scale);
  const H = Math.ceil(deviceH / scale);
  const inset = (side: keyof Screen["safe"]) => Math.ceil((safe[side] * dpr) / scale);
  const [left, right] = [inset("left") + GAP, W - inset("right") - GAP];
  const [top, bottom] = [inset("top"), Math.floor(deviceH / scale) - inset("bottom") - GAP];
  const keys = !portrait && !touch;
  const laneH = portrait ? 56 : 48;
  let lane: Rect;
  let pads: Layout["pads"];
  let cards: Rect;

  if (portrait) {
    const padH = Math.round(clamp(H * 0.18, 58, 88));
    const half = Math.floor((right - left - GAP) / 2);
    const y = bottom - padH;
    pads = {
      F: { x: left, y, w: half, h: padH },
      J: { x: right - half, y, w: half, h: padH },
    };
    lane = { x: 0, y: y - GAP - laneH, w: W, h: laneH };
    const cardsH = cardRows(right - left, card) * (card.h + 2);
    cards = { x: left, y: lane.y - GAP - cardsH, w: right - left, h: cardsH };
  } else if (keys) {
    const keyW = 24;
    lane = { x: left + keyW + GAP, y: bottom - laneH, w: right - left - keyW - GAP, h: laneH };
    const half = Math.floor(laneH / 2);
    pads = {
      F: { x: left, y: lane.y, w: keyW, h: half - 1 },
      J: { x: left, y: lane.y + half + 1, w: keyW, h: half - 1 },
    };
    const room = W - 2 * 50;
    cards = { x: 50, y: top + 2, w: room, h: cardRows(room, card) * (card.h + 2) };
  } else {
    const padW = Math.round(clamp(W * 0.17, 56, 84));
    const padH = Math.round(clamp(H * 0.55, 70, 120));
    const y = bottom - padH;
    pads = { F: { x: left, y, w: padW, h: padH }, J: { x: right - padW, y, w: padW, h: padH } };
    const x = left + padW + GAP;
    lane = { x, y: bottom - laneH, w: right - padW - GAP - x, h: laneH };
    const room = W - 2 * 50;
    cards = { x: 50, y: top + 2, w: room, h: cardRows(room, card) * (card.h + 2) };
  }

  const stageTop = portrait ? top + TOP : cards.y + cards.h;
  const stageBottom = portrait ? cards.y - GAP : lane.y - 2;
  // Held sideways, the thumb pads reach up beside the room.
  const between = !portrait && !keys;
  const stage = {
    x: between ? lane.x : 0,
    y: stageTop,
    w: between ? lane.w : W,
    h: stageBottom - stageTop,
  };
  const zoom = stage.h >= 150 && stage.w >= 180 ? 2 : 1;
  return { width: W, height: H, scale, portrait, keys, stage, zoom, cards, card, lane, pads };
}
