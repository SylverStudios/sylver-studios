export const LOCK_ART = "ui.resistance.lock";
export const LOCK_FRAMES = 6;
export const LOCK_FPS = 12;

const TARGET_CSS = 32;
const FLOOR_CSS = 24;

export function lockArtScale(dpr: number, roomPx: number, framePx = 48): number {
  const fits = (k: number): boolean => framePx * k <= roomPx;
  let best = 1;
  let bestMiss = Infinity;
  for (let k = 1; fits(k) || k === 1; k++) {
    const css = (framePx * k) / dpr;
    const miss = Math.abs(css - TARGET_CSS) + (css < FLOOR_CSS ? 1000 : 0);
    if (miss < bestMiss) {
      best = k;
      bestMiss = miss;
    }
    if (css >= TARGET_CSS) {
      break;
    }
  }
  return best;
}
