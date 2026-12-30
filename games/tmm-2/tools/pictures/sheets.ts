import { PNG } from "pngjs";
import type { Browser } from "playwright-core";
import type { Rect } from "../../src/layout.ts";
import type { Size } from "./sizes.ts";

/** One picture on a sheet, with what is written over it. */
export interface Tile {
  label: string;
  picture: PNG;
}

/** Part of a picture, with each of the game's own pixels drawn as `zoom` by `zoom`, so nothing is ever blurred. */
export function part(picture: PNG, { scale }: Size, zoom: number, crop: Rect | null): PNG {
  const all = { x: 0, y: 0, width: picture.width / scale, height: picture.height / scale };
  const { x, y, width, height } = crop ?? all;
  const out = new PNG({ width: Math.round(width * zoom), height: Math.round(height * zoom) });
  const from = (at: number, start: number, most: number): number =>
    Math.min(most - 1, Math.max(0, Math.floor((start + (at + 0.5) / zoom) * scale)));
  for (let down = 0; down < out.height; down++) {
    const row = from(down, y, picture.height) * picture.width;
    for (let across = 0; across < out.width; across++) {
      const at = (row + from(across, x, picture.width)) * 4;
      picture.data.copy(out.data, (down * out.width + across) * 4, at, at + 4);
    }
  }
  return out;
}

export interface Difference {
  /** How many pixels of the screen are not the same, and what share of it that is. */
  pixels: number;
  share: number;
  /** What they are all in, in the game's own pixels. */
  box: Rect | null;
  /** The second picture, pale, with every one of them in red. */
  picture: PNG;
}

export function difference(before: PNG, after: PNG, { scale }: Size): Difference {
  const { width, height } = after;
  const picture = new PNG({ width, height });
  let [pixels, left, top, right, foot] = [0, width, height, 0, 0];
  for (let i = 0; i < width * height; i++) {
    const at = i * 4;
    const same = before.data.readUInt32LE(at) === after.data.readUInt32LE(at);
    if (!same) {
      const [x, y] = [i % width, Math.floor(i / width)];
      pixels += 1;
      [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
      [top, foot] = [Math.min(top, y), Math.max(foot, y + 1)];
    }
    for (let c = 0; c < 3; c++) {
      const pale = 200 + Math.round((after.data[at + c] ?? 0) / 5);
      picture.data[at + c] = same ? pale : c === 0 ? 220 : 0;
    }
    picture.data[at + 3] = 255;
  }
  const box = {
    x: Math.floor(left / scale),
    y: Math.floor(top / scale),
    width: Math.ceil((right - left) / scale),
    height: Math.ceil((foot - top) / scale),
  };
  return { pixels, share: pixels / (width * height), box: pixels > 0 ? box : null, picture };
}

/** A sheet is no larger than this, so that anything can open it. Before, after and what differs fit side by side. */
const MOST = { width: 3900, height: 2900 };
const GAP = 12;
const LABEL = 26;

/** Shares the tiles out over rows, and the rows over sheets. A row never breaks inside a `group` that fits on one. */
export function arrange(groups: ReadonlyArray<ReadonlyArray<Tile>>): Array<Array<Array<Tile>>> {
  const widthOf = (row: ReadonlyArray<Tile>): number =>
    row.reduce((sum, { picture }) => sum + picture.width + GAP, GAP);
  const heightOf = (row: ReadonlyArray<Tile>): number =>
    Math.max(...row.map(({ picture }) => picture.height)) + LABEL + GAP;
  const rows: Array<Array<Tile>> = [];
  for (const group of groups) {
    const last = rows.at(-1);
    if (last && widthOf([...last, ...group]) - GAP <= MOST.width) {
      last.push(...group);
      continue;
    }
    rows.push([]);
    for (const tile of group) {
      const row = rows.at(-1) ?? [];
      if (row.length > 0 && widthOf([...row, tile]) - GAP > MOST.width) {
        rows.push([tile]);
      } else {
        row.push(tile);
      }
    }
  }
  const sheets: Array<Array<Array<Tile>>> = [];
  let tall = Infinity;
  for (const row of rows) {
    tall += heightOf(row);
    if (tall > MOST.height) {
      sheets.push([]);
      tall = heightOf(row);
    }
    sheets.at(-1)?.push(row);
  }
  return sheets;
}

const escaped = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** Draws one sheet: its title, and every picture under its label. */
export async function draw(
  browser: Browser,
  title: string,
  rows: ReadonlyArray<ReadonlyArray<Tile>>,
): Promise<Buffer> {
  const tile = ({ label, picture }: Tile): string =>
    `<figure><figcaption>${escaped(label)}</figcaption><img width="${picture.width}" height="${picture.height}" src="data:image/png;base64,${PNG.sync.write(picture).toString("base64")}"></figure>`;
  const page = await browser.newPage({ viewport: { width: 200, height: 200 } });
  await page.setContent(`<style>
    body { margin: 0; background: #fff; font: 15px sans-serif; width: max-content; padding: 0 ${GAP}px }
    h1 { font-size: 18px; margin: 0; padding: ${GAP}px 0 0 }
    div { display: flex; gap: ${GAP}px; padding-bottom: ${GAP}px }
    figure { margin: 0 } figcaption { height: ${LABEL}px; line-height: ${LABEL}px; white-space: nowrap; width: 0 }
    img { display: block }
  </style><h1>${escaped(title)}</h1>${rows.map((row) => `<div>${row.map(tile).join("")}</div>`).join("")}`);
  const sheet = await page.locator("body").screenshot();
  await page.close();
  return sheet;
}
