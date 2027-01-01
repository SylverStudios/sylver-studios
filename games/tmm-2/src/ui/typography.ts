import type Phaser from "phaser";
import type { FontKey } from "../art/art.ts";

/** How far apart the lines of a story are. */
const LINE = 12;

/**
 * The space between one text and the next, in pixels of the game, and the only place that says how much.
 * - `tied`: they belong together, like a heading and what is under it, or a quote and who said it.
 * - `paragraph`: the next one goes on with the same subject. An empty line.
 * - `section`: something else begins. Two empty lines.
 */
export const GAP = { tied: LINE / 3, paragraph: LINE, section: LINE * 2 } as const;
export type Gap = keyof typeof GAP;

/** The large fonts have more blank pixels over and under their letters than `body`, and this many of them are part of the gap. */
const BLANK: Readonly<Record<FontKey, { over: number; under: number }>> = {
  label: { over: 2, under: 0 },
  "label-plain": { over: 3, under: 1 },
  title: { over: 4, under: 3 },
  "title-plain": { over: 5, under: 5 },
  body: { over: 0, under: 0 },
  "body-small": { over: 0, under: 0 },
  cash: { over: 10, under: 8 },
};

/** From the foot of a text in one font to the top of the next, so that a gap looks the same between any two. */
export const between = (gap: Gap, above: FontKey, below: FontKey): number =>
  GAP[gap] - BLANK[above].under - BLANK[below].over;

/** One text of several paragraphs, as `Paragraphs` prints it. Whatever is empty is left out. */
export const paragraphs = (...all: ReadonlyArray<string | false | undefined>): string =>
  all.filter(Boolean).join("\n\n");

/** Prints a text of one or more paragraphs in `body`, each under the last. */
export class Paragraphs {
  readonly root: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  private printed = "";
  width = 0;
  height = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.root = scene.add.container(0, 0);
  }

  write(text: string, widest: number): void {
    const now = `${widest} ${text}`;
    if (now === this.printed) {
      return;
    }
    this.printed = now;
    this.root.removeAll(true);
    this.width = 0;
    this.height = 0;
    for (const words of text.split("\n\n")) {
      const y = this.height === 0 ? 0 : this.height + between("paragraph", "body", "body");
      const each = this.scene.add
        .bitmapText(0, y, "body", "")
        .setLineSpacing(1)
        .setMaxWidth(widest)
        .setText(words);
      this.root.add(each);
      this.width = Math.max(this.width, each.width);
      this.height = y + Math.ceil(each.height);
    }
  }
}
