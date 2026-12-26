import type Phaser from "phaser";
import { services } from "../services.ts";
import { nine, pixelText } from "./widgets.ts";

export function showUnlockToast(
  scene: Phaser.Scene,
  y: number,
  kind: string,
  name: string,
  color: number,
  icon: string,
): Phaser.GameObjects.Container {
  const L = services.layout;
  const u = L.ui;
  const head = pixelText(scene, 0, -5 * u, kind, { bold: true, outline: true, color });
  const label = pixelText(scene, 0, 5 * u, name, { bold: true, outline: true });
  const art = icon ? services.art.get(icon) : null;
  const textW = Math.max(head.width, label.width) / u;
  const w = Math.ceil(textW + (art ? 34 : 16));
  const panel = nine(scene, "ui.panel", 0, 0, w, 26);
  const parts: Array<Phaser.GameObjects.GameObject> = [panel, head, label];
  if (art) {
    const s = Math.max(1, Math.floor((u * 18) / Math.max(art.fw, art.fh)));
    const img = scene.add.sprite(-(w / 2 - 13) * u, 0, art.tex, 0).setScale(s);
    parts.push(img);
    head.x += 9 * u;
    label.x += 9 * u;
  }
  const box = scene.add.container(L.w / 2, y + 20 * u, parts).setAlpha(0);
  scene.tweens.add({ targets: box, y, alpha: 1, duration: 320, ease: "Back.Out" });
  scene.tweens.add({
    targets: box,
    y: y + 16 * u,
    alpha: 0,
    delay: 2000,
    duration: 320,
    ease: "Quad.In",
    onComplete: () => box.destroy(),
  });
  return box;
}
