import type { GameState } from "../../economy/economy.ts";
import { clock, dated, duration, money, tightMoney } from "../../economy/format.ts";
import { gildedCount } from "../../economy/territory.ts";
import { ACHIEVEMENTS, achievement } from "../achievements/list.ts";
import { achievements } from "../achievements/slot.ts";
import { bankruptcy, HIS_FILINGS } from "../bankruptcy/model.ts";
import facts from "./facts.json";
import { allTime, bestTimes, faced, mostGilded, thisRun } from "./model.ts";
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

export const TABS = ["MONEY", "PEOPLE", "COURTS", "HUSTLE", "LEGACY"] as const;
export type Tab = (typeof TABS)[number];

const FATHER = 413e6;
const CLAIMS_A_DAY = 30_573 / 1461;
const SCARAMUCCI_SECONDS = 10 * 24 * 3600;
const TRIPLEX = 30_000 / 10_996;
const TURNOVER = 0.92;
const UNPAID_LAWSUITS = 60;
const LAWSUITS = 4000;
const TWEETS = 25_000;
const BEST_DAY = 200;
const CARRIED = 31;
const PODIUM = ["FASTEST GOLDEN AMERICA", "SECOND FASTEST", "THIRD FASTEST"];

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
          "IMPROVEMENTS",
          "upgraded",
          "Father would have done it cheaper.",
          known("reduce-reuse-re-nail"),
        ),
        count(
          "NEW MONEY MINTED",
          "minted",
          "You would have put your face on all of them.",
          known("two-dollars-and-forty-four-cents"),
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
        count("PROMOTED", "promoted", "Out of the way.", known("no-such-job")),
        count(
          "STIFFED",
          "stiffed",
          ever.stiffed < UNPAID_LAWSUITS
            ? `${whole(UNPAID_LAWSUITS - ever.stiffed)} more and you have caught up with yourself.`
            : "You have caught up with yourself.",
          own("unpaid"),
        ),
        count("FLIPPED", "flipped", "You hardly knew them.", own("cohen")),
        count("JAILED FOR YOU", "jailed", "Very loyal. Very legal.", known("fall-guy")),
      ];
    case "COURTS":
      return [
        {
          label: "CASES FACED",
          run: whole(faced(run)),
          ever: whole(faced(ever)),
          remark:
            faced(ever) < LAWSUITS
              ? `${whole(LAWSUITS - faced(ever))} more and you have caught up with yourself.`
              : "You have caught up with yourself. Nobody thought it could be done.",
          fact: known("four-thousand-lawsuits"),
        },
        count("LOST", "landed", "Very unfair, all of them.", known("thirty-four")),
        count("SETTLED", "settled", "You never settle.", known("graduate")),
        count("SHOUTED DOWN", "buried", "Not guilty, by volume.", known("total-exoneration")),
        count(
          "GONE WHEN YOU WON",
          "dropped",
          "The voters are a kind of jury.",
          known("ten-days-before"),
        ),
        count("DELAYS", "delays", "Later is a kind of innocent.", own("cannon")),
      ];
    case "HUSTLE":
      return [
        count(
          "GRIFTS LAUNCHED",
          "launched",
          "Each of them the best of its kind.",
          known("printed-in-hangzhou"),
        ),
        count(
          "GRIFTS COLLAPSED",
          "collapsed",
          "You got out in time. That was the product.",
          known("sold-at-the-top"),
        ),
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
        count(
          "OPPORTUNITIES TAKEN",
          "caught",
          "You would have cashed the check too.",
          known("thirteen-cents"),
        ),
        count(
          "OPPORTUNITIES MISSED",
          "missed",
          "They came by. You were busy.",
          known("stupid-escalator"),
        ),
      ];
    case "LEGACY":
      return legacy(state);
  }
}

function legacy(state: GameState): ReadonlyArray<Row> {
  const { filings } = bankruptcy.of(state);
  const gold = gildedCount(state.gilded);
  const best = bestTimes(state);
  const earned = Object.keys(achievements.of(state).earned).length;
  return [
    {
      label: "BANKRUPTCIES",
      run: null,
      ever: whole(filings),
      remark:
        filings < HIS_FILINGS
          ? `${whole(HIS_FILINGS - filings)} more and you have matched your own record.`
          : filings === HIS_FILINGS
            ? "Your personal best, equaled."
            : "You have outdone yourself.",
      fact: known("six-times"),
    },
    {
      label: "STATES TURNED GOLD",
      run: whole(gold),
      ever: whole(mostGilded(state)),
      remark:
        gold > CARRIED
          ? `You have ${whole(gold)}. That is ${whole(gold - CARRIED)} more than you carried in 2024.`
          : `You have ${whole(gold)}. You would say 50.`,
      fact: own("carried"),
    },
    ...PODIUM.slice(0, Math.max(1, best.length)).map((label, i) => ({
      label,
      run: null,
      ever: best[i] === undefined ? "NOT YET" : clock(best[i]),
      remark:
        best[i] === undefined
          ? "All fifty states, start to finish. Nobody has done it. Yet."
          : `All fifty states in ${duration(best[i])}. And you may go again.`,
      fact: known("again"),
    })),
    {
      label: "ACHIEVEMENTS",
      run: null,
      ever: `${whole(earned)} OF ${ACHIEVEMENTS.length}`,
      remark: "For the record, you were first in your class. You say.",
      fact: known("first-in-his-class"),
    },
  ];
}

export const rows = (tab: Tab, state: GameState): ReadonlyArray<Row> =>
  rowsOf(tab, state, thisRun(state), allTime(state));

/** "Jun 24, 2016, nbcnews.com", so that anyone can look it up. */
export const cite = ({ date, sources }: Pick<Fact, "date" | "sources">): string =>
  `${dated(date)}, ${new URL(sources[0]!).hostname.replace(/^www\./, "")}`.toUpperCase();
