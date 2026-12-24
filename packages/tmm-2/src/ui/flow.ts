export interface Bounds {
  wrappedText: string;
}

/** What this asks of a bitmap text. */
interface Text {
  setMaxWidth: (room: number) => void;
  setText: (words: string) => void;
  getTextBounds: () => Bounds;
}

/** Where a text wraps: narrow while it is beside something, and wide under it. */
export interface Room {
  beside: number;
  under: number;
  /** How many lines there are beside it. */
  lines: number;
}

/** Runs one text past a picture, as two: `beside` it, and `under` it from the edge. Under may stay empty. */
export function flow(beside: Text, under: Text, words: string, room: Room): void {
  beside.setMaxWidth(room.beside);
  beside.setText(words);
  // Each line break stands in for the space that was there, so the words split at the same letter.
  const { length } = beside.getTextBounds().wrappedText.split("\n").slice(0, room.lines).join("\n");
  beside.setText(words.slice(0, length));
  under.setMaxWidth(room.under);
  under.setText(words.slice(length + 1));
}
