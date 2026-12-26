import type { Parts } from "../rooms.ts";

/**
 * The Oval Office as he did it over in January 2017: gold curtains, a sunburst carpet, brocade sofas, the
 * Churchill bust and Andrew Jackson (CNN, ABC News and Politico, 20 and 21 January 2017), the flags of the
 * services, and the button that brings a Diet Coke (Axios, 21 January 2025). The presidents are drawn from
 * their portraits. The hamburgers are the Clemson dinner of January 2019.
 */
export const OVAL_OFFICE: Parts = {
  folder: "first-term",
  wall: "wall",
  floor: "floor",
  skirting: "skirting",
  cornice: "cornice",
  hung: [
    { art: "window", by: "middle", x: 0, up: 48 },
    { art: "jackson", by: "middle", x: -84, up: 128 },
    { art: "washington", by: "middle", x: 84, up: 128 },
    { art: "sconce", by: "middle", x: -134, up: 142 },
    { art: "medallion", by: "middle", x: 140, up: 136 },
    { art: "tv", by: "middle", x: 212, up: 116 },
    { art: "jefferson", by: "middle", x: 289, up: 116 },
    { art: "photo-g7", by: "middle", x: 358, up: 116 },
    { art: "lincoln", by: "middle", x: -186, up: 116 },
    { art: "photo-carrier", by: "middle", x: -250, up: 116 },
    { art: "eagle", by: "middle", x: -334, up: 116 },
    { art: "franklin", by: "middle", x: -416, up: 116 },
    { art: "photo-sharpie-map", by: "middle", x: -1, up: 224 },
    { art: "photo-inauguration", by: "middle", x: 134, up: 212 },
    { art: "photo-rushmore", by: "middle", x: -153, up: 212 },
    { art: "photo-dc-hotel", by: "middle", x: 0, up: 358 },
    { art: "photo-keystone", by: "middle", x: -157, up: 316 },
    { art: "photo-eight-samples", by: "middle", x: 152, up: 350 },
    { art: "photo-convention", by: "middle", x: 223, up: 212 },
    { art: "photo-private-wall", by: "middle", x: -266, up: 212 },
    { art: "photo-cottage", by: "middle", x: -482, up: 116 },
    { art: "photo-erie", by: "middle", x: -553, up: 116 },
    { art: "mirror", by: "middle", x: -615, up: 116 },
    { art: "photo-foxconn", by: "middle", x: -677, up: 116 },
    { art: "photo-mr-brexit", by: "middle", x: -749, up: 116 },
  ],
  wide: {
    row: { art: "flags", by: "middle", x: 128, up: 0 },
    pieces: [
      { art: "rug", by: "middle", x: 0, up: -108 },
      { art: "tall-clock", by: "left", x: 24, up: -4 },
      { art: "lamp-table", by: "left", x: 86, up: -8, from: 850 },
      { art: "fireplace", by: "gap", x: -100, up: -4, from: 1200 },
      { art: "flag-us", by: "gap", x: -38, up: -6, from: 850 },
      { art: "churchill", by: "gap", x: 0, up: -6 },
      { art: "flag-president", by: "gap", x: 38, up: -6, from: 850 },
      { art: "bronco", by: "gap", x: 92, up: -8, from: 1200 },
      { art: "armchair", by: "gap", x: 150, up: -10, from: 1200 },
      { art: "burgers", by: "gap", x: -10, up: -88, from: 1200 },
      { art: "cabinet", by: "right", x: -164, up: -4, from: 850 },
      { art: "coins", by: "right", x: -30, up: -8 },
      { art: "sofa", by: "right", x: -76, up: -64 },
      { art: "coke-button", by: "right", x: -164, up: -70, from: 850 },
    ],
  },
  tall: {
    row: { art: "flags", by: "left", x: 0, up: 0 },
    pieces: [
      { art: "rug", by: "middle", x: 0, up: -108 },
      { art: "fireplace", by: "left", x: 64, up: -4 },
      { art: "flag-us", by: "right", x: -62, up: -8 },
      { art: "churchill", by: "right", x: -22, up: -18 },
      { art: "coke-button", by: "left", x: 112, up: -52 },
      { art: "burgers", by: "left", x: 64, up: -82 },
    ],
  },
};
