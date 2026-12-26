/** The two buttons: thumb pads on a phone, keycaps beside the lane on a desktop. */
import { icon } from "../../downbeat-live/src/art.ts";
import type { Button } from "./combos.ts";
import { frame, rect, stamp } from "./draw.ts";
import { BAR } from "./engine.ts";
import type { Coach } from "./ghosts.ts";
import { NIGHT } from "./groove/brush.ts";
import type { Sign } from "./groove/head.ts";
import type { Layout } from "./layout.ts";
import { COLOUR } from "./signs.ts";

export function drawPads(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  signs: Record<Button, Sign>,
  down: Record<Button, boolean>,
  pressed: Record<Button, number>,
  beat: number,
  coach: Coach | null,
) {
  for (const button of ["F", "J"] as const) {
    const { x, y, w, h } = layout.pads[button];
    const flash = Math.max(0, 1 - (beat - pressed[button]) * 3);
    const held = down[button];
    rect(ctx, x, y, w, h, NIGHT, 0.95);
    rect(ctx, x + 1, y + 1, w - 2, h - 2, COLOUR[button], held ? 0.55 : flash * 0.6 + 0.1);
    frame(ctx, x, y, w, h, held ? "#ffffff" : COLOUR[button]);
    if (coach && beat >= 0) {
      const row = (coach.step[button] ?? "").replaceAll(" ", "");
      // Lights up as the taught press comes to the line.
      const tick = Math.ceil(beat * 2 - 0.5);
      if (row[((tick % BAR) + BAR) % BAR] === "x" && tick >= coach.from) {
        frame(ctx, x - 2, y - 2, w + 4, h + 4, "#ffffff");
        frame(ctx, x - 1, y - 1, w + 2, h + 2, COLOUR[button]);
      }
    }
    const drop = held || flash > 0.5 ? 2 : 0;
    const centre = x + w / 2;
    if (layout.keys) {
      // With one row in the lane, the cap says which key makes which picture.
      stamp(ctx, signs[button].icon, centre, y + h * 0.3 + drop);
      stamp(ctx, icon(button === "F" ? "keyF" : "keyJ"), centre, y + h * 0.72 + drop);
    } else {
      const size = Math.min(3, Math.floor(Math.min(w, h) / 20));
      stamp(ctx, signs[button].icon, centre, y + h / 2 + drop, size);
    }
  }
}
