import { expect, test } from "vite-plus/test";
import { changed } from "./changes.ts";
import type { Game } from "./game.ts";
import type { PlayerId } from "./roster.ts";
import { compare, report } from "./table.ts";

const game = (player: PlayerId, seed: number, minutes: number): Game => ({
  player,
  seed,
  won: true,
  minutes: minutes * 6,
  dull: 20,
  clicks: 100,
  opening: 50,
  clicking: 1,
  read: 0,
  eras: Array.from({ length: 6 }, () => ({
    minutes,
    purchases: 9,
    thirds: [9, 9, 9],
    wait: 1.5,
    price: 3,
    clicked: 0.5,
  })),
});
const games = [
  game("grabs", 1, 10),
  game("grabs", 2, 12),
  game("thinks", 1, 8),
  game("thinks", 2, 9),
];

test("the table has every column it promises, and the spread between seeds", () => {
  const lines = report(games).split("\n");
  const eras = "Kid +Casinos +Apprentice +First +Exile +Second";
  expect(
    lines.filter((line) =>
      new RegExp(`^Player +${eras}( +Whole game +Longest wait, s)?$`).test(line),
    ),
  ).toHaveLength(6);
  for (const title of [
    "MINUTES",
    "PURCHASES A MINUTE",
    "SECONDS UNTIL",
    "PRICE OF A PURCHASE",
    "PERCENT OF THE MONEY",
    "WHAT IT IS WORTH",
  ]) {
    expect(lines.some((line) => line.startsWith(title))).toBe(true);
  }
  expect(lines.find((line) => line.startsWith("grabs"))).toMatch(
    /11\.0 ±1\.4 .*66\.0 ±8\.5 +20\.0$/,
  );
  expect(lines.at(-1)).toMatch(/\(grabs - thinks\) +\+15\.0 ±4\.2$/);
  expect(compare(games, games).split("\n").at(-1)).toMatch(/^thinks( +0\.0 ±0\.0){7}$/);
});

test("a file of changed numbers changes what it names, and says what does not fit", () => {
  const eras = [
    { id: "a", payback: [2, 4], fame: 1 },
    { id: "b", payback: [6], fame: 1 },
  ];
  expect(changed(eras, { "*": { payback: "x2" }, b: { fame: 5 } }, "PLAYED")).toEqual([
    { id: "a", payback: [4, 8], fame: 1 },
    { id: "b", payback: [12], fame: 5 },
  ]);
  expect(() => changed(eras, { c: { fame: 5 } }, "PLAYED")).toThrow(
    'PLAYED has nothing called "c"',
  );
  expect(() => changed(eras, { a: { fame: "no" } }, "PLAYED")).toThrow("cannot replace");
});
