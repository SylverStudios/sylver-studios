import { expect, it } from "vite-plus/test";
import { flow } from "./flow.ts";
import type { Bounds } from "./flow.ts";

/** Wraps like the real one, with every letter one wide. */
class Text {
  text = "";
  private room = 0;

  setMaxWidth(room: number): void {
    this.room = room;
  }

  setText(text: string): void {
    this.text = text;
  }

  getTextBounds(): Bounds {
    let line = 0;
    const words = this.text.split(" ").map((word) => {
      const fits = line === 0 || line + 1 + word.length <= this.room;
      const before = line === 0 ? "" : fits ? " " : "\n";
      line = fits ? line + before.length + word.length : word.length;
      return before + word;
    });
    return { wrappedText: words.join("") };
  }
}

const run = (words: string, lines: number): [string, string] => {
  const [beside, under] = [new Text(), new Text()];
  flow(beside, under, words, { beside: 9, under: 20, lines });
  return [beside.text, under.text];
};

it("runs on under a picture without losing a word", () => {
  expect(run("You said it could have them.", 2)).toEqual(["You said it could", "have them."]);
  expect(run("You said it could have them.", 9)).toEqual(["You said it could have them.", ""]);
});
