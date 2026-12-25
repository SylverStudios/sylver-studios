// Draws trump-near.png: every frame of trump.png with his hands held in front of him, so that a phone
// has room for both. The arms are the ones trump-talk.png has for hands held close. Nothing is
// redrawn, only moved. Then draws trump-hands.png: his hands and nothing else, in every frame of
// trump.png, of trump-near.png and of the bodies in trump-talk.png, to go over whatever is held up in
// front of him. Run from games/tmm-2.
import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const FRAME = 256;
/** How far each hand comes in. */
const SHIFT = 36;
/** The hands are below his chin, in both sheets, and the cuffs are below the hands. */
const TOP = 148;
const CUFF = 196;
/** The body in trump-talk.png whose cuffs are where these hands end up, and the first of its heads. */
const BODY = 1;
const HEADS = 4;
/** Anything smaller is a highlight on the suit. */
const LEAST = 300;
/** Where each hand is in the bodies of trump-talk.png, and where they start. His tie is as red as his skin, but has no green in it. */
const TALKING = [
  [
    [92, 128],
    [128, 164],
  ],
  [
    [60, 106],
    [153, 200],
  ],
  [
    [40, 76],
    [180, 216],
  ],
  [
    [10, 52],
    [206, 252],
  ],
];
const TALK_TOP = 128;
const TIE = 48;
/** The rows of a frame that trump-hands.png keeps. */
const KEPT = { from: 124, rows: 112 };

const read = (name) => PNG.sync.read(readFileSync(`public/art/${name}.png`));
const full = read("trump");
const talk = read("trump-talk");
const near = new PNG({ width: full.width, height: full.height });

/** One frame of a sheet, as a way to find the bytes of a pixel. */
const frame = (sheet, k) => {
  const across = sheet.width / FRAME;
  const x0 = (k % across) * FRAME;
  const y0 = Math.floor(k / across) * FRAME;
  return (key) => ((y0 + Math.floor(key / FRAME)) * sheet.width + x0 + (key % FRAME)) * 4;
};

/** The pixels of one hand, its cuff and `edge` more all round, on one side of his tie. */
function hand(sheet, at, from, to, edge = 1, top = TOP) {
  const least = top === TALK_TOP ? TIE : 0;
  const isHand = (key) => {
    const [r, g, b, a] = sheet.data.subarray(at(key), at(key) + 4);
    const x = key % FRAME;
    const isSkin = r > 85 && r > b + 12;
    const isCuff = r > 85 && key >= CUFF * FRAME;
    return x >= from && x < to && key >= top * FRAME && a > 60 && g >= least && (isSkin || isCuff);
  };
  const seen = new Set();
  let most = [];
  for (let start = top * FRAME; start < FRAME * FRAME; start++) {
    if (seen.has(start) || !isHand(start)) {
      continue;
    }
    const piece = [start];
    seen.add(start);
    for (const key of piece) {
      for (const step of [-FRAME - 1, -FRAME, -FRAME + 1, -1, 1, FRAME - 1, FRAME, FRAME + 1]) {
        const next = key + step;
        if (next < FRAME * FRAME && !seen.has(next) && isHand(next)) {
          seen.add(next);
          piece.push(next);
        }
      }
    }
    most = piece.length > most.length ? piece : most;
  }
  if (most.length < LEAST) {
    throw new Error("No hand found");
  }
  const own = new Set();
  for (const key of most) {
    for (let row = -edge; row <= edge; row++) {
      for (let step = -edge; step <= edge; step++) {
        const beside = key + row * FRAME + step;
        if (beside < FRAME * FRAME) {
          own.add(beside);
        }
      }
    }
  }
  return own;
}

const bodyAt = frame(talk, BODY);
const arms = Buffer.from(talk.data);
for (const [from, to, outward] of [
  [60, 106, -1],
  [153, 200, 1],
]) {
  const own = hand(talk, bodyAt, from, to, 3);
  for (const key of own) {
    let beside = key;
    while (own.has(beside)) {
      beside += outward;
    }
    talk.data.copy(arms, bodyAt(key), bodyAt(beside), bodyAt(beside) + 4);
  }
}

const FRAMES = 15;
const count = FRAMES * 2 + TALKING.length;
const hands = new PNG({ width: FRAME * 4, height: Math.ceil(count / 4) * KEPT.rows });
/** Copies one pixel of a hand into frame `k` of trump-hands.png. */
function keep(k, data, i, key) {
  const y = Math.floor(key / FRAME) - KEPT.from;
  if (data[i + 3] > 60 && y >= 0 && y < KEPT.rows) {
    const row = Math.floor(k / 4) * KEPT.rows + y;
    data.copy(hands.data, (row * hands.width + (k % 4) * FRAME + (key % FRAME)) * 4, i, i + 4);
  }
}

for (const [k, sides] of TALKING.entries()) {
  const at = frame(talk, k);
  for (const [from, to] of sides) {
    for (const key of hand(talk, at, from, to, 1, TALK_TOP)) {
      keep(FRAMES * 2 + k, talk.data, at(key), key);
    }
  }
}

for (let k = 0; k < FRAMES; k++) {
  const to = frame(near, k);
  const headAt = frame(talk, HEADS + k);
  const fullAt = frame(full, k);
  const put = (data, i, key) => {
    if (data[i + 3] > 60) {
      data.copy(near.data, to(key), i, i + 4);
    }
  };
  for (let key = 0; key < FRAME * FRAME; key++) {
    put(arms, bodyAt(key), key);
    put(talk.data, headAt(key), key);
  }
  for (const [from, till, step] of [
    [8, 64, SHIFT],
    [194, 250, -SHIFT],
  ]) {
    for (const key of hand(full, fullAt, from, till)) {
      put(full.data, fullAt(key), key + step);
      keep(k, full.data, fullAt(key), key);
      keep(FRAMES + k, full.data, fullAt(key), key + step);
    }
  }
}
writeFileSync("public/art/trump-near.png", PNG.sync.write(near));
writeFileSync("public/art/trump-hands.png", PNG.sync.write(hands));
