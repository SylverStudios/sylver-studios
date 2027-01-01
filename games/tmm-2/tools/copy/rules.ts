import { literal, object, optional, picklist, record, string } from "valibot";
import type { InferOutput } from "valibot";
import type { Piece } from "./reader.ts";

/** A real quote to stand where another one does, with all that the game keeps about it. */
const SWAP = object({
  text: string(),
  date: string(),
  source: string(),
  second_source: optional(string()),
  platform: optional(string()),
  /** Which end of it was cut off, for the ticker. */
  cut: optional(string()),
});
export type Swap = InferOutput<typeof SWAP>;

const MARK = object({
  /** What it said when he wrote this. */
  was: string(),
  text: optional(string()),
  /** The other quote that he picked. */
  pick: optional(SWAP),
  status: optional(picklist(["flagged", "done"])),
  note: optional(string()),
});
export const MARKS = record(string(), MARK);
/** The file that the desk writes and `pnpm copy apply` reads. */
export const EXPORTED = object({
  desk: literal(1),
  /** The version of the game that it was written against. */
  version: string(),
  pieces: MARKS,
});

/** What comes back from the desk about one piece. */
export type Mark = InferOutput<typeof MARK>;
export type Exported = InferOutput<typeof EXPORTED>;

/** The real quotes inside one of our own sentences. */
export const quotesIn = ({ id, text }: Pick<Piece, "id" | "text">): ReadonlyArray<string> =>
  id.startsWith("code/") ? [] : (text.match(/“[^”]+”|"[^"]+"/g) ?? []);

export const holesIn = (text: string): ReadonlyArray<string> => text.match(/\{\w+\}/g) ?? [];

/** New words with the spaces around them that the old ones had, which may join them to others. */
export const tidy = ({ text: was }: Pick<Piece, "text">, text: string): string =>
  `${/^\s*/.exec(was)?.[0]}${text.trim()}${/\s*$/.exec(was)?.[0]}`;

/** Why this cannot take the place of what a piece says, a sentence each. Empty if it can. */
export function wrongWith(
  piece: Pick<Piece, "id" | "text" | "lock">,
  text: string,
): ReadonlyArray<string> {
  if (text === piece.text) {
    return [];
  }
  const known = holesIn(piece.text);
  const lost = quotesIn(piece).filter((quote) => !text.includes(quote));
  const strange = holesIn(text).filter((hole) => !known.includes(hole));
  return [
    piece.lock !== undefined && `It is locked. ${piece.lock}`,
    text.trim() === "" && "It says nothing.",
    ...lost.map((quote) => `A real quote has to stay word for word: ${quote}`),
    ...strange.map((hole) => `The game has nothing to put in place of ${hole}.`),
  ].filter((each) => typeof each === "string");
}

/** Whether a piece is the words of the quote that a note names, and not their day or who said them. */
export const isQuoteOf = (name: string, piece: string): boolean =>
  [name, `${name}/text`, `${name}/quote`].includes(piece);
