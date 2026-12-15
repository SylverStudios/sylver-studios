export interface SacArrow {
  tipX: number;
  tipY: number;
  dirX: number;
  dirY: number;
}

export function sacArrow(
  px: number,
  py: number,
  pr: number,
  sx: number,
  sy: number,
  sr: number,
  bob: number,
  out: SacArrow,
): boolean {
  const dx = sx - px;
  const dy = sy - py;
  const d = Math.hypot(dx, dy);
  if (d <= pr + sr * 2.5) {
    return false;
  }
  out.dirX = dx / d;
  out.dirY = dy / d;
  const back = sr * (1.5 + bob);
  out.tipX = sx - out.dirX * back;
  out.tipY = sy - out.dirY * back;
  return true;
}
