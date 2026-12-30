import type { Piece } from "../reader.ts";

/** Everything there is to read in the game. plugin.ts puts it here as the desk is built. */
export const PIECES: ReadonlyArray<Piece & { hold: string }> = [];
