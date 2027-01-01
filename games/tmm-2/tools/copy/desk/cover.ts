import type Phaser from "phaser";
import { overlap } from "../../../src/layout.ts";
import type { Rect } from "../../../src/layout.ts";
import type { GameScene } from "../../../src/scene.ts";
import { isA } from "./look.ts";

type Thing = Phaser.GameObjects.GameObject;
type Shown = Thing & { visible: boolean };

/** How much one of the colors of a pixel has to change to be seen. */
const SEEN = 24;
/** Fewer pixels than this are not words. */
const LEAST = 12;
/** How much of some words has to be in sight. The dots under a label may cross a tail or two. */
export const ENOUGH = 0.9;

/** What lets more than half of it through only colors the words, as a flash does. */
const TINT = 0.5;

interface Sight {
  /** How much of the words is in sight, from 0 to 1. */
  share: number;
  /** What is in front of the rest. */
  under: ReadonlyArray<string>;
}

const canHide = (thing: Thing): thing is Shown => "visible" in thing && thing.visible === true;

/** Leaves these out for as long as something is done. */
function without<T>(things: ReadonlyArray<Thing>, act: () => T): T {
  const hidden = things.filter(canHide);
  hidden.forEach((each) => (each.visible = false));
  try {
    return act();
  } finally {
    hidden.forEach((each) => (each.visible = true));
  }
}

/** Draws the game as it stands, with no time going by, and gives back the pixels. */
function drawn({ game }: GameScene): Uint8Array {
  const { renderer } = game;
  if (!("gl" in renderer)) {
    throw new Error("Only WebGL says what it has drawn.");
  }
  const { gl } = renderer;
  window.stopwatch.drawing(() => {
    renderer.preRender();
    game.scene.render(renderer);
    renderer.postRender();
  });
  const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
  const pixels = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return pixels;
}

/** Where some words change the picture. */
function inkOf(scene: GameScene, words: Thing): ReadonlySet<number> {
  const now = drawn(scene);
  const bare = without([words], () => drawn(scene));
  const ink = new Set<number>();
  for (let i = 0; i < now.length; i += 4) {
    if ([0, 1, 2].some((part) => Math.abs(now[i + part]! - bare[i + part]!) > SEEN)) {
      ink.add(i);
    }
  }
  return ink;
}

/** How many numbers follow each of the commands that say nothing about where, and what a rectangle is: Phaser's own list. */
const PLAIN: ReadonlyMap<number, number> = new Map([
  [6, 3],
  [7, 2],
]);
const RECTANGLE = 3;

/** The rectangles that something drawn by hand is made of. Null if it is made of anything else. */
function rectanglesOf({ commandBuffer: all }: Phaser.GameObjects.Graphics) {
  const found: Array<Rect> = [];
  for (let i = 0; i < all.length; i++) {
    const command = Number(all[i]);
    if (command === RECTANGLE) {
      const [x = 0, y = 0, width = 0, height = 0] = all.slice(i + 1, i + 5).map(Number);
      found.push({ x, y, width, height });
      i += 4;
    } else if (PLAIN.has(command)) {
      i += PLAIN.get(command)!;
    } else {
      return null;
    }
  }
  return found;
}

/** Whether anything of it could be in front of a place. */
function mayCover(thing: Thing, at: Rect): boolean {
  if (!canHide(thing) || ("alpha" in thing && thing.alpha === 0) || isA(thing, "Zone")) {
    return false;
  }
  if (isA(thing, "Rectangle") && thing.alpha * thing.fillAlpha < TINT) {
    return false;
  }
  if (isA(thing, "Container")) {
    return thing.list.some((each) => mayCover(each, at));
  }
  if (isA(thing, "Graphics")) {
    const { tx, ty, scaleX, scaleY } = thing.getWorldTransformMatrix();
    return (
      rectanglesOf(thing)?.some(({ x, y, width, height }) =>
        overlap(
          {
            x: tx + x * scaleX,
            y: ty + y * scaleY,
            width: width * scaleX,
            height: height * scaleY,
          },
          at,
        ),
      ) ?? true
    );
  }
  return !isA(thing, "Image", "Rectangle", "Sprite", "BitmapText", "Text")
    ? true
    : overlap(thing.getBounds(), at);
}

/** What somebody would call it: what it says, or else what kind of thing it is. */
function nameOf(thing: Thing): string {
  const said: Array<string> = [];
  const visit = (each: Thing): void => {
    if (isA(each, "Container")) {
      each.list.forEach(visit);
    } else if (canHide(each) && isA(each, "BitmapText", "Text") && each.text !== "") {
      said.push(each.text);
    }
  };
  visit(thing);
  return said.length > 0 ? `"${said.join(" ").slice(0, 40)}"` : thing.type.toLowerCase();
}

/** Looks whether anything is in front of some words. What is on the same card as they are does not count. */
export function sightOf(scene: GameScene, words: Thing, at: Rect): Sight {
  scene.children.depthSort();
  let own = words;
  while (own.parentContainer) {
    own = own.parentContainer;
  }
  const { list } = scene.children;
  const place = list.indexOf(own);
  const front = list.slice(place + 1).filter((each) => mayCover(each, at));
  if (front.length === 0) {
    return { share: 1, under: [] };
  }
  // Only the words and what may be in front of them, which takes a fraction of the time.
  const others = list.filter((each) => each !== own && !front.includes(each));
  const measure = (behind: ReadonlyArray<Thing>) => {
    const all = without([...behind, ...front], () => inkOf(scene, words));
    const shareWith = (kept: ReadonlyArray<Thing>): number => {
      const gone = front.filter((each) => !kept.includes(each));
      const ink = without([...behind, ...gone], () => inkOf(scene, words));
      return [...all].filter((each) => ink.has(each)).length / Math.max(1, all.size);
    };
    return { size: all.size, shareWith };
  };
  let { size, shareWith } = measure(others);
  if (size < LEAST) {
    // Dark words do not show without what is behind them.
    ({ size, shareWith } = measure([]));
  }
  // Where there is still nothing to see, it is not for what is in front.
  const share = size < LEAST ? 1 : shareWith(front);
  const under =
    share >= ENOUGH ? [] : front.filter((each) => shareWith([each]) < ENOUGH).map(nameOf);
  // What is looked at is the game with everything in it.
  drawn(scene);
  return { share, under };
}
