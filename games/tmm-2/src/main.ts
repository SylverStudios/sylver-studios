import Phaser from "phaser";
import { fitView } from "./display.ts";
import { Enlarger } from "./enlarge.ts";
import { pine } from "./loading.ts";
import { GameScene } from "./scene.ts";

const measure = () => fitView(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);

const view = measure();
const game = new Phaser.Game({
  type: Phaser.WEBGL,
  width: view.width,
  height: view.height,
  zoom: view.zoom,
  // Where it is not solid there are letters. `Enlarger` looks for them, and sets the color behind everything.
  transparent: true,
  pixelArt: true,
  scale: { mode: Phaser.Scale.NONE },
  input: { activePointers: 5 },
  scene: GameScene,
});

const enlarger = new Enlarger(game, view);

const refit = (): void => {
  const now = measure();
  const { width, height, zoom } = now;
  // In this order: resize leaves the canvas's old CSS size alone when the zoom is 1, and setZoom always writes it.
  game.scale.resize(width, height);
  game.scale.setZoom(zoom);
  enlarger.fit(now);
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
