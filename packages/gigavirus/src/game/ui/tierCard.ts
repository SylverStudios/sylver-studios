import type Phaser from "phaser";
import type { Rarity } from "../../sim/mutations.ts";
import { services } from "../services.ts";
import { snap, uiScale } from "./widgets.ts";

/**
 * A draft card's panel: the generated \`ui.card.<tier>\` nine-slice, already in its tier's colour. An Evolution has no
 * card of its own and sits on the plain \`ui.panel\` inside its gold frame.
 */
export function tierPanel(
  scene: Phaser.Scene,
  rarity: Rarity,
  x: number,
  y: number,
  wUi: number,
  hUi: number,
): Phaser.GameObjects.NineSlice {
  const info = services.art.get(rarity === "evolution" ? "ui.panel" : `ui.card.${rarity}`);
  const [l, t, r, b] = info.slice;
  const ns = scene.add.nineslice(
    snap(x),
    snap(y),
    info.tex,
    0,
    Math.max(wUi, l + r + 1),
    Math.max(hUi, t + b + 1),
    l,
    r,
    t,
    b,
  );
  ns.setScale(uiScale());
  return ns;
}
