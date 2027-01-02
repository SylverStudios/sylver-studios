import cards from "../../src/mechanics/works/dilemmas.json" with { type: "json" };
import cases from "../../src/mechanics/works/cases.json" with { type: "json" };
import posts from "../../src/mechanics/posting/posts.json" with { type: "json" };
import things from "../../src/mechanics/works/things.json" with { type: "json" };
import visitors from "../../src/mechanics/visitors/visitors.json" with { type: "json" };
import { person } from "../../src/economy/cronies.ts";
import achievements from "../../src/mechanics/achievements/achievements.json" with { type: "json" };
import found from "./found.json" with { type: "json" };

/** At the end of a shot that is only right on a phone, where he plays with a finger. */
export const PHONE = "@phone";

/** Somewhere in the game that a piece is on the screen, and what the desk calls it. `shot` is how the preview gets there. */
export interface Place {
  shot: string;
  name: string;
}

const at = (name: string, shot: string): Place => ({ name, shot });
const byThing = new Map(things.map((each) => [each.id, each]));
const decided = new Set<string>(cards.map(({ thing }) => thing));

interface Outcome {
  stamp: string;
  result: string;
  really?: boolean;
}
interface Card {
  thing: string;
  text: string;
  after: string;
  answers: ReadonlyArray<{
    says: string;
    really?: boolean | undefined;
    outcomes: ReadonlyArray<Outcome>;
  }>;
}
const isReal = ({ really }: Outcome): boolean => really === true;

/** The outcome that really came of what he really did. */
function reallyOf(thing: string): string {
  const all: ReadonlyArray<Card> = [...cards, ...cases];
  const answers = all.find((each) => each.thing === thing)?.answers ?? [];
  const i = Math.max(
    0,
    answers.findIndex(({ really }) => really === true),
  );
  const j = Math.max(0, answers[i]?.outcomes.findIndex(isReal) ?? 0);
  return `${i}/${j}`;
}

function aboutThing(id: string, field: string, i: string): ReadonlyArray<Place> {
  const kind = byThing.get(id)?.kind;
  const story = at("Its story", `story/thing/${id}`);
  const page = at("Its page in RECEIPTS", `page/thing/${id}`);
  const shop = at("For sale", `shop/${id}`);
  // What comes with a decision has a card in place of a receipt.
  const receipt = decided.has(id) ? [] : [at("Its receipt", `strip/thing/${id}`)];
  if (field === "steps") {
    return i === "0" ? [] : [at("Money put into it", `seek/grew/${id}/${Number(i) - 1}`)];
  }
  const map = at("On the map", `map/${id}`);
  return field === "name"
    ? [
        shop,
        ...receipt,
        story,
        ...(kind === "building" ? [at("In what he has", `more/${id}/1`)] : []),
      ]
    : field === "text"
      ? [...receipt, story, page]
      : field === "what"
        ? [at("Asked about, for sale", `shop/${id}`)]
        : field === "story"
          ? [page]
          : [story, map];
}

/** Where a card says a sum, which has its year after it: in the question, under what came of it, or in what came of one of the answers. */
function aboutSum(
  id: string,
  sum: string,
  question: Place,
  told: (each: string, name: string) => ReadonlyArray<Place>,
): ReadonlyArray<Place> {
  const all: ReadonlyArray<Card> = [...cards, ...cases];
  const { text = "", after = "", answers = [] } = all.find(({ thing }) => thing === id) ?? {};
  const says = (words: string): boolean =>
    [...words.matchAll(/\$[\d.,]*\d(?: [mb]illion)?/gi)].some(
      ([each]) => each.toLowerCase() === sum,
    );
  if ([text, ...answers.map((each) => each.says)].some(says)) {
    return [question];
  }
  if (says(after)) {
    return told(reallyOf(id), "Under what came of it");
  }
  const [came] = answers.flatMap(({ outcomes }, i) =>
    outcomes.flatMap(({ stamp, result }, j) => ([stamp, result].some(says) ? [`${i}/${j}`] : [])),
  );
  return came === undefined ? [] : told(came, "What came of it");
}

function aboutCard(id: string, field: string, path: ReadonlyArray<string>): ReadonlyArray<Place> {
  const [which, , outcome, said] = path;
  const question = at("The question", `ask/${id}`);
  const told = (each: string, name: string): ReadonlyArray<Place> => [
    at(name, `tell/${id}/${each}`),
    at("Its story", `story/decision/${id}/${each}`),
  ];
  if (field === "answers") {
    // The row in RECEIPTS has only the heading and what he said, cut to fit. The rest is on its page.
    return outcome === undefined
      ? [question]
      : told(`${which}/${outcome}`, "What came of it").slice(0, said === "stamp" ? 1 : 2);
  }
  if (field === "years") {
    return aboutSum(id, which ?? "", question, told);
  }
  const page = at("Its page in RECEIPTS", `page/decision/${id}/${reallyOf(id)}`);
  const [card = question, story = question] = told(reallyOf(id), "Under what came of it");
  return field === "after" || field === "byline"
    ? [card, page, story]
    : [
        question,
        // Its page opens with the question, under its heading.
        ...(field === "heading" ? [] : [page]),
        ...told(reallyOf(id), "What came of it").slice(1),
      ];
}

function aboutPerson(id: string, field: string, path: ReadonlyArray<string>): ReadonlyArray<Place> {
  const def = person(id);
  const [part, i] = path;
  const left = `left/${id}/${def.left?.era ?? def.opens}`;
  switch (field) {
    case "name":
    case "intro":
      return part === "date"
        ? []
        : [
            ...(def.comes?.[def.opens] ? [at("As they turn up", `arrives/${id}`)] : []),
            at("On the empty chair", `seek/crew/${id}/new`),
          ];
    case "first":
      return [at("Its story", `story/goodbye/${id}/${def.opens}`)];
    case "hired":
      return part === "0"
        ? [at("The shout", `shout/${id}`), at("The story", `story/hired/${id}`)]
        : [at("Just hired", `moment/hired/${id}`), at("The story", `story/hired/${id}`)];
    case "welcome":
      return [at("The story of the hiring", `story/hired/${id}`)];
    case "job":
      return [at("Under them in the row", `row/${id}`)];
    case "deeds":
      return i === "note" ? [at("Asked about, at work", `deed/${id}/${part}`)] : [];
    case "turned":
      return part === "0" ? [at("The shout", `shout/${id}`)] : [];
    case "fired":
    case "promotion":
      return [
        at("Just gone", `moment/fired/${id}/${def.opens}`),
        at("The story", `story/fired/${id}/${def.opens}`),
      ];
    case "partings":
      return i === "turned"
        ? path[2] === "0"
          ? [at("The shout", `shout/${id}`)]
          : []
        : [
            at("Just gone", `moment/fired/${id}/${part}`),
            at("The story", `story/fired/${id}/${part}`),
          ];
    case "quote":
      return [at("The story of the firing", `story/fired/${id}/${def.opens}`)];
    case "later":
      return def.quote ? [] : [at("The story of the firing", `story/fired/${id}/${def.opens}`)];
    case "left":
      return part === "word"
        ? [at("In RECEIPTS", `book/${left}`)]
        : part === "news" && i === "0"
          ? [at("The shout", `shout/${id}`), at("The story", `story/${left}`)]
          : part === "news"
            ? [at("Just gone", `moment/${left}`), at("The story", `story/${left}`)]
            : [at("The story", `story/${left}`)];
    case "ended":
      return [at("As their era closes", `story/goodbye/${id}/${def.opens}`)];
    default:
      return [];
  }
}

/** What `pnpm copy find` does not find, because the same words come up in too many places or the page loads them once. */
const PLACED: ReadonlyMap<string, readonly [name: string, shot: string]> = new Map([
  ["mechanics/cronies/view/offerOf#2", ["As they turn up", "arrives/stanley-friedman"]],
  ["mechanics/posting/view/TRUTH/name", ["Over the phone", "seek/frenzy/10"]],
  ["mechanics/posting/words/appOf#1", ["Over the phone", "seek/frenzy/10"]],
  ["mechanics/posting/words/appOf#2", ["Just posted", "seek/posted"]],
  [
    "mechanics/reading/readings/aboutPerson/really/head",
    ["The story of the hiring", "story/hired/roy-cohn"],
  ],
  [
    "mechanics/reading/readings/said/by",
    ["The story of the firing", "story/fired/roy-cohn/trust-fund-kid"],
  ],
  ["mechanics/reading/readings/REALLY", ["Its story", "story/thing/commodore"]],
  ["mechanics/visitors/words/KINDS#2", ["While it lasts", "seek/notes/click"]],
  ["mechanics/visitors/words/KINDS#3", ["While it lasts", "seek/notes/property"]],
  ["mechanics/reading/readings/readingOf/parts/head#1", ["Its story", "story/golden/shore-haven"]],
  [
    "mechanics/reading/book/receipts/page/showPage/cite/art",
    ["Its page", "seek/receipt/decision/taj-mahal/0/0"],
  ],
  ["mechanics/works/words/offers#1", ["For sale", "shop/trading-cards"]],
  ["mechanics/works/view/view/shut", ["Over the shop", "seek/card/private-wall/first-term/1/0"]],
  ["mechanics/works/last-page/COUNT#7", ["The last page", "seek/end/best"]],
  ["scene/GameScene/makeShop/empty", ["A tab with nothing left", "seek/bought-out"]],
  ["mechanics/works/words/mysteryTip/rest#2", ["What is this?", "seek/undecided"]],
  ["scene/VERB#1", ["Before the first click", "seek/first/0"]],
  ["mechanics/visitors/words/byline", ["Its story", "story/clipping/pizza/0"]],
  ["playtest/switch-eras/openEras/waiting#2", ["Eras", "seek/eras/here"]],
  ["mechanics/works/things/GROUPS#1", ["On its tab", "seek/shelf/casinos/PROPERTY"]],
  ["mechanics/works/things/GROUPS#2", ["On its tab", "seek/shelf/casinos/SHOWBIZ"]],
  ["mechanics/works/things/GROUPS#3", ["On its tab", "seek/shelf/apprentice/BRAND"]],
  ["mechanics/works/things/GROUPS#4", ["On its tab", "seek/shelf/first-term/DECREES"]],
  ["mechanics/works/things/GROUPS#5", ["On its tab", "seek/shelf/first-term/GRIFTS"]],
  ["mechanics/works/things/GROUPS#6", ["On its tab", "seek/shelf/first-term/STUNTS"]],
  ["mechanics/works/things/GROUPS#7", ["On its tab", "seek/shelf/exile/MERCH"]],
  ["mechanics/works/things/GROUPS#8", ["On its tab", "seek/shelf/exile/CAMPAIGN"]],
]);

/** Where a piece of the code comes up, if that is clear from its name. */
function knownPlace(id: string): Place | null {
  const pressed = /^code\/mechanics\/visitors\/rules\/RULES_BY_ID\/([\w-]+)\/(?:press|miss)/.exec(
    id,
  );
  if (pressed) {
    return at("What comes of pressing it", `visitor/${pressed[1]}/press`);
  }
  if (id.startsWith("code/mechanics/visitors/rules/CARDS")) {
    return at("As it goes by", "visitor/five-words");
  }
  const sign = /^code\/mechanics\/visitors\/rules\/RULES_BY_ID\/([\w-]+)\/options/.exec(id);
  if (sign) {
    return at("As it goes by", `visitor/${sign[1]}`);
  }
  if (id.startsWith("code/loading/EXCUSES")) {
    return at("Before the game", "loading");
  }
  const label = /^code\/mechanics\/visitors\/words\/LABELS_BY_ID\/([\w-]+)/.exec(id);
  if (label && unseen(id) === undefined) {
    return at("As it goes by", `visitor/${label[1]}`);
  }
  if (id.startsWith("code/mechanics/visitors/rules/hang/words#2")) {
    return at("What comes of pressing it", "visitor/time-cover/press");
  }
  const one = PLACED.get(id.slice("code/".length));
  if (one) {
    return at(...one);
  }
  const said = /^code\/content\/story\/TRANSITIONS\/([\w-]+)\/said\//.exec(id);
  if (said) {
    return at("The curtain", `curtain/${said[1]}`);
  }
  if (id.startsWith("code/content/story/OPENING/")) {
    return at("The opening card", "seek/welcome");
  }
  return null;
}

/** Where in the game a piece is on the screen, the best place to look at it first. Empty for what nobody ever sees. */
export function placesOf(id: string): ReadonlyArray<Place> {
  const [plain = ""] = id.split("#");
  const [kind, which = "", field = "", ...path] = plain.split("/");
  switch (kind) {
    case "things":
      return aboutThing(which, field, path[0] ?? "0");
    case "upgrades":
      return field === "name"
        ? [
            at("For sale", `gold/${which}`),
            at("Its receipt", `strip/golden/${which}`),
            at("Its story", `story/golden/${which}`),
          ]
        : [at("Its receipt", `strip/golden/${which}`), at("Its story", `story/golden/${which}`)];
    case "cards":
    case "cases":
      return aboutCard(which, field, path);
    case "buffs":
      return [at("Asked about, while it lasts", `buff/${which}`)];
    case "tributes":
      return field === "checks"
        ? [at("As it is brought", `gift/${which}`)]
        : field === "name"
          ? [
              at("As it is brought", `gift/${which}`),
              at("Its receipt", `strip/tribute/${which}`),
              at("Its story", `story/tribute/${which}`),
            ]
          : [
              ...(field === "line" ? [at("Its receipt", `strip/tribute/${which}`)] : []),
              at("Its story", `story/tribute/${which}`),
            ];
    case "fights":
      return [
        ...(["name", "line"].includes(field) ? [at("Its receipt", `strip/fight/${which}`)] : []),
        at("Its story", `story/fight/${which}`),
      ];
    case "judges":
      return ["what", "who", "did"].includes(field)
        ? [
            at("Just blocked", `moment/blocked/${which}`),
            ...(field === "who" ? [at("The story", `story/blocked/${which}`)] : []),
          ]
        : field === "end"
          ? [at("Its receipt, once it pays again", `strip/ruled/${which}`)]
          : field === "ended"
            ? [at("How it ended", `story/ruled/${which}`)]
            : [at("The story", `story/blocked/${which}`)];
    case "visitors": {
      const quotes = visitors.find((each) => each.id === which)?.quotes.length ?? 0;
      const story = at("Its story", `story/clipping/${which}${quotes > 0 ? "/0" : ""}`);
      return field === "quotes"
        ? [at("Its story", `story/clipping/${which}/${path[0]}`)]
        : field === "name"
          ? [
              at("Asked about", `visitor/${which}/tip`),
              at("Its receipt", `strip/clipping/${which}`),
              story,
            ]
          : [...(field === "fact" ? [at("Its receipt", `strip/clipping/${which}`)] : []), story];
    }
    case "achievements":
      return field === "hint"
        ? isSecret(which)
          ? []
          : [at("Before he has it", `award/${which}/locked`)]
        : field === "name"
          ? [
              at("Among the achievements", `award/${which}`),
              at("Just earned", `moment/achievement/${which}`),
            ]
          : [
              at("Among the achievements", `award/${which}`),
              ...(field === "fact" ? [at("Its story", `story/achievement/${which}`)] : []),
            ];
    case "facts":
      return [at("In the statistics", "stats")];
    case "posts": {
      const url = posts.find(({ posted }) => posted === which)?.url ?? "";
      const number = url.slice(url.lastIndexOf("/") + 1);
      return [at("Just posted", `post/${number}`), at("In RECEIPTS", `story/post/${number}`)];
    }
    case "changelog":
      return [at("What's New", `news/${which}`)];
    case "cronies":
      return aboutPerson(which, field, path);
    case "ticker":
      return [at("The news", `ticker/${which}`)];
    case "voice":
      return [at("What he says", `voice/${which}`)];
    case "page":
      return ["loading", "broken"].includes(which) ? [at("Before the game", "loading")] : [];
    default: {
      const known = knownPlace(id);
      if (known) {
        return [known];
      }
      return (FOUND.get(id) ?? []).map((shot) => at(nameOf(shot), shot));
    }
  }
}

/** Whether it is clear from its name where a piece of the code comes up, so that nobody has to look for it. */
export const isKnown = (id: string): boolean => knownPlace(id) !== null;

/** Where everything that is said in the code comes up. `pnpm copy find` looks for it in the game, and writes this. */
const FOUND: ReadonlyMap<string, ReadonlyArray<string>> = new Map(Object.entries(found));

const nameOf = (shot: string): string => {
  const [kind = "", which = ""] = shot.replace(PHONE, "").split("/");
  const names = new Map([
    ["seek", which.replaceAll("-", " ")],
    ["stats", "statistics"],
    ["curtain", "the curtain"],
    ["loading", "before the game"],
  ]);
  const name = names.get(kind) ?? kind;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}${shot.endsWith(PHONE) ? ", on a phone" : ""}`;
};

const isSecret = (which: string | undefined): boolean =>
  achievements.some((each) => each.id === which && "hidden" in each);

/** Why nobody ever sees some of it, by the shape of its name. */
export const UNSEEN: ReadonlyArray<readonly [name: RegExp, why: string]> = [
  [
    /^cards\/taj-mahal\/years\//,
    "Only the heading has this sum, and a heading never says the year of one.",
  ],
  [
    /^code\/(?:scene\/GameScene\/hire\/back#1|ui\/exits\/Exits\/promote#2)$/,
    "The card about them comes up in front of it at once, so nobody can read it.",
  ],
  [
    /^code\/mechanics\/works\/view\/view\/conclude$/,
    "The card is in front of it, and says the same.",
  ],
  [/^code\/scene\/GameScene\/hint\/upgrade#1$/, "It is a note that the game leaves for itself."],
  [/^code\/content\/tips\/TIPS\/job\/title#5$/, "It is the end of a verb: DO or DOES."],
  [
    /^code\/mechanics\/cronies\/view\/offerOf#4$/,
    "Only Fred withdraws money, and he is there from the start, so nobody announces him.",
  ],
  [
    /^cronies\/[^/]+\/(?:partings\/[^/]+\/)?turned\/1$/,
    "Only the first line is shouted as they turn. The game never shows the second.",
  ],
  [/^cronies\/[^/]+\/later\//, "Another quote about them always comes first."],
  [
    /^cronies\/[^/]+\/deeds\/\d+\/name$/,
    "The game only shows the sentence about it, never this name.",
  ],
  [/^cronies\/[^/]+\/intro\/date$/, "It is kept for the record, and is not on their card."],
  [/^page\/title$/, "It is the name of the browser's tab."],
  [
    /^page\/(?:description|shared)$/,
    "It is for search engines, and for links that somebody shares.",
  ],
  [
    /^things\/[^/]+\/steps\/0$/,
    "It is how the thing begins, and the game only names a step once more money goes in.",
  ],
  [
    /^code\/mechanics\/works\/last-page\/COUNT#[1-6]$/,
    "There are six eras, so it always says SIX.",
  ],
  [
    /^code\/content\/tips\/ENDS\/(?:family|elected)\/verb$/,
    "They can never be fired, so nobody is told how.",
  ],
  [
    /^code\/content\/tips\/ENDS\/(?:family|elected)\/button$/,
    "Only a wider window has room for it. At these sizes the game prints the short form.",
  ],
  [
    /^code\/ui\/lineup\/Lineup\/showSeat#7$/,
    "Only a wider window has room for it, or a phone on its side.",
  ],
  [
    /^code\/loading\/PINING$/,
    "It is the name of the browser's tab while another one is open, so it is never on the screen.",
  ],
  [
    /^code\/economy\/balance\/MONEY\/name#\d+$/,
    "The game shows the coin or the bill, and never says its name.",
  ],
  [
    /^code\/content\/tips\/TIPS\/next\/body#2$/,
    "The button that it explains is only there while more people wait than there are places.",
  ],
  [
    /^code\/mechanics\/visitors\/words\/LABELS_BY_ID\/sixty-eight#1$/,
    "The number of the floor stands in its place.",
  ],
];

export const unseen = (id: string): string | undefined =>
  /^achievements\/.+\/hint$/.test(id) && isSecret(id.split("/")[1])
    ? "It is one of the secret ones, which only say that they are classified."
    : UNSEEN.find(([name]) => name.test(id))?.[1];
