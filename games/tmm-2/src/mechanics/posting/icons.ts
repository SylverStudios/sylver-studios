import type Phaser from "phaser";

/** Small signs drawn a pixel at a time. White, so they can be tinted. */
const ICONS = {
  heart: [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."],
  repost: [
    "..#......",
    ".####..#.",
    "#.#....##",
    "#......#.",
    ".#......#",
    "##....#.#",
    ".#..####.",
    "......#..",
  ],
  check: [
    "..#####..",
    ".#######.",
    "######.##",
    "#####.###",
    "#.##.####",
    "##..#####",
    ".#######.",
    "..#####..",
  ],
  moon: ["..###..", ".##....", "##.....", "##.....", "##.....", ".##...#", "..####."],
};

export const icon = (key: keyof typeof ICONS): string => `posting-${key}`;

export function drawIcons(scene: Phaser.Scene): void {
  for (const [key, rows] of Object.entries(ICONS)) {
    const name = `posting-${key}`;
    if (scene.textures.exists(name)) {
      continue;
    }
    const texture = scene.textures.createCanvas(name, rows[0]!.length, rows.length)!;
    texture.context.fillStyle = "#fff";
    rows.forEach((row, y) =>
      Array.from(row).forEach((dot, x) => dot === "#" && texture.context.fillRect(x, y, 1, 1)),
    );
    texture.refresh();
  }
}
