import Phaser from "phaser";
import { fitView } from "./display.ts";
import { pine } from "./loading.ts";

const measure = () => fitView(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);

/** Opens the window and puts a game in it. */
export function boot(scene: typeof Phaser.Scene): void {
  const view = measure();
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    width: view.width,
    height: view.height,
    zoom: view.zoom,
    backgroundColor: "#3a1420",
    pixelArt: true,
    scale: { mode: Phaser.Scale.NONE },
    input: { activePointers: 5 },
    scene,
  });

  const refit = (): void => {
    const { width, height, zoom } = measure();
    // In this order: resize leaves the canvas's old CSS size alone when the zoom is 1, and setZoom always writes it.
    game.scale.resize(width, height);
    game.scale.setZoom(zoom);
  };
  window.addEventListener("resize", refit);
  window.addEventListener("orientationchange", refit);
  // A long press asks what something does, so the browser keeps its own menu to itself. A save still has to be pasted somewhere.
  window.addEventListener("contextmenu", (event) => {
    if (event.target !== document.querySelector("textarea")) {
      event.preventDefault();
    }
  });
  pine();
}
