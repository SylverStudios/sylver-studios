import { fitView } from "../../src/display.ts";
import { layout } from "../../src/layout.ts";
import type { Layout } from "../../src/layout.ts";
import { Mistake } from "../command.ts";

export interface Size {
  name: string;
  /** In the browser's own pixels. */
  width: number;
  height: number;
  /** How many pixels of the screen each of those is. */
  ratio: number;
  touch: boolean;
  /** How many pixels of the screen each of the game's own is. */
  scale: number;
  /** Where everything is, in the game's own pixels. */
  spots: Layout;
}

/** The sizes that everything is looked at in: a laptop, two phones and the smallest phone there is. */
export const SIZES = ["1280x720", "390x760", "390x664", "320x568"];

/** A size by its name: "390x760", or "768x1024@2" for a screen with another ratio. A tall one is a phone. */
export function sizeOf(name: string): Size {
  const [, width, height, given] = (/^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(name) ?? []).map(Number);
  if (!width || !height) {
    throw new Mistake(
      `"${name}" is no size. Write it as 390x760, or 768x1024@2 for its pixel ratio.`,
    );
  }
  const touch = height > width;
  const ratio = given || (touch ? (width < 360 ? 2 : 3) : 1);
  const view = fitView(width, height, ratio);
  return {
    name,
    width,
    height,
    ratio,
    touch,
    scale: view.zoom * ratio,
    spots: layout(view.width, view.height),
  };
}
