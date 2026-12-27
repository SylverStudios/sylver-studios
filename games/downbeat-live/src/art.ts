import NS from "../../downbeat/night-sprites.js";
import type { ComboId, KitId } from "./contract.ts";
import { comboOf, notesOf } from "./data/combos.ts";
import { WEAPON_COLORS, WEAPONS } from "./stage/weapons.js";
import { PICTURES } from "./theme.ts";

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
    B: "#414a74",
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
/** A fill that leaves the tank open to a crash. The stage shows the same shield when it lands. */
const BROKEN = [
  "..kkkkwwwwwkk......",
  ".kwwwwwwwwwwwk.....",
  ".kwwwwBBBBBwR...k..",
  ".kwBBBBBBBBBkkkRwk.",
  "kwwBBBBBBBBBBkkwwk.",
  "kwwBBBBBBBBBRkkBwk.",
  "kwwBBBBBBBRkkkkRwwk",
  "kwwBBBBBBRkkkkRBwwk",
  "kwwBBBBBBkkkRBBBwwk",
  ".kwBBBBBBBkkBBBBwwk",
  ".kwwBBBBBRkkBBBBwwk",
  "..kwwBBRkkkkRBBBwk.",
  "..kwwBRkkkkRBBBwwk.",
  "...kwwkkkRBBBBwwk..",
  "....kwwkkBBBBBwwk..",
  ".....kkkkBBBwwwR...",
  ".........RBwwwR....",
  "........kwwwkk.....",
  ".........kwk.......",
  "..........k........",
];
const SIGN_NO = [
  "....wwwww....",
  "..wwwwwwwww..",
  ".wwwwwwwwwww.",
  ".wwwwwwwwwww.",
  "wwwwwwwwwwwww",
  "www.......www",
  "www.......www",
  "www.......www",
  "wwwwwwwwwwwww",
  ".wwwwwwwwwww.",
  ".wwwwwwwwwww.",
  "..wwwwwwwww..",
  "....wwwww....",
];
const LETTERS = {
  f: ["wwwwwww", "ww.....", "ww.....", "wwwww..", "ww.....", "ww.....", "ww....."],
  j: ["....www", ".....ww", ".....ww", ".....ww", "ww...ww", "ww...ww", ".wwwww."],
  k: ["ww...ww", "ww..ww.", "ww.ww..", "wwww...", "ww.ww..", "ww..ww.", "ww...ww"],
  d: ["wwwww..", "ww..ww.", "ww...ww", "ww...ww", "ww...ww", "ww..ww.", "wwwww.."],
  s: [".wwwww.", "ww...ww", "ww.....", ".wwwww.", ".....ww", "ww...ww", ".wwwww."],
  l: ["ww.....", "ww.....", "ww.....", "ww.....", "ww.....", "ww.....", "wwwwwww"],
};
/** The healer's three: a bell to hold, a cross to mend with, and the dome. */
const CHARM = [
  "......kk......",
  ".....kGGk.....",
  "....kkggkk....",
  "...kTTttttk...",
  "..kTwwttttTk..",
  "..kTwtttttTk..",
  "..kTwtttttTk..",
  "..kTttttttTk..",
  ".kTTttttttTTk.",
  "kTTtttttttttTk",
  "kggggggggggggk",
  "kkkkkGGGGkkkkk",
  "....kgGGgk....",
  ".....kkkk.....",
];
const MEND = [
  "....kkkkk....",
  "....kLLLk....",
  "....kLwlk....",
  "....kLwlk....",
  "kkkkkLwlkkkkk",
  "kLLLLLwlllllk",
  "kLwwwwwwwwwlk",
  "kLlllLwlllllk",
  "kkkkkLwlkkkkk",
  "....kLwlk....",
  "....kLwlk....",
  "....klllk....",
  "....kkkkk....",
];
const HELM = [
  "....rrrr...",
  "...rRRRRr..",
  "...rR......",
  "..kkRkkkk..",
  ".kwsssssdk.",
  "kwsssssssdk",
  "kkkkkkkkkkk",
  "kwsskksssdk",
  "kwssskssddk",
  ".kwsskssdk.",
  "..kkk.kkk..",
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

const AXE = [
  "......kkkk......",
  "....kkwwwwkk....",
  "...kwwwwssswk...",
  "..kwwwsssssbk...",
  "..kwwsssssbbGk..",
  "..kwssssdkkGgk..",
  "..kwsssdkkGgk...",
  "...kssdk.kGgkk..",
  "...kkkk.kGgkssk.",
  ".......kGgk.kk..",
  "......kGgk......",
  ".....kbbk.......",
  "....kbbk........",
  "...kbbk.........",
  "..kgbk..........",
  "..kkk...........",
];
/** A teammate's bar: what kind, by shape as much as colour. White so the strip can tint them. */
const TYPE_OFFENCE = ["...w...", "..www..", ".wwwww.", "wwwwwww", "..www..", "..www..", "..www.."];
const TYPE_SUPPORT = ["...w...", "..w.w..", ".w...w.", "w..w..w", "..w.w..", ".w...w.", "w.....w"];
const TYPE_HEAL = ["..www..", "..www..", "wwwwwww", "wwwwwww", "wwwwwww", "..www..", "..www.."];
const TYPE_SOLO = ["...w...", "...w...", "wwwwwww", ".wwwww.", "..www..", ".ww.ww.", ".w...w."];
const TYPE_DOME = ["..www..", ".w...w.", "w.....w", "w.....w", "w.....w", "w.....w", "wwwwwww"];
/** One defence stack. */
const STACK = ["kkkkkkk", "kTTTTTk", "kTwtttk", "kTttttk", "kTttttk", ".kTttk.", "..kkk.."];
/** With two earning them, whose a stack is: plain for the tank, crossed for a ward. White to tint. */
const KITE = ["kkkkkkk", "kwwwwwk", "kwwwwwk", "kwwwwwk", "kwwwwwk", ".kwwwk.", "..kkk.."];
const SEAL = ["kkkkkkk", "kwwkwwk", "kwwkwwk", "kkkkkkk", "kwwkwwk", ".kwkwk.", "..kkk.."];
/** One stack's worth of a crash. */
const PIP = ["...k...", "..kRk..", ".kRwRk.", "kRRRrrk", ".krrrk.", "..krk..", "...k..."];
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
  | "axe"
  | "crossed"
  | "maceLow"
  | "maceHigh"
  | "fill"
  | "crash"
  | "offence"
  | "support"
  | "heal"
  | "solo"
  | "dome"
  | "stack"
  | "kite"
  | "seal"
  | "pip"
  | "ward"
  | "signCrash"
  | "signWard"
  | "signFill"
  | "signNo"
  | "broken"
  | "keyF"
  | "keyJ"
  | "keyK"
  | "keyD"
  | "keyS"
  | "keyL"
  | "charm"
  | "mend"
  | "tank"
  | "rewind"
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
  axe: () => plot(AXE),
  crossed: () => {
    const node = weapon(WEAPONS.mace.q);
    node.getContext("2d")!.drawImage(weapon(WEAPONS.mace.w), 0, 0);
    return node;
  },
  maceLow: () => weapon(WEAPONS.mace.q),
  maceHigh: () => weapon(WEAPONS.mace.w),
  fill: () => plot(BOLT),
  crash: () => plot(SLAM),
  offence: () => plot(TYPE_OFFENCE),
  support: () => plot(TYPE_SUPPORT),
  heal: () => plot(TYPE_HEAL),
  solo: () => plot(TYPE_SOLO),
  dome: () => plot(TYPE_DOME),
  stack: () => plot(STACK),
  kite: () => plot(KITE),
  seal: () => plot(SEAL),
  pip: () => plot(PIP),
  ward: () => plot(DOME),
  signCrash: () => plot(SIGN_CRASH),
  signWard: () => plot(SIGN_WARD),
  signFill: () => plot(SIGN_FILL),
  signNo: () => plot(SIGN_NO),
  broken: () => plot(BROKEN),
  keyF: () => plot(LETTERS.f),
  keyJ: () => plot(LETTERS.j),
  keyK: () => plot(LETTERS.k),
  keyD: () => plot(LETTERS.d),
  keyS: () => plot(LETTERS.s),
  keyL: () => plot(LETTERS.l),
  charm: () => plot(CHARM),
  mend: () => plot(MEND),
  tank: () => plot(HELM),
  rewind: () => plot(SKIP.map((row) => row.split("").toReversed().join(""))),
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

/** How wide one beat is on a combo card. */
const BEAT = 10;
const ROW = 11;

/**
 * A combo as the player remembers it: the hand that opens it, then its bars in time. A coin is light, a
 * diamond heavy, a bar the guard for as long as it is held.
 */
export function card(kit: KitId, combo: ComboId) {
  const { key, bars } = comboOf(kit, combo);
  const notes = notesOf(comboOf(kit, combo));
  const hers = combo === "mend" || combo === "ward" || combo === "dome";
  const width = 16 + BEAT * 4 + 4;
  const height = Math.max(17, bars * ROW + 2);
  const { node, ctx } = canvas(width, height);
  const picture = icon(PICTURES[kit][hers ? "healer" : "tank"][key]);
  ctx.drawImage(
    picture,
    Math.round((16 - picture.width) / 2),
    Math.round((height - picture.height) / 2),
  );
  const top = Math.round((height - bars * ROW) / 2);
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  for (let beat = 0; beat < bars * 4; beat++) {
    const x = 19 + (beat % 4) * BEAT;
    fill("#3d2f6b", x, top + Math.floor(beat / 4) * ROW, 1, ROW - 2);
  }
  for (const note of notes) {
    const x = 19 + Math.round((note.step % 4) * BEAT);
    const y = top + Math.floor(note.step / 4) * ROW;
    if (note.hold) {
      fill("#3cc7b2", x, y, Math.round(note.hold * BEAT) - 1, 3);
      fill("#9ff5da", x, y, 2, 3);
    } else if (note.key === "heavy") {
      for (let i = -3; i <= 3; i++) {
        const half = 3 - Math.abs(i);
        fill(hers ? "#eef3fb" : "#ff8561", x + 2 - half, y + 4 + i, half * 2 + 1, 1);
      }
    } else {
      fill(hers ? "#3cc7b2" : "#f5b835", x, y + 4, 4, 4);
      fill(hers ? "#9ff5da" : "#ffe680", x + 1, y + 5, 2, 2);
    }
  }
  return node;
}

export function text(content: string, color: string) {
  const { node, ctx } = canvas(NS.textWidth(content) + 4, 11);
  NS.drawText(ctx, content, 2, 2, { color });
  return node;
}
