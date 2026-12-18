import type { Box } from "./fitPlan.ts";
import { hitsDisk } from "./threatCard.ts";
import type { Disk } from "./threatCard.ts";

export interface ToastInput {
  /** The toast panel's size, and how far below its resting place it slides in and out. */
  size: { w: number; h: number; travel: number };
  /** The panel's centre x. */
  x: number;
  /** Resting centres to try, in order: its usual place first. */
  ys: ReadonlyArray<number>;
  /** While a class card is up: the announced body's collision disk where it will be until the card ends. */
  disks: ReadonlyArray<Disk>;
  /** And the rest it must not cover: the body's "!", the swimmer, the card itself. */
  boxes: ReadonlyArray<Box>;
}

function hits(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The panel's whole footprint resting at y, its slide included. */
export function toastRect(i: Pick<ToastInput, "size" | "x">, y: number): Box {
  return { x: i.x - i.size.w / 2, y: y - i.size.h / 2, w: i.size.w, h: i.size.h + i.size.travel };
}

/** Whether a toast at this footprint covers anything it must not. */
export function toastCovers(
  rect: Box,
  disks: ReadonlyArray<Disk>,
  boxes: ReadonlyArray<Box>,
): boolean {
  return disks.some((d) => hitsDisk(rect, d)) || boxes.some((b) => hits(rect, b));
}

/**
 * Where an unlock toast rests while a class card is up: the first place that keeps it off the announced body, its
 * "!", the swimmer and the card; null when there is none, and the toast waits for the card to end.
 */
export function placeToast(i: ToastInput): number | null {
  return i.ys.find((y) => !toastCovers(toastRect(i, y), i.disks, i.boxes)) ?? null;
}
