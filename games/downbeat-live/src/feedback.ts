import type { CoreEvent, Key } from "./contract.ts";
import { EMBER, HAZE, LIGHT, RED, SKY } from "./theme.ts";

/** What a touch was worth. Each looks different on the line and on the pad. */
export type Verdict = "perfect" | "early" | "late" | "shut" | "free" | "miss";

export const VERDICT_COLOR: Record<Verdict, number> = {
  perfect: LIGHT,
  early: SKY,
  late: EMBER,
  shut: HAZE,
  free: HAZE,
  miss: RED,
};

export function judge(event: CoreEvent): { key: Key; verdict: Verdict; offset: number } | null {
  if (event.type === "armed") {
    const { key, grade, offset } = event;
    return {
      key,
      offset,
      verdict: grade === "perfect" ? "perfect" : offset < 0 ? "early" : "late",
    };
  }
  if (event.type === "stray") {
    return { key: event.key, offset: 0, verdict: event.until === null ? "free" : "shut" };
  }
  if (event.type === "miss" && event.actor === "tank") {
    return { key: event.key, offset: 0, verdict: "miss" };
  }
  return null;
}
