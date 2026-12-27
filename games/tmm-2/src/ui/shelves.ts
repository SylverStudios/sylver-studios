import type { ListId } from "./shop.ts";

type Counts = Readonly<Record<ListId, number>>;

export interface Shares {
  /** How many of each list there is room for. */
  shown: Counts;
  /** How tall the name of a list is, and one of its buttons, and how far apart they are. */
  head: number;
  tall: number;
  gap: number;
  /** How tall the strip is that moves the list of what he has. 0 if all of it fits. */
  turner: number;
  /** How tall that strip is when it is also the name of the list, for a finger. 0 if it is not. */
  bar: number;
}

/** Buttons have three lines while there is room for them, and two on a phone. */
const LOOSE = { head: 13, strip: 13, gap: 2, least: 33, most: 54 };
const TIGHT = { head: 11, strip: 14, gap: 1, least: 23, most: 31 };
/** A shop narrower than this has no room for a price in words. */
export const NARROW = 150;
/** What there is room for, from best to worst. The first that is new is bigger money, while there is any. */
const FITS: ReadonlyArray<Counts> = [
  { build: 4, more: 5, once: 3 },
  { build: 4, more: 4, once: 3 },
  { build: 4, more: 3, once: 3 },
  { build: 3, more: 3, once: 3 },
];
const CRAMPED: ReadonlyArray<Counts> = [
  ...FITS,
  { build: 3, more: 2, once: 3 },
  { build: 2, more: 2, once: 3 },
  { build: 2, more: 1, once: 3 },
];

/** Shares out a tab among its lists, so that every one of them is in sight. No button is shorter than a `finger`. */
export function share(width: number, height: number, there: Counts, finger = 0): Shares {
  const tries = [
    ...(width < NARROW ? [] : FITS).map((counts) => ({ counts, ...LOOSE })),
    ...CRAMPED.map((counts) => ({ counts, ...TIGHT })),
  ].map(({ counts, head, strip, gap, ...row }) => {
    const shown = {
      build: Math.min(counts.build, there.build),
      more: Math.min(counts.more, there.more),
      once: Math.min(counts.once, there.once),
    };
    const least = Math.max(row.least, finger);
    const turns = shown.more < there.more;
    const turner = turns && finger === 0 ? strip : 0;
    const bar = turns && finger > 0 ? Math.min(finger, Math.round(height / 4)) : 0;
    // The tab says what the last list is, so it has no name of its own.
    const heads = [shown.build, shown.more].filter((count) => count > 0).length;
    const buttons = Math.max(1, shown.build + shown.more + shown.once);
    const free = height - heads * (head + gap) - (turner && turner + gap) - (bar && bar - head);
    const tall = Math.min(Math.max(row.most, least), Math.floor(free / buttons) - gap);
    return {
      shown,
      head,
      gap,
      turner,
      bar,
      least,
      tall,
    };
  });
  const { shown, head, tall, gap, turner, bar } =
    tries.find((each) => each.tall >= each.least) ?? tries.at(-1)!;
  return { shown, head, tall, gap, turner, bar };
}
