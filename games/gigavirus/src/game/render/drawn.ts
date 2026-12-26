import { keepInBox } from "../../sim/camera/frame.ts";
import type { RailMark } from "../../sim/camera/rail.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";

/** World units past the drawn view a creature keeps its body, so nothing pops in at the edge. */
export const BODY_MARGIN = 140;

/** Whether the creature renderer holds a body for `c` this frame: near the drawn view and not veiled for its callout. */
export function drawsBody(
  c: Creature,
  view: ViewRect,
  veiled: ((c: Creature) => boolean) | null = null,
): boolean {
  return (
    c.x + c.r + BODY_MARGIN > view.x &&
    c.x - c.r - BODY_MARGIN < view.x + view.w &&
    c.y + c.r + BODY_MARGIN > view.y &&
    c.y - c.r - BODY_MARGIN < view.y + view.h &&
    veiled?.(c) !== true
  );
}

/** The stage threats' edge-rail marks for the drawn view, leaving out any veiled swimmer. */
export function threatRailMarks(
  sim: Sim,
  view: ViewRect,
  zoom: number,
  out: Array<RailMark> = [],
): Array<RailMark> {
  out.length = 0;
  const threats = sim.stageThreats;
  if (!threats) {
    return out;
  }
  for (const s of threats.railSources(sim.threatHost())) {
    const c = sim.creatureById(s.id);
    if (c && sim.veiled(c)) {
      continue;
    }
    out.push({
      kind: s.kind,
      sx: (s.x - view.x) * zoom,
      sy: (s.y - view.y) * zoom,
      edible: false,
      key: s.id,
      sweep: s.kind === "sweep" ? s.heading : undefined,
    });
  }
  return out;
}

/**
 * The boss's own edge-rail mark while her whole disk is not inside the usable view she keeps
 * the swimmer in, at the edge toward her: the Warden's is drawn as ui.rail.warden where it is loaded.
 */
export function bossRailMark(sim: Sim, view: ViewRect, zoom: number): RailMark | null {
  const m = sim.bossCreature();
  const keep = sim.phase === "boss" && m?.alive ? sim.boss?.keepFrame?.() : null;
  if (!m || !keep) {
    return null;
  }
  const cx = view.x + view.w / 2;
  const cy = view.y + view.h / 2;
  const at = keepInBox(cx, cy, view.w, view.h, keep.box, m.x, m.y, m.r);
  if (at.x === cx && at.y === cy) {
    return null;
  }
  const dx = m.x - cx;
  const dy = m.y - cy;
  const d = Math.hypot(dx, dy) || 1;
  const far = Math.max(view.w, view.h);
  return {
    kind: "mother",
    sx: (cx + (dx / d) * far - view.x) * zoom,
    sy: (cy + (dy / d) * far - view.y) * zoom,
    edible: m.edible,
    key: m.id,
  };
}
