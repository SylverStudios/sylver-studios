import { expect, test } from "vite-plus/test";
import { settle } from "./settle.ts";

const screen = { width: 293, height: 498 };
const cash = { x: 20, y: 2, width: 253, height: 56 };
const news = { x: 0, y: 474, width: 293, height: 24 };
const size = { width: 80, height: 20 };

test("words with nothing in their way go where they were sent", () => {
  expect(settle({ x: 150, y: 200, rise: 46 }, size, screen, [cash, news])).toEqual({
    x: 150,
    y: 200,
    rise: 46,
  });
});

test("words stop under the cash and over the news", () => {
  const up = settle({ x: 150, y: 90, rise: 74 }, size, screen, [cash, news]);
  expect(up.y).toBe(90);
  expect(up.y - up.rise - size.height / 2).toBeGreaterThanOrEqual(cash.y + cash.height);
  const inside = settle({ x: 150, y: 30, rise: 20 }, size, screen, [cash, news]);
  expect(inside.y - inside.rise - size.height / 2).toBeGreaterThanOrEqual(cash.y + cash.height);
  const down = settle({ x: 150, y: 460, rise: -30 }, size, screen, [cash, news]);
  expect(down.y - down.rise + size.height / 2).toBeLessThanOrEqual(news.y);
});

test("words are never cut off at the side", () => {
  expect(settle({ x: 5, y: 200, rise: 0 }, size, screen, []).x).toBe(42);
  expect(settle({ x: 290, y: 200, rise: 0 }, size, screen, []).x).toBe(251);
});

test("words go to the right of his phone, and only at its height", () => {
  const phone = { x: 160, y: 300, width: 27, height: 70 };
  const moved = settle({ x: 170, y: 360, rise: 40 }, size, screen, [], phone);
  expect(moved.x - size.width / 2).toBeGreaterThanOrEqual(phone.x + phone.width);
  expect(settle({ x: 170, y: 440, rise: 20 }, size, screen, [], phone).x).toBe(170);
});
