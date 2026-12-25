import type { Layout, Rect } from "../../layout.ts";

/** How something gets across. */
export type Path = "cross" | "halt" | "swoop" | "ride" | "climb" | "scurry" | "drift";

export interface Spot {
  x: number;
  y: number;
  angle: number;
}

export interface Ground {
  width: number;
  map: Rect;
  trump: Rect;
}

export const ground = ({ map, trump, ticker }: Layout): Ground => ({
  width: ticker.width,
  map,
  trump,
});

/** How far along a climb it stops. */
export const STUCK = 0.4;
const IN = 0.1;
const OUT = 0.92;

const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
const ease = (share: number): number => 1 - (1 - Math.min(1, Math.max(0, share))) ** 3;

/**
 * Where something is, given how far through its time it is. With reduced motion everything comes
 * and goes from the middle of the map.
 */
export function spotOn(
  path: Path,
  progress: number,
  { width, map, trump }: Ground,
  size: { width: number; height: number },
  calm: boolean,
): Spot {
  const middle = { x: map.x + map.width / 2, y: map.y + map.height * 0.46 };
  const from = -size.width / 2 - 4;
  const to = width + size.width / 2 + 4;
  if (calm) {
    return { ...middle, angle: 0 };
  }
  const bob = Math.sin(progress * 40);
  switch (path) {
    case "cross":
      return { x: mix(from, to, progress), y: middle.y + bob * 4, angle: bob * 3 };
    case "drift":
      return {
        x: mix(to, from, progress),
        y: middle.y + Math.sin(progress * 11) * map.height * 0.25,
        angle: Math.sin(progress * 8) * 8,
      };
    case "halt": {
      const x =
        progress < OUT
          ? mix(to, middle.x, ease(progress / IN))
          : mix(middle.x, from, ((progress - OUT) / (1 - OUT)) ** 2);
      return { x, y: middle.y + Math.sin(progress * 24) * 2, angle: 0 };
    }
    case "swoop": {
      const hair = { x: trump.x + trump.width / 2, y: trump.y + 26 };
      const dive = progress ** 1.6;
      return {
        x: mix(to, hair.x, dive),
        y: mix(map.y + 10, hair.y, dive) - Math.sin(progress * Math.PI) * 34,
        angle: Math.sin(progress * 22) * 9 - 6,
      };
    }
    case "ride":
      return {
        x: mix(to, from, progress),
        y: mix(map.y + size.height * 0.3, map.y + map.height * 0.75, progress),
        angle: 0,
      };
    case "climb": {
      const up = Math.min(progress, STUCK) / STUCK;
      const shudder = progress > STUCK ? Math.sin(progress * 300) * 0.6 : 0;
      return {
        x: mix(from, middle.x, ease(up)) + shudder,
        y: mix(map.y + map.height, middle.y, ease(up)),
        angle: 0,
      };
    }
    case "scurry": {
      const run = progress + Math.sin(progress * 26) * 0.035;
      const turn = Math.sin(progress * 17);
      return {
        x: mix(from, to, run),
        y: middle.y + turn * map.height * 0.3,
        angle: 90 + Math.cos(progress * 17) * 50,
      };
    }
  }
}
