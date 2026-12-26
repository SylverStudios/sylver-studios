import { FONT_SIZE } from "../art/art.ts";
import type { FontKey } from "../art/art.ts";

/** What this asks of a bitmap text. */
interface Text {
  readonly height: number;
  setFont: (font: string, size: number) => void;
  setLineSpacing: (dots: number) => void;
  setText: (words: string) => void;
}

/** From the largest down. The last has nothing but capitals. */
const STEPS: ReadonlyArray<{ font: FontKey; leading: number }> = [
  { font: "body", leading: 1 },
  { font: "body-small", leading: 1 },
  { font: "label", leading: 1 },
];

/** Prints a description in the largest font in which it is no taller than this. Set its width first. */
export function fit(text: Text, words: string, tall: number): void {
  for (const { font, leading } of STEPS) {
    text.setFont(font, FONT_SIZE[font]);
    text.setLineSpacing(leading);
    text.setText(font === "label" ? words.toUpperCase() : words);
    if (text.height <= tall) {
      return;
    }
  }
}
