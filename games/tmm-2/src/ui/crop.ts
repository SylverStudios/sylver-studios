import type Phaser from "phaser";

/** Things of which only what is between two heights of the screen is drawn. All of them, while `between` gives null. */
export function cropped(
  scene: Phaser.Scene,
  parts: Array<Phaser.GameObjects.GameObject>,
  between: () => { top: number; height: number } | null,
): Phaser.GameObjects.Container {
  const all = scene.add.container(0, 0, parts);
  all.addRenderStep((renderer, object, context, matrix, step = 0, list, at) => {
    const seen = between();
    if (seen === null) {
      all.renderWebGLStep(renderer, object, context, matrix, step + 1, list, at);
      return;
    }
    const cut = context.getClone();
    cut.setScissorBox(0, Math.round(seen.top), scene.scale.width, Math.round(seen.height));
    cut.setScissorEnable(true);
    cut.use();
    all.renderWebGLStep(renderer, object, cut, matrix, step + 1, list, at);
    cut.release();
  }, 0);
  return all;
}
