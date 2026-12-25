// Draws public/art/press.png: everything the press holds up around him. The names on the microphones are
// in src/away/press.json, in our own plain letters on a plain plate, and never anybody's logo. The bare
// microphones and cameras in tools/press are from Retro Diffusion. Run from games/tmm-2.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const FRAME = 96;
const ACROSS = 8;
/** The middle of the plate on each bare microphone, or of the label on a recorder, and the least it must cover. */
const PLATES = {
  "stick-a": { x: 23.5, y: 39, width: 20, height: 18 },
  "stick-b": { x: 23.5, y: 43, width: 24, height: 18 },
  "mesh-a": { x: 23.5, y: 40.5, width: 28, height: 15 },
  "mesh-b": { x: 24, y: 35.5, width: 26, height: 15 },
  foam: { x: 23.5, y: 41, width: 29, height: 24 },
  gun: { x: 22, y: 53, width: 25, height: 20 },
  "tape-a": { x: 23.5, y: 60, width: 29, height: 13 },
  "tape-b": { x: 22.5, y: 53, width: 29, height: 13 },
};
const LETTERS = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01111 10000 10000 10000 10000 10000 01111",
  D: "11110 10001 10001 10001 10001 10001 11110",
  E: "11111 10000 10000 11110 10000 10000 11111",
  F: "11111 10000 10000 11110 10000 10000 10000",
  I: "111 010 010 010 010 010 111",
  L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001",
  N: "10001 11001 11001 10101 10011 10011 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 11011 10001",
  X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100",
  Z: "11111 00001 00010 00100 01000 10000 11111",
  "-": "000 000 000 111 000 000 000",
  "!": "11 11 11 11 11 00 11",
};
const TALL = 7;

const { mics, cameras } = JSON.parse(readFileSync("src/away/press.json", "utf8"));
const bare = Object.fromEntries(
  readdirSync("tools/press").map((file) => [
    file.replace(".png", ""),
    PNG.sync.read(readFileSync(`tools/press/${file}`)),
  ]),
);
/** In this order in the sheet: every microphone of every era, then each camera once, then the boom. */
const held = Object.values(mics).flat();
const seen = [...new Set(Object.values(cameras).flat()), "boom"];
const count = held.length + seen.length;
const sheet = new PNG({ width: ACROSS * FRAME, height: Math.ceil(count / ACROSS) * FRAME });

const rgb = (hex) => [1, 3, 5].map((from) => Number.parseInt(hex.slice(from, from + 2), 16));
const shade = (colour, by) =>
  colour.map((each) => Math.max(0, Math.min(255, Math.round(each * by))));

/** One frame: `put` colours a pixel of it, counted from the top left of the bare picture in its middle. */
function frame(k, art) {
  const left = (k % ACROSS) * FRAME + (FRAME - art.width) / 2;
  const top = Math.floor(k / ACROSS) * FRAME + FRAME - art.height;
  const at = (x, y) => ((top + y) * sheet.width + left + x) * 4;
  for (let y = 0; y < art.height; y++) {
    for (let x = 0; x < art.width; x++) {
      const i = (y * art.width + x) * 4;
      art.data.copy(sheet.data, at(x, y), i, i + 4);
    }
  }
  return (x, y, colour) => sheet.data.set([...colour, 255], at(x, y));
}

for (const [k, { words, art, plate, ink }] of held.entries()) {
  const put = frame(k, bare[art]);
  const { x, y, width: least, height } = PLATES[art];
  const lines = words.map((word) => [...word].map((letter) => LETTERS[letter].split(" ")));
  const long = lines.map((line) => line.reduce((sum, [row]) => sum + row.length + 1, -1));
  const width = Math.max(least, Math.max(...long) + 6);
  const tall = Math.max(height, lines.length * (TALL + 1) + 5);
  const [x0, y0] = [Math.round(x - width / 2), Math.round(y - tall / 2)];
  const [fill, dark] = [rgb(plate), [18, 14, 18]];
  for (let row = 0; row < tall; row++) {
    for (let step = 0; step < width; step++) {
      const edge = row === 0 || step === 0 || row === tall - 1 || step === width - 1;
      const lit = row === 1 ? 1.25 : row === tall - 2 || step === width - 2 ? 0.72 : 1;
      put(x0 + step, y0 + row, edge ? dark : shade(fill, lit));
    }
  }
  const above = Math.round((tall - lines.length * (TALL + 1) + 1) / 2);
  for (const [n, line] of lines.entries()) {
    let from = x0 + Math.round((width - long[n]) / 2);
    for (const rows of line) {
      for (const [row, dots] of rows.entries()) {
        for (const [step, dot] of [...dots].entries()) {
          if (dot === "1") {
            put(from + step, y0 + above + n * (TALL + 1) + row, rgb(ink));
          }
        }
      }
      from += rows[0].length + 1;
    }
  }
}
for (const [k, name] of seen.entries()) {
  frame(held.length + k, bare[name]);
}
writeFileSync("public/art/press.png", PNG.sync.write(sheet));
