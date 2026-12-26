import type { Layout, Rect } from "./contract.ts";

/** Smallest canvas in art pixels. The scale is the largest whole number that keeps it. */
const PORTRAIT = [180, 320];
const LANDSCAPE = [320, 180];
/** Tall enough that the three openings on a 1 stand clear of each other. */
const LANE_H = { portrait: 68, landscape: 60 };
/** A combo card, and the three of them stacked. */
const CARD_W = 60;
const CARDS_TALL = 64;
/** The combo list's row on a tall screen, so it never covers the party's health. */
const CARDS_ROW = 26;
/** The teammates' strip is half a lane, or near it: two rows of small signs. */
const STRIP_H = 24;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

export interface Screen {
  width: number;
  height: number;
  dpr?: number;
  touch?: boolean;
  safe?: Layout["safe"];
  /** Two people at one keyboard. */
  duo?: boolean;
}
/** A column of key caps, at the outer edge of each side with two people. */
const CAP_W = 22;

/** CSS pixels in, art pixels out. */
export function computeLayout({
  width,
  height,
  dpr = 1,
  touch = true,
  safe,
  duo = false,
}: Screen): Layout {
  const orientation = height >= width ? "portrait" : "landscape";
  // Two lanes side by side need the wide canvas, whatever shape the window is.
  const [minW, minH] = orientation === "portrait" && !duo ? PORTRAIT : LANDSCAPE;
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
  const thumbs = !duo && (touch || orientation === "portrait");
  const gap = 3;
  const laneH = LANE_H[orientation];
  const score = laneH + STRIP_H;
  let lane: Rect;
  let pads: Layout["pads"];
  let fight: Rect;
  let cards: Rect;
  let other: Layout["duo"] = null;
  const lanes = (area: Rect): Layout["lane"] => {
    const reach = area.w - 22;
    return {
      ...area,
      hitX: area.x + 22,
      // Side by side, each lane is short: the beats close up so a bar still shows.
      beatW: Math.round(clamp(duo ? reach / 3.8 : reach / 4.6, duo ? 26 : 32, 42)),
      rows: {
        guard: area.y + Math.round(laneH * 0.27),
        light: area.y + Math.round(laneH * 0.73),
        heavy: area.y + Math.round(laneH * 0.73),
      },
    };
  };
  const strip = (area: Rect) => ({ x: area.x, y: area.y + area.h, w: area.w, h: STRIP_H });

  if (duo) {
    const y = H - edge.bottom - gap - score;
    const keyH = Math.floor((score - gap * 2) / 3);
    const caps = (x: number) => {
      const cap = (i: number) => ({ x, y: y + i * (keyH + gap), w: CAP_W, h: keyH });
      return { guard: cap(0), light: cap(1), heavy: cap(2) };
    };
    const inner = W - edge.left - edge.right - (CAP_W + gap * 2) * 2 - gap;
    const each = Math.floor(inner / 2);
    const left = edge.left + gap * 2 + CAP_W;
    const right = W - edge.right - gap * 2 - CAP_W - each;
    pads = caps(edge.left + gap);
    lane = { x: left, y, w: each, h: laneH };
    const hers = { x: right, y, w: each, h: laneH };
    other = { lane: lanes(hers), strip: strip(hers), pads: caps(W - edge.right - gap - CAP_W) };
    fight = { x: 0, y: edge.top, w: W, h: y - edge.top };
    cards = { x: left, y: y - gap - CARDS_ROW, w: each, h: CARDS_ROW };
  } else if (orientation === "portrait") {
    // Guard under the left thumb; light and heavy share the right.
    const padH = Math.round(clamp(H * 0.21, 64, 92));
    const left = edge.left + gap;
    const right = W - edge.right - gap;
    const half = Math.floor((right - left - gap) / 2);
    const quarter = Math.floor((half - gap) / 2);
    const y = H - edge.bottom - gap - padH;
    pads = {
      guard: { x: left, y, w: half, h: padH },
      light: { x: right - quarter * 2 - gap, y, w: quarter, h: padH },
      heavy: { x: right - quarter, y, w: quarter, h: padH },
    };
    lane = { x: 0, y: y - gap - score, w: W, h: laneH };
    const h = lane.y - CARDS_ROW - edge.top;
    fight = { x: edge.left, y: edge.top, w: W - edge.left - edge.right, h };
    cards = { x: edge.left, y: lane.y - CARDS_ROW, w: fight.w, h: CARDS_ROW };
  } else if (thumbs) {
    const padW = Math.round(clamp(W * 0.17, 58, 76));
    const padH = Math.round(clamp(H * 0.6, 100, 124));
    const left = edge.left + gap;
    const right = W - edge.right - gap;
    const y = H - edge.bottom - gap - padH;
    const half = Math.floor((padH - gap) / 2);
    pads = {
      guard: { x: left, y, w: padW, h: padH },
      heavy: { x: right - padW, y, w: padW, h: half },
      light: { x: right - padW, y: y + padH - half, w: padW, h: half },
    };
    const x = left + padW + gap;
    lane = { x, y: H - edge.bottom - gap - score, w: right - padW - gap - x, h: laneH };
    fight = { x, y: edge.top, w: lane.w, h: lane.y - edge.top };
    // Above the Guard pad, where nothing stands.
    cards = { x: left, y: y - gap - CARDS_TALL, w: padW, h: CARDS_TALL };
  } else {
    const keyW = 42;
    const y = H - edge.bottom - gap - score;
    const keyH = Math.floor((score - gap * 2) / 3);
    const cap = (i: number) => ({ x: gap, y: y + i * (keyH + gap), w: keyW, h: keyH });
    pads = { guard: cap(0), light: cap(1), heavy: cap(2) };
    const x = gap + keyW + gap;
    lane = { x, y, w: W - x - gap * 2 - CARD_W, h: laneH };
    fight = { x: 0, y: edge.top, w: W, h: y - edge.top };
    cards = { x: W - gap - CARD_W, y, w: CARD_W, h: score };
  }

  return {
    orientation,
    controls: thumbs ? "thumbs" : "keys",
    width: Math.ceil(deviceW / scale),
    height: Math.ceil(deviceH / scale),
    scale,
    safe: edge,
    fight,
    lane: lanes(lane),
    strip: strip(lane),
    pads,
    duo: other,
    pause: { x: W - edge.right - 21, y: edge.top + 3, w: 18, h: 18 },
    cards,
  };
}
