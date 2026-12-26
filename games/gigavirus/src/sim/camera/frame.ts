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
 * center from (tx, ty) toward the midpoint.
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
 * width) to spare and the swimmer `inner` further in from every usable edge, centered on the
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

/** A camera center. */
export interface CameraAt {
  x: number;
  y: number;
}

/** A held camera's keep: the usable box, and the spare (fraction of view width) the swimmer keeps inside it. */
export interface HeldKeep {
  box: UsableBox;
  pad: number;
}

/**
 * The camera center nearest (cx, cy) whose vw × vh view holds the circle (x, y, b) inside the
 * box, centered on it across an axis the box is too small for.
 */
export function keepInBox(
  cx: number,
  cy: number,
  vw: number,
  vh: number,
  box: UsableBox,
  x: number,
  y: number,
  b: number,
): CameraAt {
  const axis = (c: number, span: number, lo: number, hi: number, at: number): number => {
    const a = c + (lo - 0.5) * span + b;
    const z = c + (hi - 0.5) * span - b;
    if (z < a) {
      return c + at - (a + z) / 2;
    }
    return at < a ? c - (a - at) : at > z ? c + (at - z) : c;
  };
  return {
    x: axis(cx, vw, box.left, box.right, x),
    y: axis(cy, vh, box.top, box.bottom, y),
  };
}

export interface HeldPan {
  /** Spare, as a fraction of view width, the swimmer is kept inside the box ahead of a clip. */
  inner: number;
  /** Seconds of held input the camera looks ahead along the swimmer's heading. */
  lead: number;
  /** The fastest the camera eases ahead of a clip, in view widths per second. */
  speed: number;
}

/**
 * One step of a held camera: still while the swimmer and the boss both stay well inside the box;
 * ahead of a clip, it eases (no faster than `pan.speed`) the least distance that keeps the
 * swimmer clear where its held heading takes it, and her whole, her margin giving way only to
 * the swimmer's own disk; whatever that leaves, it shifts the least distance that keeps the
 * swimmer's whole disk in the box.
 */
export function holdPan(
  cx: number,
  cy: number,
  vw: number,
  vh: number,
  keep: HeldKeep,
  swimmer: { x: number; y: number; vx: number; vy: number; r: number },
  boss: FramedCircle | null,
  pan: HeldPan,
  dt: number,
): CameraAt {
  const pad = keep.pad * vw;
  const soft = swimmer.r + pad + pan.inner * vw;
  const ax = swimmer.x + swimmer.vx * pan.lead;
  const ay = swimmer.y + swimmer.vy * pan.lead;
  let t = keepInBox(cx, cy, vw, vh, keep.box, ax, ay, soft);
  t = keepInBox(t.x, t.y, vw, vh, keep.box, swimmer.x, swimmer.y, soft);
  if (boss) {
    t = keepInBox(t.x, t.y, vw, vh, keep.box, boss.x, boss.y, boss.r + pad);
  }
  const dx = t.x - cx;
  const dy = t.y - cy;
  const d = Math.hypot(dx, dy);
  const step = pan.speed * vw * dt;
  const k = d > step ? step / d : 1;
  return keepInBox(
    cx + dx * k,
    cy + dy * k,
    vw,
    vh,
    keep.box,
    swimmer.x,
    swimmer.y,
    swimmer.r + pad,
  );
}

/** A body the free camera would rather keep below the box's top band, with the swimmer's spare. */
export interface BandBias {
  boss: FramedCircle;
  box: UsableBox;
  /** Spare, as a fraction of view width, past her disk's edge. */
  pad: number;
  /** Further spare, as a fraction of view width, the swimmer keeps in from every usable edge. */
  inner: number;
}

/**
 * The free camera's center (cx, cy), moved up just enough that her whole disk clears the box's
 * top band, when that also keeps her in above its bottom and the swimmer (at y, of radius r) its full
 * spare inside the box; otherwise, or while she is wholly above the view, unchanged.
 */
export function belowBand(
  cx: number,
  cy: number,
  vw: number,
  vh: number,
  bias: BandBias,
  y: number,
  r: number,
): CameraAt {
  const { boss, box } = bias;
  const pad = bias.pad * vw;
  const top = (box.top - 0.5) * vh;
  const bottom = (box.bottom - 0.5) * vh;
  const lift = cy + top - (boss.y - boss.r - pad);
  if (lift <= 0 || boss.y + boss.r < cy - vh / 2) {
    return { x: cx, y: cy };
  }
  const at = cy - lift;
  const soft = r + pad + bias.inner * vw;
  const fits =
    boss.y + boss.r + pad <= at + bottom && y - soft >= at + top && y + soft <= at + bottom;
  return fits ? { x: cx, y: at } : { x: cx, y: cy };
}
