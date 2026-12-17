import { clamp, lerp } from "../math.ts";

export interface CameraRest {
  x: number;
  y: number;
  zoom: number;
}

export interface FramedCircle {
  x: number;
  y: number;
  r: number;
}

/**
 * Where the follow camera rests, and at what zoom, with a boss framed beside the swimmer at
 * (px, py): it pulls back toward fitting both, never past `floor` of its own zoom, and leans its
 * centre from (tx, ty) toward the midpoint.
 */
export function frameBoss(
  px: number,
  py: number,
  tx: number,
  ty: number,
  zoom: number,
  w: number,
  h: number,
  frame: FramedCircle,
  floor = 0.62,
): CameraRest {
  const dx = frame.x - px;
  const dy = frame.y - py;
  const needX = (Math.abs(dx) + frame.r + 30) * 2;
  const needY = (Math.abs(dy) + frame.r + 30) * 2;
  const fit = Math.min(w / needX, h / needY) * 1.05;
  if (fit >= zoom) {
    return { x: tx, y: ty, zoom };
  }
  const z = Math.max(zoom * floor, fit);
  const k = clamp((z - fit) / z, 0, 0.35);
  return {
    x: lerp(tx, (px + frame.x) / 2, 0.5 - k),
    y: lerp(ty, (py + frame.y) / 2, 0.5 - k),
    zoom: z,
  };
}

/** The part of the view, as fractions of its width and height, that no HUD or thumb covers. */
export interface UsableBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The duel frame: the camera rest, at `from` of `zoom` or pulled back no further than `floor`
 * of it, that holds both whole bodies inside the usable box with `pad` (fraction of view
 * width) to spare and the swimmer `inner` further in from every usable edge, centred on the
 * pair's bounds as nearly as that allows. Null if no zoom down to the floor holds both.
 */
export function duelFrame(
  swimmer: FramedCircle,
  boss: FramedCircle,
  zoom: number,
  w: number,
  h: number,
  from: number,
  floor: number,
  box: UsableBox,
  pad: number,
  inner: number,
): CameraRest | null {
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const z = zoom * from * Math.pow(floor / from, i / steps);
    const vw = w / z;
    const vh = h / z;
    const p = pad * vw;
    const q = p + inner * vw;
    const x0 = (box.left - 0.5) * vw;
    const x1 = (box.right - 0.5) * vw;
    const y0 = (box.top - 0.5) * vh;
    const y1 = (box.bottom - 0.5) * vh;
    const loX = Math.max(boss.x + boss.r + p, swimmer.x + swimmer.r + q) - x1;
    const hiX = Math.min(boss.x - boss.r - p, swimmer.x - swimmer.r - q) - x0;
    const loY = Math.max(boss.y + boss.r + p, swimmer.y + swimmer.r + q) - y1;
    const hiY = Math.min(boss.y - boss.r - p, swimmer.y - swimmer.r - q) - y0;
    if (loX > hiX || loY > hiY) {
      continue;
    }
    const mx =
      (Math.min(boss.x - boss.r, swimmer.x - swimmer.r) +
        Math.max(boss.x + boss.r, swimmer.x + swimmer.r)) /
      2;
    const my =
      (Math.min(boss.y - boss.r, swimmer.y - swimmer.r) +
        Math.max(boss.y + boss.r, swimmer.y + swimmer.r)) /
      2;
    return {
      x: Math.min(hiX, Math.max(loX, mx - (x0 + x1) / 2)),
      y: Math.min(hiY, Math.max(loY, my - (y0 + y1) / 2)),
      zoom: z,
    };
  }
  return null;
}

/** The usable box of a view with these thumb zones and a HUD band of `hudTop` of its height. */
export function usableBox(
  w: number,
  h: number,
  hudTop: number,
  zones: ReadonlyArray<{ x: number; y: number; r: number }>,
): UsableBox {
  let bottom = 1;
  for (const z of zones) {
    bottom = Math.min(bottom, z.y - (z.r * w) / h);
  }
  return { left: 0, right: 1, top: hudTop, bottom };
}
