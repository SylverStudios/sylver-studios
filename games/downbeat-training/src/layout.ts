/** Where everything goes, in art pixels: one sprite pixel is one unit. */
import type { Rect } from "./draw.ts";
import type { LaneBox } from "./lane.ts";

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
  lane: LaneBox;
  pads: { F: Rect; J: Rect };
}

export interface Screen {
  width: number;
  height: number;
  dpr: number;
  touch: boolean;
  safe: { top: number; right: number; bottom: number; left: number };
}

/** Room for the corner buttons. */
const TOP = 22;
const GAP = 3;
/** The count along its top, and one row of notes. */
const LANE = 34;
const KEY = 21;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** The row the notes run along, where they are played and how far apart the beats are. */
function track(box: Rect): LaneBox {
  const hitX = box.x + Math.round(Math.max(28, box.w * 0.18));
  const beatW = Math.max(34, Math.floor((box.x + box.w - hitX) / 4.2));
  return { ...box, hitX, beatW, row: box.y + 22 };
}

export function computeLayout({ width, height, dpr, touch, safe }: Screen): Layout {
  const portrait = height >= width;
  const keys = !portrait && !touch;
  // A desktop takes smaller art pixels, so that the fighter can be drawn twice over with room above.
  const [minW, minH] = portrait ? [180, 320] : keys ? [384, 216] : [320, 180];
  const deviceW = width * dpr;
  const deviceH = height * dpr;
  const scale = Math.max(1, Math.floor(Math.min(deviceW / minW, deviceH / minH)));
  const W = Math.ceil(deviceW / scale);
  const H = Math.ceil(deviceH / scale);
  const inset = (side: keyof Screen["safe"]) => Math.ceil((safe[side] * dpr) / scale);
  const [left, right] = [inset("left") + GAP, W - inset("right") - GAP];
  const [top, bottom] = [inset("top"), Math.floor(deviceH / scale) - inset("bottom") - GAP];
  let lane: Rect;
  let pads: Layout["pads"];

  if (portrait) {
    const padH = Math.round(clamp(H * 0.18, 58, 88));
    const half = Math.floor((right - left - GAP) / 2);
    const y = bottom - padH;
    pads = {
      F: { x: left, y, w: half, h: padH },
      J: { x: right - half, y, w: half, h: padH },
    };
    lane = { x: 0, y: y - GAP - LANE, w: W, h: LANE };
  } else if (keys) {
    const y = bottom - LANE;
    const x = left + (KEY + GAP) * 2;
    pads = {
      F: { x: left, y, w: KEY, h: LANE },
      J: { x: left + KEY + GAP, y, w: KEY, h: LANE },
    };
    lane = { x, y, w: right - x, h: LANE };
  } else {
    const padW = Math.round(clamp(W * 0.17, 56, 84));
    const padH = Math.round(clamp(H * 0.55, 70, 120));
    const y = bottom - padH;
    pads = { F: { x: left, y, w: padW, h: padH }, J: { x: right - padW, y, w: padW, h: padH } };
    const x = left + padW + GAP;
    lane = { x, y: bottom - LANE, w: right - padW - GAP - x, h: LANE };
  }

  const stageTop = top + (portrait ? TOP : 2);
  const stageBottom = lane.y - (portrait ? GAP : 2);
  // Held sideways, the thumb pads reach up beside the room.
  const between = !portrait && !keys;
  const stage = {
    x: between ? lane.x : 0,
    y: stageTop,
    w: between ? lane.w : W,
    h: stageBottom - stageTop,
  };
  const zoom = stage.h >= 150 && stage.w >= 180 ? 2 : 1;
  return { width: W, height: H, scale, portrait, keys, stage, zoom, lane: track(lane), pads };
}
