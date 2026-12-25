/**
 * The trailer, cut by cut. Times are in seconds unless they say beats.
 *
 * - `take` is a shot from shots.mjs, played from `from`. `card` is one of our own title cards.
 * - `zoom` 2 shows a quarter of the screen, twice as big, with its middle at `at`.
 * - `music` starts a loop at one of its bars and runs until the next clip with a `music`. `null`
 *   stops it. While a loop plays, a clip can be as long as a number of its `beats`.
 * - `gains` are how loud the take's own `voice`, `effects` and `music` are. `tail` lets its sound
 *   ring on under the next clip.
 */

/** Set TRAILER_URL to put an address on the last card. */
const URL_LINE = process.env.TRAILER_URL ?? "";

const score = (track, bpm, bars) => ({ track: `music-${track}-work`, bpm, bars });
const TRUST_FUND = score("trust-fund", 124, 34);
const CASINOS = score("casinos", 116.54, 20);
const APPRENTICE = score("apprentice", 107.76, 16);
const FIRST_TERM = score("first-term", 120.11, 20);
const EXILE = score("exile", 89.09, 20);
const SECOND_TERM = score("second-term", 132, 20);
const GOLDEN_AGE = score("golden-age", 139.85, 24);

/** Where to look for the banner across the middle, and for a card on the map. */
const BANNER = { zoom: 2, at: [280, 200] };
const WIDE_BANNER = { zoom: 2, at: [320, 200] };
const CARD = { zoom: 2, at: [310, 200] };

const TRAILER = [
  { take: "letter", from: 0.85, seconds: 6.35, gains: { effects: 0.7 } },
  { take: "letter", from: 7.98, beats: 2, music: { ...TRUST_FUND, bar: 0 } },
  { take: "letter", from: 8.95, beats: 4, ...BANNER },

  { take: "to-casinos", from: 0.35, seconds: 3.4 },
  { take: "casino", from: 0.15, beats: 4, music: { ...CASINOS, bar: 0 } },
  { take: "chicago", from: 0.15, beats: 5, music: { ...APPRENTICE, bar: 2 }, ...BANNER },
  { take: "wall", from: 0.15, beats: 4, music: { ...FIRST_TERM, bar: 0 } },
  { take: "wall", from: 2.15, seconds: 2.25, ...BANNER },
  { take: "mar-a-lago", from: 0.15, beats: 2, music: { ...EXILE, bar: 2 } },
  { take: "mar-a-lago", from: 1.5, beats: 3, ...BANNER },

  {
    card: [
      { words: "EVERY QUOTE IS REAL.", y: 158 },
      { words: "SO IS THE VOICE.", y: 206, scale: 1, after: 0.8 },
    ],
    seconds: 2.1,
    music: null,
    sounds: [
      { file: "build-thud", at: 0 },
      { file: "build-thud", at: 0.8, gain: 0.5 },
    ],
  },

  { take: "covfefe", from: 0.55, seconds: 1.75, music: { ...FIRST_TERM, bar: 4 } },
  { take: "covfefe", from: 2.3, seconds: 1.6, ...CARD },
  { take: "penguins", from: 0.35, seconds: 2.2 },
  { take: "penguins", from: 3.1, seconds: 1.9, ...CARD },
  {
    take: "play",
    from: 0.1,
    seconds: 2.4,
    zoom: 2,
    at: [160, 130],
    music: { ...APPRENTICE, bar: 0 },
  },
  { take: "play", from: 2.5, seconds: 2.8 },

  { take: "hire", from: 0.2, beats: 3, music: { ...FIRST_TERM, bar: 12 } },
  { take: "fire", from: 1.3, seconds: 2.4 },
  { take: "fire", from: 4.72, seconds: 1.5, ...BANNER },
  { take: "jail", from: 0.2, seconds: 1.5 },
  { take: "jail", from: 1.7, seconds: 2.5, ...WIDE_BANNER },

  {
    card: [{ words: "WE CHECKED.", y: 180 }],
    seconds: 1.2,
    music: null,
    sounds: [{ file: "build-thud", at: 0 }],
  },

  { take: "post", from: 0.45, beats: 2, music: { ...SECOND_TERM, bar: 4 } },
  { take: "post", from: 1.36, beats: 4, zoom: 2, at: [335, 125] },
  { take: "launch", from: 0.3, beats: 6 },
  { take: "collapse", from: 0.9, beats: 5, zoom: 2, at: [310, 150] },
  { take: "court", from: 0.5, seconds: 1.5, music: { track: "layer-heat", bpm: 124, bars: 12 } },
  { take: "court", from: 2, seconds: 2.4, zoom: 2, at: [338, 148] },
  { take: "court", from: 4.5, seconds: 2.6, music: { track: "layer-frenzy", bpm: 124, bars: 16 } },

  { take: "to-golden-age", from: 0.25, seconds: 2.8, music: null },
  { take: "america", from: 0.4, beats: 11, music: { ...GOLDEN_AGE, bar: 0 } },
  { take: "judge", from: 0.7, seconds: 1.6, music: null },
  { take: "judge", from: 2.3, seconds: 1.4, zoom: 2, at: [320, 122] },
  { take: "arch", from: 0.8, seconds: 3.6 },
  { take: "bill", from: 0.4, seconds: 1.5 },
  { take: "bill", from: 1.9, seconds: 2.2, zoom: 2, at: [320, 235] },
  { take: "bill", from: 4.1, seconds: 1.4, zoom: 2, at: [320, 90] },
  { take: "bill", from: 5.5, seconds: 1.5, gains: { music: 0.7 } },

  {
    card: [
      { art: "art/logo.png", y: 128 },
      { words: "SYLVER STUDIOS", y: 248, scale: 1 },
      { words: "WE CHECKED AGAIN.", y: 318, scale: 1, after: 2 },
      ...(URL_LINE ? [{ words: URL_LINE, y: 280, scale: 1 }] : []),
    ],
    seconds: 4.2,
    music: { ...TRUST_FUND, bar: 0 },
    fadeOut: 1.2,
    sounds: [
      { file: "build-thud", at: 0 },
      { file: "crowd-cheer", at: 0.05, gain: 0.5 },
    ],
  },
];

/** For phones held upright: shorter, from the phone's own layout, where nothing needs a zoom. */
const VERTICAL = [
  { take: "letter", from: 1.3, seconds: 5.9, gains: { effects: 0.7 } },
  { take: "letter", from: 7.98, beats: 4, music: { ...TRUST_FUND, bar: 0 } },
  { take: "play", from: 0.1, seconds: 5.2, music: { ...APPRENTICE, bar: 0 } },
  {
    card: [
      { words: "EVERY", y: 272 },
      { words: "QUOTE", y: 320 },
      { words: "IS REAL.", y: 368 },
    ],
    seconds: 1.5,
    music: null,
    sounds: [{ file: "build-thud", at: 0 }],
  },
  { take: "covfefe", from: 0.55, seconds: 3.2, music: { ...FIRST_TERM, bar: 4 } },
  { take: "fire", from: 1.9, seconds: 3.4 },
  { take: "post", from: 0.45, beats: 5, music: { ...SECOND_TERM, bar: 4 } },
  { take: "bill", from: 2.4, seconds: 3.1, music: null },
  { take: "bill", from: 5.5, seconds: 1, gains: { music: 0.7 } },
  {
    card: [
      { art: "art/logo-small.png", y: 250 },
      { words: "SYLVER STUDIOS", y: 350, scale: 1 },
      ...(URL_LINE ? [{ words: URL_LINE, y: 382, scale: 1 }] : []),
      { words: "WE CHECKED.", y: 420, scale: 1, after: 1 },
    ],
    seconds: 2.5,
    music: { ...TRUST_FUND, bar: 0 },
    fadeOut: 1,
    sounds: [{ file: "build-thud", at: 0 }],
  },
];

/** What cut.mjs can make. Sizes are in art pixels, a third of the video's, and small enough to send. */
export const CUTS = {
  trailer: { width: 640, height: 360, megabytes: 38, edit: TRAILER },
  vertical: { width: 360, height: 640, megabytes: 15, edit: VERTICAL, takes: "-tall" },
};
