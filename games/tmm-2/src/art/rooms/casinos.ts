import type { Parts } from "../rooms.ts";

/**
 * The floor of the Trump Taj Mahal, Atlantic City, 1990. Its Austrian crystal chandeliers, purple carpets,
 * stone elephants, onion domes and the mirrors and tapestries bought in Morocco are in the Philadelphia
 * Inquirer, 5 April 1990, and the Los Angeles Times, 6 April 1990 and 27 December 2015. The pictures are of
 * what he bought in these years.
 */
export const CASINO_FLOOR: Parts = {
  folder: "casinos",
  wall: "wall",
  floor: "floor",
  skirting: "skirting",
  cornice: "cornice",
  hung: [
    { art: "mirror-bulbs", by: "middle", x: 0, up: 118 },
    { art: "photo-wollman-rink", by: "middle", x: -84, up: 116, to: 600 },
    { art: "photo-nj-generals", by: "middle", x: 84, up: 116, to: 600 },
    { art: "poster", by: "middle", x: 160, up: 116 },
    { art: "sconce-2", by: "middle", x: 212, up: 116 },
    { art: "photo-empire-state", by: "middle", x: 249, up: 116 },
    { art: "photo-trump-shuttle", by: "middle", x: 346, up: 116 },
    { art: "photo-miss-universe", by: "middle", x: -160, up: 116 },
    { art: "photo-40-wall-street", by: "middle", x: -218, up: 116 },
    { art: "tapestry-1", by: "middle", x: -284, up: 116 },
    { art: "photo-trump-princess", by: "middle", x: -404, up: 116 },
    { art: "photo-taj-mahal", by: "middle", x: -1, up: 212 },
    { art: "photo-trumps-castle", by: "middle", x: 143, up: 212 },
    { art: "photo-mar-a-lago", by: "middle", x: -146, up: 212 },
    { art: "photo-trump-the-game", by: "middle", x: -1, up: 362 },
    { art: "photo-harrahs-trump-plaza", by: "middle", x: 132, up: 332 },
    { art: "photo-plaza-hotel", by: "middle", x: -134, up: 340 },
    { art: "photo-trump-air", by: "middle", x: 254, up: 212 },
    { art: "sconce-1", by: "middle", x: -240, up: 224 },
    { art: "photo-worlds-fair", by: "middle", x: 255, up: 258 },
    { art: "photo-tour-de-trump", by: "middle", x: 0, up: 512 },
    { art: "mirror-1", by: "middle", x: -292, up: 224 },
    { art: "photo-the-727", by: "middle", x: -560, up: 116 },
    { art: "mirror-2", by: "middle", x: -671, up: 116 },
    { art: "tapestry-2", by: "middle", x: -748, up: 116 },
  ],
  aloft: [
    { art: "chandelier-1", by: "middle", x: -90, down: -4 },
    { art: "chandelier-2", by: "middle", x: 90, down: -4 },
    { art: "chandelier-big", by: "middle", x: -255, down: -4, from: 1200 },
    { art: "dome", by: "middle", x: -176, down: -6, from: 1200 },
  ],
  wide: {
    row: { art: "machines", by: "middle", x: 128, up: 0 },
    pieces: [
      { art: "palm", by: "left", x: 32, up: -4 },
      { art: "lion", by: "left", x: 92, up: -8, from: 850 },
      { art: "elephant", by: "gap", x: -104, up: -14, from: 1200 },
      { art: "vase-1", by: "gap", x: -42, up: -6, from: 850 },
      { art: "column", by: "gap", x: 0, up: -4 },
      { art: "champagne", by: "gap", x: 52, up: -10, from: 850 },
      { art: "change-cart", by: "gap", x: 118, up: -10, from: 1200 },
      { art: "roulette", by: "gap", x: -20, up: -92, from: 1200 },
      { art: "ropes", by: "gap", x: 112, up: -84, from: 1200 },
      { art: "cage", by: "right", x: -166, up: -6, from: 850 },
      { art: "wheel", by: "right", x: -60, up: -8 },
      { art: "blackjack", by: "right", x: -70, up: -70 },
      { art: "coins", by: "right", x: -150, up: -76, from: 850 },
    ],
  },
  tall: {
    row: { art: "machines", by: "left", x: 0, up: 0 },
    pieces: [
      { art: "wheel", by: "left", x: 48, up: -14 },
      { art: "vase-2", by: "left", x: 112, up: -18 },
      { art: "palm", by: "right", x: -56, up: -6 },
      { art: "lion", by: "right", x: -23, up: -18 },
      { art: "elephant", by: "left", x: 70, up: -74 },
    ],
  },
};
