import { PAST_FADE } from "../../sim/camera/followCamera.ts";
import { pageSearch } from "../playtest.ts";
import type { CameraTuning, ZoomKnot } from "../../sim/camera/followCamera.ts";

function nums(v: string | null): Array<number> {
  return (v ?? "")
    .split(",")
    .map((x) => Number.parseFloat(x))
    .filter((x) => Number.isFinite(x));
}

function num(q: URLSearchParams, k: string, lo: number, hi: number, def: number): number {
  const v = Number.parseFloat(q.get(k) ?? "");
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
}

export function cameraFromUrl(base: CameraTuning, search = pageSearch()): CameraTuning {
  const q = new URLSearchParams(search);
  const zooms = nums(q.get("zoom"));
  const past = nums(q.get("past"));
  const knots: Array<ZoomKnot> = base.knots.map((k, i) => ({
    body: k.body,
    zoom: Math.min(
      4,
      Math.max(0.5, zooms[i] ?? (zooms.length === 1 ? (zooms[0] ?? k.zoom) : k.zoom)),
    ),
    past: Math.max(0, past[i] ?? k.past),
  }));
  return {
    ...base,
    follow: q.get("camera") !== "fixed",
    knots,
    lag: num(q, "camlag", 0, 1, base.lag),
    lead: num(q, "camlead", 0, 1, base.lead),
    leadMax: num(q, "camleadmax", 0, 200, base.leadMax),
    dashLag: num(q, "camdash", 0.05, 0.5, base.dashLag),
    bias: num(q, "cambias", 0, 0.5, base.bias),
    pastFade: num(q, "camfade", 0, 200, base.pastFade ?? PAST_FADE),
    cueLead: base.cueLead === undefined ? undefined : num(q, "cuelead", 0, 3, base.cueLead),
    cueDrift: base.cueDrift === undefined ? undefined : num(q, "cuedrift", 0, 2, base.cueDrift),
  };
}

export function cameraLine(c: CameraTuning): string {
  if (!c.follow) {
    return "CAMERA FIXED";
  }
  const z = c.knots.map((k) => k.zoom).join("/");
  const p = c.knots.map((k) => k.past).join("/");
  const cue = c.cueLead === undefined ? "" : ` CUE ${c.cueLead}S/${c.cueDrift ?? 0}`;
  return `CAMERA FOLLOW ZOOM ${z} PAST ${p} FADE ${c.pastFade ?? PAST_FADE} LAG ${c.lag}S LEAD ${c.lead}S BIAS ${c.bias}${cue}`;
}
