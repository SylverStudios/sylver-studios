import { readFileSync } from "node:fs";
import { readBank } from "../../src/content/news.ts";
import type { EraId } from "../../src/economy/eras.ts";
import type { Rect } from "../../src/layout.ts";
import THINGS from "../../src/mechanics/works/things.json" with { type: "json" };
import { middleOf, TABLE } from "../../src/ui/tilt.ts";
import type { Game, Seen } from "./game.ts";
import { bought, halfway } from "./staging.ts";
import type { Save } from "./staging.ts";

export interface Scene {
  /** What there is to see, for `--list` and for whoever reads that it did not come up. */
  about: string;
  /** What he starts from. Null is somebody who has never played. */
  save: Save | null;
  /** Words of the game, and what it says in place of them, for what nobody has written yet. */
  says?: readonly [was: string, now: string];
  /** Where he is, if the hour matters. It is noon in New York, and two in the morning in "Asia/Tokyo". */
  zone?: string;
  /** From the opening card to the moment itself. Unless given, he presses it away and looks around for a second. */
  steps?: (game: Game) => Promise<void>;
  /** Whether that is really what came up. The era is looked at anyway. */
  shows: (seen: Seen) => boolean;
}

/** Puts the opening card away, and waits until everything has come to rest. */
const start = async (game: Game, seconds = 2): Promise<void> => {
  await game.press("Enter");
  await game.play(seconds);
};
const nothingUp = ({ card, story, moments }: Seen): boolean =>
  !card && story === "" && moments.length === 0;

const rests = (era: EraId, about: string): Scene => ({
  about: `${about}, halfway through and at rest`,
  save: halfway(era),
  steps: (game) => start(game, 3),
  shows: nothingUp,
});

/** One quote from the news bank on the ticker, and no other, after it has run for so many seconds. */
const onTicker = (era: EraId, quote: string, seconds: number): Scene => {
  const file = new URL("../../public/content/news-bank.json", import.meta.url);
  const bank = readBank(JSON.parse(readFileSync(file, "utf8")));
  const only = JSON.stringify(bank.filter(({ id }) => id === quote));
  return {
    about: `A long quote on the ticker in ${era}`,
    save: halfway(era),
    says: [
      "content/news-bank.json",
      `data:application/json,${encodeURIComponent(only).replaceAll("'", "%27")}`,
    ],
    steps: (game) => start(game, seconds),
    shows: nothingUp,
  };
};

/** What he makes in a second, halfway through. It is what the answers on a card cost. */
const MAKES: Readonly<Record<EraId, number>> = {
  "trust-fund-kid": 200,
  casinos: 1.5e6,
  apprentice: 1.2e9,
  "first-term": 3e12,
  exile: 1.9e16,
  "second-term": 1e21,
};
/** A card with a decision about something he has, and what came of it if he has answered. */
const card = (
  era: EraId,
  thing: string,
  about: string,
  said: { answer: number; outcome: number; cash: number; gain: number } | null = null,
  more: Save = {},
  mechanics: Save["mechanics"] = {},
): Scene => ({
  about,
  save: halfway(era, {
    ...more,
    mechanics: {
      ...mechanics,
      works: { done: bought(thing), open: { thing, rate: MAKES[era], said } },
    },
  }),
  shows: (seen) => seen.card,
});
/** The same with a case, which is about nothing he has bought. */
const served = (era: EraId, thing: string, about: string): Scene => ({
  about,
  save: halfway(era, { mechanics: { works: { open: { thing, rate: MAKES[era], said: null } } } }),
  shows: (seen) => seen.card,
});

/** The curtain that falls on one era and opens the next, with all of its words on it. */
const curtain = (last: EraId, next: EraId): Scene => ({
  about: `The curtain between ${last} and ${next}`,
  save: halfway(last, { mechanics: { works: { done: bought(last), ending: 0.5 } } }),
  async steps(game) {
    await game.press("Enter");
    await game.until(({ state }) => state.era === next);
    await game.play(1.6);
  },
  shows: ({ state }) => state.era === next,
});

/** Everything of an era but its last thing is his. The first of these has had its golden upgrade, the next two have theirs on offer, and the last needs one more. He can pay for the third. What he has lost would only be in between. */
const golden = (
  era: EraId,
  [had, dear, fair, next]: readonly [string, string, string, string],
  cash: number,
  more: Save = {},
  lost = "",
): Scene => ({
  about: `Golden upgrades, before, on offer and after, in ${era}`,
  save: halfway(era, {
    cash,
    ...more,
    mechanics: {
      works: {
        done: bought(era, 1),
        more: { [dear]: 2, [fair]: 2, [had]: 2, [next]: 1 },
        upgraded: [had],
        shares: lost ? { [lost]: 0 } : {},
      },
    },
  }),
  shows: nothingUp,
});

/** Every case that can make him infamous, and he has lost them all. */
const LOST = [
  "georgia",
  "187",
  "boxes",
  "company",
  "tuesday",
  "bathroom",
  "mug-shot",
  "apartment",
  "34-counts",
].map((id) => ({ thing: `case-${id}`, answer: 1, outcome: 0 }));

/** Halfway through an era, with another tab of the shop open. */
const tab = (era: EraId, name: string, turns: number): Scene => ({
  about: `The tab ${name} halfway through ${era}`,
  save: halfway(era),
  async steps(game) {
    await start(game);
    await game.press("0", turns);
    await game.play(1);
  },
  shows: nothingUp,
});

const barPage = (id: Parameters<Game["open"]>[0], about: string): Scene => ({
  about,
  save: halfway("second-term"),
  async steps(game) {
    await start(game);
    await game.open(id);
  },
  shows: nothingUp,
});

/** Nothing has happened to him yet that he would be told about. */
const UNTOLD = { seen: [], book: [], unread: [] };
const NOBODY = halfway("trust-fund-kid", {
  cash: 1e6,
  working: [],
  cronies: {},
  mechanics: { reading: UNTOLD, works: { quiet: 1e6 } },
});

/** His phone with so many letters typed. */
const drafting = (
  about: string,
  typed: number,
  { era = "apprentice", ...more }: Save & { era?: EraId } = {},
): Scene => ({
  about,
  save: halfway(era, { ...more, mechanics: { ...more.mechanics, posting: { typed } } }),
  shows: ({ state, ...seen }) =>
    nothingUp({ state, ...seen }) && state.mechanics["posting"]?.["typed"] === typed,
});

/** What he has yet to buy for the receipts. The jet is on the first tab, and the rest come one after another at the top of the second. */
const PICKED = new Set([
  "jet",
  "photo-book",
  "trading-cards",
  "the-suit",
  "sneakers",
  "fight-shoes",
  "watch",
  "bible",
]);
const buysNext = (more: { quiet: number; waiting?: ReadonlyArray<string> }): Save =>
  halfway("exile", {
    cash: 1e23,
    mechanics: {
      reading: UNTOLD,
      works: { done: bought("election-2024", 1).filter((id) => !PICKED.has(id)), ...more },
    },
  });
/** So many things bought, and so many of them on the strip when the picture is taken. */
const receipts = (
  about: string,
  buys: number,
  left: number,
  then: (game: Game) => Promise<void> = async () => {},
): Scene => ({
  about,
  save: buysNext({ quiet: 1e6 }),
  async steps(game) {
    await start(game);
    for (let i = 0; i < buys; i++) {
      if (i === 1) {
        await game.press("0");
      }
      await game.press("1");
      await game.play(i === 0 ? 1.6 : 0.5);
    }
    await game.play(1);
    await then(game);
  },
  shows: ({ strip }) => strip.length === left,
});

/** The page of something in RECEIPTS, with nothing else there. */
const page = (about: string, id: string, then: (game: Game) => Promise<void>): Scene => ({
  about,
  save: halfway("second-term", {
    mechanics: { reading: { ...UNTOLD, book: [{ id, paid: 0 }], unread: [id] } },
  }),
  async steps(game) {
    await start(game);
    await game.open("receipts");
    const { x, y } = cardIn(game);
    await game.tap({ x: x + 60, y: y + 86, width: 0, height: 0 });
    await game.play(0.5);
    await then(game);
  },
  // Nothing is new once the page has been open.
  shows: ({ state }) => JSON.stringify(state.mechanics["reading"]).includes('"unread":[]'),
});
/** The card that a page of the bar is on. */
const cardIn = ({ size: { width, height, ratio, scale } }: Game): Rect => {
  const [across, tall] = [(width * ratio) / scale, (height * ratio) / scale];
  const card = { width: Math.min(420, across - 12), height: Math.min(300, tall - 12) };
  return { ...card, x: (across - card.width) / 2, y: (tall - card.height) / 2 };
};

/** Every scene there is, by its name. `--list` prints them, and the README says how to add one. */
export const SCENES = {
  "era-kid": rests("trust-fund-kid", "Trust-Fund Kid"),
  "era-casinos": rests("casinos", "Casinos"),
  "era-apprentice": rests("apprentice", "The Apprentice"),
  "era-first-term": rests("first-term", "First Term"),
  "era-exile": rests("exile", "Exile"),
  "era-second-term": rests("second-term", "Second Term"),

  "tab-casinos-showbiz": tab("casinos", "SHOWBIZ", 1),
  "tab-apprentice-brand": tab("apprentice", "BRAND", 1),
  "tab-first-term-grifts": tab("first-term", "GRIFTS", 1),
  "tab-first-term-stunts": tab("first-term", "STUNTS", 2),
  "tab-exile-merch": tab("exile", "MERCH", 1),
  "tab-exile-campaign": tab("exile", "CAMPAIGN", 2),
  "tab-second-term-grifts": tab("second-term", "GRIFTS", 1),
  "tab-second-term-stunts": tab("second-term", "STUNTS", 2),

  welcome: {
    about: "The opening card of a new game, before the curtain",
    save: null,
    steps: (game) => game.play(1.5),
    shows: ({ state }) => state.lifetimeEarned === 0,
  },
  "welcome-back": {
    about: "The opening card of a game that goes on",
    save: halfway("casinos"),
    steps: (game) => game.play(1.5),
    shows: nothingUp,
  },
  "first-minute": {
    about: "A new game after five clicks",
    save: null,
    async steps(game) {
      await start(game, 4);
      await game.press("Space", 5);
      await game.play(4);
    },
    shows: ({ state }) => state.clicks === 5,
  },
  "curtain-casinos": curtain("trust-fund-kid", "casinos"),
  "curtain-apprentice": curtain("casinos", "apprentice"),
  "curtain-first-term": curtain("apprentice", "first-term"),
  "curtain-exile": curtain("first-term", "exile"),
  "curtain-second-term": curtain("exile", "second-term"),
  "last-page": {
    about: "The page at the end of the game",
    save: halfway("second-term", {
      mechanics: { works: { done: bought("second-term"), won: 6300, best: 6200 } },
    }),
    steps: (game) => start(game, 6),
    shows: ({ state }) => state.mechanics["works"]?.["won"] === 6300,
  },

  nodding: {
    about: "He is about to nod off",
    save: halfway("casinos", { idle: 109 }),
    steps: (game) => start(game, 5),
    shows: ({ state }) => state.idle >= 108 && state.idle < 120,
  },
  "nodding-aloud": {
    about: "He said something just before he began to nod off",
    save: halfway("casinos", { idle: 21 }),
    async steps(game) {
      await start(game, 60);
      await game.until(({ says }) => says !== "", 40);
      await game.until(({ state }) => state.idle > 101);
    },
    shows: ({ state, says }) => says !== "" && state.idle > 100,
  },
  asleep: {
    about: "He has fallen asleep",
    save: halfway("second-term", { idle: 115 }),
    steps: (game) => start(game, 12),
    // Awake he would have counted on.
    shows: ({ state }) => state.idle < 125,
  },
  "money-longest": {
    about: "The longest that everything about his money gets, fame and infamy with it",
    save: halfway("exile", {
      cash: 8.8888e17,
      mechanics: { works: { done: bought("exile", 1), answers: LOST } },
    }),
    shows: ({ state }) => state.cash > 1e17,
  },
  "in-the-red": {
    about: "He owes money",
    save: halfway("casinos", { cash: -4e8 }),
    shows: ({ state }) => state.cash < 0,
  },
  clicking: {
    about: "Forty clicks in a row, with money everywhere",
    save: halfway("first-term"),
    async steps(game) {
      await start(game);
      await game.press("Space", 40);
    },
    shows: ({ state }) => state.idle < 1,
  },
  frenzy: {
    about: "A post has just been sent, and the frenzy runs",
    save: halfway("second-term", { mechanics: { posting: { typed: 140 } } }),
    async steps(game) {
      await start(game);
      await game.press("p");
      await game.play(1.5);
    },
    shows: ({ state }) => Number(state.mechanics["posting"]?.["left"]) > 0,
  },
  "phone-half": drafting("A post on his phone, half typed", 60),
  "phone-ready": drafting("A post that has just become long enough to send", 140),
  "phone-held": {
    ...drafting("He has clicked on with a finished post, and it waits to be sent", 139),
    async steps(game) {
      await start(game);
      await game.press("Space", 12);
      await game.play(2);
    },
    shows: ({ state }) => state.mechanics["posting"]?.["typed"] === 140,
  },
  "phone-truth": drafting("A post on Truth Social, half typed", 60, { era: "second-term" }),
  "phone-tip": {
    ...drafting("What his phone says while he types", 60),
    async steps(game) {
      await start(game);
      const { x, y } = game.spots.trump;
      await game.ask({ x: x + 16, y: y + 50, width: 0, height: 0 });
    },
  },
  "phone-tip-ready": {
    ...drafting("What his phone says, when the last letter is typed while somebody asks", 139),
    async steps(game) {
      await start(game);
      const { x, y } = game.spots.trump;
      await game.ask({ x: x + 16, y: y + 50, width: 0, height: 0 });
      await game.press("Space");
      await game.play(1);
    },
    shows: ({ state }) => state.mechanics["posting"]?.["typed"] === 140,
  },
  "phone-night": {
    ...drafting("A half-typed post after midnight, with the moon out", 60),
    zone: "Asia/Tokyo",
  },
  "phone-dead": drafting("Twitter has closed his account, and there is no Truth Social yet", 0, {
    era: "exile",
    mechanics: { works: { done: bought("cullman") } },
  }),
  "phone-waits": card(
    "apprentice",
    "chicago",
    "A finished post waits while there is a question",
    null,
    {},
    { posting: { typed: 140 } },
  ),
  "ticker-quote": onTicker("exile", "q-20220527-ever-since-my-wild-ride-down", 2),
  buffs: {
    about: "As much as can be running at once from cards, good and bad",
    save: halfway("casinos", {
      effects: ["refunds", "credit", "oath", "backlash", "news", "donors"].map((id, i) => ({
        id: `card/taj-mahal/${id}/60`,
        target: "none",
        multiplier: 1,
        secondsLeft: 55 - i * 8,
      })),
    }),
    shows: ({ state }) => state.effects.length === 6,
  },

  question: card("apprentice", "chicago", "A card with a question"),
  "question-tallest": card("casinos", "taj-mahal", "The question that takes the most room"),
  outcome: card("casinos", "taj-mahal", "A card with what came of an answer", {
    answer: 1,
    outcome: 0,
    cash: -2.4e7,
    gain: 1.8e5,
  }),
  "outcome-tallest": card(
    "first-term",
    "the-jacket",
    "The outcome that takes the most room",
    { answer: 1, outcome: 1, cash: -4.5e13, gain: -2.9e11 },
    { cash: -1.2e13 },
  ),
  case: served("exile", "case-boxes", "A card with a case that is served on him"),

  moment: {
    about: "He has just hired somebody, and the row says so",
    save: NOBODY,
    async steps(game) {
      await start(game);
      await game.press("f");
      await game.until(({ moments }) => moments.length > 0);
      await game.play(1);
    },
    shows: ({ moments }) => moments.includes("hired/fred-trump"),
  },
  story: {
    about: "MORE on a moment has opened its story",
    save: NOBODY,
    async steps(game) {
      await start(game);
      await game.press("f");
      await game.until(({ moments }) => moments.length > 0);
      await game.play(1);
      await game.more("hired/fred-trump");
    },
    shows: ({ story }) => story === "hired/fred-trump",
  },

  "story-longest": {
    about: "The longest story on the map, scrolled to its end where it is too long for its place",
    save: halfway("first-term", {
      mechanics: {
        works: { done: bought("charlottesville"), quiet: 1e6 },
        reading: { ...UNTOLD, book: [{ id: "decision/charlottesville/1/1", paid: 0 }] },
      },
    }),
    async steps(game) {
      await start(game);
      const { x, y } = middleOf(game.spots.map);
      const { width, land } = TABLE;
      const { at } = THINGS.find(({ id }) => id === "charlottesville")!;
      await game.tap({ x: x - width / 2 + at.x, y: y - land.top + at.y - 8, width: 0, height: 0 });
      await game.play(0.5);
      await game.press("End");
      await game.play(1);
    },
    shows: ({ story }) => story === "decision/charlottesville/1/1",
  },

  "receipt-none": receipts("The printer with nothing in it", 0, 0),
  "receipt-one": receipts("A receipt, and nothing behind it", 1, 1),
  "receipt-three": receipts("Two more wait behind it", 3, 3),
  "receipt-full": receipts("Three more wait behind it, so the printer is full", 4, 4),
  "receipt-away": receipts(
    "One that found it full is on its way to RECEIPTS",
    4,
    4,
    async (game) => {
      await game.press("1");
      await game.play(0.45);
    },
  ),
  "receipt-torn": receipts("He has torn one off, and it is on its way", 3, 2, async (game) => {
    await game.press("Enter");
    await game.play(0.7);
  }),
  "receipt-longest": receipts("The longest one, with three behind it", 4, 4, async (game) => {
    while ((await game.seen()).strip[0] !== "thing/fight-shoes") {
      await game.press("Enter");
      await game.play(2);
      await game.press("1");
      await game.play(1);
    }
    await game.play(1);
  }),
  "receipt-rests": receipts("Four of them, a minute later", 4, 4, async (game) => {
    // One press keeps him awake.
    await game.play(30);
    await game.press("Space");
    await game.play(30);
  }),
  "receipt-asleep": receipts("He is asleep, and it waits in the dark", 1, 1, (game) =>
    game.play(124),
  ),
  "receipt-golden": {
    ...golden(
      "casinos",
      ["trump-world-tower", "gm-building", "40-wall-street", "the-727"],
      1e12,
      {},
      "worlds-fair",
    ),
    about: "What a golden upgrade was",
    async steps(game) {
      await start(game);
      for (const key of "1234567") {
        if ((await game.seen()).strip.length === 0) {
          await game.press(key);
          await game.play(0.3);
        }
      }
      await game.play(2);
    },
    shows: ({ strip }) => strip[0]?.startsWith("golden/") ?? false,
  },
  "receipt-card": {
    ...receipts("A decision has sent the paper up into the printer", 1, 1, async (game) => {
      await game.until(({ card: up }) => up);
      await game.play(1);
    }),
    save: buysNext({ waiting: ["ticker"], quiet: 6 }),
  },
  "receipt-more": receipts("MORE on a receipt has opened its page in RECEIPTS", 1, 0, (game) =>
    game.file(),
  ),
  "page-longest": page(
    "The longest page in RECEIPTS about a decision",
    "decision/the-jacket/1/1",
    async () => {},
  ),
  "page-house": page("A page in RECEIPTS with a picture", "thing/grymes-hill", async () => {}),
  "page-story": page("The longest story in RECEIPTS", "thing/the-party", async () => {}),
  "page-story-middle": page("The same story, halfway down", "thing/the-party", async (game) => {
    const { x, y, width, height } = cardIn(game);
    await game.tap({ x: x + width - 39, y: y + height / 2 + 30, width: 0, height: 0 });
    await game.play(1);
  }),
  "page-story-end": page("The same story, at its end", "thing/the-party", async (game) => {
    await game.press("End");
    await game.play(1);
  }),
  "receipt-crony": {
    about: "A receipt and a few words about somebody at once",
    save: { ...NOBODY, cash: 1e6 },
    async steps(game) {
      await start(game);
      await game.press("1");
      await game.play(2);
      await game.press("f");
      await game.play(1.5);
    },
    shows: ({ moments, strip }) => moments.length > 0 && strip.length > 0,
  },

  "cronies-none": {
    about: "Nobody works for him",
    save: halfway("casinos", { working: [] }),
    shows: ({ room, state }) => state.working.length === 0 && room.length > 0,
  },
  "cronies-full": {
    about: "Every chair is taken, by somebody about to turn, somebody halfway and somebody new",
    save: halfway("casinos", {
      cronies: {
        "ivana-trump": { served: 248 },
        "allen-weisselberg": { served: 170 },
        "barbara-res": { served: 5 },
      },
      working: ["ivana-trump", "allen-weisselberg", "barbara-res"],
    }),
    shows: ({ room }) => room.length === 3 && room.every((each) => each.endsWith("/loyal")),
  },
  "crony-kept": {
    about: "Somebody is gone who had raises, and the row says that they are kept",
    save: halfway("casinos", {
      cronies: { "allen-weisselberg": { served: 0, raises: 2 } },
      gone: [{ id: "allen-weisselberg", how: "fired" }],
      working: [],
    }),
    shows: ({ state }) =>
      state.cronies["allen-weisselberg"]?.raises === 2 && state.working.length === 0,
  },
  "crony-kept-four": {
    about: "The same where there are four places",
    save: halfway("second-term", {
      cronies: { "jd-vance": { served: 0, raises: 2 }, "kristi-noem": { served: 0, raises: 4 } },
      gone: [{ id: "kristi-noem", how: "fired" }],
      working: [],
    }),
    shows: ({ state }) => state.cronies["kristi-noem"]?.raises === 4,
  },
  "crony-turned": {
    about: "Somebody has turned, and will talk",
    save: halfway("casinos", {
      cronies: { "roy-cohn": { served: 302 } },
      working: ["roy-cohn"],
    }),
    shows: ({ room }) => room.includes("roy-cohn/turned"),
  },
  "crony-tip": {
    about: "What there is to know about somebody who works for him, under the mouse or a finger",
    save: halfway("casinos", {
      cronies: { "ivana-trump": { served: 130 } },
      working: ["ivana-trump"],
    }),
    async steps(game) {
      await start(game);
      await game.askWho("ivana-trump/loyal");
    },
    shows: ({ room }) => room.includes("ivana-trump/loyal"),
  },
  "crony-arrives": {
    about: "The card that says who has turned up",
    save: halfway("trust-fund-kid", {
      cash: 1e6,
      cronies: {},
      gone: [],
      working: [],
      mechanics: { works: { done: bought("bonwit-teller", 1), quiet: 0 } },
    }),
    async steps(game) {
      await start(game);
      await game.press("3");
      for (let i = 0; i < 120 && !(await game.seen()).arrived; i++) {
        await game.play(0.5);
        if ((await game.seen()).card) {
          await game.press("1");
          await game.press("Enter");
        }
      }
      await game.play(1);
    },
    shows: ({ arrived }) => arrived !== "",
  },

  visitor: {
    about: "Somebody crosses the map",
    save: halfway("casinos", { mechanics: { visitors: { wait: 0.5 } } }),
    async steps(game) {
      await start(game, 1);
      await game.play(4);
    },
    shows: ({ state }) => typeof state.mechanics["visitors"]?.["now"] === "string",
  },
  tribute: {
    about: "Somebody brings him a present",
    save: halfway("second-term", { mechanics: { "second-term": { wait: 0.5 } } }),
    async steps(game) {
      await start(game, 1);
      await game.play(3);
    },
    shows: ({ state }) => typeof state.mechanics["second-term"]?.["now"] === "string",
  },
  count: {
    about: "The votes are counted, and a state peels away",
    save: halfway("first-term", {
      mechanics: {
        works: {
          done: bought("first-term"),
          count: { rate: 10, seconds: 9, peeled: { Arizona: 4 }, held: {}, after: 0 },
        },
      },
    }),
    shows: ({ state }) => state.mechanics["works"]?.["count"] !== null,
  },

  "shop-scrolled": {
    about: "The list of what he has, scrolled down",
    save: halfway("second-term"),
    async steps(game) {
      await start(game);
      const { x, y, width, height } = game.spots.shop;
      await game.scroll({ x, y: y + height * 0.6, width, height: height * 0.3 }, 120);
    },
    shows: nothingUp,
  },
  "shop-trackpad": {
    about: "The list of what he has, after a short push on a trackpad",
    save: halfway("second-term"),
    async steps(game) {
      await start(game);
      const { x, y, width, height } = game.spots.shop;
      await game.scroll({ x, y: y + height * 0.6, width, height: height * 0.3 }, 120, 40);
    },
    shows: nothingUp,
  },
  "golden-kid": golden(
    "trust-fund-kid",
    ["central-park-south", "grand-hyatt", "tysens-park-3", "park-briar"],
    1.45e6,
  ),
  "golden-casinos": golden(
    "casinos",
    ["trump-world-tower", "gm-building", "40-wall-street", "the-727"],
    2.5e9,
    {},
    "worlds-fair",
  ),
  "golden-apprentice": golden("apprentice", ["ferry-point", "doral", "jupiter", "winery"], 1.25e12),
  "golden-first-term": golden(
    "first-term",
    ["yuma-wall", "farm-money", "sage-grouse", "tax-cut"],
    8e14,
  ),
  "golden-exile": golden("exile", ["front-door", "jeddah", "ticker", "the-party"], 9e18),
  "golden-second-term": golden(
    "second-term",
    ["ballroom", "lake", "pool", "park-pass"],
    1e25,
    {},
    "truth-api",
  ),
  "golden-asleep": {
    ...golden(
      "second-term",
      ["ballroom", "lake", "pool", "park-pass"],
      1e25,
      { idle: 115 },
      "truth-api",
    ),
    about: "Golden upgrades while he is asleep",
    steps: (game) => start(game, 12),
    shows: ({ state }) => state.idle < 125,
  },
  "shop-tip": {
    about: "What a row of the shop has to say, under the mouse or a finger",
    save: halfway("first-term", { mechanics: { works: { done: bought("foxconn", 1) } } }),
    async steps(game) {
      await start(game);
      const { x, y, width } = game.spots.shop;
      const second = game.size.touch ? 47 : 100;
      await game.ask({ x, y: y + second, width, height: 0 });
    },
    shows: nothingUp,
  },
  "tip-after-tab": {
    about: "What a row has to say, straight after a press on its tab",
    save: halfway("second-term"),
    async steps(game) {
      await start(game);
      const { x, y, width } = game.spots.shop;
      await game.tap({ x: x + width * 0.4, y: y + 4, width: width * 0.2, height: 10 });
      await game.play(0.5);
      await game.ask({ x, y: y + 44, width, height: 20 });
    },
    shows: nothingUp,
  },
  finale: {
    about: "What ends the era is for sale, and he is shown where",
    save: halfway("casinos", { cash: 1e12, mechanics: { works: { done: bought("casinos", 1) } } }),
    steps: (game) => start(game, 6),
    shows: ({ state }) => state.era === "casinos",
  },

  "page-receipts": barPage("receipts", "RECEIPTS, the first page of the bar"),
  "page-achievements": barPage("achievements", "The achievements"),
  "page-achievement": {
    ...barPage("achievements", "The story of an achievement"),
    async steps(game) {
      await start(game);
      await game.open("achievements");
      const { x, y } = cardIn(game);
      await game.tap({ x: x + 30, y: y + 66, width: 0, height: 0 });
      await game.play(0.5);
    },
  },
  "page-statistics": barPage("statistics", "The statistics"),
  "page-settings": barPage("settings", "The settings"),
  "page-changelog": barPage("changelog", "What's new"),
} satisfies Record<string, Scene>;

export type SceneId = keyof typeof SCENES;
