import type { Tip } from "../../content/tips.ts";
import type { GameState } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import { rate, shortMoney } from "../../economy/format.ts";
import { DEARER, isRunning, launches, product, STALLS, takes, termsOf, timeLeft } from "./model.ts";
import type { Fact, Product } from "./model.ts";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "2024-03-26" as "MAR 26, 2024", or as much of it as anybody knows. */
export function dated(date: string): string {
  const [year, month, day] = date.split("-");
  const name = MONTHS[Number(month) - 1];
  return [name && (day ? `${name} ${Number(day)},` : name), year].filter(Boolean).join(" ");
}

/** Stamped across it when it is over. */
const STAMPS = {
  "board-game": "GAME OVER",
  ties: "DROPPED",
  "trump-ice": "MELTED",
  "trump-magazine": "LIGHTS OUT",
  "trump-vodka": "SMASHED",
  "trump-university": "SUED",
  gotrump: "OFFLINE",
  "trump-mortgage": "CLOSED",
  "trump-steaks": "SPOILED",
  baja: "NEVER BUILT",
  "trump-network": "EXPIRED",
  "success-cologne": "FADED",
  inauguration: "PAID BACK",
  "american-idea": "SCRAPPED",
  foundation: "SHUT DOWN",
  straws: "LAST STRAW",
  "defense-fund": "NO SUCH FUND",
  "trump-cards": "MARKED DOWN",
  sneakers: "SOLD OUT",
  bible: "MADE IN CHINA",
  "truth-social": "RECORD LOW",
  watches: "MISSPELLED",
  "fragrance-fight": "STILL ON SALE",
  "meme-coin": "WIPED OUT",
  "trump-phone": "8 MONTHS LATE",
  wlfi: "DOWN 88%",
} satisfies Readonly<Record<string, string>>;

const stamps = new Map<string, string>(Object.entries(STAMPS));

export const stampOf = (id: string): string => stamps.get(id) ?? "GONE";

export interface Notice {
  heading: string;
  text: string;
  note: string;
}

/** What the advertisement says. A second launch has something new to tell, where there is any. */
export function advert({ pitch, launched, during }: Product, times: number): Notice {
  const more = during[times - 2];
  if (more) {
    return { heading: "BACK BY DEMAND", text: more.text, note: dated(more.date) };
  }
  return pitch
    ? {
        heading: "BUY IT NOW",
        text: `“${pitch.text}”`,
        note: `DONALD J. TRUMP, ${dated(pitch.date)}`,
      }
    : { heading: "BUY IT NOW", text: launched.text, note: dated(launched.date) };
}

/** How it ended. There is one more thing to say about some of them the second time. */
export function obituary({ ended }: Product, times: number): Notice {
  const fact: Fact = ended[Math.min(times, ended.length) - 1] ?? ended[0]!;
  return { heading: "HOW IT ENDED", text: fact.text, note: dated(fact.date) };
}

const seconds = (left: number): string => {
  const whole = Math.ceil(left);
  return whole === 1 ? "1 second" : `${whole} seconds`;
};

/** What the shop says about one. */
export function productTip(state: GameState, id: string, haul: number): Tip {
  const { name, launched } = product(id);
  if (isRunning(state, id)) {
    return sellingTip(state, id);
  }
  const { lasts, heat } = termsOf(id);
  const after = reached(state.era, "first-term")
    ? `Then it collapses, and leaves ${heat} Heat.`
    : "Then it collapses. Nobody is keeping count. Yet.";
  return {
    title: name,
    body: `${launched.text} Brings in ${shortMoney(haul)} over ${seconds(lasts)}, most of it at the start. ${after}`,
  };
}

/** What a stall says while it is selling. */
export const sellingTip = (state: GameState, id: string): Tip => ({
  title: `${product(id).name} is on sale`,
  body: `Bringing in ${rate(takes(state, id)).toLowerCase().replace("/sec", " a second")}, and less every second. Gone in ${seconds(timeLeft(state, id))}. You can sell ${STALLS} things at once.`,
});

export const launchesTip = (state: GameState, id: string): Tip => {
  const times = launches(state, id);
  return {
    title: `Launched ${times === 1 ? "once" : `${times} times`}`,
    body: `Every launch makes the next one cost X${DEARER}. The customers are slow, but not that slow.`,
  };
};
