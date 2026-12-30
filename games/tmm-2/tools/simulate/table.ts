import type { EraFigures, Game } from "./game.ts";
import { PLAYERS } from "./roster.ts";
import type { PlayerId } from "./roster.ts";

const ERAS = ["Kid", "Casinos", "Apprentice", "First", "Exile", "Second"];
/** What every table has over its columns, whoever plays. */
export const COLUMNS = {
  minutes: ["Player", ...ERAS, "Whole game", "Longest wait, s"],
  pace: ["Player", ...ERAS],
};

/** A mean, and how far one game usually is from it. */
export interface Figure {
  mean: number;
  /** The standard deviation between seeds. Null when there was only one. */
  spread: number | null;
}

export function figure(all: ReadonlyArray<number>): Figure {
  const mean = all.reduce((sum, each) => sum + each, 0) / all.length;
  const squares = all.reduce((sum, each) => sum + (each - mean) ** 2, 0);
  return { mean, spread: all.length > 1 ? Math.sqrt(squares / (all.length - 1)) : null };
}

const text = ({ mean, spread }: Figure): string =>
  Number.isFinite(mean)
    ? `${mean.toFixed(1)}${spread === null ? "" : ` ±${spread.toFixed(1)}`}`
    : "never";
const signed = (found: Figure): string => `${found.mean > 0 ? "+" : ""}${text(found)}`;

type Row = ReadonlyArray<string>;

/** Rows under a heading, every column as wide as its widest cell. */
function lay(title: string, columns: Row, rows: ReadonlyArray<Row>): string {
  const all = [columns, ...rows];
  const widths = columns.map((_, i) => Math.max(...all.map((row) => row[i]!.length)));
  const line = (row: Row): string =>
    row
      .map((cell, i) => (i === 0 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!)))
      .join("  ");
  return [title, line(columns), widths.map((width) => "-".repeat(width)).join("  ")]
    .concat(rows.map(line))
    .join("\n");
}

const never = (minutes: number | null): number => minutes ?? Infinity;

const seen = (games: ReadonlyArray<Game>): ReadonlyArray<PlayerId> => [
  ...new Set(games.map(({ player }) => player)),
];

/** One figure of every era, by player. */
const byEra = (games: ReadonlyArray<Game>, of: (era: EraFigures) => number): ReadonlyArray<Row> =>
  seen(games).map((id) => [
    id,
    ...ERAS.map((_, i) => {
      const all = games
        .filter(({ player }) => player === id)
        .flatMap(({ eras }) => (eras[i] ? [of(eras[i])] : [Infinity]));
      return text(figure(all));
    }),
  ]);

/** What the players differ in, two by two: who takes longer is on the left. */
const GAPS: ReadonlyArray<readonly [slow: PlayerId, quick: PlayerId, what: string]> = [
  ["grabs", "thinks", "Grabbing costs, against one who decides at once"],
  ["grabs", "ponders", "Grabbing costs, against one who stops ten seconds to think"],
  ["no-raises", "thinks", "Never giving a raise costs"],
  ["all-raises", "thinks", "Giving every raise costs"],
  ["no-rehires", "thinks", "Never taking anybody back costs"],
];

/** The same seeds for both, so only what they do differently counts. */
export function gaps(games: ReadonlyArray<Game>) {
  const minutes = (id: PlayerId): ReadonlyMap<number, number> =>
    new Map(
      games.flatMap((game) =>
        game.player === id ? [[game.seed, never(game.minutes)] as const] : [],
      ),
    );
  return GAPS.flatMap(([slow, quick, what]) => {
    const [a, b] = [minutes(slow), minutes(quick)];
    const apart = [...a].flatMap(([seed, long]) => (b.has(seed) ? [long - b.get(seed)!] : []));
    return apart.length > 0 ? [{ what, slow, quick, minutes: figure(apart) }] : [];
  });
}

/** Everything that the command prints about one set of numbers. */
export function report(games: ReadonlyArray<Game>): string {
  const minutes = seen(games).map((id) => {
    const his = games.filter(({ player }) => player === id);
    const [eras] = byEra(his, (era) => never(era.minutes));
    return [
      ...eras!,
      text(figure(his.map((game) => never(game.minutes)))),
      text({ mean: Math.max(...his.map(({ dull }) => dull)), spread: null }),
    ];
  });
  const apart = gaps(games);
  return [
    lay("MINUTES, mean ±spread between seeds", COLUMNS.minutes, minutes),
    lay(
      "PURCHASES A MINUTE in the shop, while it is open",
      COLUMNS.pace,
      byEra(games, (era) => era.purchases),
    ),
    lay(
      "PURCHASES A MINUTE by thirds of each era",
      COLUMNS.pace,
      seen(games).map((id) => [
        id,
        ...ERAS.map((_, i) =>
          [0, 1, 2]
            .map((third) =>
              figure(
                games.flatMap(({ player, eras }) =>
                  player === id && eras[i] ? [eras[i].thirds[third]!] : [],
                ),
              ).mean.toFixed(1),
            )
            .join(" "),
        ),
      ]),
    ),
    lay(
      "WHAT HE DOES",
      ["Player", "Clicks before the first thing", "Clicks in all", "% of it clicking", "% reading"],
      seen(games).map((id) => {
        const his = games.filter(({ player }) => player === id);
        const share = (of: (game: Game) => number): string =>
          text(figure(his.map((game) => (100 * of(game)) / never(game.minutes))));
        return [
          id,
          text(figure(his.map(({ opening }) => opening))),
          text(figure(his.map(({ clicks }) => clicks))),
          share(({ clicking }) => clicking),
          share(({ read }) => read),
        ];
      }),
    ),
    lay(
      "SECONDS UNTIL HE CAN PAY FOR THE NEXT THING, after a purchase, the median",
      COLUMNS.pace,
      byEra(games, (era) => era.wait),
    ),
    lay(
      "PRICE OF A PURCHASE IN SECONDS OF INCOME, the median",
      COLUMNS.pace,
      byEra(games, (era) => era.price),
    ),
    lay(
      "PERCENT OF THE MONEY THAT CLICKS BRING IN",
      COLUMNS.pace,
      byEra(games, (era) => era.clicked * 100),
    ),
    ...(apart.length > 0
      ? [
          lay(
            "WHAT IT IS WORTH, in minutes of the whole game, seed against seed",
            ["", "Minutes"],
            apart.map(({ what, slow, quick, minutes: gap }) => [
              `${what} (${slow} - ${quick})`,
              signed(gap),
            ]),
          ),
        ]
      : []),
  ].join("\n\n");
}

/** How much longer each player takes with the changed numbers, seed against seed. */
export function compare(today: ReadonlyArray<Game>, changed: ReadonlyArray<Game>): string {
  const rows = seen(today).map((id) => {
    const pairs = today.flatMap((game) =>
      game.player === id
        ? [[game, changed.find((each) => each.player === id && each.seed === game.seed)!] as const]
        : [],
    );
    const apart = (of: (game: Game) => number): string =>
      signed(figure(pairs.map(([was, is]) => of(is) - of(was))));
    return [
      id,
      ...ERAS.map((_, i) => apart(({ eras }) => never(eras[i]?.minutes ?? null))),
      apart(({ minutes }) => never(minutes)),
    ];
  });
  return lay("CHANGED - TODAY, in minutes", COLUMNS.minutes.slice(0, -1), rows);
}

/** Who the players are, for --help. */
export const cast = (): string => {
  const width = Math.max(...Object.keys(PLAYERS).map((id) => id.length));
  return Object.entries(PLAYERS)
    .map(([id, what]) => `  ${id.padEnd(width)}  ${what}`)
    .join("\n");
};
