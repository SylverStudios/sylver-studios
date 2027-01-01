import type { Deed, PersonDef } from "../cronies.ts";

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
  { name: "Xmas", note: "A check for $10,000, at Christmas.", source: TIMES },
  {
    name: "Units",
    note: "Part of a 52-unit apartment building, by the time you are 17.",
    source: TIMES,
  },
  {
    name: "Salary",
    note: "He makes you vice president of dozens of his companies.",
    source: TIMES,
  },
  {
    name: "Advice",
    note: "He pays you again as his consultant. Also as his property manager, his landlord and his banker.",
    source: TIMES,
  },
  { name: "Car", note: "He gives you the money for it.", source: TIMES },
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
    note: "He agrees a price for 60 boilers. Your family's company, All County, bills him 20 percent more and keeps it.",
    source: TIMES,
  },
  {
    name: "GRAT",
    note: "A kind of trust for passing on property. His empire went in at $41.4 million. Banks later said nearly $900 million.",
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
    note: "She got you the meeting that led to 40 years without property tax for the Grand Hyatt.",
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
    job: { kind: "withdraw" },
    shelfLife: 240,
    deeds: SCHEMES,
    hired: ["FATHER'S IN", "HE OPENS THE TRUST FUND SO YOU DON'T HAVE TO."],
    turned: [
      "FATHER READ YOUR NEW WILL",
      "HE SHOWED IT TO YOUR SISTER, THE JUDGE. FIRE HIM BEFORE HE GOES!",
    ],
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
      text: "Father died on June 25, 1999. For the tax office, most of his buildings had been worth $41.4 million. In 2004 his children sold them for over 16 times that.",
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
    job: { kind: "boost", target: "property", times: 1.34, label: "INCOME" },
    shelfLife: 300,
    hired: ["LAWYERED UP", "THE GOVERNMENT SUED. HE SUED IT BACK. INCOME IS {more} HIGHER."],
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
    bark: "cronies/roy",
    farewell: "cronies/roy-out",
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
    job: { kind: "boost", target: "click", times: 1.19, label: "CLICKS" },
    shelfLife: 200,
    hired: ["MEET YOUR SPOKESMAN", "HE SOUNDS JUST LIKE YOU. CLICKS PAY {more} MORE."],
    turned: [
      "BARRON CAME UP IN COURT",
      "YOU ARE UNDER OATH, AND THEY ASK WHO HE IS. FIRE HIM BEFORE HE GOES!",
    ],
    fired: "YOU FIRED YOURSELF. YOU TOOK IT WELL.",
    left: {
      era: "casinos",
      word: "OUTED",
      how: "walk",
      news: ["BARRON IS YOU!", "UNDER OATH, HE ADMITTED IT."],
      text: "You admitted under oath in 1990 that you had used the name. Barron made no more calls.",
      date: "1990",
      sources: [
        "https://www.seattletimes.com/nation-world/trumps-old-spokesman-john-barron-was-actually-donald-trump-himself/",
        "https://fortune.com/2016/05/18/donald-trump-fake-names/",
      ],
    },
    bark: "cronies/barron",
    farewell: "cronies/barron-out",
    quote: {
      text: "I believe on occasion I used that name.",
      date: "1990",
      source:
        "https://www.cnn.com/2016/05/13/politics/donald-trump-recording-john-miller-barron-fake-press",
      second_source: "https://fortune.com/2016/05/18/donald-trump-fake-names/",
    },
    ended: {
      text: "You admitted under oath in 1990 that you had used the name, and Barron stopped calling. A John Miller rang People magazine the next year. In 2006 you named your youngest son Barron.",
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
    job: { kind: "boost", target: "all", times: 1.19, label: "ALL" },
    shelfLife: 360,
    deeds: FAVORS,
    hired: ["CONNECTED", "THE GOVERNOR'S FUNDRAISER WORKS FOR YOU. EVERYTHING PAYS {more} MORE."],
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
    bark: "cronies/hers",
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
  {
    id: "abe-beame",
    name: "Abe Beame",
    first: "Abe",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "trust-fund-kid",
    comes: { "trust-fund-kid": "rail-yards" },
    intro: {
      text: "The mayor of New York. He has known your father for some 30 years.",
      date: "1974",
      sources: [
        "https://www.villagevoice.com/behind-the-seventies-era-deals-that-made-donald-trump/",
        "https://www.motherjones.com/politics/2020/08/trump-files-how-donald-tricked-new-york-huge-deal/",
      ],
    },
    hotkey: "a",
    job: {
      kind: "boost",
      target: "property",
      times: 1.04,
      label: "INCOME",
    },
    shelfLife: 210,
    hired: [
      "THE MAYOR IS YOUR FRIEND",
      "WHATEVER YOU AND FRED WANT, YOU HAVE HIS COMPLETE BACKING.",
    ],
    turned: [
      "ABE IS LOSING THE ELECTION",
      "A MAYOR WHO LOSES IS JUST A MAN. FIRE HIM BEFORE THEY DO!",
    ],
    fired: "WHATEVER YOU WANT IN THIS TOWN, YOU GET. YOU WANTED HIM OUT.",
    left: {
      era: "trust-fund-kid",
      word: "OUSTED",
      how: "walk",
      news: ["ABE LOST!", "THIRD PLACE. IN HIS OWN PARTY."],
      text: "Abe came third in his own party's vote for mayor in September 1977.",
      date: "1977-09-08",
      sources: [
        "https://www.nytimes.com/1977/09/09/archives/beame-finishes-third-voter-turnout-is-a-record-in-one-of-citys.html",
      ],
    },
    bark: "hire",
    ended: {
      text: "Abe had been a friend of Fred's for 30 years. The voters put him third in September 1977, and New York got another mayor.",
      date: "1977-09-08",
      sources: [
        "https://www.nytimes.com/1977/09/09/archives/beame-finishes-third-voter-turnout-is-a-record-in-one-of-citys.html",
        "https://www.villagevoice.com/the-dirty-deal-that-helped-make-donald-trump/",
      ],
    },
    sources: [
      "https://fortune.com/2016/09/13/donald-trump-politicians-donations/",
      "https://www.villagevoice.com/the-dirty-deal-that-helped-make-donald-trump/",
    ],
  },
  {
    id: "stanley-friedman",
    name: "Stanley Friedman",
    first: "Stanley",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "casinos",
    comes: { "trust-fund-kid": "commodore" },
    intro: {
      text: "The deputy mayor of New York. He knows who has to sign what.",
      date: "1977",
      sources: [
        "https://www.cbsnews.com/news/reporters-notebook-donald-trump-rudy-giuliani-stanley-friedman-a-new-york-story/",
        "https://www.villagevoice.com/stanley-friedman-going-away-gifts/",
      ],
    },
    hotkey: "s",
    job: {
      kind: "cuts",
      target: "property",
      times: 1.02,
      label: "PROPERTY",
    },
    shelfLife: 290,
    hired: [
      "THE DEPUTY MAYOR HELPS",
      "HE TAKES YOUR HOTEL THROUGH NINE CITY AGENCIES. PROPERTY IS CHEAPER.",
    ],
    turned: [
      "STANLEY IS ON TRIAL",
      "THE PROSECUTOR IS RUDY GIULIANI. FIRE HIM BEFORE THE VERDICT!",
    ],
    fired: "NINE AGENCIES, AND NOT ONE COULD SAVE HIM.",
    left: {
      era: "casinos",
      word: "JAILED",
      how: "jail",
      news: [
        "STANLEY IS GUILTY!",
        "12 YEARS. RUDY GIULIANI PUT HIM AWAY. RUDY WILL WORK FOR YOU TOO.",
      ],
      text: "Stanley was convicted of racketeering in November 1986 and given 12 years. The prosecutor was Rudy Giuliani.",
      date: "1986-11",
      sources: [
        "https://www.cbsnews.com/news/reporters-notebook-donald-trump-rudy-giuliani-stanley-friedman-a-new-york-story/",
        "https://www.nytimes.com/1987/03/12/nyregion/friedman-is-sentenced-to-12-years-in-corruption-case.html",
      ],
    },
    bark: "hire",
    ended: {
      text: "Stanley signed a paper your hotel needed ten days before he left City Hall, and joined Roy Cohn's law firm. In 1987 he got 12 years for racketeering.",
      date: "1987-03-11",
      sources: [
        "https://www.nytimes.com/1987/03/12/nyregion/friedman-is-sentenced-to-12-years-in-corruption-case.html",
        "https://www.cbsnews.com/news/reporters-notebook-donald-trump-rudy-giuliani-stanley-friedman-a-new-york-story/",
      ],
    },
    sources: [
      "https://www.cbsnews.com/news/reporters-notebook-donald-trump-rudy-giuliani-stanley-friedman-a-new-york-story/",
      "https://www.nytimes.com/1987/03/12/nyregion/friedman-is-sentenced-to-12-years-in-corruption-case.html",
    ],
  },
  {
    id: "barbara-res",
    name: "Barbara Res",
    first: "Barbara",
    they: "she",
    opens: "trust-fund-kid",
    leaves: "casinos",
    comes: { "trust-fund-kid": "bonwit-teller", casinos: "plaza-hotel" },
    intro: {
      text: "An engineer. You put her in charge of building Trump Tower.",
      date: "1980",
      sources: [
        "https://www.barbarares.com/about",
        "https://nexttribe.com/magazine/barbara-res-tower-of-lies/",
      ],
    },
    hotkey: "d",
    job: {
      kind: "boost",
      target: "property",
      times: 1.06,
      label: "INCOME",
    },
    shelfLife: 310,
    hired: [
      "YOU CALLED HER A KILLER",
      "SHE WAS SHOUTING AT THE MEN ON YOUR SITE. NOW SHE BUILDS YOUR TOWER.",
    ],
    turned: [
      "BARBARA IS WRITING A BOOK",
      "IT IS CALLED TOWER OF LIES. FIRE HER BEFORE CHAPTER ONE!",
    ],
    fired: "SHE BUILT THE TOWER. YOU BUILT THE LIES.",
    left: {
      era: "casinos",
      word: "QUIT",
      how: "walk",
      news: ["BARBARA QUIT!", "SHE HAD TRIED BEFORE. THIS TIME IT TOOK."],
      text: "Barbara tried to leave a couple of times, and left for good in 1998.",
      date: "1998",
      sources: [
        "https://nexttribe.com/magazine/barbara-res-tower-of-lies/",
        "https://aperture.org/editorial/introducing-res/",
        "https://www.businessinsider.com/barbara-res-donald-trump-real-estate-trump-tower-2020-11",
      ],
    },
    bark: "cronies/hers",
    ended: {
      text: "Barbara was in charge of building Trump Tower. She left for good in 1998, and later wrote a book about you called Tower of Lies.",
      date: "1998",
      sources: [
        "https://nexttribe.com/magazine/barbara-res-tower-of-lies/",
        "https://www.businessinsider.com/barbara-res-donald-trump-real-estate-trump-tower-2020-11",
      ],
    },
    sources: [
      "https://aperture.org/editorial/introducing-res/",
      "https://nexttribe.com/magazine/barbara-res-tower-of-lies/",
      "https://www.businessinsider.com/barbara-res-donald-trump-real-estate-trump-tower-2020-11",
    ],
  },
  {
    id: "andy-warhol",
    name: "Andy Warhol",
    first: "Andy",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "trust-fund-kid",
    comes: { "trust-fund-kid": "bonwit-teller" },
    intro: {
      text: "A famous artist. He used to dress the windows at Bonwit Teller.",
      date: "1961",
      sources: [
        "https://news.artnet.com/art-world/donald-trump-bonwit-teller-friezes-met-2132673",
        "https://magazine.art21.org/2012/10/04/on-view-now-andy-warhol-and-the-anxiety-of-effluence/",
      ],
    },
    hotkey: "w",
    job: {
      kind: "boost",
      target: "all",
      times: 1.08,
      label: "ALL",
    },
    shelfLife: 130,
    hired: ["ANDY PAINTS YOUR TOWER", "EIGHT TIMES. IN BLACK, GRAY AND SILVER."],
    turned: [
      "ANDY WANTS TO BE PAID",
      "IT DOES NOT MATCH THE LOBBY. FIRE HIM BEFORE HE SENDS A BILL!",
    ],
    fired: "YOU SAID YOU WOULD SEND SWATCHES. YOU NEVER DID.",
    left: {
      era: "trust-fund-kid",
      word: "UNPAID",
      how: "walk",
      news: ["ANDY WENT HOME", "WITH ALL EIGHT PAINTINGS, AND NO CHECK."],
      text: "Andy painted Trump Tower eight times in 1981. His diary says you were upset that it was not color-coordinated. You never paid.",
      date: "1981",
      sources: [
        "https://www.warhol.org/andy-warhol-talks-about-donald-trump-throughout-the-mid-1980s/",
        "https://www.6sqft.com/andy-warhols-trump-tower-painting-which-trump-never-paid-for-heads-to-auction/",
      ],
    },
    bark: "hire",
    farewell: "cronies/warhol-out",
    ended: {
      text: "Andy made eight paintings of Trump Tower in 1981, and you bought none of them. In 2024 one of them sold at auction for $952,000.",
      date: "1981",
      sources: [
        "https://www.warhol.org/andy-warhol-talks-about-donald-trump-throughout-the-mid-1980s/",
        "https://www.6sqft.com/andy-warhols-trump-tower-painting-which-trump-never-paid-for-heads-to-auction/",
      ],
    },
    sources: [
      "https://www.warhol.org/andy-warhol-talks-about-donald-trump-throughout-the-mid-1980s/",
      "https://www.6sqft.com/andy-warhols-trump-tower-painting-which-trump-never-paid-for-heads-to-auction/",
    ],
  },
  {
    id: "matthew-calamari",
    name: "Matthew Calamari",
    first: "Matthew",
    they: "he",
    opens: "trust-fund-kid",
    leaves: "apprentice",
    hotkey: "g",
    job: {
      kind: "boost",
      target: "click",
      times: 1.08,
      label: "CLICKS",
    },
    shelfLife: 270,
    hired: ["HE FLATTENED TWO HECKLERS", "AT THE TENNIS. YOU HIRED HIM. YOUR CLICKS HIT HARDER."],
    turned: ["MATTHEW GOT HIS OWN LAWYER", "HIS OWN. NOT YOURS. FIRE HIM BEFORE HE TALKS!"],
    fired: "SOMEBODY HAD TO THROW OUT THE BOUNCER.",
    bark: "hire",
    farewell: "cronies/calamari-out",
    ended: {
      text: "Matthew never left, as far as anybody has reported. He began in the early 1980s as a guard on the site of Trump Tower and rose to chief operating officer.",
      date: "2022-04-27",
      sources: [
        "https://www.theguardian.com/us-news/2022/apr/27/donald-trump-matthew-calamari-bodyguard-lawsuit",
        "https://www.businessinsider.com/who-is-matthew-calamari-trump-organization-employee-2019-2",
      ],
    },
    sources: [
      "https://www.businessinsider.com/who-is-matthew-calamari-trump-organization-employee-2019-2",
      "https://www.theguardian.com/us-news/2022/apr/27/donald-trump-matthew-calamari-bodyguard-lawsuit",
    ],
  },
];
