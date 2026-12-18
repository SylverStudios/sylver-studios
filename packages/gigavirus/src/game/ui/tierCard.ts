import type Phaser from "phaser";
import type { Rarity } from "../../sim/mutations.ts";
import { services } from "../services.ts";
import { recolorCard } from "./tiers.ts";
import { snap, uiScale } from "./widgets.ts";

/**
 * A draft card's panel in its tier's colour: the generated \`ui.card.<tier>\` once it exists, otherwise a stand-in
 * recoloured from \`ui.panel\` (bezel to the tier ramp, face washed) or, for Legendary, its own art with the face washed.
 */
export function tierPanel(
  scene: Phaser.Scene,
  rarity: Rarity,
  x: number,
  y: number,
  wUi: number,
  hUi: number,
): Phaser.GameObjects.NineSlice {
  const own = `ui.card.${rarity}`;
  const legendary = rarity === "legendary";
  const source = legendary ? "ui.card.legendary" : services.art.has(own) ? own : "ui.panel";
  const info = services.art.get(source);
  const key = source === own ? info.tex : tintedTexture(scene, info.tex, rarity, legendary);
  const [l, t, r, b] = info.slice;
  const ns = scene.add.nineslice(
    snap(x),
    snap(y),
    key,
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

function tintedTexture(
  scene: Phaser.Scene,
  tex: string,
  rarity: Rarity,
  keepBezel: boolean,
): string {
  const key = `ui.card.standin.${rarity}`;
  if (scene.textures.exists(key)) {
    return key;
  }
  const frame = scene.textures.getFrame(tex);
  const src = frame.source.image;
  if (!src) {
    return tex;
  }
  const canvas = document.createElement("canvas");
  canvas.width = frame.cutWidth;
  canvas.height = frame.cutHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return tex;
  }
  ctx.drawImage(
    src,
    frame.cutX,
    frame.cutY,
    frame.cutWidth,
    frame.cutHeight,
    0,
    0,
    frame.cutWidth,
    frame.cutHeight,
  );
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  recolorCard(data.data, rarity, keepBezel);
  ctx.putImageData(data, 0, 0);
  scene.textures.addCanvas(key, canvas);
  return key;
}
