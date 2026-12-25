import type { ListId } from "./shop.ts";

type Counts = Readonly<Record<ListId, number>>;

export interface Shares {
  /** How many of each list there is room for. */
  shown: Counts;
  /** How tall the name of a list is, and one of its buttons, and how far apart they are. */
  head: number;
  tall: number;
  gap: number;
}

const MOST = 54;
/** Buttons have three lines while there is room for them, and two on a phone. */
const LOOSE = { head: 15, gap: 3, least: 33 };
const TIGHT = { head: 12, gap: 2, least: 23 };
/** What there is room for, from best to worst. The first of the building list is bigger money, while there is any. */
const FITS: ReadonlyArray<Counts> = [
  { build: 6, once: 3 },
  { build: 5, once: 3 },
  { build: 5, once: 2 },
];
const CRAMPED: ReadonlyArray<Counts> = [
  { build: 5, once: 3 },
  { build: 5, once: 2 },
  { build: 4, once: 2 },
  { build: 3, once: 2 },
  { build: 3, once: 1 },
  { build: 2, once: 1 },
];

/** Shares out the height of the shop, so that both lists are always in sight. */
export function share(height: number, there: Counts): Shares {
  const tries = [
    ...FITS.map((most) => ({ most, ...LOOSE })),
    ...CRAMPED.map((most) => ({ most, ...TIGHT })),
  ].map(({ most, head, gap, least }) => {
    const shown = {
      build: Math.min(most.build, there.build),
      once: Math.min(most.once, there.once),
    };
    const heads = [shown.build, shown.once].filter((count) => count > 0).length;
    const buttons = Math.max(1, shown.build + shown.once);
    const room = Math.floor((height - heads * (head + gap)) / buttons) - gap;
    return { shown, head, gap, least, tall: Math.min(MOST, room) };
  });
  const { shown, head, tall, gap } = tries.find((each) => each.tall >= each.least) ?? tries.at(-1)!;
  return { shown, head, tall, gap };
}
