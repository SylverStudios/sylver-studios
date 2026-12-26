import type { C3ControlVariant } from "../../sim/proto/colony3.ts";
import { clamp } from "../../sim/math.ts";
import type { Settings } from "../../sim/save.ts";
import { pageSearch } from "../playtest.ts";
import type { RetapTuning } from "./gesture.ts";

export const STICK_R = 44;
export const STICK_DEAD = 5.3;
export const STICK_FOLLOW = 1;
export const STICK_CURVE = 1;
export const TOUCH_RETAP: RetapTuning = { windowMs: 220, radius: 48, minHoldMs: 150 };
export const FIXED_CATCH = 77;
export const FIXED_RETAP_OUTER = STICK_R / 2;
export const TOUCH_RETAP_FIXED: RetapTuning = {
  windowMs: 220,
  radius: Number.POSITIVE_INFINITY,
  minHoldMs: 150,
};

export type SteerMode = "stick" | "fixed" | "drag";

export function steerMode(v: C3ControlVariant): SteerMode {
  return v.drag ? "drag" : v.fixed ? "fixed" : "stick";
}

export function retapTuning(v: C3ControlVariant): RetapTuning {
  return v.fixed ? TOUCH_RETAP_FIXED : TOUCH_RETAP;
}

export function handParam(search = pageSearch()): "left" | "right" | null {
  const h = new URLSearchParams(search).get("hand");
  return h === "left" || h === "right" ? h : null;
}

function urlNum(q: URLSearchParams, k: string, lo: number, hi: number, def: number): number {
  const v = Number.parseFloat(q.get(k) ?? "");
  return Number.isFinite(v) ? clamp(v, lo, hi) : def;
}

function urlFlag(q: URLSearchParams, k: string): boolean {
  const v = q.get(k);
  return v === null || !["0", "off", "no", "false"].includes(v.toLowerCase());
}

export function controlVariant(search = pageSearch()): C3ControlVariant {
  const q = new URLSearchParams(search);
  const throwPx = urlNum(q, "throw", 15, 90, STICK_R);
  const follow = urlNum(q, "follow", 0, 4, STICK_FOLLOW);
  const th = Number.parseFloat(q.get("touchhandling") ?? "");
  const pad = urlFlag(q, "pad");
  const v: C3ControlVariant = {
    throw: throwPx,
    dead: urlNum(q, "dead", 0, throwPx / 2, Math.min(STICK_DEAD, throwPx / 2)),
    curve: urlNum(q, "curve", 0.3, 4, STICK_CURVE),
    follow,
    touchHandling: Number.isFinite(th) && th > 0 ? clamp(th, 0.05, 1.5) : -1,
    pad,
    finger: urlFlag(q, "finger"),
    retap: q.has("retap") ? urlFlag(q, "retap") : !pad,
    hand: handParam(search) ?? "auto",
  };
  if (q.has("drag") && urlFlag(q, "drag")) {
    v.drag = true;
    v.gain = urlNum(q, "gain", 0.25, 4, 1);
  }
  return v;
}

export function dragParam(search = pageSearch()): boolean | null {
  const q = new URLSearchParams(search);
  return q.has("drag") ? urlFlag(q, "drag") : null;
}

export function playVariant(s: Settings, search = pageSearch()): C3ControlVariant {
  const drag = dragParam(search) ?? s.touchSteer === "drag";
  const fixed = !drag && s.touchSteer === "fixed";
  return {
    drag,
    fixed,
    gain: 1,
    throw: STICK_R,
    dead: STICK_DEAD,
    curve: STICK_CURVE,
    follow: fixed ? 0 : STICK_FOLLOW,
    touchHandling: -1,
    pad: true,
    finger: true,
    retap: s.liftTap,
    hand: s.lungeButton,
  };
}

function onOff(v: boolean): string {
  return v ? "ON" : "OFF";
}

export function variantLines(v: C3ControlVariant): Array<string> {
  return [
    ...(v.drag ? [`DRAG TO POINT  GAIN ${v.gain ?? 1}X  LEASH 48PX  FULL 40PX`] : []),
    ...(v.fixed
      ? [
          `FIXED BASE  CATCH ${FIXED_CATCH}PX  RE-TAP ${TOUCH_RETAP_FIXED.windowMs}MS PAST ${FIXED_RETAP_OUTER}PX`,
        ]
      : []),
    `STICK ${v.throw}PX  DEAD ${v.dead}PX  CURVE ${v.curve}  FOLLOW ${v.follow > 0 ? v.follow : "OFF"}  TOUCH ${v.touchHandling > 0 ? `${v.touchHandling}S` : "KIT"}`,
    `DASH PAD ${onOff(v.pad)}  2ND FINGER ${onOff(v.finger)}  RE-TAP ${onOff(v.retap)}  PAD SIDE ${v.hand.toUpperCase()}`,
  ];
}
