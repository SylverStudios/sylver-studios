import NS from "../../downbeat/night-sprites.js";
import type { BossId } from "./contract.ts";
import { WEAPON_COLORS, WEAPONS } from "./stage/weapons.js";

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
/** Signs over a 1, white so the lane can tint them. */
const SIGN_CRASH = [
  "wwwwwwwww",
  ".wwwwwww.",
  ".wwwwwww.",
  "..wwwww..",
  "...www...",
  "...www...",
  "....w....",
];
const SIGN_WARD = [
  "...www...",
  ".wwwwwww.",
  ".ww...ww.",
  "ww.....ww",
  "ww.....ww",
  "ww.....ww",
  "wwwwwwwww",
];
const SIGN_FILL = [
  ".....ww..",
  "....ww...",
  "...ww....",
  "..wwwwww.",
  "....ww...",
  "...ww....",
  "..ww.....",
];
const DOME = [
  "....kkkkk....",
  "..kkTTTTTkk..",
  ".kTTtttttTTk.",
  ".kTttttttttk.",
  "kTtttwwwtttTk",
  "kTtttwwwtttTk",
  "kTtwwwwwwwtTk",
  "kTtwwwwwwwtTk",
  "kTtttwwwtttTk",
  "kTtttwwwtttTk",
  "kTtttttttttTk",
  "kTTTTTTTTTTTk",
  "kkkkkkkkkkkkk",
];
const BOW = [
  ".kkkkk...",
  ".kLLlkk..",
  "..kkwllk.",
  "...kwklk.",
  "kkkkkklLk",
  "kwwwwwwLk",
  "kkkkkklLk",
  "...kwklk.",
  "..kkwllk.",
  ".kLLlkk..",
  ".kkkkk...",
];
const LAMP = [
  "...kkk...",
  "..kgggk..",
  "..kgkgk..",
  ".kkgggkk.",
  "kTTttttTk",
  "kTwwTttTk",
  "kTwTTttTk",
  "kTTTtttTk",
  "kTtttttTk",
  ".kgggggk.",
  "..kkkkk..",
];
const SKIP = [
  "w...w..ww",
  "ww..ww.ww",
  "www.wwwww",
  "wwwwwwwww",
  "wwwwwwwww",
  "www.wwwww",
  "ww..ww.ww",
  "w...w..ww",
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

function plot(rows: Array<string>) {
  const { node, ctx } = canvas(rows[0].length, rows.length);
  for (const [y, row] of rows.entries()) {
    for (const [x, code] of row.split("").entries()) {
      const color = INK.get(code);
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return node;
}

function weapon(rows: Array<string>) {
  const { node, ctx } = canvas(16, 16);
  for (const [y, row] of rows.entries()) {
    for (const [x, code] of row.split("").entries()) {
      if (Object.hasOwn(WEAPON_COLORS, code)) {
        ctx.fillStyle = `#${WEAPON_COLORS[code].toString(16).padStart(6, "0")}`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return node;
}

export type IconName =
  | "sword"
  | "shield"
  | "maceLow"
  | "maceHigh"
  | "fill"
  | "crash"
  | "ward"
  | "signCrash"
  | "signWard"
  | "signFill"
  | "archer"
  | "healer"
  | "play"
  | "pause"
  | "again"
  | "home"
  | "skip"
  | "sound"
  | "mute"
  | "timing"
  | "drum";

const MAKERS: Record<IconName, () => HTMLCanvasElement> = {
  sword: () => weapon(WEAPONS.shield.q),
  shield: () => weapon(WEAPONS.shield.w),
  maceLow: () => weapon(WEAPONS.mace.q),
  maceHigh: () => weapon(WEAPONS.mace.w),
  fill: () => plot(BOLT),
  crash: () => plot(SLAM),
  ward: () => plot(DOME),
  signCrash: () => plot(SIGN_CRASH),
  signWard: () => plot(SIGN_WARD),
  signFill: () => plot(SIGN_FILL),
  archer: () => plot(BOW),
  healer: () => plot(LAMP),
  play: () => plot(PLAY),
  pause: () => plot(PAUSE),
  again: () => plot(AGAIN),
  home: () => plot(HOME),
  skip: () => plot(SKIP),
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

export type Plate = "q" | "w" | "attack" | "guard";
/** The two hands keep their shape everywhere; a lead wears the colour of the groove it starts. */
const PLATES: Record<Plate, { round: boolean; rim: string; shade: string; face: string }> = {
  q: { round: true, rim: "#f5b835", shade: "#c47a22", face: "#4a2c1c" },
  w: { round: false, rim: "#a9d8ff", shade: "#7162da", face: "#2f2a66" },
  attack: { round: true, rim: "#ff8561", shade: "#d9414d", face: "#5a1f2c" },
  guard: { round: false, rim: "#9ff5da", shade: "#3cc7b2", face: "#174a63" },
};

function inside(round: boolean, x: number, y: number, radius: number) {
  const dx = Math.abs(x);
  const dy = Math.abs(y);
  return round
    ? dx * dx + dy * dy <= (radius + 0.3) ** 2
    : dx <= radius - 1 && dy <= radius - 1 && dx + dy <= radius * 2 - 4;
}

/** One note head: a plate with the weapon on it. A lead is a size larger and has a double rim. */
export function plate(kind: Plate, picture: IconName) {
  const { round, rim, shade, face } = PLATES[kind];
  const lead = kind === "attack" || kind === "guard";
  const radius = lead ? 10 : 9;
  const size = radius * 2 + 1;
  const { node, ctx } = canvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (reach: number) => inside(round, x - radius, y - radius, reach);
      let color = "";
      if (at(radius - (lead ? 3 : 2))) {
        color = face;
      } else if (at(radius - 1)) {
        color = y > radius + 2 ? shade : rim;
      } else if (at(radius)) {
        color = "#120d1f";
      }
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const image = icon(picture);
  ctx.drawImage(image, Math.round((size - image.width) / 2), Math.round((size - image.height) / 2));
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
