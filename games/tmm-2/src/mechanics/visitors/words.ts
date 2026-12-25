import type { Tip } from "../../content/tips.ts";
import type { GameState } from "../../economy/economy.ts";
import { clock, factor, tightMoney } from "../../economy/format.ts";
import { crossing, RESTART } from "./model.ts";
import { factsOf } from "./visitors.ts";
import type { Quote } from "./visitors.ts";
import { burgers, RULES } from "./rules.ts";
import { visitors, WALL } from "./slot.ts";

/** What hangs under each one, and what it means when you ask. */
type Label = readonly [tag: string, how: string];
const LABELS_BY_ID = {
  "thirteen-cents": ["CASH IT", "It is a check for 13 cents. A richer man would let it go."],
  "short-fingers": ["SEND IT BACK", "Clicks pay X4 for 15 seconds, with those hands."],
  pizza: ["WHICH END?", "One end pays much better than the other."],
  "home-alone": ["HE IS LOST", "Help him, and property pays X3 for 30 seconds."],
  "sixty-eight": ["GOING UP", "Everything counts ten floors higher for two minutes."],
  "john-barron": ["ANSWER IT", "A spokesman. Whatever comes next comes at once, and pays double."],
  escalator: ["COMING DOWN", "Click it for a crowd. A crowd is money."],
  eagle: ["SWAT IT!", "It wants the hair. If it gets there, clicks pay half for a while."],
  windmill: ["SHUT IT DOWN!", "Everything pays a quarter less while it turns. Click it 4 times."],
  served: ["SWAT IT!", "Lawyers. Swat it 3 times. If it lands, it costs you."],
  "time-cover": [
    "HANG IT",
    "A magazine that was never printed. Everything pays 2% more, for good.",
  ],
  "golf-ball": ["WATCH THIS", "It goes in whether you click it or not."],
  orangutan: ["$5 MILLION?", "Pays a lot. The lawyers want it back in 20 seconds."],
  covfefe: ["???", "A small group of people know exactly what it pays."],
  "sharpie-map": ["FIX THE MAP", "Alabama counts for 45 seconds. Property pays X2."],
  "diet-coke": ["PRESS IT", "Each press is 3 clicks. Keep pressing."],
  hamberders: ["", "The number grows if you wait. So does the risk of missing dinner."],
  toilet: ["FLUSH!", "10 times. 15 times, as opposed to once."],
  eclipse: ["DO NOT LOOK AT IT", "Everybody says not to look. It pays if you do."],
  "five-words": [
    "IN ORDER!",
    "Person, woman, man, camera, TV. Extra points if you get it in order.",
  ],
  orb: ["HOLD IT", "Put your hand on the orb and keep it there."],
  bedbug: ["THERE ARE NONE", "Squash it before anyone sees."],
  shark: ["CHOOSE!", "You have thought about this a great deal."],
  fries: ["WORK A SHIFT", "Half an hour at minimum wage, paid at once."],
  "garbage-truck": ["GRAB THE TRASH", "Every click pays, until it is gone."],
  hannibal: ["DINNER?", "He would like to have you over for dinner. Think about it."],
  "un-escalator": ["START IT AGAIN", "Everything stops for 3 seconds. Then it all runs at X3."],
  autopen: ["TURN IT ON", "It clicks for you, 8 times a second, for 10 seconds."],
  "peace-prize": ["ACCEPT?", "Somebody else won it. Everything pays 2% more, for good."],
  penguins: ["TARIFF THEM", "10% from each penguin. More if none gets away."],
  "fifty-five": ["55 POSTS", "20 clicks at once. 55 between midnight and 5 a.m."],
  jesus: [
    "IT IS A DOCTOR",
    "Makes people better. All of your cronies start again from the day you hired them.",
  ],
  shoes: ["A GIFT", "One of your cronies gets the shoes, and stays longer."],
  statue: ["UNVEIL IT", "Turns Florida gold. If it is gold, it pays all the same."],
} satisfies Record<string, Label>;
const LABELS: ReadonlyMap<string, Label> = new Map<string, Label>(Object.entries(LABELS_BY_ID));

const FLOORS = [
  { until: 0.2, floor: 56 },
  { until: 0.35, floor: 57 },
  { until: 0.5, floor: 58 },
  { until: 1, floor: 68 },
];

export function tag(id: string, progress: number, hits: number): string {
  if (id === "hamberders") {
    return `${burgers(progress).count} BURGERS`;
  }
  if (id === "sixty-eight") {
    return `FLOOR ${(FLOORS.find(({ until }) => progress < until) ?? FLOORS.at(-1)!).floor}`;
  }
  if (id === "toilet" && hits > 0) {
    return hits === 1 ? "1 TIME" : `${hits} TIMES`;
  }
  return LABELS.get(id)?.[0] ?? "";
}

export function visitorTip(id: string): Tip {
  return { title: factsOf(id).name, body: LABELS.get(id)?.[1] ?? "" };
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "2017-05-31" as "MAY 31, 2017", and less if that is all anyone knows. */
export function dateline(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!month) {
    return `${year}`;
  }
  return day ? `${MONTHS[month - 1]} ${day}, ${year}` : `${MONTHS[month - 1]} ${year}`;
}

export const byline = ({ said }: Quote): string => `DONALD TRUMP, ${dateline(said)}`;

export interface Notice {
  text: string;
  good: boolean;
  tip: Tip;
}

const KINDS = new Map([
  ["all", "EVERYTHING"],
  ["click", "CLICKS"],
  ["property", "PROPERTY"],
]);

/** What the visitors are doing to the money right now, a line each. */
export function notices(state: GameState): Array<Notice> {
  const { wall, pen, debt, due, leaked } = visitors.of(state);
  const here = crossing(state);
  const during = here && RULES.get(here.id)?.during;
  const list: Array<Notice> = [];
  const add = (id: string, text: string, good: boolean, body: string): void => {
    list.push({ text, good, tip: { title: factsOf(id).name, body } });
  };
  if (here && during) {
    add(
      here.id,
      `EVERYTHING ${factor(during.multiplier)}`,
      false,
      "Until it is shut down or gone.",
    );
  }
  for (const { id, target, multiplier, secondsLeft } of state.effects) {
    if (id.startsWith("visitors-") && secondsLeft !== null) {
      const kind = KINDS.get(target) ?? target.toUpperCase();
      const body =
        multiplier === 0
          ? `It stopped right in the middle. Then everything pays ${factor(RESTART.multiplier)}.`
          : `${kind === "EVERYTHING" ? "Everything pays" : `${kind.charAt(0)}${kind.slice(1).toLowerCase()} pay`.replace("Property pay", "Property pays")} ${factor(multiplier)} until the clock runs out.`;
      const text = multiplier === 0 ? "STOPPED" : `${kind} ${factor(multiplier)}`;
      add(id.slice("visitors-".length), `${text} ${clock(secondsLeft)}`, multiplier >= 1, body);
    }
  }
  if (pen > 0) {
    add(
      "autopen",
      `AUTOPEN ${clock(pen)}`,
      true,
      "It is clicking for you. Nobody checks what it signs.",
    );
  }
  if (due > 0) {
    const body = "The lawsuit was dropped. What you have not spent goes back.";
    add("orangutan", `OWED ${tightMoney(debt)} ${clock(due)}`, false, body);
  }
  if (leaked) {
    add(
      "john-barron",
      "NEXT STORY PAYS X2",
      true,
      "A source close to you has been talking to the press.",
    );
  }
  if (wall > 0) {
    const body = `${wall} of ${WALL.most} up. Each one makes everything pay 2% more until you go bankrupt.`;
    add("time-cover", `ON THE WALL ${factor(1 + wall * WALL.each)}`, true, body);
  }
  return list;
}
