export interface StickSpot {
  x: number;
  y: number;
}

export function grabsBase(base: StickSpot | null, x: number, y: number, catchPx: number): boolean {
  return !base || Math.hypot(x - base.x, y - base.y) <= catchPx;
}

export function retapLands(base: StickSpot | null, x: number, y: number, outerPx: number): boolean {
  return !base || Math.hypot(x - base.x, y - base.y) >= outerPx;
}

export function stickOrigin(
  base: StickSpot | null,
  x: number,
  y: number,
  retap: boolean,
  last: StickSpot,
): StickSpot {
  if (base) {
    return { x: base.x, y: base.y };
  }
  return retap ? { x: x - last.x, y: y - last.y } : { x, y };
}

export function stickVector(
  dx: number,
  dy: number,
  radius: number,
  dead: number,
  curve: number,
): StickSpot {
  const d = Math.hypot(dx, dy);
  if (d < dead) {
    return { x: 0, y: 0 };
  }
  const mag = Math.min(1, (d - dead) / (radius - dead)) ** curve;
  return { x: (dx / d) * mag, y: (dy / d) * mag };
}
