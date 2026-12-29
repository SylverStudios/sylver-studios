import type { GameState } from "../../economy/economy.ts";
import { clock, dated, duration, money, tightMoney } from "../../economy/format.ts";
import { ACHIEVEMENTS, achievement } from "../achievements/list.ts";
import { earnedCount } from "../achievements/model.ts";
import facts from "./facts.json";
import { allTime, thisRun } from "./model.ts";
import type { Tally } from "./model.ts";

/** Something true to hold his numbers up against. */
interface Fact {
  text: string;
  date: string;
  sources: ReadonlyArray<string>;
}

export interface Row {
  label: string;
  /** Null when it only makes sense over every run. */
  run: string | null;
  ever: string;
  /** The player's number, next to one of his. */
  remark: string;
  fact: Fact;
}

export const TABS = ["MONEY", "PEOPLE", "HUSTLE"] as const;
export type Tab = (typeof TABS)[number];

const FATHER = 413e6;
const CLAIMS_A_DAY = 30_573 / 1461;
const SCARAMUCCI_SECONDS = 10 * 24 * 3600;
const TRIPLEX = 30_000 / 10_996;
const TURNOVER = 0.92;
const TWEETS = 25_000;
const BEST_DAY = 200;

const own = (id: string): Fact => {
  const found = facts.find((fact) => fact.id === id);
  if (!found) {
    throw new Error(`No fact called ${id}`);
  }
  return found;
};
const known = (id: string): Fact => {
  const { fact, date, sources } = achievement(id);
  return { text: fact, date, sources };
};

const whole = (count: number): string => Math.floor(count).toLocaleString("en-US");
const some = (count: number): string =>
  count >= 1e6
    ? money(count).slice(1)
    : count >= 100
      ? whole(count)
      : String(Number(count.toPrecision(2)));
const of = (count: number, one: string, many = `${one}s`): string =>
  `${whole(count)} ${count === 1 ? one : many}`;

function rowsOf(tab: Tab, state: GameState, run: Tally, ever: Tally): ReadonlyArray<Row> {
  const count = (label: string, key: keyof Tally, remark: string, fact: Fact): Row => ({
    label,
    run: whole(run[key]),
    ever: whole(ever[key]),
    remark,
    fact,
  });
  switch (tab) {
    case "MONEY":
      return [
        {
          label: "MONEY MADE",
          run: tightMoney(run.earned),
          ever: tightMoney(ever.earned),
          remark:
            ever.earned < FATHER
              ? `You have made ${money(ever.earned)}. You would be richer if you had stayed in bed.`
              : `You have made ${money(ever.earned)}. That is ${some(ever.earned / FATHER)} times what Father gave you.`,
          fact: own("father"),
        },
        count(
          "CLICKS",
          "clicks",
          `At that rate, ${of(ever.clicks, "falsehood")} would have taken you ${some(ever.clicks / CLAIMS_A_DAY)} days.`,
          own("claims"),
        ),
        {
          label: "TIME PLAYED",
          run: clock(run.seconds),
          ever: clock(ever.seconds),
          remark: `${duration(ever.seconds)}, or ${some(ever.seconds / SCARAMUCCI_SECONDS)} Scaramuccis.`,
          fact: known("one-scaramucci"),
        },
        count(
          "PROPERTIES BOUGHT",
          "bought",
          `You own up to ${whole(ever.bought)}. Measured your way, it is ${whole(ever.bought * TRIPLEX)}.`,
          own("triplex"),
        ),
        count(
          "NEW MONEY MINTED",
          "minted",
          "You would have put your face on all of them.",
          own("own-dollar"),
        ),
      ];
    case "PEOPLE":
      return [
        count(
          "HIRED",
          "hired",
          `Only the best people. At your real rate, ${whole(ever.hired * TURNOVER)} of your ${whole(ever.hired)} would be gone.`,
          own("turnover"),
        ),
        count("FIRED", "fired", "You did it to their faces.", known("learned-it-from-a-tweet")),
        count(
          "FLIPPED",
          "flipped",
          "You were too slow. You say you hardly knew them.",
          own("cohen"),
        ),
        count("JAILED FOR YOU", "jailed", "Very loyal. Very legal.", known("fall-guy")),
      ];
    case "HUSTLE":
      return [
        count(
          "POSTS",
          "posts",
          ever.posts < TWEETS
            ? `${whole(TWEETS - ever.posts)} short of one presidency.`
            : "One whole presidency.",
          own("tweets"),
        ),
        {
          label: "TIME IN A FRENZY",
          run: clock(run.frenzied),
          ever: clock(ever.frenzied),
          remark: `${of(ever.posts, "post")} so far. You would call ${BEST_DAY} a Friday.`,
          fact: own("two-hundred"),
        },
        count("OPPORTUNITIES TAKEN", "caught", "You cash every check.", known("thirteen-cents")),
        count("OPPORTUNITIES MISSED", "missed", "They came by. You were busy.", own("escalator")),
        {
          label: "ACHIEVEMENTS",
          run: null,
          ever: `${whole(earnedCount(state))} OF ${ACHIEVEMENTS.length}`,
          remark: "For the record, you were first in your class. You say.",
          fact: known("first-in-his-class"),
        },
      ];
  }
}

export const rows = (tab: Tab, state: GameState): ReadonlyArray<Row> =>
  rowsOf(tab, state, thisRun(state), allTime(state));

/** "Jun 24, 2016, nbcnews.com", so that anyone can look it up. */
export const cite = ({ date, sources }: Pick<Fact, "date" | "sources">): string =>
  `${dated(date)}, ${new URL(sources[0]!).hostname.replace(/^www\./, "")}`.toUpperCase();
