import { clamp01 } from "./math.ts";
import type { FeedPace } from "./types.ts";

export function feedPaceGain(pace: FeedPace | undefined, r: number): number {
  if (!pace) {
    return 1;
  }
  const { edges, gains, blend } = pace;
  let g = gains[0] ?? 1;
  for (let i = 0; i < edges.length; i++) {
    const from = gains[i] ?? 1;
    const to = gains[i + 1] ?? from;
    const edge = edges[i] ?? 0;
    const u = blend > 0 ? clamp01((r - edge + blend) / (2 * blend)) : r >= edge ? 1 : 0;
    g += (to - from) * u;
  }
  return pace.release && r >= pace.release.from ? g * pace.release.gain : g;
}
