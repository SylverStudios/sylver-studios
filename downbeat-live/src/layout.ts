import type { Layout, Rect } from "./contract.ts";

/** Smallest canvas in art pixels. The scale is the largest whole number that keeps it. */
const PORTRAIT = [180, 320];
const LANDSCAPE = [320, 180];
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

export interface Screen {
  width: number;
  height: number;
  dpr?: number;
  touch?: boolean;
  safe?: Layout["safe"];
}

/** CSS pixels in, art pixels out. */
export function computeLayout({ width, height, dpr = 1, touch = true, safe }: Screen): Layout {
  const orientation = height >= width ? "portrait" : "landscape";
  const [minW, minH] = orientation === "portrait" ? PORTRAIT : LANDSCAPE;
  const deviceW = Math.round(width * dpr);
  const deviceH = Math.round(height * dpr);
  const scale = Math.max(1, Math.floor(Math.min(deviceW / minW, deviceH / minH)));
  const W = Math.floor(deviceW / scale);
  const H = Math.floor(deviceH / scale);
  const inset = (side: keyof Layout["safe"]) => Math.ceil(((safe?.[side] ?? 0) * dpr) / scale);
  const edge = {
    top: inset("top"),
    right: inset("right"),
    bottom: inset("bottom"),
    left: inset("left"),
  };
  const thumbs = touch || orientation === "portrait";
  const gap = 3;
  const laneH = 44;
  let lane: Rect;
  let pads: Layout["pads"];
  let fight: Rect;

  if (orientation === "portrait") {
    const strokeH = Math.round(clamp(H * 0.2, 60, 88));
    const optionH = 26;
    const left = edge.left + gap;
    const right = W - edge.right - gap;
    const half = Math.floor((right - left - gap) / 2);
    const strokeY = H - edge.bottom - gap - strokeH;
    const optionY = strokeY - gap - optionH;
    pads = {
      q: { x: left, y: strokeY, w: half, h: strokeH },
      w: { x: right - half, y: strokeY, w: half, h: strokeH },
      e: { x: left, y: optionY, w: half, h: optionH },
      r: { x: right - half, y: optionY, w: half, h: optionH },
    };
    lane = { x: 0, y: optionY - gap - laneH, w: W, h: laneH };
    fight = {
      x: edge.left,
      y: edge.top,
      w: W - edge.left - edge.right,
      h: lane.y - edge.top,
    };
  } else if (thumbs) {
    const padW = Math.round(clamp(W * 0.17, 58, 76));
    const strokeH = Math.round(clamp(H * 0.42, 74, 92));
    const optionH = 28;
    const left = edge.left + gap;
    const right = W - edge.right - gap;
    const strokeY = H - edge.bottom - gap - strokeH;
    const optionY = strokeY - gap - optionH;
    pads = {
      q: { x: left, y: strokeY, w: padW, h: strokeH },
      w: { x: right - padW, y: strokeY, w: padW, h: strokeH },
      e: { x: left, y: optionY, w: padW, h: optionH },
      r: { x: right - padW, y: optionY, w: padW, h: optionH },
    };
    const x = left + padW + gap;
    lane = { x, y: H - edge.bottom - gap - laneH, w: right - padW - gap - x, h: laneH };
    fight = { x, y: edge.top, w: lane.w, h: lane.y - edge.top };
  } else {
    const keyW = 22;
    const keyH = 20;
    const y = H - edge.bottom - gap - laneH;
    pads = {
      w: { x: gap, y: y + 1, w: keyW, h: keyH },
      q: { x: gap, y: y + 23, w: keyW, h: keyH },
      e: { x: W - gap - keyW, y: y + 1, w: keyW, h: keyH },
      r: { x: W - gap - keyW, y: y + 23, w: keyW, h: keyH },
    };
    const x = gap + keyW + gap;
    lane = { x, y, w: W - 2 * x, h: laneH };
    fight = { x: 0, y: edge.top, w: W, h: y - edge.top };
  }

  return {
    orientation,
    controls: thumbs ? "thumbs" : "keys",
    width: Math.ceil(deviceW / scale),
    height: Math.ceil(deviceH / scale),
    scale,
    safe: edge,
    fight,
    lane: {
      ...lane,
      hitX: lane.x + 22,
      beatW: Math.round(clamp((lane.w - 22) / 5.5, 26, 40)),
      rows: { w: lane.y + 12, q: lane.y + 32 },
    },
    pads,
    pause: { x: W - edge.right - 21, y: edge.top + 3, w: 18, h: 18 },
  };
}
