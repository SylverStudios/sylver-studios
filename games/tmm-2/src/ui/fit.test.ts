import { expect, it } from "vite-plus/test";
import { fit } from "./fit.ts";

/** A text on one line, as tall as its font. */
class Text {
  words = "";
  height = 0;

  setFont(_: string, size: number): void {
    this.height = size;
  }

  setLineSpacing(): void {}

  setText(words: string): void {
    this.words = words;
  }
}

it("prints a description in the largest font that fits", () => {
  const heights = [10, 9, 1].map((tall) => {
    const text = new Text();
    fit(text, "Really", tall);
    return [text.height, text.words];
  });
  expect(heights).toEqual([
    [10, "Really"],
    [8, "Really"],
    [8, "REALLY"],
  ]);
});
