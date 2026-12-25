import type { Parts } from "../rooms.ts";

/**
 * Mar-a-Lago after the White House: gold leaf, Venetian silk and marble (Palm Beach Post, 7 February 2018),
 * the portrait from its bar, the model of his own Air Force One, and his boxes in the ballroom and in the
 * bathroom, as in the pictures of the indictment of June 2023 (United States v. Trump and Nauta). The rest
 * of the pictures are of what he sold in these years.
 */
export const MAR_A_LAGO: Parts = {
  folder: "exile",
  wall: "wall",
  floor: "floor",
  skirting: "skirting",
  cornice: "cornice",
  hung: [
    { art: "visionary", by: "middle", x: 0, up: 116 },
    { art: "photo-watch", by: "middle", x: -86, up: 114, to: 600 },
    { art: "photo-bitcoin", by: "middle", x: 86, up: 114, to: 600 },
    { art: "mirror-1", by: "middle", x: 162, up: 116 },
    { art: "photo-offical-card", by: "middle", x: 235, up: 116 },
    { art: "photo-playlist", by: "middle", x: 307, up: 116 },
    { art: "photo-truth-social", by: "middle", x: 375, up: 116 },
    { art: "tapestry-1", by: "middle", x: -174, up: 116 },
    { art: "crest", by: "middle", x: -247, up: 116 },
    { art: "photo-the-suit", by: "middle", x: -301, up: 116 },
    { art: "sconce-1", by: "middle", x: -352, up: 116 },
    { art: "photo-saudi-golf", by: "middle", x: -409, up: 116 },
    { art: "sconce-2", by: "middle", x: -352, up: 168 },
    { art: "photo-sneakers", by: "middle", x: 0, up: 226 },
    { art: "photo-mar-a-lago", by: "middle", x: -150, up: 222 },
    { art: "photo-trading-cards", by: "middle", x: 135, up: 228 },
    { art: "cherub-1", by: "middle", x: -1, up: 352 },
    { art: "cherub-2", by: "middle", x: -69, up: 352 },
    { art: "photo-club-champion", by: "middle", x: 0, up: 416 },
    { art: "photo-bible", by: "middle", x: 248, up: 212 },
    { art: "photo-photo-book", by: "middle", x: 125, up: 374 },
    { art: "photo-commandments", by: "middle", x: -139, up: 350 },
    { art: "photo-jet", by: "middle", x: -145, up: 418 },
    { art: "mirror-2", by: "middle", x: -482, up: 114 },
    { art: "sunburst", by: "middle", x: -556, up: 116 },
    { art: "photo-runner-up", by: "middle", x: -629, up: 116 },
  ],
  aloft: [
    { art: "chandelier-1", by: "middle", x: -99, down: -4 },
    { art: "chandelier-2", by: "middle", x: 99, down: -4 },
    { art: "chandelier-big", by: "middle", x: -255, down: -4, from: 1200 },
  ],
  wide: {
    row: { art: "boxes", by: "middle", x: 128, up: 0 },
    pieces: [
      { art: "curtain", by: "left", x: 26, up: -4 },
      { art: "palm", by: "left", x: 70, up: -8, from: 850 },
      { art: "piano", by: "gap", x: -110, up: -14, from: 1200 },
      { art: "stack-2", by: "gap", x: -46, up: -8, from: 850 },
      { art: "stack-1", by: "gap", x: 0, up: -8 },
      { art: "lamp", by: "gap", x: 42, up: -6, from: 850 },
      { art: "eagle", by: "gap", x: 92, up: -6, from: 1200 },
      { art: "golf-bag", by: "gap", x: 150, up: -10, from: 1200 },
      { art: "desk", by: "gap", x: -40, up: -86, from: 1200 },
      { art: "folders", by: "gap", x: 64, up: -98, from: 1200 },
      { art: "toilet", by: "right", x: -166, up: -8, from: 850 },
      { art: "bathroom", by: "right", x: -58, up: -2 },
      { art: "heap", by: "right", x: -44, up: -70 },
      { art: "safe", by: "right", x: -112, up: -76 },
      { art: "copier", by: "right", x: -162, up: -70, from: 850 },
    ],
  },
  tall: {
    row: { art: "boxes", by: "left", x: 0, up: 0 },
    pieces: [
      { art: "bathroom", by: "left", x: 56, up: -2 },
      { art: "lamp", by: "right", x: -62, up: -8 },
      { art: "lion", by: "right", x: -34, up: -20 },
      { art: "toilet", by: "left", x: 116, up: -34 },
      { art: "desk", by: "left", x: 60, up: -84 },
      { art: "folders", by: "left", x: 112, up: -100 },
    ],
  },
};
