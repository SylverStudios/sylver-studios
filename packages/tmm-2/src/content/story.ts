import type { PropertyId } from "../economy/balance.ts";
import type { EraId } from "../economy/eras.ts";
import type { VoiceMoment } from "../audio/voice.ts";
import facts from "./properties.json";

export interface Fact {
  text: string;
  date: string;
  source: string;
  /** Another record of it, from somebody else. */
  second_source?: string;
}

/** What each property really cost, and the true stories its upgrades are named for. */
export const FACTS: Readonly<
  Record<PropertyId, { paid: Fact; upgrades: ReadonlyArray<Fact & { name: string }> }>
> = facts;

export type Milestone = readonly [title: string, note: string];

/** What the banner says about the first of each. The jokes are ours and the facts are in FACTS. */
export const FIRSTS: Readonly<Record<PropertyId, Milestone>> = {
  tenement: ["SLUMLORD!", "YOUR FIRST TENEMENT. IT HAS CHARACTER. ALSO MOLD."],
  "grand-hyatt": ["GRAND HYATT!", "THE CITY FORGAVE YOUR TAXES. GRAND OF THEM."],
  casino: ["A CASINO!", "BUILT ON JUNK BONDS AT 14 PERCENT. BET ON RED."],
  shuttle: ["TRUMP SHUTTLE!", "YOU OWN AN AIRLINE. THE JETS CAME USED."],
  golf: ["YOUR OWN GOLF COURSE!", "THE 18TH HOLE ALREADY LEFT FOR THE OCEAN."],
  licensed: ["YOUR NAME, FOR RENT!", "NOT YOUR TOWER. NOT YOUR PROBLEM."],
  chicago: ["A VERY BIG SIGN!", "THERE IS ALSO A BUILDING UNDER IT."],
  "dc-hotel": ["THE D.C. HOTEL!", "THE LANDLORD IS THE GOVERNMENT. THAT IS YOU."],
  wall: ["THE WALL!", "MEXICO'S CHECK MUST BE IN THE MAIL."],
  rally: ["A RALLY!", "YOU ALREADY HAVE THE JOB. YOU MISS THE CLAPPING."],
  "mar-a-lago": ["MAR-A-LAGO!", "33 BATHROOMS. PLENTY OF STORAGE."],
  "truth-social": ["TRUTH SOCIAL!", "THE OTHERS BANNED YOU. THIS ONE CAN'T."],
  "gold-card": ["THE GOLD CARD!", "GIVE ME YOUR TIRED, YOUR POOR, YOUR $1 MILLION."],
  ballroom: ["THE BALLROOM!", "THE EAST WING WAS IN THE WAY."],
};

export const TENEMENT_MILESTONES: ReadonlyMap<number, Milestone> = new Map([
  [10, ["10 TENEMENTS", "THE TENANTS HAVE FORMED A COMMITTEE. ADORABLE."]],
  [25, ["25 TENEMENTS", "HOT WATER REMAINS A PREMIUM FEATURE."]],
  [50, ["50 TENEMENTS", "THE RATS HAVE UNIONIZED. YOU FIRED THE RATS."]],
  [100, ["100 TENEMENTS", "TECHNICALLY, THIS IS A CITY NOW."]],
]);

export interface Transition {
  /** His real words, and where they are from. */
  quote: string;
  where: string;
  source: string;
  second_source?: string;
  voice: VoiceMoment;
  /** Something true about what was just bought. */
  fact: Fact;
}

/** What plays between eras, by the era that begins. */
export const TRANSITIONS: Readonly<Record<Exclude<EraId, "trust-fund-kid">, Transition>> = {
  casinos: {
    quote: "If I were humble, you wouldn't have a building like this",
    where: "Inside Edition, April 1990",
    source: "https://www.youtube.com/watch?v=MQ-bBhHEs5E",
    voice: "era-casinos",
    fact: {
      text: "Trump Tower has 58 floors. The top one is numbered 68.",
      date: "1983",
      source:
        "https://therealdeal.com/new-york/2019/02/19/number-games-how-developers-inflate-the-height-of-their-penthouses/",
      second_source:
        "https://www.townandcountrymag.com/society/politics/a12015156/trump-tower-new-york-facts/",
    },
  },
  apprentice: {
    quote: "I was seriously in trouble. I was billions of dollars in debt.",
    where: "The Apprentice, first episode, January 8, 2004",
    source: "https://www.youtube.com/watch?v=5ZXgzxGyxWM",
    second_source: "https://www.npr.org/transcripts/555768139",
    voice: "era-apprentice",
    fact: {
      text: "The first season paid $25,000 an episode. For the second you asked for $6 million an episode.",
      date: "2004",
      source:
        "https://people.com/donald-trump-wanted-6-million-apprentice-salary-book-excerpt-8659327",
    },
  },
  "first-term": {
    quote: "Whoa. That is some group of people. Thousands.",
    where: "Trump Tower, June 16, 2015",
    source: "https://www.youtube.com/watch?v=apjNfkysjbM",
    second_source: "https://www.cnn.com/TRANSCRIPTS/1506/16/ath.01.html",
    voice: "era-first-term",
    fact: {
      text: "A casting company had offered background actors $50 each to come and cheer.",
      date: "2015-06-12",
      source:
        "https://www.hollywoodreporter.com/news/politics-news/donald-trump-campaign-offered-actors-803161/",
      second_source: "https://www.fec.gov/files/legal/murs/6961/17044405316.pdf",
    },
  },
  exile: {
    quote: "I WON THIS ELECTION, BY A LOT!",
    where: "Twitter, November 7, 2020",
    source: "https://twitter.com/realDonaldTrump/status/1325099845045071873",
    voice: "era-exile",
    fact: {
      text: "The Washington Post counted 30,573 false or misleading claims over the four years.",
      date: "2021-01-24",
      source:
        "https://www.washingtonpost.com/politics/2021/01/24/trumps-false-or-misleading-claims-total-30573-over-four-years/",
      second_source:
        "https://thehill.com/homenews/media/535081-wapost-counts-30573-false-or-misleading-claims-in-four-years-by-trump/",
    },
  },
  "second-term": {
    quote: "The golden age of America begins right now.",
    where: "Inaugural address, January 20, 2025",
    source: "https://www.youtube.com/watch?v=WQuk73KIqZ8",
    second_source: "https://www.whitehouse.gov/remarks/2025/01/the-inaugural-address/",
    voice: "era-second-term",
    fact: {
      text: "You won 312 electoral votes to 226, and 49.8% of the popular vote.",
      date: "2024-11-05",
      source: "https://www.archives.gov/electoral-college/2024",
      second_source: "https://www.fec.gov/resources/cms-content/documents/2024presgeresults.pdf",
    },
  },
  "golden-age": {
    quote: "We're in the golden age of America",
    where: "Rally in Kansas, October 19, 2026",
    source: "https://www.youtube.com/watch?v=J47lREZ2oX8",
    second_source:
      "https://rollcall.com/factbase/trump/transcript/donald-trump-speech-midterm-political-rally-park-city-kansas-october-19-2026/#104",
    voice: "era-golden-age",
    fact: {
      text: "The ballroom went from $200 million to more than $600 million. Then you announced a souvenir shop.",
      date: "2026-12-02",
      source:
        "https://moneywise.com/news/top-stories/trump-oval-office-gold-cost-ballroom-souvenir-shop",
      second_source: "https://www.ms.now/news/trump-white-house-midterms-renovations",
    },
  },
};
