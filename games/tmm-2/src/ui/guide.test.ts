import { expect, it } from "vite-plus/test";
import { besideRow } from "./guide.ts";

const row = (y: number) => ({ x: 482, y, width: 150, height: 40 });

it("points at a row only where that is clear of his cronies", () => {
  const cronies = { x: 240, y: 230, width: 240, height: 100 };
  const [high, low] = [row(150), row(215)];
  expect(besideRow({ at: high, under: row(90) }, cronies)).toMatchObject({ y: 170 });
  expect(besideRow({ at: low, under: row(90) }, cronies)).toMatchObject({
    y: 110,
    frame: low,
    silent: false,
  });
  expect(besideRow({ at: low, under: low }, cronies)).toMatchObject({ frame: low, silent: true });
});
