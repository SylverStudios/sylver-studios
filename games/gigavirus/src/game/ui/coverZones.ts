import type { ViewRect, ViewZone } from "../../sim/types.ts";

export function coverZones(box: ViewRect, screenW: number, screenH: number): Array<ViewZone> {
  if (box.w <= 0 || box.h <= 0) {
    return [];
  }
  const n = Math.max(1, Math.ceil(box.w / box.h));
  const step = box.w / n;
  const r = Math.hypot(step / 2, box.h / 2) / screenW;
  const y = (box.y + box.h / 2) / screenH;
  return Array.from({ length: n }, (_, i) => ({ x: (box.x + step * (i + 0.5)) / screenW, y, r }));
}
