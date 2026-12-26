import type { Parts, Piece } from "../rooms.ts";
import { OVAL_OFFICE } from "./first-term.ts";

const gold = (art: string): string => `second-term/${art}`;

/** What turns to gold where it stands, and how many things he has by then. */
const GILDED = new Map([
  ["churchill", "gold-13"],
  ["fireplace", "gold-16"],
  ["sofa", "gold-20"],
  ["tall-clock", "gold-24"],
]);
const gild = (pieces: ReadonlyArray<Piece>): ReadonlyArray<Piece> =>
  pieces.flatMap((piece) => {
    const when = GILDED.get(piece.art);
    return when === undefined
      ? [piece]
      : [
          { ...piece, until: when },
          { ...piece, art: gold(piece.art), needs: when },
        ];
  });

/** What makes way, and for what. */
const MOVED = new Map([
  ["jackson", "gold-15"],
  ["sconce", "gold-15"],
  ["medallion", "gift-jet"],
  ["washington", "gift-nobel"],
]);

const { wide, tall, hung } = OVAL_OFFICE;

/**
 * The same office, and what he has done to it since: gold on the mantelpiece, cherubs from Mar-a-Lago over
 * the doors, scrollwork, the Declaration behind its curtains, and the statue of Washington that was bronze
 * (Business Insider, The Guardian, The Independent). Whatever he is given stays.
 */
export const GOLD_OFFICE: Parts = {
  ...OVAL_OFFICE,
  hung: [
    ...hung.map((piece) => {
      const until = MOVED.get(piece.art);
      return until === undefined ? piece : { ...piece, until };
    }),
    { art: gold("scroll"), by: "middle", x: 0, up: 162, needs: "gold-7", over: true },
    { art: gold("declaration"), by: "middle", x: -84, up: 124, needs: "gold-15" },
    { art: gold("nobel"), by: "middle", x: 84, up: 128, needs: "gift-nobel" },
    { art: gold("jet"), by: "middle", x: 152, up: 176, needs: "gift-jet" },
    { art: gold("cherub"), by: "middle", x: -84, up: 188, needs: "gold-4", over: true },
    { art: gold("cherub-2"), by: "middle", x: 84, up: 188, needs: "gold-4", over: true },
    { art: gold("cups"), by: "middle", x: -178, up: 124, needs: "gold-1", over: true },
    { art: gold("cups-2"), by: "middle", x: 178, up: 124, needs: "gold-10", over: true },
    { art: gold("gold-bar"), by: "middle", x: 0, up: 122, needs: "gift-gold-bar", over: true },
    { art: gold("plaque"), by: "middle", x: -34, up: 122, needs: "gift-apple", over: true },
    { art: gold("crown"), by: "middle", x: 40, up: 122, needs: "gift-crown", over: true },
    { art: gold("medal"), by: "middle", x: -138, up: 164, needs: "gift-fifa", over: true },
    { art: gold("rug"), by: "middle", x: 232, up: 62, needs: "gift-rug", over: true },
  ],
  wide: {
    ...wide,
    pieces: [
      ...gild(wide.pieces),
      { art: gold("washington"), by: "gap", x: 30, up: -8, needs: "gold-26" },
      { art: gold("trophy"), by: "gap", x: -30, up: -8, needs: "gift-fifa" },
    ],
  },
  tall: {
    ...tall,
    pieces: [
      ...gild(tall.pieces),
      { art: gold("washington"), by: "left", x: 24, up: -30, needs: "gold-26" },
      { art: gold("trophy"), by: "left", x: 98, up: -40, needs: "gift-fifa" },
    ],
  },
};
