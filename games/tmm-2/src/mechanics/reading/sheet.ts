import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import { Portrait } from "./portrait.ts";
import type { Reading } from "./readings.ts";

export const PAPER = 0xf6_f1_e4;
const GRAY = 0x6a_60_5a;
const PAD = 8;
const STRIP = 15;
/** The widest a picture may be without crowding the words. */
const BESIDE = 0.52;

/** From the most comfortable down. The last goes without the picture. */
const STEPS: ReadonlyArray<{ font: FontKey; small: boolean; bare?: boolean }> = [
  { font: "body", small: false },
  { font: "body", small: true },
  { font: "body-small", small: true },
  { font: "body-small", small: true, bare: true },
];

export interface Sheet {
  root: Phaser.GameObjects.Container;
  height: number;
}

/** Prints something to read on a sheet of paper, with its top left corner at 0, 0. It is as tall as it needs to be, and shrinks if that is too tall. */
export function print(
  scene: Phaser.Scene,
  reading: Reading,
  width: number,
  tallest: number,
): Sheet {
  let sheet: Sheet | null = null;
  for (const step of STEPS) {
    sheet?.root.destroy();
    sheet = lay(scene, reading, width, step);
    if (sheet.height <= tallest) {
      break;
    }
  }
  return sheet!;
}

function lay(
  scene: Phaser.Scene,
  { kicker, title, picture, note, parts }: Reading,
  width: number,
  { font, small, bare = false }: (typeof STEPS)[number],
): Sheet {
  const paper = scene.add.graphics();
  const root = scene.add.container(0, 0, [paper]);
  const top = STRIP + 5;
  let frame = { width: 0, height: 0 };
  if (picture && !bare && scene.textures.exists(picture.texture)) {
    const portrait = new Portrait(scene);
    frame = portrait.show(picture, PAD, top, small);
    if (frame.width > width * BESIDE) {
      frame = portrait.show(picture, PAD, top, true);
    }
    root.add(portrait.root);
  }
  const under = top + frame.height + 4;
  let y = top;
  /** Beside the picture for as long as it lasts, and under it from then on. */
  const write = (key: FontKey, tint: number, words: string, leading: number): number => {
    const beside = frame.width > 0 && y < under - 8;
    const x = beside ? PAD + frame.width + 7 : PAD;
    y = beside ? y : Math.max(y, frame.width > 0 ? under : y);
    const text = scene.add
      .bitmapText(x, y, key, "", FONT_SIZE[key])
      .setTint(tint)
      .setLineSpacing(leading)
      .setMaxWidth(width - x - PAD)
      .setText(words);
    root.add(text);
    y += Math.ceil(text.height);
    return x;
  };

  root.add(
    scene.add
      .bitmapText(Math.round(width / 2), 8, "label", kicker)
      .setOrigin(0.5)
      .setTint(0xff_ff_ff),
  );
  y -= 4;
  write("title-plain", PALETTE.crimson, title, -7);
  y -= 1;
  if (note) {
    write("label-plain", PALETTE.ink, note, 2);
    y += 4;
  }
  const rules: Array<{ x: number; y: number }> = [];
  for (const { head, text, by } of parts) {
    if (head) {
      y += 6;
      const x = write("label-plain", PALETTE.crimson, head, 2);
      rules.push({ x, y: y - 13 });
      y += 3;
    }
    write(font, PALETTE.ink, text, 1);
    y += 3;
    if (by) {
      write("label-plain", GRAY, by, 2);
      y += 3;
    }
  }
  const height = Math.max(y + 2, frame.width > 0 ? under + 2 : 0);
  paper
    .fillStyle(PAPER)
    .fillRect(0, 0, width, height)
    .fillStyle(PALETTE.ink)
    .fillRect(0, 0, width, STRIP)
    .fillStyle(PALETTE.crimson);
  rules.forEach(({ x, y: at }) => paper.fillRect(x, at, width - x - PAD, 1));
  return { root, height };
}
