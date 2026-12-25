import type { Deed, PersonDef } from "../cabinet.ts";

const TIMES =
  "https://www.nytimes.com/interactive/2018/10/02/us/politics/donald-trump-tax-schemes-fred-trump.html";

/** Fred's real channels for moving money to his son. */
const SCHEMES: ReadonlyArray<Deed> = [
  {
    name: "Allowance",
    note: "$200,000 a year in today's money. You are three.",
    source: TIMES,
  },
  { name: "Trust", note: "The first of three trust funds. One is never enough.", source: TIMES },
  {
    name: "Laundry",
    note: "The coins from the washing machines in his buildings go to you.",
    source: TIMES,
  },
  { name: "Xmas", note: "A $10,000 check, from Santa's accountant.", source: TIMES },
  {
    name: "Units",
    note: "Part of a 52-unit apartment building, by the time you are 17.",
    source: TIMES,
  },
  { name: "Salary", note: "You work for Dad. Attendance is not taken.", source: TIMES },
  { name: "Advice", note: "Dad pays you again, for advice about Dad.", source: TIMES },
  { name: "Car", note: "He pays for it. You pay for nothing.", source: TIMES },
  {
    name: "Office",
    note: "Your first Manhattan office, and then the renovation of it.",
    source: TIMES,
  },
  {
    name: "Co-sign",
    note: "He guarantees half of the Grand Hyatt's $70 million construction loan.",
    source:
      "https://www.politico.com/magazine/story/2016/05/donald-trump-2016-father-artifice-of-the-deal-213888",
    second_source:
      "https://www.heraldnet.com/2016/03/03/fact-checker-trumps-false-claim-he-built-his-empire-with-a-small-loan-from-his-father/",
  },
  {
    name: "Loan",
    note: "The small ones came to at least $60.7 million. Many were never repaid.",
    source:
      "https://www.cnbc.com/2018/10/02/trumps-small-loan-from-his-father-was-more-like-60point7-million-nyt.html",
  },
  {
    name: "Chips",
    note: "He buys $3.5 million in chips at your casino and does not play them. The state fines it $65,000.",
    source:
      "https://www.upi.com/Archives/1991/06/26/New-Jersey-regulators-set-deadline-for-Trump-Castle/9887677908800/",
    second_source:
      "https://www.motherjones.com/2020-elections/2020/09/trump-files-fred-trump-funneled-cash-donald-using-casino-chips/",
  },
  {
    name: "Palace",
    note: "He buys into Trump Palace for $15.5 million and sells for $10,000.",
    source:
      "https://therealdeal.com/new-york/2018/10/02/how-the-trumps-bilked-the-irs-out-of-hundreds-of-millions-in-taxes-on-their-real-estate-empire-nyt-report/",
  },
  {
    name: "Boilers",
    note: "All County Building Supply bills Dad extra for boilers. The family keeps the extra.",
    source: TIMES,
  },
  {
    name: "GRAT",
    note: "His empire, passed on at $41.4 million. Banks later said nearly $900 million.",
    source:
      "https://web.archive.org/web/20200711080021/www.nytimes.com/2018/10/02/us/politics/donald-trump-wealth-fred-trump.html",
  },
];

/** What she really got him. */
const FAVORS: ReadonlyArray<Deed> = [
  {
    name: "Plates",
    note: "She got you your DJT license plate. You hired her for it.",
    source:
      "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
    second_source:
      "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
  },
  {
    name: "Taxes",
    note: "Forty years of tax abatement for the Grand Hyatt.",
    source: "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
    second_source:
      "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
  },
  {
    name: "Bonwit's",
    note: "She introduced you to the man behind Bonwit Teller. Trump Tower stands there now.",
    source:
      "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
  },
];

export const TRUST_FUND_KIDS: ReadonlyArray<PersonDef> = [
  {
    id: "fred-trump",
    name: "Fred Trump",
    first: "Fred",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "casinos",
    hotkey: "f",
    basePrice: 1,
    job: { kind: "withdraw" },
    shelfLife: 120,
    deeds: SCHEMES,
    hired: ["DAD'S IN", "HE OPENS THE TRUST FUND SO YOU DON'T HAVE TO."],
    turned: ["FRED READ THE WILL", "YOU HAD IT REWRITTEN. HE NOTICED. FIRE HIM BEFORE HE GOES!"],
    fired: "YOUR OWN FATHER. HE'S ALMOST PROUD.",
    bark: "father",
    farewell: "farewell-dad",
    quote: {
      text: "I love my father. I learned so much",
      date: "2015-06-16",
      source:
        "https://rollcall.com/factbase/trump/transcript/donald-trump-announcement-speech-new-york-ny-june-16-2015/#154",
      second_source:
        "https://www.presidency.ucsb.edu/documents/remarks-announcing-candidacy-for-president-new-york-city",
    },
    ended: {
      text: "Fred died on June 25, 1999. For tax, his buildings had been worth $41.4 million. You and your siblings sold them for over 16 times that.",
      date: "1999-06-25",
      sources: [
        "https://www.nytimes.com/1999/06/26/nyregion/fred-c-trump-postwar-master-builder-of-housing-for-middle-class-dies-at-93.html",
        TIMES,
        "https://www.southcoasttoday.com/story/news/nation-world/1999/06/26/frederick-trump-father-donald-dies/50510922007/",
      ],
    },
    sources: [
      "https://www.seattletimes.com/nation-world/donald-trump-facing-financial-ruin-sought-control-of-his-elderly-fathers-estate-leading-to-an-epic-family-fight/",
      "https://www.businessinsider.com/nyt-trump-tried-change-fred-trump-will-2018-10",
    ],
  },
  {
    id: "roy-cohn",
    name: "Roy Cohn",
    first: "Roy",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "casinos",
    hotkey: "r",
    basePrice: 19,
    job: { kind: "boost", target: "property", times: 2, label: "INCOME" },
    shelfLife: 150,
    hired: ["LAWYERED UP", "THE GOVERNMENT SUED. HE SUED IT BACK. INCOME DOUBLES."],
    turned: [
      "ROY IS BEING DISBARRED",
      "YOU HAVE STARTED CALLING OTHER LAWYERS. FIRE HIM BEFORE HE GOES!",
    ],
    fired: "YOU DROPPED HIM. HE TAUGHT YOU THAT.",
    left: {
      era: "casinos",
      word: "DUMPED",
      how: "walk",
      news: ["YOU DUMPED ROY", "OTHER LAWYERS HAVE YOUR CASES NOW. HE WAS ONLY ONE OF MANY."],
      text: "Roy fell ill, and by March 1985 you were giving his cases to other lawyers. He was disbarred the next year.",
      date: "1985-03",
      sources: [
        "https://www.politico.com/magazine/story/2016/04/donald-trump-roy-cohn-mentor-joseph-mccarthy-213799",
        "https://www.nytimes.com/1986/06/24/nyregion/new-york-court-disbars-roy-cohn-on-charges-of-unethical-conduct.html",
      ],
    },
    bark: "cabinet/roy",
    farewell: "good-riddance",
    quote: {
      text: "Roy was one of them. He was a tough guy.",
      date: "2019-06-23",
      source:
        "https://rollcall.com/factbase/trump/transcript/donald-trump-interview-nbc-meet-the-press-june-23-2019/#235",
      second_source:
        "https://www.nbcnews.com/politics/meet-the-press/president-trump-s-full-unedited-interview-meet-press-n1020731",
    },
    ended: {
      text: "Roy was disbarred on June 23, 1986. He died on August 2, less than six weeks later.",
      date: "1986-08-02",
      sources: [
        "https://www.nytimes.com/library/national/science/aids/080386sci-aids.html",
        "https://www.nytimes.com/1986/06/24/nyregion/new-york-court-disbars-roy-cohn-on-charges-of-unethical-conduct.html",
        "https://www.encyclopedia.com/law/encyclopedias-almanacs-transcripts-and-maps/cohn-roy-marcus",
        "https://portside.org/2016-05-30/he-brutalized-you",
      ],
    },
    sources: [
      "https://www.nytimes.com/1973/12/13/archives/realty-company-asks-100million-bias-damages-no-names-or-addresses.html",
      "https://www.nytimes.com/1986/06/24/nyregion/new-york-court-disbars-roy-cohn-on-charges-of-unethical-conduct.html",
      "https://www.washingtonpost.com/politics/trump-cohen-and-cohn-when-my-attorney-becomes-just-one-of-my-lawyers/2018/04/18/03c3bcd2-4255-11e8-ad8f-27a8c409298b_story.html",
      "https://clearinghouse.net/case/15342/",
      "https://www.pbs.org/wgbh/frontline/article/donald-trump-roy-cohn-race-discrimination-lawsuit-fight-documentary-excerpt/",
      "https://portside.org/2016-05-30/he-brutalized-you",
    ],
  },
  {
    id: "john-barron",
    name: "John Barron",
    first: "Barron",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "casinos",
    hotkey: "b",
    basePrice: 120,
    job: { kind: "boost", target: "click", times: 1.5, label: "CLICKS" },
    shelfLife: 100,
    hired: ["MEET YOUR SPOKESMAN", "HE SOUNDS JUST LIKE YOU. CLICKS PAY 1.5 TIMES AS MUCH."],
    turned: ["BARRON GOT A SUBPOENA", "HE HAS TO SWEAR TO WHO HE IS. FIRE HIM BEFORE HE GOES!"],
    fired: "YOU FIRED YOURSELF. YOU TOOK IT WELL.",
    left: {
      era: "casinos",
      word: "CAUGHT",
      how: "walk",
      news: ["BARRON IS YOU!", "UNDER OATH, HE ADMITTED IT."],
      text: "You admitted under oath in 1990 that you had used the name. Barron made no more calls.",
      date: "1990",
      sources: [
        "https://www.seattletimes.com/nation-world/trumps-old-spokesman-john-barron-was-actually-donald-trump-himself/",
        "https://fortune.com/2016/05/18/donald-trump-fake-names/",
      ],
    },
    bark: "hire",
    farewell: "farewell-self",
    quote: {
      text: "I believe on occasion I used that name.",
      date: "1990",
      source:
        "https://www.cnn.com/2016/05/13/politics/donald-trump-recording-john-miller-barron-fake-press",
      second_source: "https://fortune.com/2016/05/18/donald-trump-fake-names/",
    },
    ended: {
      text: "Barron stopped calling reporters after you admitted under oath, in 1990, that you had used the name. In 2006 you gave it to your youngest son.",
      date: "1990",
      sources: [
        "https://www.seattletimes.com/nation-world/trumps-old-spokesman-john-barron-was-actually-donald-trump-himself/",
        "https://www.nbcnews.com/politics/2016-election/trump-denies-posing-publicist-1991-interview-n573766",
        "https://www.standard.co.uk/news/us-politics/complete-list-pseudonyms-of-donald-trump-president-elect-fake-names-b1205818.html",
        "https://www.cbsnews.com/news/fifth-child-for-donald-trump/",
        "https://www.upi.com/Entertainment_News/2006/03/21/New-Trump-baby-is-named-Barron/89381142979266/",
      ],
    },
    sources: [
      "https://www.seattletimes.com/nation-world/trumps-old-spokesman-john-barron-was-actually-donald-trump-himself/",
      "https://www.cnbc.com/2018/04/20/trump-used-fake-persona-to-lie-about-his-wealth-ex-forbes-reporter-says.html",
      "https://www.cnn.com/videos/politics/2018/04/20/jonathan-greenberg-intv-forbes-400-trump-john-barron-recording-sot-newday.cnn",
      "https://jonathangreenberg.com/washington-post-exposing-trumps-forbes-400-john-barron-scam/",
    ],
  },
  {
    id: "louise-sunshine",
    name: "Louise Sunshine",
    first: "Louise",
    they: "she",
    opens: "trust-fund-kid",
    leaves: "casinos",
    hotkey: "l",
    basePrice: 460,
    job: { kind: "boost", target: "all", times: 1.5, label: "ALL" },
    shelfLife: 180,
    deeds: FAVORS,
    hired: [
      "CONNECTED",
      "THE GOVERNOR'S FUNDRAISER WORKS FOR YOU. EVERYTHING PAYS 1.5 TIMES AS MUCH.",
    ],
    turned: [
      "LOUISE GOT HER TAX BILL",
      "YOUR ACCOUNTING LEFT HER OWING $1 MILLION. FIRE HER BEFORE SHE GOES!",
    ],
    fired: "SHE KNEW EVERYONE. NOW YOU'VE NEVER MET.",
    left: {
      era: "casinos",
      word: "QUIT",
      how: "walk",
      news: ["LOUISE QUIT!", "SHE CALLED A BILLIONAIRE. YOU BOUGHT HER OUT FOR $2.7 MILLION."],
      text: "Louise quit in 1985, after a fight over a tax bill, and started her own company.",
      date: "1985",
      sources: [
        "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
        "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
      ],
    },
    bark: "hire",
    farewell: "farewell-her",
    ended: {
      text: "Louise left in 1985, after a fight over a tax bill. She started her own company and sold New York without you.",
      date: "1985",
      sources: [
        "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
        "https://www.wsj.com/articles/a-power-broker-who-once-worked-for-trump-gets-a-new-direction-1456105423",
        "https://therealdeal.com/magazine/miami-march-2019/louise-sunshine-four-seasons-fort-lauderdale/",
        "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
      ],
    },
    sources: [
      "https://www.vanityfair.com/magazine/2015/07/donald-ivana-trump-divorce-prenup-marie-brenner",
      "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
    ],
  },
];
