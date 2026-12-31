import type Phaser from "phaser";
import type { Rect } from "../layout.ts";

/** Things of which only what is in a part of the screen is drawn. All of them, while `inside` gives null. */
export function cropped(
  scene: Phaser.Scene,
  parts: Array<Phaser.GameObjects.GameObject>,
  inside: () => Rect | null,
): Phaser.GameObjects.Container {
  const all = scene.add.container(0, 0, parts);
  all.addRenderStep((renderer, object, context, matrix, step = 0, list, at) => {
    const seen = inside();
    if (seen === null) {
      all.renderWebGLStep(renderer, object, context, matrix, step + 1, list, at);
      return;
    }
    const cut = context.getClone();
    const { x, y, width, height } = seen;
    cut.setScissorBox(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
    cut.setScissorEnable(true);
    cut.use();
    all.renderWebGLStep(renderer, object, cut, matrix, step + 1, list, at);
    cut.release();
  }, 0);
  return all;
}
