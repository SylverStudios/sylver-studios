import type { Deed, PersonDef } from "../cabinet.ts";

/** What his children have really been given, or got away with. */
const BIRTHRIGHTS: ReadonlyArray<Deed> = [
  {
    name: "Judges",
    note: "In 2006 you replaced both of your boardroom advisers with your children.",
    source: "https://www.rte.ie/entertainment/2006/0901/407754-apprentice/",
  },
  {
    name: "Advice",
    note: "$747,622 in consulting fees, paid to your own daughter and taken off your taxes.",
    source:
      "https://www.businessinsider.com/trump-paid-ivanka-700000-plus-for-consulting-times-investigation-says-2020-9",
  },
  {
    name: "Marks",
    note: "China has approved 34 trademarks for Ivanka. She works at the White House.",
    source: "https://apnews.com/article/0a3283036d2f4e699da4aa3c6dd01727",
  },
  {
    name: "The Fifth",
    note: "Eric used his right to say nothing more than 500 times, in six hours.",
    source:
      "https://www.bloomberg.com/news/articles/2022-01-19/eric-trump-invoked-fifth-amendment-about-500-times-n-y-ag-says",
  },
  {
    name: "Jared",
    note: "$2 billion from Saudi Arabia, whose own advisers found his firm unsatisfactory in all aspects.",
    source: "https://www.nytimes.com/2022/04/10/us/jared-kushner-saudi-investment-fund.html",
  },
  {
    name: "Crypto",
    note: "The family took in more than $800 million selling crypto in half a year.",
    source:
      "https://www.reuters.com/investigations/inside-trump-familys-global-crypto-cash-machine-2025-10-28/",
  },
];

export const APPRENTICE_PEOPLE: ReadonlyArray<PersonDef> = [
  {
    id: "michael-cohen",
    name: "Michael Cohen",
    first: "Michael",
    they: "he",
    opens: "apprentice",
    leaves: "first-term",
    exit: "fired",
    hotkey: "c",
    basePrice: 6e7,
    priceRatio: 9,
    job: { kind: "hush", perLevel: 0.5, label: "LOYALTY" },
    habit: { what: "hushed", every: 20, amount: 5 },
    trouble: 15,
    shelfLife: 160,
    level: "Payoff",
    hired: ["HE'D TAKE A BULLET FOR YOU", "HE SAID SO. HE PAYS PEOPLE TO KEEP QUIET, SO THEY DO."],
    turned: ["THE FBI RAIDED MICHAEL", "HIS OFFICE AND HIS HOTEL ROOM. FIRE HIM BEFORE HE FLIPS!"],
    flipped: ["MICHAEL FLIPPED!", "HE TESTIFIED. THE JURY SAID GUILTY 34 TIMES."],
    fired: "HE SAID HE'D TAKE A BULLET. HE'S TAKING A PLEA.",
    milestones: { 5: ["5 PAYOFFS", "HE IS LISTED AS A LEGAL EXPENSE."] },
    bark: "hire",
    farewell: "good-riddance",
    quote: {
      text: "If anyone is looking for a good lawyer, I would strongly suggest that you don’t retain the services of Michael Cohen!",
      date: "2018-08-22",
      source: "https://twitter.com/realDonaldTrump/status/1032247043992023040",
    },
    later: {
      text: "Michael Cohen was one of many lawyers who represented me (unfortunately).",
      date: "2019-02-27",
      source: "https://twitter.com/realDonaldTrump/status/1100683974899363840",
    },
    ended: {
      text: "Michael went to prison, partly for paying Stormy Daniels $130,000. In 2024 he told a jury who ordered it. You were guilty on all 34 counts.",
      date: "2024-05-30",
      sources: [
        "https://apnews.com/article/trump-trial-deliberations-jury-testimony-verdict-85558c6d08efb434d05b694364470aa0",
        "https://www.pbs.org/wgbh/frontline/article/historic-criminal-conviction-donald-trump-trial-michael-cohen/",
      ],
    },
    sources: [
      "https://www.vanityfair.com/news/2017/09/michael-cohen-interview-donald-trump",
      "https://www.nytimes.com/2018/04/09/us/politics/fbi-raids-office-of-trumps-longtime-lawyer-michael-cohen.html",
      "https://apnews.com/article/donald-trump-michael-cohen-hush-money-trial-c8b39c498f354cb8b2b67dc429bdc456",
    ],
  },
  {
    id: "omarosa",
    name: "Omarosa",
    first: "Omarosa",
    they: "she",
    opens: "apprentice",
    leaves: "first-term",
    exit: "fired",
    hotkey: "o",
    basePrice: 8e6,
    priceRatio: 9,
    job: { kind: "boost", target: "property", starts: 4, perLevel: 0.25, label: "RENT" },
    shelfLife: 95,
    level: "Tape",
    hired: [
      "THE VILLAIN IS BACK",
      "YOU FIRED HER ON TV. WITH RATINGS LIKE THAT, RENT PAYS 4 TIMES AS MUCH.",
    ],
    turned: [
      "OMAROSA IS TAPING THIS",
      "SHE TAPED HER OWN FIRING. FIRE HER BEFORE SHE PRESSES PLAY!",
    ],
    flipped: ["OMAROSA PRESSED PLAY!", "ON MEET THE PRESS. THERE MAY BE 200 MORE TAPES."],
    fired: "FOR THE LAST TIME. AGAIN.",
    milestones: { 5: ["5 TAPES", "ONE OF THEM IS OF YOU READING THIS."] },
    bark: "hire",
    farewell: "farewell-her",
    quote: {
      text: "Wacky Omarosa, who got fired 3 times on the Apprentice, now got fired for the last time. She never made it, never will. She begged me for a job, tears in her eyes, I said Ok.",
      date: "2018-08-13",
      source: "https://twitter.com/realDonaldTrump/status/1028996374174593025",
    },
    later: {
      text: "Thank you Omarosa for your service! I wish you continued success.",
      date: "2017-12-13",
      source: "https://twitter.com/realDonaldTrump/status/941094961482780672",
    },
    ended: {
      text: "Omarosa was fired in the Situation Room in December 2017. She had a recorder running, and played it on Meet the Press.",
      date: "2017-12-13",
      sources: [
        "https://www.nytimes.com/2018/08/12/us/politics/omarosa-trump-tape.html",
        "https://www.cnn.com/2018/08/12/politics/omarosa-manigault-newman-john-kelly",
      ],
    },
    sources: [
      "https://www.politico.com/story/2017/06/30/trump-white-house-salaries-240149",
      "https://www.newsweek.com/omarosa-could-have-many-200-secret-white-house-tapes-report-1077675",
    ],
  },
  {
    id: "the-children",
    name: "The Children",
    first: "The children",
    they: "they",
    opens: "apprentice",
    exit: "family",
    hotkey: "k",
    basePrice: 2e6,
    priceRatio: 14,
    job: { kind: "boost", target: "all", starts: 2, perLevel: 0.25, label: "ALL" },
    shelfLife: Infinity,
    level: "Favor",
    deeds: BIRTHRIGHTS,
    hired: ["THE CHILDREN ARE HERE", "THEY LIKE THE CHAIR. THEY WILL NOT BE GIVING IT BACK."],
    turned: ["THE CHILDREN ARE FINE", "THEY ARE ALWAYS FINE."],
    flipped: ["THE CHILDREN ARE FINE", "THEY ARE ALWAYS FINE."],
    fired: "YOU CANNOT FIRE FAMILY.",
    milestones: { 5: ["5 FAVORS", "THEY EARNED EVERY ONE OF THEM, BY BEING BORN."] },
    bark: "cabinet/children",
    farewell: "cabinet/children",
    ended: {
      text: "In 2024 a judge barred Eric and Don Jr. from running a New York company for two years. They are still here.",
      date: "2024-02-16",
      sources: [
        "https://apnews.com/article/trump-civil-fraud-verdict-engoron-244024861f0df886543c157c9fc5b3e4",
      ],
    },
    sources: [
      "https://www.cnn.com/2024/02/16/politics/takeaways-donald-trump-fraud-ruling/index.html",
      "https://www.hollywoodreporter.com/news/politics-news/donald-trumps-bad-behavior-at-nbc-2-4076199/",
    ],
  },
];
