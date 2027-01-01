/** The scrolling picture: which layers are on, bar by bar, and where the player presses. */
import { lettering } from "../../src/groove/brush.ts";
import { MISSED } from "../../src/score.ts";
import { COLOUR } from "../../src/signs.ts";
import { chordName } from "./facts.ts";
import type { Song } from "../../src/groove/band.ts";
import type { Played } from "./performer.ts";
import type { Mask } from "./songs.ts";

export const LAYERS = [
  { name: "Melody", short: "MEL", colour: "#ffe680", layer: 3 },
  { name: "Chords", short: "CHD", colour: "#7fd4ff", layer: 2 },
  { name: "Bass", short: "BAS", colour: "#ff9a3c", layer: 1 },
  { name: "Drums", short: "DRM", colour: "#ff8fb8", layer: 0 },
] as const;

const LEFT = 34;
const HEAD = 18;
const ROW = 22;
const PLAYER = 20;
export const PICTURE_HEIGHT = HEAD + ROW * 4 + PLAYER;
/** Bars across, and how many of them are behind the line. */
const WIDE = 5;
const BEHIND = 1.25;

export interface Bars {
  beat: number;
  /** What a bar plays, or will; "known" once it has been decided. */
  bar: (index: number) => { heard: Mask; song: Song; known: boolean };
  log: Array<Played>;
  playing: boolean;
}

export function drawPicture(canvas: HTMLCanvasElement, { beat, bar, log, playing }: Bars) {
  const width = canvas.parentElement!.clientWidth;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(PICTURE_HEIGHT * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${PICTURE_HEIGHT}px`;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#1a1330";
  ctx.fillRect(0, 0, width, PICTURE_HEIGHT);
  const word = (text: string, colour: string, x: number, y: number) => {
    const image = lettering(text, colour);
    ctx.drawImage(image, Math.round(x), Math.round(y), image.width * 2, image.height * 2);
  };
  const barW = (width - LEFT) / WIDE;
  const behind = playing ? BEHIND : 0;
  const at = (when: number) => LEFT + (when / 4 - beat / 4 + behind) * barW;
  const first = Math.max(0, Math.floor(beat / 4 - behind));
  ctx.save();
  ctx.beginPath();
  ctx.rect(LEFT, 0, width - LEFT, PICTURE_HEIGHT);
  ctx.clip();
  for (let index = first; at(index * 4) < width; index++) {
    const x = Math.round(at(index * 4));
    const { heard, song, known } = bar(index);
    // Not the pixel lettering, which is all capitals and would turn A minor into A major.
    ctx.font = "700 13px ui-monospace, monospace";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#f7efd8";
    ctx.fillText(chordName(song.chords[index % song.chords.length]), x + 5, 3);
    for (const [row, { colour, layer }] of LAYERS.entries()) {
      const y = HEAD + row * ROW;
      ctx.fillStyle = colour;
      if (heard[layer]) {
        ctx.globalAlpha = known ? 1 : 0.35;
        ctx.fillRect(x + 2, y + 2, Math.round(barW) - 3, ROW - 4);
      } else {
        ctx.globalAlpha = 0.13;
        ctx.fillRect(x + 2, y + ROW / 2 - 1, Math.round(barW) - 3, 2);
      }
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = "#f7efd8";
    ctx.globalAlpha = 0.5;
    ctx.fillRect(x, 0, 1, PICTURE_HEIGHT);
    ctx.globalAlpha = 1;
  }
  const y = HEAD + ROW * 4 + PLAYER / 2;
  for (const { event, beat: when } of log) {
    if (event.type !== "press" || when > beat + 8) {
      continue;
    }
    ctx.fillStyle = MISSED.has(event.kind) ? "#d9414d" : COLOUR[event.button];
    ctx.fillRect(Math.round(at(when)) - 2, y - 5, 5, 10);
  }
  if (playing) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(Math.round(at(beat)) - 1, 0, 2, PICTURE_HEIGHT);
  }
  ctx.restore();
  for (const [row, { short, colour }] of LAYERS.entries()) {
    word(short, colour, 4, HEAD + row * ROW + 1);
  }
  word("HIT", "#f7efd8", 4, HEAD + ROW * 4);
}
