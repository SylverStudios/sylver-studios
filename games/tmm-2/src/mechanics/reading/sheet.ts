import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import { between } from "../../ui/typography.ts";
import type { Gap } from "../../ui/typography.ts";
import { Portrait } from "./portrait.ts";
import type { Reading } from "./readings.ts";

export const PAPER = 0xf6_f1_e4;
const GRAY = 0x6a_60_5a;
const PAD = 8;
export const STRIP = 15;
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
  /** Where the last of its words end, or the picture beside them. */
  end: number;
}

/** How the desk that edits the words knows that a text goes on with the one before it. */
export const GOES_ON = "goes-on";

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
    sheet = lay(scene, reading, width, step, tallest === Infinity);
    if (sheet.height <= tallest) {
      break;
    }
  }
  return sheet!;
}

/** The black strip along the top, and what is on it. */
export function strip(scene: Phaser.Scene, kicker: string, width: number) {
  return scene.add.container(0, 0, [
    scene.add.rectangle(0, 0, width, STRIP, PALETTE.ink).setOrigin(0),
    scene.add
      .bitmapText(Math.round(width / 2), 8, "label", kicker)
      .setOrigin(0.5)
      .setTint(0xff_ff_ff),
  ]);
}

function lay(
  scene: Phaser.Scene,
  { kicker, title, picture, note, parts }: Reading,
  width: number,
  { font, small, bare = false }: (typeof STEPS)[number],
  /** Whether a text that is longer than the picture beside it goes on under that. */
  flows: boolean,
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
  let last: FontKey = "title-plain";
  const leave = (gap: Gap, next: FontKey): void => {
    y += between(gap, last, next);
  };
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
    last = key;
    const { wrappedText } = text.getTextBounds(true);
    const lines = (wrappedText || words).split("\n");
    const fit = Math.max(1, Math.ceil(((under - y) * lines.length) / text.height));
    if (flows && beside && lines.length > fit) {
      // The breaks are not all his, so it is the letters that say where it was cut.
      let letters = lines.slice(0, fit).join("").replaceAll(/\s/g, "").length;
      let end = 0;
      while (letters > 0) {
        letters -= /\s/.test(words.charAt(end)) ? 0 : 1;
        end++;
      }
      text.setText(words.slice(0, end).trimEnd());
      y = Math.max(under, y + Math.ceil(text.height));
      write(key, tint, words.slice(end).trimStart(), leading);
      root.list.at(-1)!.setName(GOES_ON);
      return x;
    }
    y += Math.ceil(text.height);
    return x;
  };

  root.add(strip(scene, kicker, width));
  y -= 4;
  write("title-plain", PALETTE.crimson, title, -7);
  if (note) {
    leave("tied", "label-plain");
    write("label-plain", PALETTE.ink, note, 2);
  }
  const rules: Array<{ x: number; y: number }> = [];
  parts.forEach(({ head, text, by }, i) => {
    const first = note ? "paragraph" : "tied";
    leave(i === 0 ? first : head ? "section" : "paragraph", head ? "label-plain" : font);
    if (head) {
      const x = write("label-plain", PALETTE.crimson, head, 2);
      rules.push({ x, y: y - 13 });
      leave("tied", font);
    }
    write(font, PALETTE.ink, text, 1);
    if (by) {
      leave("tied", "label-plain");
      write("label-plain", GRAY, by, 2);
    }
  });
  const end = Math.max(y, frame.width > 0 ? under - 4 : 0);
  const height = end + 5;
  paper.fillStyle(PAPER).fillRect(0, 0, width, height).fillStyle(PALETTE.crimson);
  rules.forEach(({ x, y: at }) => paper.fillRect(x, at, width - x - PAD, 1));
  return { root, height, end };
}
