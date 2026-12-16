import { C3 } from "../../sim/proto/colony3.ts";
import type { C3ControlVariant } from "../../sim/proto/colony3.ts";
import { clamp } from "../../sim/math.ts";
import type { RetapTuning } from "./gesture.ts";

export const STICK_R = 35;
export const STICK_DEAD = 5.3;
export const STICK_FOLLOW = 1.6;
export const TOUCH_RETAP: RetapTuning = { windowMs: 220, radius: 48, minHoldMs: 150 };

export function handParam(search = window.location.search): "left" | "right" | null {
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

export function controlVariant(search = window.location.search): C3ControlVariant {
  const q = new URLSearchParams(search);
  const throwPx = urlNum(q, "throw", 15, 90, STICK_R);
  const follow = urlNum(q, "follow", 0, 4, STICK_FOLLOW);
  const th = Number.parseFloat(q.get("touchhandling") ?? "");
  return {
    throw: throwPx,
    dead: urlNum(q, "dead", 0, throwPx / 2, Math.min(STICK_DEAD, throwPx / 2)),
    curve: urlNum(q, "curve", 0.3, 4, C3.stickCurve),
    follow: follow < 1 ? 0 : follow,
    touchHandling: Number.isFinite(th) && th > 0 ? clamp(th, 0.05, 1.5) : -1,
    pad: urlFlag(q, "pad"),
    finger: urlFlag(q, "finger"),
    retap: urlFlag(q, "retap"),
    hand: handParam(search) ?? "auto",
  };
}

function onOff(v: boolean): string {
  return v ? "ON" : "OFF";
}

export function variantLines(v: C3ControlVariant): Array<string> {
  return [
    `STICK ${v.throw}PX  DEAD ${v.dead}PX  CURVE ${v.curve}  FOLLOW ${v.follow > 0 ? v.follow : "OFF"}  TOUCH ${v.touchHandling > 0 ? `${v.touchHandling}S` : "KIT"}`,
    `DASH PAD ${onOff(v.pad)}  2ND FINGER ${onOff(v.finger)}  RE-TAP ${onOff(v.retap)}  PAD SIDE ${v.hand.toUpperCase()}`,
  ];
}
