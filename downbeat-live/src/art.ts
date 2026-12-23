import NS from "../../downbeat/night-sprites.js";
import type { BossId } from "./contract.ts";

export { NS };

const INK = new Map(
  Object.entries({
    k: "#120d1f",
    n: "#2a1f4a",
    w: "#f7efd8",
    s: "#b2bfd8",
    d: "#6f80a8",
    G: "#ffe680",
    g: "#f5b835",
    o: "#c47a22",
    b: "#7a4416",
    R: "#ff8561",
    r: "#d9414d",
    T: "#9ff5da",
    t: "#3cc7b2",
    v: "#ddc1ff",
    V: "#a184dc",
    L: "#c1ec6e",
    l: "#6fc24c",
  }),
);

const SWORD = [
  "..........kkk",
  ".........kwwk",
  "........kwwsk",
  ".......kwwsk.",
  "......kwwsk..",
  ".....kwwsk...",
  ".kk.kwwsk....",
  ".kgkwwsk.....",
  "..kgksk......",
  "..kkgk.......",
  ".kbkkgk......",
  "kbk..kk......",
  "kk...........",
];
const SHIELD = [
  ".kkkkkkkkkkk.",
  ".kwwwwwwwwsk.",
  ".kwrrrwrrrsk.",
  ".kwrrrwrrrsk.",
  ".kwwwwwwwwsk.",
  ".kwrrrwrrrsk.",
  ".kwrrrwrrrsk.",
  "..kwrrwrrsk..",
  "..kwrrwrrsk..",
  "...kwrwrsk...",
  "....kwwsk....",
  ".....ksk.....",
  "......k......",
];
const MACE = [
  ".kkkkkkk.....",
  "kGggggook....",
  "kGggggook....",
  "kkkkkkkkk....",
  "kGggggook....",
  "kGggggook....",
  ".kkkkkkkbk...",
  "......kbbk...",
  ".......kbbk..",
  "........kbbk.",
  ".........kbbk",
  "..........kbk",
  "...........k.",
];
const BOLT = [
  "......kkkkk..",
  ".....kGggk...",
  "....kGggk....",
  "...kGggk.....",
  "..kGgggkkk...",
  ".kGggggggok..",
  ".kkkkGggok...",
  "...kGggok....",
  "..kGgok......",
  "..kGok.......",
  ".kGok........",
  ".kok.........",
  ".kk..........",
];
const SLAM = [
  "....kkkkk....",
  "...kRRrrrk...",
  "...kRrrrrk...",
  "...kRrrrrk...",
  "...kRrrrrk...",
  "kkkkRrrrrkkkk",
  "kRRRrrrrrrrrk",
  ".kRrrrrrrrrk.",
  "..kRrrrrrrk..",
  "...kRrrrrk...",
  "....kRrrk....",
  ".....krk.....",
  "......k......",
];
const RALLY = [
  "....kkkkk....",
  "....kLLlk....",
  "....kLLlk....",
  "....kLLlk....",
  "kkkkkLLlkkkkk",
  "kLLLLLLllllk.",
  "kLLLLLLlllllk",
  "klllllllllllk",
  "kkkkkLLlkkkkk",
  "....kLLlk....",
  "....kLLlk....",
  "....kLllk....",
  "....kkkkk....",
];
const AIM = [
  "....kkkkk....",
  "..kkGGGGGkk..",
  ".kGGkkkkkGGk.",
  ".kGkk.G.kkGk.",
  "kGkk..G..kkGk",
  "kGk.......kGk",
  "kGk.GG.GG.kGk",
  "kGk.......kGk",
  "kGkk..G..kkGk",
  ".kGkk.G.kkGk.",
  ".kGGkkkkkGGk.",
  "..kkGGGGGkk..",
  "....kkkkk....",
];
const PLAY = [
  ".ww......",
  ".wwww....",
  ".wwwwww..",
  ".wwwwwwww",
  ".wwwwwwww",
  ".wwwwww..",
  ".wwww....",
  ".ww......",
];
const PAUSE = [
  ".www.www.",
  ".www.www.",
  ".www.www.",
  ".www.www.",
  ".www.www.",
  ".www.www.",
  ".www.www.",
  ".www.www.",
];
const AGAIN = [
  "...wwww.w",
  "..w....ww",
  ".w....www",
  ".w.......",
  ".w.......",
  ".w.....w.",
  "..w...w..",
  "...www...",
];
const HOME = [
  "....w....",
  "...www...",
  "..wwwww..",
  ".wwwwwww.",
  "wwwwwwwww",
  ".www.www.",
  ".ww...ww.",
  ".ww...ww.",
];
const SOUND = [
  "...w...w.",
  "..ww.w..w",
  "wwww..w.w",
  "wwww..w.w",
  "wwww..w.w",
  "wwww..w.w",
  "..ww.w..w",
  "...w...w.",
];
const MUTE = [
  "...w.....",
  "..ww.w.w.",
  "wwww.w.w.",
  "wwww..w..",
  "wwww..w..",
  "wwww.w.w.",
  "..ww.w.w.",
  "...w.....",
];
const TIMING = [
  "...www...",
  "..w.w.w..",
  ".w..w..w.",
  ".w..www..",
  ".w.....w.",
  "..w...w..",
  "...www...",
  "wwwwwwwww",
];
const DRUM = [
  "w.......w",
  ".w.....w.",
  "..wwwww..",
  ".w.....w.",
  ".wwwwwww.",
  ".w.w.w.w.",
  ".w.w.w.w.",
  "..wwwww..",
];

function canvas(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = width;
  node.height = height;
  const ctx = node.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return { node, ctx };
}

function plot(rows: Array<string>, swap: Record<string, string> = {}) {
  const { node, ctx } = canvas(rows[0].length, rows.length);
  for (const [y, row] of rows.entries()) {
    for (const [x, code] of row.split("").entries()) {
      const color = INK.get(swap[code] ?? code);
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return node;
}

const mirror = (rows: Array<string>) => rows.map((row) => row.split("").toReversed().join(""));
const turn = (rows: Array<string>) =>
  Array.from({ length: rows[0].length }, (_, y) => rows.map((row) => row[y]).join(""));

function layer(...parts: Array<HTMLCanvasElement>) {
  const { node, ctx } = canvas(parts[0].width, parts[0].height);
  for (const part of parts) {
    ctx.drawImage(part, 0, 0);
  }
  return node;
}

export type IconName =
  | "sword"
  | "shield"
  | "maceLow"
  | "maceHigh"
  | "attack"
  | "maces"
  | "brace"
  | "fill"
  | "slam"
  | "charge"
  | "rally"
  | "opening"
  | "play"
  | "pause"
  | "again"
  | "home"
  | "sound"
  | "mute"
  | "timing"
  | "drum";

const MAKERS: Record<IconName, () => HTMLCanvasElement> = {
  sword: () => plot(SWORD),
  shield: () => plot(SHIELD),
  maceLow: () => plot(MACE),
  maceHigh: () => plot(mirror(MACE), { G: "w", g: "s", o: "d" }),
  attack: () => layer(plot(mirror(SWORD)), plot(SWORD)),
  maces: () => layer(plot(mirror(MACE), { G: "w", g: "s", o: "d" }), plot(MACE)),
  brace: () => plot(SHIELD, { r: "t", w: "T" }),
  fill: () => plot(BOLT),
  slam: () => plot(SLAM),
  charge: () => plot(turn(mirror(SLAM.toReversed()))),
  rally: () => plot(RALLY),
  opening: () => plot(AIM),
  play: () => plot(PLAY),
  pause: () => plot(PAUSE),
  again: () => plot(AGAIN),
  home: () => plot(HOME),
  sound: () => plot(SOUND),
  mute: () => plot(MUTE),
  timing: () => plot(TIMING),
  drum: () => plot(DRUM),
};
const made = new Map<IconName, HTMLCanvasElement>();

export const isIcon = (name: string): name is IconName => Object.hasOwn(MAKERS, name);

export function icon(name: IconName) {
  let node = made.get(name);
  if (!node) {
    node = MAKERS[name]();
    made.set(name, node);
  }
  return node;
}

export type Plate = "q" | "w" | "e" | "r" | "break";
const PLATES: Record<Plate, { rim: string; shade: string; face: string }> = {
  q: { rim: "#f5b835", shade: "#c47a22", face: "#4a2c1c" },
  w: { rim: "#ddc1ff", shade: "#a184dc", face: "#3d2f6b" },
  e: { rim: "#9ff5da", shade: "#3cc7b2", face: "#174a63" },
  r: { rim: "#ffe680", shade: "#f5b835", face: "#7a4416" },
  break: { rim: "#ff8561", shade: "#d9414d", face: "#4e1236" },
};
export const PLATE_SIZE = 19;

/** Left hand is round, right hand is square, a change is a diamond. Shape, colour and row agree. */
function inside(plate: Plate, x: number, y: number, radius: number) {
  const dx = Math.abs(x);
  const dy = Math.abs(y);
  if (plate === "w") {
    return dx <= radius - 1 && dy <= radius - 1 && dx + dy <= radius * 2 - 4;
  }
  if (plate === "e" || plate === "r") {
    return dx + dy <= radius * 1.45 && dx <= radius && dy <= radius;
  }
  return dx * dx + dy * dy <= (radius + 0.3) ** 2;
}

/** One note head: a plate with a picture on it. A ghost is an offer, drawn as a dashed rim. */
export function plate(kind: Plate, picture: IconName, ghost = false) {
  const { node, ctx } = canvas(PLATE_SIZE, PLATE_SIZE);
  const { rim, shade, face } = PLATES[kind];
  const mid = (PLATE_SIZE - 1) / 2;
  for (let y = 0; y < PLATE_SIZE; y++) {
    for (let x = 0; x < PLATE_SIZE; x++) {
      const at = (radius: number) => inside(kind, x - mid, y - mid, radius);
      let color = "";
      if (at(7)) {
        color = face;
      } else if (at(8)) {
        const dash = !ghost || (x + y * 3) % 6 < 4;
        color = dash ? (y > mid + 2 ? shade : rim) : face;
      } else if (at(9)) {
        color = "#120d1f";
      }
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const image = icon(picture);
  const x = Math.round((PLATE_SIZE - image.width) / 2);
  const y = Math.round((PLATE_SIZE - image.height) / 2);
  ctx.drawImage(image, x, y);
  return node;
}

export function text(content: string, color: string) {
  const { node, ctx } = canvas(NS.textWidth(content) + 4, 11);
  NS.drawText(ctx, content, 2, 2, { color });
  return node;
}

export function keycap(key: string) {
  const { node, ctx } = canvas(15, 16);
  NS.drawKey(ctx, key, 7, 8, { scale: 1, state: "idle", t: 0 });
  return node;
}

/** A boss's head, cut from its own sprite, for the menu. */
export function face(boss: BossId) {
  const { node, ctx } = canvas(30, 24);
  if (boss === "gate") {
    NS.drawBoss(ctx, "warden", 14, 99, { pose: "idle", beat: 0.4, scale: 1 });
  } else {
    NS.drawBoss(ctx, "moth", 18, 89, { pose: "idle", beat: 0.4, scale: 1 });
  }
  return node;
}
