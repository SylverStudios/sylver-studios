import type { Deed, PersonDef } from "../cabinet.ts";

/** What his children have really been given, or got away with. */
const BIRTHRIGHTS: ReadonlyArray<Deed> = [
  {
    name: "Judges",
    note: "In 2006 you replaced both of your boardroom advisers with your children.",
    source: "https://www.rte.ie/entertainment/2006/0901/407754-apprentice/",
    second_source:
      "https://www.hollywoodreporter.com/news/politics-news/donald-trumps-bad-behavior-at-nbc-2-4076199/",
  },
  {
    name: "Advice",
    note: "$747,622 in consulting fees, paid to your own daughter and taken off your taxes.",
    source:
      "https://www.businessinsider.com/trump-paid-ivanka-700000-plus-for-consulting-times-investigation-says-2020-9",
    second_source:
      "https://www.hklaw.com/-/media/files/news/2020/09/20200929_ith_trumptaxreturnscallconsultingfeesintoquestion.pdf",
  },
  {
    name: "Marks",
    note: "In 2018 China approved 34 trademarks for Ivanka. She works at the White House.",
    source: "https://apnews.com/article/0a3283036d2f4e699da4aa3c6dd01727",
    second_source:
      "https://www.nbcbayarea.com/news/national-international/china-grants-trademarks-trump-ivanka/2037404/",
  },
  {
    name: "The Fifth",
    note: "Eric used his right to say nothing more than 500 times, in six hours.",
    source:
      "https://www.bloomberg.com/news/articles/2022-01-19/eric-trump-invoked-fifth-amendment-about-500-times-n-y-ag-says",
    second_source:
      "https://www.huffpost.com/entry/eric-trump-5th-amendment-trump-organization-probe_n_61e88f07e4b01f707dabfbb7",
  },
  {
    name: "Jared",
    note: "$2 billion from Saudi Arabia, whose own advisers found his firm unsatisfactory in all aspects.",
    source: "https://www.nytimes.com/2022/04/10/us/jared-kushner-saudi-investment-fund.html",
    second_source:
      "https://www.union-bulletin.com/seattle_times/before-giving-billions-to-jared-kushner-saudi-investment-fund-had-big-doubts/article_5007ea35-48bd-558c-882e-01f8f0a61efb.html",
  },
  {
    name: "Crypto",
    note: "The family took in more than $800 million selling crypto in half a year.",
    source:
      "https://www.reuters.com/investigations/inside-trump-familys-global-crypto-cash-machine-2025-10-28/",
    second_source:
      "https://www.reuters.com/investigations/how-reuters-tallied-trump-organizations-crypto-income-2025-10-28/",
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
    hotkey: "c",
    basePrice: 1.5e8,
    job: { kind: "boost", target: "property", times: 1.5, label: "INCOME" },
    habit: { what: "hushed", every: 20, amount: 5 },
    shelfLife: 160,
    hired: [
      "HE'D TAKE A BULLET FOR YOU",
      "HE SAID SO. YOUR PROBLEMS GO AWAY, AND INCOME IS 1.5 TIMES AS HIGH.",
    ],
    turned: ["THE FBI RAIDED MICHAEL", "HIS OFFICE AND HIS HOTEL ROOM. FIRE HIM BEFORE HE TALKS!"],
    fired: "HE SAID HE'D TAKE A BULLET. HE'S TAKING A PLEA.",
    left: {
      era: "first-term",
      word: "JAILED",
      how: "jail",
      news: ["MICHAEL FLIPPED!", "HE TESTIFIED. THE JURY SAID GUILTY 34 TIMES."],
      text: "You said in June 2018 that he was not your lawyer anymore. He went to prison on May 6, 2019, partly for paying Stormy Daniels.",
      date: "2019-05-06",
      sources: [
        "https://www.cbsnews.com/news/trump-says-michael-cohen-isnt-his-lawyer-anymore/",
        "https://www.cnn.com/2019/05/06/politics/michael-cohen-goes-to-prison",
        "https://www.bbc.com/news/world-us-canada-69004872",
      ],
    },
    bark: "hire",
    farewell: "cabinet/cohen-out",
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
      text: "Michael went to prison, partly for paying Stormy Daniels $130,000. In 2024 he told a jury who ordered it. The jury said guilty on all 34 counts.",
      date: "2024-05-30",
      sources: [
        "https://apnews.com/article/trump-trial-deliberations-jury-testimony-verdict-85558c6d08efb434d05b694364470aa0",
        "https://www.pbs.org/wgbh/frontline/article/historic-criminal-conviction-donald-trump-trial-michael-cohen/",
        "https://www.justice.gov/usao-sdny/pr/michael-cohen-sentenced-3-years-prison",
        "https://www.bbc.com/news/world-us-canada-69004872",
        "https://www.politico.com/news/2026/11/05/new-york-trump-hush-money-conviction-appeal",
      ],
    },
    sources: [
      "https://www.vanityfair.com/news/2017/09/michael-cohen-interview-donald-trump",
      "https://www.nytimes.com/2018/04/09/us/politics/fbi-raids-office-of-trumps-longtime-lawyer-michael-cohen.html",
      "https://apnews.com/article/donald-trump-michael-cohen-hush-money-trial-c8b39c498f354cb8b2b67dc429bdc456",
      "https://apnews.com/television-general-news-ec556c2583c84532a2daa430d12b78c3",
      "https://www.courthousenews.com/new-york-court-takes-up-trumps-latest-efforts-to-toss-hush-money-conviction/",
      "https://deadline.com/2024/05/trump-hush-money-trial-stormy-daniels-2-1235905677/",
      "https://www.upi.com/Top_News/US/2024/05/06/Donald-Trump-trial-week-four-Hope-Hicks/4631714993934/",
    ],
  },
  {
    id: "omarosa",
    name: "Omarosa",
    first: "Omarosa",
    they: "she",
    opens: "apprentice",
    leaves: "first-term",
    hotkey: "o",
    basePrice: 2.3e7,
    job: { kind: "boost", target: "property", times: 2.5, label: "INCOME" },
    shelfLife: 95,
    hired: [
      "THE VILLAIN IS BACK",
      "YOU FIRED HER ON TV. WITH RATINGS LIKE THAT, INCOME IS 2.5 TIMES AS HIGH.",
    ],
    turned: [
      "OMAROSA IS TAPING THIS",
      "SHE TAPED HER OWN FIRING. FIRE HER BEFORE SHE PRESSES PLAY!",
    ],
    fired: "FOR THE LAST TIME. AGAIN.",
    left: {
      era: "first-term",
      word: "FIRED",
      how: "walk",
      news: ["OMAROSA PRESSED PLAY!", "ON MEET THE PRESS. THERE MAY BE 200 MORE TAPES."],
      text: "General Kelly fired Omarosa in the Situation Room in December 2017. She had a recorder running.",
      date: "2017-12-13",
      sources: [
        "https://www.cnn.com/2018/08/12/politics/omarosa-manigault-newman-john-kelly",
        "https://www.nytimes.com/2018/08/12/us/politics/omarosa-trump-tape.html",
      ],
    },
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
      "https://www.cbsnews.com/losangeles/news/report-omarosa-may-have-as-many-as-200-tapes/",
      "https://www.huffpost.com/entry/omarosa-200-tapes-new-york-times_n_5b7649bde4b0a5b1feb99d15",
    ],
  },
  {
    id: "the-children",
    name: "The Children",
    first: "The children",
    they: "they",
    opens: "apprentice",
    hotkey: "t",
    basePrice: 6.2e6,
    job: { kind: "boost", target: "all", times: 1.5, label: "ALL" },
    shelfLife: Infinity,
    deeds: BIRTHRIGHTS,
    hired: ["THE CHILDREN ARE HERE", "THEY LIKE THE CHAIR. THEY WILL NOT BE GIVING IT BACK."],
    bark: "cabinet/children",
    farewell: "cabinet/children",
    ended: {
      text: "In 2024 a judge barred Eric and Don Jr. from running a New York company for two years. They are still here.",
      date: "2024-02-16",
      sources: [
        "https://apnews.com/article/trump-civil-fraud-verdict-engoron-244024861f0df886543c157c9fc5b3e4",
        "https://www.nycourts.gov/reporter/3dseries/2025/2025_04756.shtml",
        "https://www.npr.org/2025/08/21/g-s1-84246/civil-fraud-penalty-president-trump-appeal",
      ],
    },
    sources: [
      "https://www.cnn.com/2024/02/16/politics/takeaways-donald-trump-fraud-ruling/index.html",
      "https://www.hollywoodreporter.com/news/politics-news/donald-trumps-bad-behavior-at-nbc-2-4076199/",
    ],
  },
];
