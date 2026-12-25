import type { Box } from "./fitPlan.ts";

/** A body's physical shape on screen: its collision disk. */
export interface Disk {
  x: number;
  y: number;
  r: number;
}

/** Whether a box and a disk overlap. */
export function hitsDisk(b: Box, d: Disk): boolean {
  return d.r > 0 && boxDistance(b, d.x, d.y) < d.r;
}

/** Distance from a point to the nearest point of a box (0 inside). */
export function boxDistance(b: Box, x: number, y: number): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
  return Math.hypot(dx, dy);
}
