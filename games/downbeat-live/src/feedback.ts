import type { CoreEvent, Key, Seat } from "./contract.ts";
import { EMBER, HAZE, LIGHT, RED, SKY } from "./theme.ts";

/** What a touch was worth. Each looks different on the line and on the pad. */
export type Verdict = "perfect" | "early" | "late" | "shut" | "free" | "miss" | "bare";

export const VERDICT_COLOR: Record<Verdict, number> = {
  perfect: LIGHT,
  early: SKY,
  late: EMBER,
  shut: HAZE,
  free: HAZE,
  miss: RED,
  bare: SKY,
};

/** What an event says about one character's own touch. */
export function judge(
  event: CoreEvent,
  seat: Seat,
): { key: Key; verdict: Verdict; offset: number } | null {
  if (event.actor !== seat) {
    return null;
  }
  if (event.type === "armed") {
    const { key, grade, offset } = event;
    return {
      key,
      offset,
      verdict: grade === "perfect" ? "perfect" : offset < 0 ? "early" : "late",
    };
  }
  if (event.type === "stray") {
    const verdict = event.reason === "unguarded" ? "bare" : event.until === null ? "free" : "shut";
    return { key: event.key, offset: 0, verdict };
  }
  if (event.type === "miss") {
    return { key: event.key, offset: 0, verdict: "miss" };
  }
  return null;
}
