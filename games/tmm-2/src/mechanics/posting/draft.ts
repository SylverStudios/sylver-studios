/** Letters he has not typed yet are left out, so every line knows where in the post it begins. */
export interface Line {
  text: string;
  from: number;
}

export interface Print {
  /** How far each letter moves the next one along. */
  advance: (letter: string) => number;
  lead: number;
  /** How far under the top of a line its letters reach, which may be further than the next line is. */
  foot: number;
}

export interface Laid<P extends Print> {
  print: P;
  lines: ReadonlyArray<Line>;
}

interface Wrapped {
  lines: Array<Line>;
  /** How many words it broke. */
  cuts: number;
}

/** How many lines of it there is room for. */
const rowsIn = (height: number, { lead, foot }: Print): number =>
  Math.floor((height - foot) / lead) + 1;

/** What is left of a word that is broken is no shorter than this. */
const LEAST = 3;

/** Breaks between words, and inside one only if it is wider than the screen. */
function wrap(text: string, width: number, advance: Print["advance"]): Wrapped {
  const lines: Array<Line> = [];
  let cuts = 0;
  let [from, used, space] = [0, 0, -1];
  for (let i = 0; i < text.length; i++) {
    const letter = text[i]!;
    const wide = advance(letter);
    if (letter === " ") {
      space = i;
    } else if (used + wide > width && i > from) {
      const end = text.indexOf(" ", i) < 0 ? text.length : text.indexOf(" ", i);
      const within = Math.max(from + 1, Math.min(i, end - LEAST));
      const next = space > from ? space + 1 : within;
      cuts += space <= from ? 1 : 0;
      lines.push({ text: text.slice(from, next).trimEnd(), from });
      from = next;
      space = -1;
      used = 0;
      for (let at = from; at < i; at++) {
        used += advance(text[at]!);
      }
    }
    used += wide;
  }
  lines.push({ text: text.slice(from), from });
  return { lines, cuts };
}

/**
 * Prints a post as large as it can be with all of it on the screen, so that a full screen is a finished
 * post. `prints` goes from large to small. One that is too long even for the last runs off the top.
 */
export function lay<P extends Print>(
  text: string,
  { width, height }: { width: number; height: number },
  prints: ReadonlyArray<P>,
): Laid<P> {
  const all = prints.map((print) => ({ print, ...wrap(text, width, print.advance) }));
  const fits = all.filter(({ print, lines }) => lines.length <= rowsIn(height, print));
  const fewest = Math.min(...fits.map(({ cuts }) => cuts));
  return fits.find(({ cuts }) => cuts === fewest) ?? all.at(-1)!;
}

/** What there is of it after so many letters, no more than fits, the latest at the bottom. */
export function typedSoFar<P extends Print>(
  { print, lines }: Laid<P>,
  letters: number,
  height: number,
): ReadonlyArray<string> {
  return lines
    .filter(({ from }, i) => i === 0 || from < letters)
    .map(({ text, from }) => text.slice(0, Math.max(0, letters - from)))
    .slice(-rowsIn(height, print));
}
