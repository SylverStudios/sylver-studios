import type { Layout, Rect } from "./contract.ts";

/** Smallest canvas in art pixels. The scale is the largest whole number that keeps it. */
const PORTRAIT = [180, 320];
const LANDSCAPE = [320, 180];
const LANE_H = 54;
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
  let lane: Rect;
  let pads: Layout["pads"];
  let fight: Rect;

  if (orientation === "portrait") {
    const padH = Math.round(clamp(H * 0.21, 64, 92));
    const left = edge.left + gap;
    const right = W - edge.right - gap;
    const half = Math.floor((right - left - gap) / 2);
    const y = H - edge.bottom - gap - padH;
    pads = {
      q: { x: left, y, w: half, h: padH },
      w: { x: right - half, y, w: half, h: padH },
    };
    lane = { x: 0, y: y - gap - LANE_H, w: W, h: LANE_H };
    fight = { x: edge.left, y: edge.top, w: W - edge.left - edge.right, h: lane.y - edge.top };
  } else if (thumbs) {
    const padW = Math.round(clamp(W * 0.17, 58, 76));
    const padH = Math.round(clamp(H * 0.55, 92, 112));
    const left = edge.left + gap;
    const right = W - edge.right - gap;
    const y = H - edge.bottom - gap - padH;
    pads = {
      q: { x: left, y, w: padW, h: padH },
      w: { x: right - padW, y, w: padW, h: padH },
    };
    const x = left + padW + gap;
    lane = { x, y: H - edge.bottom - gap - LANE_H, w: right - padW - gap - x, h: LANE_H };
    fight = { x, y: edge.top, w: lane.w, h: lane.y - edge.top };
  } else {
    const keyW = 42;
    const y = H - edge.bottom - gap - LANE_H;
    pads = {
      w: { x: gap, y: y + 7, w: keyW, h: 23 },
      q: { x: gap, y: y + 31, w: keyW, h: 23 },
    };
    const x = gap + keyW + gap;
    lane = { x, y, w: W - x - gap, h: LANE_H };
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
      beatW: Math.round(clamp((lane.w - 22) / 4.6, 32, 42)),
      rows: { w: lane.y + 18, q: lane.y + 42 },
    },
    pads,
    pause: { x: W - edge.right - 21, y: edge.top + 3, w: 18, h: 18 },
  };
}
