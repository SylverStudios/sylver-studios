// Charts as data for the revised rules (plans/downbeat-live-design.md). One character per sixteenth.
// Groove phrases are four bars. Bar 4 leaves its last beat empty for everyone: room to hear the boss
// and choose a lead hand before the 1.
const TANK = {
  // left pad (q)
  S: ["q", "sword", 1], s: ["q", "sword", 0.75], u: ["q", "sword", 0.4],
  D: ["q", "don", 1], d: ["q", "don", 0.75], v: ["q", "don", 0.4],
  a: ["q", "tomHigh", 0.8], b: ["q", "tomMid", 0.85], c: ["q", "tomFloor", 0.9],
  // right pad (w)
  G: ["w", "guard", 1], H: ["w", "shield", 1], h: ["w", "shield", 0.35],
  B: ["w", "block", 1], R: ["w", "ko", 0.95], r: ["w", "ko", 0.6], K: ["w", "ka", 1], k: ["w", "ka", 0.75], j: ["w", "ko", 0.4],
  1: ["w", "tomHigh", 0.9], 2: ["w", "tomMid", 0.95], 3: ["w", "tomFloor", 1],
  // both pads together
  X: [["q", "sword", 1], ["w", "shield", 1]],
  Y: [["q", "don", 1], ["w", "ko", 0.95]],
};
const ARCHER = { A: ["w", "pluck", 0.9], a: ["q", "pluck", 0.65], e: ["q", "pluck", 0.4], E: ["w", "pluck", 0.4] };
const HEALER = { L: ["w", "chime", 0.9], l: ["q", "chime", 0.65], i: ["q", "chime", 0.4] };

const loop = (bar, last) => [bar, bar, bar, last];

export const GRIDS = {
  shield: {
    attack: {
      1: loop("S...H...s.......", "S...H...s......."),
      2: loop("S...H...s...H...", "S...H...s......."),
      3: loop("S..uH..hs..uH...", "S..uH..hs......."),
    },
    guard: {
      1: loop("G.......s.......", "G.......s......."),
      2: loop("G.......s...H...", "G.......s......."),
      3: loop("G..u...hs..uH...", "G..u...hs......."),
    },
    fill: {
      1: ["X...1...2...3..."],
      2: ["X...1.1.2b2b3..."],
      3: ["X.1a1a1.2b2b3c3."],
    },
    solo: {
      1: ["X.s.H...S.s.H...", "S.s.1...2...3..."],
      2: ["X.s.H...S.s.H.s.", "S.s.1.1.2b2b3..."],
      3: ["X.s.H.shS.s.H.s.", "S.s.1a1a2b2b3c3."],
    },
  },
  mace: {
    attack: {
      1: loop("D...R.......d...", "D...R..........."),
      2: loop("D...R.d.....d.k.", "D...R.d........."),
      3: loop("D..vR.dj...jd.k.", "D..vR.dj........"),
    },
    guard: {
      1: loop("B...........d...", "B..............."),
      2: loop("B.....d.....d.k.", "B.....d........."),
      3: loop("B..v..dj...jd.k.", "B..v..dj........"),
    },
    fill: {
      1: ["Y...k...r...R..."],
      2: ["Y...k.d.rdrdR..."],
      3: ["Y...k.d.rdrdRdR."],
    },
    solo: {
      1: ["Y...D...d.d.D...", "D...D...d.d.D..."],
      2: ["Y...D...drdrD...", "D...D.d.drdrD..."],
      3: ["Y.k.D.k.drdrD.k.", "DrdrDrdrdrdrD..."],
    },
  },
};

/** Partner parts, written into the steps every tank density and both grooves leave empty. */
export const PART_GRIDS = {
  shield: {
    archer: {
      1: loop("..........A.....", "..........A....."),
      2: loop("..a.......A.....", "..a.......A....."),
      3: loop("..a..e....A..e..", "..a..e....A....."),
    },
    healer: {
      1: loop("......L.........", "......L........."),
      2: loop("......L.......l.", "......L........."),
      3: loop(".i....L..i....l.", ".i....L..i......"),
    },
  },
  mace: {
    archer: {
      1: loop("..........A.....", "..........A....."),
      2: loop("..a.......A.....", "..a.......A....."),
      3: loop("..a..e....A..e..", "..a..e....A....."),
    },
    healer: {
      1: loop("........L.......", "........L......."),
      2: loop("........L.......", "........L......."),
      3: loop(".i......L......i", ".i......L......."),
    },
  },
};

/** What a partner plays in bar 4 when the light is theirs and they take it. */
export const FILL_GRIDS = {
  shield: {
    archer: { 1: ["A.a.......a...a."], 2: ["A.a..A....aE..a."], 3: ["A.a..A....aEaEa."] },
    healer: { 1: ["L.....l..L....L."], 2: ["L.....l..L.lL.L."], 3: ["L.....l..L.lLiL."] },
  },
  mace: {
    archer: { 1: ["A.a......A....a."], 2: ["A.a..A...AaE..a."], 3: ["A.a..A...AaEaEa."] },
    healer: { 1: ["L.......lL....L."], 2: ["L.......lL.lL.L."], 3: ["L.......lL.lLiL."] },
  },
};

// Which note of the bar's chord each partner note sings, by bar of the phrase, in order.
const TUNE = {
  archer: [[0, 0, 2, 1], [1, 0, 2, 0], [0, 1, 3, 1], [1, 0, 2, 0]],
  healer: [[1, 2, 1, 3], [2, 3, 2, 1], [1, 3, 1, 2], [0, 2, 1, 1]],
};

function compile(tokens, bars, tune) {
  const notes = bars.flatMap((grid, bar) =>
    [...grid].flatMap((token, i) => {
      if (token === ".") return [];
      const strokes = Array.isArray(tokens[token][0]) ? tokens[token] : [tokens[token]];
      return strokes.map(([key, voice, accent]) => {
        const note = { step: bar * 4 + i / 4, key, accent, voice };
        return tune ? { ...note, tone: tune[bar % tune.length][Math.floor(i / 4)] } : note;
      });
    }),
  );
  return { bars: bars.length, notes };
}

const mapValues = (object, fn) => Object.fromEntries(Object.entries(object).map(([k, x]) => [k, fn(x, k)]));

/** CHARTS[kit][attack | guard | fill | solo][density] => { bars, notes } */
export const CHARTS = mapValues(GRIDS, (kit) => mapValues(kit, (mode) => mapValues(mode, (bars) => compile(TANK, bars))));

const CLIMB = [[0, 1, 2, 3]];
const partner = (grids, tune) => mapValues(grids, (kit) =>
  mapValues(kit, (part, who) => mapValues(part, (bars) => compile(who === "archer" ? ARCHER : HEALER, bars, tune ?? TUNE[who]))));

/** PARTS[tank kit][archer | healer][density] => { bars, notes } */
export const PARTS = partner(PART_GRIDS);
/** PART_FILLS[tank kit][archer | healer][density] => { bars: 1, notes } */
export const PART_FILLS = partner(FILL_GRIDS, CLIMB);

const Am = { root: 45, pad: [57, 60, 64], tune: [69, 72, 76, 81] };
const F = { root: 41, pad: [57, 60, 65], tune: [69, 72, 77, 81] };
const C = { root: 48, pad: [55, 60, 64], tune: [67, 72, 76, 79] };
const Gs = { root: 43, pad: [55, 59, 62], tune: [67, 71, 74, 79] };

// layers = the most backing layers this phrase allows; the team's flow decides how many of them play.
const build = { chords: [Am, F, C, Gs] };
const thin = { chords: [F, F, Gs, Gs] };
export const FORMS = {
  24: [
    { name: "open", layers: 1, ...build }, { name: "build", layers: 2, ...build }, { name: "build", layers: 2, ...build },
    { name: "full", layers: 3, ...build }, { name: "thin", layers: 0, ...thin }, { name: "return", layers: 3, ...build },
  ],
  12: [{ name: "open", layers: 2, ...build }, { name: "thin", layers: 0, ...thin }, { name: "return", layers: 3, ...build }],
};
export const HOME = Am;
/** Everybody's last note, on the 1 after the final bar. */
export const LANDING = {
  shield: { tank: CHARTS.shield.fill[1].notes.slice(0, 2) }, mace: { tank: CHARTS.mace.fill[1].notes.slice(0, 2) },
  archer: [{ step: 0, key: "w", accent: 1, voice: "pluck", tone: 0 }],
  healer: [{ step: 0, key: "w", accent: 1, voice: "chime", tone: 3 }],
};

/** The notes of one bar of a phrase, steps 0..4. Grooves use the bar's place in its phrase, a solo the bars since it began. */
export function barNotes(phrase, bar) {
  const from = (((bar % phrase.bars) + phrase.bars) % phrase.bars) * 4;
  return phrase.notes.filter((n) => n.step >= from && n.step < from + 4).map((n) => ({ ...n, step: n.step - from }));
}

// Backing grids: digits are loudness 1..9. It keeps time and harmony and never uses a player's instrument
// or a hard attack on an eighth a partner owns, so a missed note by anyone stays empty.
const shout = { voice: "shout", grid: "............7...", tier: 1, bar: 3 };
export const BACKING = {
  shield: {
    attack: [
      { voice: "hat", grid: "6.2.5.2.6.2.5.2." },
      { voice: "bass", grid: "6.......4......." },
      { voice: "hat", grid: ".2.2.2.2.2.2.2.2", tier: 2, soft: true },
      { voice: "crash", grid: "4...............", tier: 3, bar: 0 },
      { voice: "hatOpen", grid: "....4.......4...", tier: 3 },
      shout,
    ],
    guard: [
      { voice: "hat", grid: "5...2...5...2..." },
      { voice: "bass", grid: "8..............." },
      { voice: "hat", grid: "...2...2...2...2", tier: 2, soft: true },
      shout,
    ],
    fill: [{ voice: "hat", grid: "5...4...4...4..." }],
    solo: [{ voice: "hat", grid: "3...3...3...3..." }, { ...shout, bar: undefined, grid: "..............7." }],
  },
  mace: {
    attack: [
      { voice: "shime", grid: "6...3...5...3..." },
      { voice: "bass", grid: "6.......4......." },
      { voice: "shime", grid: ".2.2.2.2.2.2.2.2", tier: 2, soft: true },
      { voice: "kane", grid: "5.......4.......", tier: 2 },
      { voice: "odaiko", grid: "5...............", tier: 3, bar: 0 },
      shout,
    ],
    guard: [
      { voice: "shime", grid: "5.......4......." },
      { voice: "bass", grid: "8..............." },
      { voice: "kane", grid: "4...............", tier: 2 },
      shout,
    ],
    fill: [{ voice: "shime", grid: "4...3...3...3..." }],
    solo: [{ voice: "shime", grid: "3...3...3...3..." }, { ...shout, bar: undefined, grid: "..............7." }],
  },
};
