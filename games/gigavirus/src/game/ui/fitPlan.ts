export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FitInput {
  content: Box;
  avail: Box;
  view: { w: number; h: number };
  ui: number;
  minUnit: number;
  pad: number;
  recenter?: boolean;
  maxUnit?: number;
  anchor?: boolean;
}

export interface FitPlan {
  zoom: number;
  scrollX: number;
  scrollMin: number;
  scrollMax: number;
}

export const IDENTITY: FitPlan = { zoom: 1, scrollX: 0, scrollMin: 0, scrollMax: 0 };

export const EPS = 0.5;

function inside(c: Box, a: Box): boolean {
  return (
    c.x >= a.x - EPS &&
    c.y >= a.y - EPS &&
    c.x + c.w <= a.x + a.w + EPS &&
    c.y + c.h <= a.y + a.h + EPS
  );
}

export function planFit(i: FitInput): FitPlan {
  const { content: c, view: v, ui } = i;
  const start = Math.max(1, Math.min(ui, i.maxUnit ?? ui));
  if (c.w <= 0 || c.h <= 0 || (!i.recenter && start === ui && inside(c, i.avail))) {
    return IDENTITY;
  }
  const pad = Math.min(i.pad, i.avail.w / 8, i.avail.h / 8);
  const a = {
    x: i.avail.x + pad,
    y: i.avail.y + pad,
    w: i.avail.w - 2 * pad,
    h: i.avail.h - 2 * pad,
  };
  const fitsW = (k: number): boolean => (c.w * k) / ui <= a.w + EPS;
  const fitsH = (k: number): boolean => (c.h * k) / ui <= a.h + EPS;
  const floor = Math.max(1, Math.min(ui, i.minUnit));
  let k = Math.max(start, floor);
  while (k > floor && !(fitsW(k) && fitsH(k))) {
    k--;
  }
  const z = k / ui;
  const toScroll = (world: number, screen: number, size: number): number =>
    Math.round(world - size / 2 - (screen - size / 2) / z);
  const scrollX = toScroll(c.x + c.w / 2, a.x + a.w / 2, v.w);
  if (fitsH(k)) {
    const s = i.anchor
      ? toScroll(c.y, Math.min(Math.max(c.y, a.y), a.y + a.h - c.h * z), v.h)
      : toScroll(c.y + c.h / 2, a.y + a.h / 2, v.h);
    return { zoom: z, scrollX, scrollMin: s, scrollMax: s };
  }
  return {
    zoom: z,
    scrollX,
    scrollMin: toScroll(c.y, i.anchor ? Math.max(c.y, a.y) : a.y, v.h),
    scrollMax: toScroll(c.y + c.h, a.y + a.h, v.h),
  };
}

export function minUnit(ui: number, dpr: number, coarse: boolean): number {
  return coarse ? ui : Math.min(ui, Math.max(ui - 1, 2, Math.ceil(2 * dpr)));
}

export function wholeScale(base: number, factor: number): number {
  const k = base * factor;
  if (factor === 1 || Math.abs(k - Math.round(k)) < 1e-6) {
    return base;
  }
  return Math.max(1, Math.floor(base * factor + 1e-6)) / factor;
}
