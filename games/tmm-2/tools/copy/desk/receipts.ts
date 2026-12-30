import { isA } from "./look.ts";
import type { Actor } from "./actor.ts";

/** The whole page about the first line of RECEIPTS. */
export async function openRow(actor: Actor): Promise<void> {
  const row = actor.scene["overlays"]["card"]?.list.find(
    (each) => isA(each, "Rectangle") && each.input?.cursor,
  );
  if (row && isA(row, "Rectangle")) {
    const { centerX, centerY } = row.getBounds();
    await actor.press(centerX, centerY);
    await actor.play(0.2);
  }
}
