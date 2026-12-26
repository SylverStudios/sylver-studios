import type { Parts } from "../rooms.ts";

/**
 * The boardroom of "The Apprentice": a set, built in empty space in Trump Tower because his own offices
 * were too shabby to film, with a reception desk outside the door (Slate, May 2024; The Daily Beast). So the
 * dark panels and the red leather are there, and so are the lights and the cameras. The pictures are of what
 * he sold his name to in these years.
 */
export const BOARDROOM: Parts = {
  folder: "apprentice",
  wall: "wall",
  floor: "floor",
  skirting: "skirting",
  cornice: "cornice",
  hung: [
    { art: "night-1", by: "middle", x: 0, up: 120 },
    { art: "glass-1", by: "middle", x: -90, up: 126 },
    { art: "glass-3", by: "middle", x: 90, up: 126 },
    { art: "cover-1", by: "middle", x: -145, up: 120 },
    { art: "cover-2", by: "middle", x: 145, up: 120 },
    { art: "photo-trump-university", by: "middle", x: 211, up: 116 },
    { art: "monitors", by: "middle", x: 297, up: 116 },
    { art: "glass-2", by: "middle", x: 381, up: 116 },
    { art: "photo-wrestlemania", by: "middle", x: -213, up: 116 },
    { art: "photo-new-orleans", by: "middle", x: -283, up: 116 },
    { art: "photo-maison", by: "middle", x: -397, up: 116 },
    { art: "photo-portrait", by: "middle", x: 0, up: 226 },
    { art: "photo-walk-of-fame", by: "middle", x: -142, up: 212 },
    { art: "photo-trump-steaks", by: "middle", x: 143, up: 212 },
    { art: "photo-winery", by: "middle", x: 0, up: 360 },
    { art: "photo-doral", by: "middle", x: 160, up: 324 },
    { art: "photo-trump-soho", by: "middle", x: -127, up: 348 },
    { art: "photo-las-vegas", by: "middle", x: -263, up: 212 },
    { art: "photo-trump-vodka", by: "middle", x: 289, up: 212 },
    { art: "photo-chicago", by: "middle", x: -1, up: 470 },
    { art: "photo-the-757", by: "middle", x: 157, up: 446 },
    { art: "photo-trump-tampa", by: "middle", x: -201, up: 360 },
    { art: "photo-ferry-point", by: "middle", x: -93, up: 508 },
    { art: "photo-bedminster", by: "middle", x: 132, up: 524 },
    { art: "photo-baja", by: "middle", x: -503, up: 116 },
    { art: "night-2", by: "middle", x: -597, up: 116 },
    { art: "photo-waikiki", by: "middle", x: -696, up: 116 },
    { art: "photo-westchester", by: "middle", x: -761, up: 116 },
    { art: "photo-jupiter", by: "middle", x: -761, up: 166 },
  ],
  aloft: [
    { art: "truss", by: "middle", x: 0, down: -8 },
    { art: "spot-1", by: "middle", x: -124, down: -4 },
    { art: "spot-2", by: "middle", x: 124, down: -4 },
    { art: "boom", by: "middle", x: -250, down: -2, from: 1200 },
  ],
  wide: {
    row: { art: "chairs", by: "middle", x: 128, up: 0 },
    pieces: [
      { art: "tape", by: "table", x: -60, up: -96 },
      { art: "ficus", by: "left", x: 24, up: -4 },
      { art: "director-chair", by: "left", x: 84, up: -10, from: 850 },
      { art: "sofa", by: "gap", x: -100, up: -6, from: 1200 },
      { art: "cases", by: "gap", x: -46, up: -8, from: 850 },
      { art: "camera-1", by: "gap", x: 0, up: -10 },
      { art: "softbox", by: "gap", x: 46, up: -8, from: 850 },
      { art: "tower", by: "gap", x: 96, up: -6, from: 1200 },
      { art: "golf-bag", by: "gap", x: 138, up: -8, from: 1200 },
      { art: "coffee", by: "gap", x: -60, up: -84, from: 1200 },
      { art: "suitcases", by: "gap", x: 60, up: -90, from: 1200 },
      { art: "makeup", by: "right", x: -160, up: -6, from: 850 },
      { art: "elevator", by: "right", x: -52, up: 0 },
      { art: "reception", by: "right", x: -64, up: -66 },
      { art: "water", by: "right", x: -150, up: -74, from: 850 },
    ],
  },
  tall: {
    row: { art: "chairs", by: "left", x: 0, up: 0 },
    pieces: [
      { art: "elevator", by: "left", x: 46, up: 0 },
      { art: "ficus", by: "left", x: 110, up: -6 },
      { art: "softbox", by: "right", x: -66, up: -8 },
      { art: "camera-2", by: "right", x: -32, up: -20 },
      { art: "reception", by: "left", x: 54, up: -60 },
      { art: "suitcases", by: "left", x: 82, up: -94 },
    ],
  },
};
