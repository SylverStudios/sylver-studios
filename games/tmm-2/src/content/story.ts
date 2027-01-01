import type { EraId } from "../economy/eras.ts";
import type { VoiceMoment } from "../audio/voice.ts";

interface Fact {
  text: string;
  date: string;
  source: string;
  /** Another record of it, from somebody else. */
  second_source?: string;
}

export type Milestone = readonly [title: string, note: string];

/** His own words, letter for letter. Three dots stand where the sentence was cut. */
export interface Said {
  quote: string;
  /** Where he said it, or who had it from him, and when. */
  where: string;
  source: string;
}

export interface Transition {
  /** Something he said or wrote about what was just bought, or as the era began. */
  said: Said;
  /** What he says as the curtain opens. */
  voice: VoiceMoment;
  /** Something true about what was just bought. */
  fact: Fact;
}

/** What he says about the money, on the curtain that a new game opens. */
export const OPENING: Said = {
  quote:
    "…the working man likes me because he knows I worked hard and didn't inherit what I've built.",
  where: "Playboy, March 1990",
  source:
    "https://web.archive.org/web/20181207200032/https://www.playboy.com/read/playboy-interview-donald-trump-1990",
};

/** What plays between eras, by the era that begins. */
export const TRANSITIONS: Readonly<Record<Exclude<EraId, "trust-fund-kid">, Transition>> = {
  casinos: {
    said: {
      quote: "It's a crazy deal. It's better than working.",
      where: "GQ, May 1984",
      source: "https://www.gq.com/story/donald-trump-gq-profile-graydon-carter",
    },
    voice: "era-casinos",
    fact: {
      text: "Trump Tower was built with 58 floors. The buttons in its elevators go up to 68.",
      date: "1983",
      source:
        "https://therealdeal.com/new-york/2019/02/19/number-games-how-developers-inflate-the-height-of-their-penthouses/",
      second_source:
        "https://www.townandcountrymag.com/society/politics/a12015156/trump-tower-new-york-facts/",
    },
  },
  apprentice: {
    said: {
      quote: "I don't like firing people.",
      where: "Reuters, January 1, 2004",
      source: "https://www.cnn.com/2004/SHOWBIZ/TV/01/01/trump.dumping.reut/index.html",
    },
    voice: "era-apprentice",
    fact: {
      text: "The Apprentice paid you $25,000 an episode in its first season. For the second, by your own account, you asked NBC for $6 million an episode.",
      date: "2004",
      source:
        "https://people.com/donald-trump-wanted-6-million-apprentice-salary-book-excerpt-8659327",
    },
  },
  "first-term": {
    said: {
      quote: "This is beyond anybody's expectations. There's been no crowd like this.",
      where: "Trump Tower, June 16, 2015",
      source:
        "https://www.presidency.ucsb.edu/documents/remarks-announcing-candidacy-for-president-new-york-city",
    },
    voice: "era-first-term",
    fact: {
      text: "Four days before you rode down the escalator at Trump Tower to say that you were running for president, a casting company offered background actors $50 each to come and cheer.",
      date: "2015-06-12",
      source:
        "https://www.hollywoodreporter.com/news/politics-news/donald-trump-campaign-offered-actors-803161/",
      second_source: "https://www.fec.gov/files/legal/murs/6961/17044405316.pdf",
    },
  },
  exile: {
    said: {
      quote: "I WON THIS ELECTION, BY A LOT!",
      where: "Twitter, November 7, 2020",
      source: "https://twitter.com/realDonaldTrump/status/1325099845045071873",
    },
    voice: "era-exile",
    fact: {
      text: "In your four years as president, The Washington Post counted 30,573 false or misleading claims by you. That is about 21 a day.",
      date: "2021-01-24",
      source:
        "https://www.washingtonpost.com/politics/2021/01/24/trumps-false-or-misleading-claims-total-30573-over-four-years/",
      second_source:
        "https://thehill.com/homenews/media/535081-wapost-counts-30573-false-or-misleading-claims-in-four-years-by-trump/",
    },
  },
  "second-term": {
    said: {
      quote: "America has given us an unprecedented and powerful mandate.",
      where: "Palm Beach, November 6, 2024",
      source:
        "https://www.presidency.ucsb.edu/documents/remarks-accepting-election-the-47th-president-the-united-states-palm-beach-florida",
    },
    voice: "era-second-term",
    fact: {
      text: "You beat Kamala Harris by 312 electoral votes to 226, with 49.8% of the popular vote. That is the most of anybody, and just under half.",
      date: "2024-11-05",
      source: "https://www.archives.gov/electoral-college/2024",
      second_source: "https://www.fec.gov/resources/cms-content/documents/2024presgeresults.pdf",
    },
  },
};
